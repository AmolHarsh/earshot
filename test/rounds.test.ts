import { ARC, CHECK, FILTER, GAITS, LOCATE, SOUND, SURVIVE, TIMING } from '../src/config';
import { bellLevel } from '../src/audio/engine';
import { bell, footstep } from '../src/audio/synth';
import { makeRng } from '../src/core/math';
import { CheckRound, farFrom, hearingStats, planAngles, Preview, ShotRound, stepEvery, SurviveRound, type Shot } from '../src/core/rounds';
import { HALF_FOV } from '../src/render/storm';
import { clockCall, shotPoints } from '../src/core/scoring';

/** Advance a round in 60 Hz steps until `until` says stop. */
function run(r: { update(n: number): void }, from: number, until: (t: number) => boolean, max = 60_000) { let t = from; while (t < from + max && !until(t)) { t += 1000 / 60; r.update(t); } return t; }

/** Do the first two steps of the practice, and wait for the one by ear alone. */
function meet(c: CheckRound) {
  let t = 0;
  for (const phase of ['meet', 'guide'] as const) { t = run(c, t, () => c.phase === phase); t = run(c, t, (x) => x > t + 600); c.aim(c.sources[0].az); c.fire(t); }
  t = run(c, t, () => c.phase === 'listen');
  return run(c, t, (x) => x > t + 1000);
}

describe('Practice and headset check', () => {
  it('starts with a walker in view, and waits until the player faces it', () => {
    for (const aim of [-80, -20, 0, 45, 90]) for (let seed = 1; seed < 6; seed++) {
      const c = new CheckRound(0, makeRng(seed), aim), az = c.sources[0].az;
      expect(Math.abs(az - aim)).toBeLessThan(HALF_FOV);
      expect(Math.abs(az)).toBeLessThanOrEqual(ARC);
      const t = run(c, 0, (x) => x > 600);
      c.fire(t);
      expect([c.phase, c.early]).toEqual(['meet', 1]);
      c.aim(az + 4); c.fire(t + 50);
      expect(c.phase).toBe('fog');
    }
  });
  it('never moves on until the player has clicked, because the click is what it teaches', () => {
    const c = new CheckRound(0, makeRng(1));
    let t = run(c, 0, (x) => x > 50_000);
    expect([c.phase, c.step]).toEqual(['meet', 1]);
    c.aim(c.sources[0].az); c.fire(t);
    t = run(c, t, () => c.phase === 'guide');
    t = run(c, t, (x) => x > t + 50_000);
    expect([c.phase, c.step]).toEqual(['guide', 2]);
    c.aim(c.sources[0].az + 30); c.fire(t);
    expect([c.phase, c.early]).toEqual(['guide', 1]);
    c.aim(c.sources[0].az); c.fire(t + 20);
    expect(c.last?.result).toBe('guided');
    run(c, t, () => c.phase === 'listen');
    expect(c.step).toBe(3);
  });
  it('switches sides every step, and ends with a step as far away as any in the game, so the volume is right', () => {
    const c = new CheckRound(0, makeRng(1)), sides = [Math.sign(c.sources[0].az)];
    let t = run(c, 0, (x) => x > 600);
    c.aim(c.sources[0].az); c.fire(t);
    t = run(c, t, () => c.phase === 'guide'); sides.push(Math.sign(c.sources[0].az));
    t = run(c, t, (x) => x > t + 600); c.aim(c.sources[0].az); c.fire(t);
    run(c, t, () => c.phase === 'listen'); sides.push(Math.sign(c.sources[0].az));
    expect(sides[1]).toBe(-sides[0]); expect(sides[2]).toBe(sides[0]);
    expect(c.sources[0].dist).toBeGreaterThanOrEqual(Math.max(SURVIVE.startDist, LOCATE.dist[1], FILTER.dist[1]));
  });
  it('lets people who have played before go straight to the headset check', () => {
    const c = new CheckRound(0, makeRng(1), 0, true);
    expect([c.phase, c.step, c.sources.length]).toEqual(['fog', 3, 0]);
    const t = run(c, 0, () => c.phase === 'listen');
    c.aim(c.sources[0].az); c.fire(t + 600);
    expect(c.last?.result).toBe('pass');
  });
  it('passes when the player points at the footsteps', () => {
    const c = new CheckRound(0, makeRng(1));
    const t = meet(c);
    c.aim(c.sources[0].az + 8); c.fire(t);
    expect(c.last?.result).toBe('pass');
    run(c, t, () => c.done);
    expect(c.done).toBe(true);
  });
  it('spots a headset worn backwards: two answers on the mirror image', () => {
    const c = new CheckRound(0, makeRng(2));
    let t = meet(c);
    const first = c.sources[0].az;
    c.aim(-first); c.fire(t);
    expect(c.last?.result).toBe('retry');
    t = run(c, t, () => c.phase === 'listen'); t = run(c, t, (x) => x > t + 1000);
    expect(Math.sign(c.sources[0].az)).toBe(-Math.sign(first));
    c.aim(-c.sources[0].az); c.fire(t);
    expect(c.last?.result).toBe('flipped');
  });
  it('never gets stuck on the headset check: it moves on if nobody answers', () => {
    const c = new CheckRound(0, makeRng(3)), t = meet(c);
    expect(run(c, t, () => c.done) - t).toBeLessThan(CHECK.giveUpMs + CHECK.showMs + 200);
  });
});

describe('Easy on the ears', () => {
  const loudest = (d: Float32Array) => { let m = 0; const n = 4800; for (let i = 0; i + n < d.length; i += 480) { let s = 0; for (let k = i; k < i + n; k++) s += d[k] ** 2; m = Math.max(m, s / n); } return 10 * Math.log10(m); };
  const fade = (dist: number) => 20 * Math.log10(SOUND.refDist / (SOUND.refDist + SOUND.rolloff * (Math.max(dist, SOUND.refDist) - SOUND.refDist)));
  it('keeps a bell below a footstep at the same distance, and fades it in', () => {
    expect(loudest(bell(48_000, 5)) + 20 * Math.log10(bellLevel(3))).toBeLessThan(loudest(footstep(48_000, 11)) - 2);
    expect(bellLevel(1)).toBeLessThan(bellLevel(2)); expect(bellLevel(2)).toBeLessThan(bellLevel(3)); expect(bellLevel(50)).toBe(bellLevel(3));
  });
  it('keeps the farthest footstep within 10 dB of the nearest', () => expect(fade(SURVIVE.startDist) - fade(SURVIVE.tagDist)).toBeGreaterThan(-10));
  it('starts every bell trial with footsteps alone, and never rings two bells together', () => {
    for (let seed = 0; seed < 40; seed++) {
      const r = new ShotRound('filter', 0, makeRng(seed));
      let t = 0, begun = 0, last = { id: 0, at: -1e9 }, steps = 0;
      while (!r.done) {
        r.update(t += 1000 / 60);
        if (r.phase === 'listen' && begun !== r.phaseAt) { begun = r.phaseAt; steps = 0; last = { id: 0, at: -1e9 }; }
        for (const e of r.events.splice(0)) {
          if (e.type !== 'sound') continue;
          if (e.source.kind === 'walker') { steps++; continue; }
          expect(steps).toBeGreaterThanOrEqual(2);
          if (e.source.id !== last.id) expect(t - last.at).toBeGreaterThan(600);
          last = { id: e.source.id, at: t };
        }
      }
    }
  });
  it('plays the bell and the footsteps in turn on the round-two card, over and over', () => {
    const p = new Preview('filter', 0, makeRng(1)), heard: string[] = [];
    run(p, 0, (t) => { for (const e of p.events.splice(0)) if (e.type === 'sound') { expect(p.active(t)).toBe(e.source); if (heard.at(-1) !== e.source.kind) heard.push(e.source.kind); } return t > TIMING.previewMs * 3 - 50; });
    expect(heard).toEqual(['bell', 'walker', 'bell', 'walker', 'bell', 'walker']);
  });
});

describe('Find them and Ignore the bell', () => {
  it('scores the gap between the shot and the walker, and reports where both were', () => {
    const r = new ShotRound('locate', 0, makeRng(4));
    const t = run(r, 0, (x) => x > 1800);
    r.aim(r.target!.az - 7); r.fire(t);
    expect(r.last).toMatchObject({ timedOut: false, fooled: false });
    expect(r.last!.error).toBeCloseTo(-7);
    expect(r.points).toBe(shotPoints(-7, r.last!.ms));
  });
  it('gives nothing for a shot nowhere near, or for running out of time', () => {
    const r = new ShotRound('locate', 0, makeRng(5));
    const t = run(r, 0, () => r.phase === 'reveal');
    expect(r.last!.timedOut).toBe(true);
    expect(t).toBeLessThan(LOCATE.gapMs + LOCATE.limitMs + 50);
    expect(shotPoints(60, 500)).toBe(0);
  });
  it('knows when the bell fooled the player', () => {
    const r = new ShotRound('filter', 0, makeRng(6));
    const t = run(r, 0, (x) => x > 1500);
    r.aim(r.sources.find((s) => s.kind === 'bell')!.az); r.fire(t);
    expect(r.last!.fooled).toBe(true);
  });
  it('keeps every bell well away from the walker, so the answer is never ambiguous', () => {
    for (let seed = 0; seed < 200; seed++) {
      const r = new ShotRound('filter', 0, makeRng(seed));
      let t = 0;
      while (!r.done) {
        t = run(r, t, () => r.phase === 'listen');
        for (const b of r.sources.filter((s) => s.kind === 'bell')) expect(Math.abs(b.az - r.target!.az)).toBeGreaterThanOrEqual(FILTER.bellGapDeg - 8);
        r.aim(0); r.fire(t + 300); t = run(r, t + 300, () => r.phase !== 'reveal' || r.done);
      }
    }
  });
  it('plans fair directions: both sides every time, always inside the arc, always switching', () => {
    for (let seed = 0; seed < 300; seed++) {
      const a = planAngles(4, makeRng(seed));
      expect(a.filter((x) => x < 0)).toHaveLength(2);
      for (let i = 0; i < a.length; i++) { expect(Math.abs(a[i])).toBeLessThanOrEqual(ARC); if (i) expect(Math.sign(a[i])).not.toBe(Math.sign(a[i - 1])); }
    }
  });
});

describe('They’re coming', () => {
  it('stops the closest walker when two are in the crosshair', () => {
    const r = new SurviveRound(0, makeRng(8));
    const t = run(r, 0, () => r.sources.length >= 2);
    const [a, b] = r.sources; b.az0 = a.az0; b.drift = a.drift = 0; a.az = b.az = a.az0;
    const near = a.dist < b.dist ? a : b;
    r.aim(near.az); r.fire(t);
    expect(r.hits).toBe(1);
    expect(r.sources).not.toContain(near);
  });
  it('costs points when someone reaches the player, and always ends on time', () => {
    const r = new SurviveRound(0, makeRng(9));
    const t = run(r, 0, () => r.done);
    expect(r.tags).toBeGreaterThan(2);
    expect(r.points).toBeLessThan(0);
    expect(t).toBeLessThan(SURVIVE.ms + 50);
    expect(r.sources).toHaveLength(0);
  });
  it('sends the first walker alone, and never more than two together', () => {
    for (let seed = 0; seed < 50; seed++) {
      const r = new SurviveRound(0, makeRng(seed));
      let t = run(r, 0, () => r.tags === 1 || r.sources.length > 1);
      expect(r.tags).toBe(1);
      run(r, t, () => { expect(r.sources.length).toBeLessThanOrEqual(2); return r.done; });
    }
  });
  it('speeds up for a player who keeps stopping walkers, and eases off when one gets through', () => {
    const r = new SurviveRound(0, makeRng(11));
    let t = 0;
    const next = () => { t = run(r, t, () => r.sources.length > 0); return r.sources[0]; };
    const stop = () => { const s = next(); r.aim(s.az); t += SURVIVE.cooldownMs; r.fire(t); return s; };
    const first = stop();
    for (let i = 0; i < 4; i++) stop();
    const fifth = next(), pace = r.pace;
    expect(r.hits).toBe(5);
    expect(fifth.speed).toBeGreaterThan(first.speed);
    expect(fifth.hitDeg!).toBeLessThan(first.hitDeg!);
    run(r, t, () => r.tags === 1);
    expect(r.pace).toBeLessThan(pace);
  });
  it('never sends two walkers who sound alike at the same time, and lets a good player meet every kind', () => {
    let pairs = 0;
    for (let seed = 0; seed < 60; seed++) {
      const r = new SurviveRound(0, makeRng(seed)), met = new Set<string>(), rng = makeRng(seed + 900);
      let t = 0, wait = 0;
      while (!r.done) {
        r.update(t += 1000 / 60); r.events.length = 0;
        for (const s of r.sources) met.add(s.gait);
        if (r.sources.length > 1) { pairs++; expect(new Set(r.sources.map((s) => s.gait)).size).toBe(r.sources.length); }
        // stop either of the two, so walkers leave in every possible order
        if (r.sources.length && t > wait) { const s = r.sources[Math.floor(rng() * r.sources.length)]; r.aim(s.az); r.fire(t); wait = t + 900 + rng() * 2500; }
      }
      expect(met.size).toBe(GAITS.length);
    }
    expect(pairs).toBeGreaterThan(1000);
  });
  it('plays a new way of walking first on its card, then the others', () => {
    const p = new Preview('survive', 0, makeRng(1)), heard: string[] = [];
    run(p, 0, (t) => { for (const e of p.events.splice(0)) if (e.type === 'sound' && heard.at(-1) !== e.source.gait) heard.push(e.source.gait); return t > TIMING.previewMs * 3 - 50; });
    expect(heard).toEqual(['light', 'heavy', 'boots']);
  });
  it('keeps the same boots in the practice and the first two rounds', () => {
    for (const kind of ['locate', 'filter'] as const) { const r = new ShotRound(kind, 0, makeRng(2)); run(r, 0, () => { for (const s of r.sources) expect(s.gait).toBe('boots'); return r.done; }); }
    expect(new CheckRound(0, makeRng(2)).sources[0].gait).toBe('boots');
  });
  it('makes steps come faster as a walker gets closer, so fast really does mean close', () => {
    expect(stepEvery(SURVIVE.tagDist)).toBeLessThan(stepEvery(6)); expect(stepEvery(6)).toBeLessThan(stepEvery(SURVIVE.startDist));
    const r = new SurviveRound(0, makeRng(3)), at: number[] = [];
    run(r, 0, (t) => { for (const e of r.events.splice(0)) if (e.type === 'sound') at.push(t); return r.tags === 1; });
    expect(at.at(-1)! - at.at(-2)!).toBeLessThan((at[1] - at[0]) * 0.75);
  });
  it('has a short recharge, so clicking wildly does not work', () => {
    const r = new SurviveRound(0, makeRng(10));
    const t = run(r, 0, () => r.sources.length > 0);
    r.aim(r.sources[0].az > 0 ? -90 : 90);
    for (let i = 0; i < 20; i++) r.fire(t + i * 20);
    expect(r.fired).toBe(1);
  });
});

describe('Hearing stats', () => {
  const s = (az: number, error: number, extra: Partial<Shot> = {}): Shot => ({ round: 'locate', az, aim: az + error, error, ms: 2000, points: 0, timedOut: false, fooled: false, ...extra });
  it('separates left from right, finds the bias, and ignores shots never taken', () => {
    const h = hearingStats([s(-40, -10), s(-20, -6), s(30, -2), s(60, 80, { timedOut: true })]);
    expect(h.avgError).toBeCloseTo(6); expect(h.bias).toBeCloseTo(-6);
    expect(h.leftError).toBeCloseTo(8); expect(h.rightError).toBeCloseTo(2);
    expect(h.timeouts).toBe(1); expect(h.bestError).toBe(2);
  });
  it('calls directions like a teammate', () => { expect([-90, -60, -30, 0, 31, 60, 90].map(clockCall)).toEqual(['9 o\'clock', '10 o\'clock', '11 o\'clock', '12 o\'clock', '1 o\'clock', '2 o\'clock', '3 o\'clock']); });
  it('always finds a direction, even in a crowd', () => { expect(Math.abs(farFrom([-60, -30, 0, 30, 60], 40, makeRng(1)))).toBeLessThanOrEqual(ARC); });
});
