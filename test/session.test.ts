import { TIERS, TIMING } from '../src/config';
import { coachTip } from '../src/core/coach';
import { ShotRound } from '../src/core/rounds';
import { tierFor } from '../src/core/scoring';
import { Session, type RunResult } from '../src/core/session';
import { LISTENERS, memorySaver, playRun } from './helpers';

const make = (seed = 1) => { const saver = memorySaver(); return { saver, s: new Session({ save: saver.save, seed: () => seed }, 0) }; };

describe('One booth visit', () => {
  it('goes from the start screen through the practice and three rounds to a saved score, in under three minutes', () => {
    const { s, saver } = make();
    const { t, result } = playRun(s, LISTENERS.firstTimer, 4, 0);
    expect(result).not.toBeNull();
    expect(t).toBeLessThan(165_000);
    expect(result!.hearing.shots).toHaveLength(8);
    for (const c of 'Amol!') s.typeName(c, t);
    s.submit(t);
    expect(saver.saved[0].name).toBe('AMOL');
    s.update(t + TIMING.savedMs + 1);
    expect(s.phase).toBe('attract');
    expect(s.result).toBeNull();
  });
  it('keeps names short, lets people fix a typo, and saves a guest if nothing was typed', () => {
    const { s, saver } = make();
    let { t } = playRun(s, LISTENERS.secondTry, 5, 0);
    for (const c of 'Christopher9') s.typeName(c, t);
    expect(s.name).toBe('CHRISTOPHE');
    s.backspace(t); expect(s.name).toBe('CHRISTOPH');
    s.submit(t); s.update(t += TIMING.savedMs + 1);
    expect(s.name).toBe('');
    t = playRun(s, LISTENERS.secondTry, 6, t).t; s.submit(t);
    expect(saver.saved.map((x) => x.name)).toEqual(['CHRISTOPH', 'GUEST']);
  });
  it('keeps every round card up until the player clicks, and ignores a click left over from the last round', () => {
    const { s } = make();
    let t = 0;
    s.start(t, 'duo');
    s.fire(t += 200); expect(s.phase).toBe('intro');
    for (let i = 0; i < 60 * 40; i++) { s.update(t += 1000 / 60); s.look(0, t); }
    expect(s.phase).toBe('intro');
    s.fire(t); expect([s.phase, s.kind]).toEqual(['play', 'locate']);
  });
  it('plays the bell next to the footsteps before round two, and an approaching walker before round three', () => {
    const { s } = make();
    const heard: Record<string, string[]> = {};
    let t = 0, near = 99;
    s.start(t);
    for (let i = 0; i < 60 * 200 && s.phase !== 'results'; i++) {
      s.update(t += 1000 / 60); s.look(s.check?.sources[0]?.az ?? 0, t);
      if (s.phase === 'check' ? t - s.check!.phaseAt > 1000 : s.phase === 'intro' && t - s.phaseAt > 4200) s.fire(t);
      if (s.phase === 'intro') { for (const e of s.events) if (e.type === 'round' && e.event.type === 'sound') { (heard[s.kind] ??= []).push(e.event.source.kind); if (s.kind === 'survive') near = Math.min(near, e.event.source.dist); } }
      s.events.length = 0;
    }
    expect(heard.locate).toBeUndefined();
    expect(new Set(heard.filter)).toEqual(new Set(['bell', 'walker']));
    expect(heard.survive.length).toBeGreaterThan(5);
    expect(near).toBeLessThan(4);
  });
  it('skips the headset check with a caller, and ranks that run as its own mode', () => {
    const { s } = make();
    s.start(0, 'duo');
    expect(s.phase).toBe('intro');
    s.reset(1);
    expect(playRun(s, LISTENERS.secondTry, 3, 10, 'duo').result!.mode).toBe('duo');
  });
  it('resets for the next fan when a player walks away mid-run', () => {
    const { s } = make();
    s.start(0); s.update(TIMING.roundIdleMs + 1);
    expect(s.phase).toBe('check'); // still reading
    s.update(TIMING.readIdleMs + 1);
    expect(s.phase).toBe('attract');
    expect(s.check).toBeNull();
  });
  it('still knows what a shot was aimed at when the picture stutters and the round has already ended', () => {
    const { s } = make();
    s.start(0, 'duo'); s.fire(1000);
    let t = 1000, seen = 0;
    for (let i = 0; i < 60 * 120 && s.kind === 'locate'; i++) {
      s.update(t += 1000 / 60); s.look(0, t);
      const r = s.round;
      if (!(r instanceof ShotRound) || r.phase !== 'listen' || t - r.phaseAt < 600) { s.events.length = 0; continue; }
      s.fire(t);
      s.update(t += 5000); // one very long frame: the answer is already off the screen
      for (const e of s.events.splice(0)) if (e.type === 'round' && e.event.type === 'shot') { seen++; expect(e.event.sources[0].az).toBe(e.event.shot.az); }
    }
    expect(seen).toBe(4);
    expect(s.round).toBeNull();
  });
  it('un-swaps the headset for the next player', () => {
    const { s } = make();
    s.start(0); s.flipped = true; s.reset(10);
    expect(s.flipped).toBe(false);
  });
  it('leaves the result card without saving if nobody enters a name', () => {
    const { s, saver } = make();
    const { t } = playRun(s, LISTENERS.secondTry, 7, 0);
    s.update(t + TIMING.resultsIdleMs + 1);
    expect(s.phase).toBe('attract');
    expect(saver.saved).toHaveLength(0);
  });
});

describe('Scoring is about hearing, not luck', () => {
  const median = (who: keyof typeof LISTENERS) => {
    const xs = Array.from({ length: 60 }, (_, i) => playRun(make(100 + i * 7).s, LISTENERS[who], 500 + i, 0).result!.total).sort((a, b) => a - b);
    return xs[30];
  };
  it('puts better listeners higher, one rank name each', () => {
    const names = (['firstTimer', 'secondTry', 'gamer', 'pro'] as const).map((k) => tierFor(median(k)).name);
    expect(names).toEqual(TIERS.slice(1).map((t) => t.name));
  });
});

describe('Coaching', () => {
  const base: RunResult = {
    mode: 'solo', total: 5000, tier: 'x', points: { locate: 0, filter: 0, survive: 0 }, survive: { hits: 8, tags: 0, fired: 9 },
    hearing: { avgError: 6, bestError: 1, bias: 0, leftError: 6, rightError: 6, avgMs: 2000, fooled: 0, timeouts: 0, shots: [] },
  };
  const tip = (h: Partial<RunResult['hearing']>, sv = {}) => coachTip({ ...base, hearing: { ...base.hearing, ...h }, survive: { ...base.survive, ...sv } }).title;
  it('names the weaker side, a steady lean, being fooled, and letting walkers through', () => {
    expect(tip({ leftError: 20, rightError: 6 })).toContain('left');
    expect(tip({ bias: 7 })).toContain('right');
    expect(tip({ fooled: 2 })).toContain('bell');
    expect(tip({}, { tags: 4 })).toContain('Loudest');
    expect(tip({})).toBe('Serious ears');
  });
});

describe('All day at the booth', () => {
  it('plays 1,000 people in a row with a clean start for every one', () => {
    const saver = memorySaver();
    let seed = 1, t = 0;
    const s = new Session({ save: saver.save, seed: () => seed++ }, 0), who = Object.values(LISTENERS);
    for (let i = 0; i < 1000; i++) {
      const r = playRun(s, who[i % who.length], i, t); t = r.t;
      expect(r.result).not.toBeNull();
      s.submit(t); t += TIMING.savedMs + 10; s.update(t);
      expect([s.phase, s.round, s.check, s.score, s.shots.length, s.sources.length]).toEqual(['attract', null, null, 0, 0, 0]);
      s.events.length = 0;
    }
    expect(saver.saved).toHaveLength(1000);
  }, 60_000);
});
