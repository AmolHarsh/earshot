import { ARC, CHECK, DUO_EXTRA_MS, FILTER, GAITS, LOCATE, SCORE, SURVIVE, TIMING, type Gait } from '../config';
import { clamp, lerp, mean, pick, range, type Rng } from './math';
import { shotPoints, survivePoints } from './scoring';

export type RoundKind = 'locate' | 'filter' | 'survive';
export type SourceKind = 'walker' | 'bell';

/** Something that makes a sound in the fog. */
export interface Source {
  id: number;
  kind: SourceKind;
  az: number;
  /** Where it started, so sideways movement is exact at any frame rate. */
  az0: number;
  dist: number;
  /** Sideways speed in degrees per second. */
  drift: number;
  /** Walking speed towards the player, metres per second. */
  speed: number;
  bornAt: number;
  nextSoundAt: number;
  everyMs: number;
  sounds: number;
  /** How it walks. Boots everywhere, except in the last round. */
  gait: Gait;
  /** Last round only: how close a shot has to be to stop this walker. */
  hitDeg?: number;
}

/** One finished shot, kept for the hearing map. `az` is where the walker really was. */
export interface Shot { round: RoundKind; aim: number; az: number; error: number; ms: number; points: number; timedOut: boolean; fooled: boolean }

/** Events carry everything the picture and sound need: after a stutter the round they came from may already be over. */
export type RoundEvent =
  | { type: 'sound'; source: Source }
  | { type: 'shot'; shot: Shot; sources: readonly Source[] }
  | { type: 'hit'; source: Source; aim: number; points: number; left: number }
  | { type: 'miss'; aim: number }
  | { type: 'tagged'; source: Source; points: number }
  | { type: 'met'; source: Source }
  | { type: 'check'; result: 'guided' | 'pass' | 'retry' | 'flipped' | 'skipped'; az: number; aim: number; sources: readonly Source[] };

/** Where the bell and the walker stand on the round-two card: how far to each side, and how far away. */
export const PREVIEW_AZ = 13, PREVIEW_DIST = 6.2;

let ids = 0;
function makeSource(kind: SourceKind, az: number, dist: number, now: number, rng: Rng, extra: Partial<Source> = {}): Source {
  return {
    id: ++ids, kind, az, az0: az, dist, drift: 0, speed: 0, bornAt: now, sounds: 0, gait: 'boots',
    nextSoundAt: now,
    everyMs: kind === 'bell' ? FILTER.bellEveryMs : range(rng, 400, 470),
    ...extra,
  };
}
function tick(s: Source, now: number, events: RoundEvent[]) {
  while (now >= s.nextSoundAt) { s.sounds++; events.push({ type: 'sound', source: s }); s.nextSoundAt += s.everyMs; if (s.nextSoundAt < now - 1000) s.nextSoundAt = now; }
}

/** Time between steps for a walker coming at you: quicker the closer it is. */
export function stepEvery(dist: number) { return lerp(SURVIVE.stepMs[1], SURVIVE.stepMs[0], clamp((dist - SURVIVE.tagDist) / (SURVIVE.startDist - SURVIVE.tagDist), 0, 1)); }

function driftTo(s: Source, now: number) { if (s.drift) s.az = clamp(s.az0 + (s.drift * (now - s.bornAt)) / 1000, -ARC, ARC); }

/** Shared by all rounds: what is out there, where the player is looking, and what just happened. */
abstract class Base {
  sources: Source[] = [];
  events: RoundEvent[] = [];
  aimDeg = 0;
  done = false;
  points = 0;
  aim(deg: number) { this.aimDeg = deg; }
  abstract update(now: number): void;
  abstract fire(now: number): void;
}

/**
 * The practice, in three steps. You see a walker and hear it change as you turn to face it. Then the fog closes and a meter for each
 * ear helps you find the next one. Then you do it by ear alone. The first two wait for the click, however long it takes.
 * The last answer is also the headset check: point at the mirror image twice and the headset is on backwards.
 */
export class CheckRound extends Base {
  readonly kind = 'check' as const;
  tries = 0;
  phase: 'meet' | 'fog' | 'guide' | 'listen' | 'show' = 'meet';
  phaseAt: number;
  /** Clicks made in the first two steps before the walker was in the middle, and when the last of them was. */
  early = 0;
  earlyAt = -Infinity;
  last: Extract<RoundEvent, { type: 'check' }> | null = null;
  private mirrored = 0;
  private next: 'guide' | 'listen' = 'guide';
  private readonly side: number;

  /** `practised` players go straight to the last step, which everyone needs because it checks the headset. */
  constructor(now: number, private rng: Rng, aim = 0, practised = false) {
    super();
    this.phaseAt = now;
    this.aimDeg = aim;
    // always within view, on whichever side has room
    this.side = Math.abs(aim) > 30 ? -Math.sign(aim) : rng() < 0.5 ? -1 : 1;
    if (practised) { this.phase = 'fog'; this.next = 'listen'; return; }
    this.sources = [makeSource('walker', aim + this.side * CHECK.meetAz, CHECK.meetDist, now, rng, { nextSoundAt: now + 250 })];
  }

  /** Which of the three steps the player is on, for the picture. */
  get step() { return this.phase === 'meet' ? 1 : this.phase === 'guide' || this.next === 'guide' ? 2 : 3; }

  private place(now: number, phase: 'guide' | 'listen', side: number) {
    const guided = phase === 'guide';
    this.phase = phase; this.phaseAt = now; this.early = 0; this.earlyAt = -Infinity;
    this.sources = [makeSource('walker', side * (guided ? CHECK.guideAz : CHECK.az), guided ? CHECK.guideDist : CHECK.dist, now, this.rng, { nextSoundAt: now + 350 })];
  }
  private open(now: number) { this.place(now, this.next, this.next === 'guide' ? -this.side : this.side); }
  private finish(result: Extract<RoundEvent, { type: 'check' }>['result'], now: number) {
    this.last = { type: 'check', result, az: this.sources[0].az, aim: this.aimDeg, sources: this.sources };
    this.events.push(this.last);
    this.phase = 'show'; this.phaseAt = now;
  }
  update(now: number) {
    if (this.phase === 'fog') { if (now - this.phaseAt > CHECK.fogMs) this.open(now); return; }
    if (this.phase === 'show') {
      if (now - this.phaseAt <= CHECK.showMs) return;
      if (this.last?.result === 'guided') { this.next = 'listen'; this.open(now); }
      else if (this.last?.result === 'retry') this.place(now, 'listen', -Math.sign(this.sources[0].az));
      else this.done = true;
      return;
    }
    for (const s of this.sources) tick(s, now, this.events);
    if (this.phase === 'listen' && now - this.phaseAt > CHECK.giveUpMs) this.finish('skipped', now);
  }
  fire(now: number) {
    const age = now - this.phaseAt;
    // people who have played before can click straight through
    if (this.phase === 'fog') { if (age > 700) this.open(now); return; }
    if (this.phase === 'show' || age < 400) return;
    const az = this.sources[0].az;
    if (this.phase !== 'listen') {
      if (Math.abs(this.aimDeg - az) > CHECK.meetDeg) { this.early++; this.earlyAt = now; return; }
      if (this.phase === 'guide') return this.finish('guided', now);
      this.events.push({ type: 'met', source: this.sources[0] });
      this.phase = 'fog'; this.phaseAt = now;
      return;
    }
    this.tries++;
    if (Math.abs(this.aimDeg - az) <= CHECK.passDeg) return this.finish('pass', now);
    if (Math.abs(this.aimDeg + az) <= CHECK.passDeg) this.mirrored++;
    if (this.mirrored >= 2) return this.finish('flipped', now);
    this.finish(this.tries >= CHECK.maxTries ? 'skipped' : 'retry', now);
  }
}

/**
 * While a round card is up, show and play what is coming, over and over until the player clicks: the bell to ignore next to
 * the footsteps to click, or walkers getting louder and faster as they near, each with its own way of walking.
 */
export class Preview extends Base {
  private loop = -1;

  constructor(readonly kind: RoundKind, private startedAt: number, rng: Rng) {
    super();
    this.sources = kind === 'filter' ? [makeSource('bell', -PREVIEW_AZ, PREVIEW_DIST, startedAt, rng, { everyMs: 1000 }), makeSource('walker', PREVIEW_AZ, PREVIEW_DIST, startedAt, rng)]
      : [makeSource('walker', 0, kind === 'survive' ? 13 : 5, startedAt, rng)];
  }
  /** The one making noise now. The bell and the footsteps take turns. */
  active(now: number): Source { return this.sources.length > 1 && (now - this.startedAt) % TIMING.previewMs >= TIMING.previewMs / 2 ? this.sources[1] : this.sources[0]; }

  update(now: number) {
    const t = Math.max(0, now - this.startedAt), loop = Math.floor(t / TIMING.previewMs), at = t % TIMING.previewMs, start = now - at;
    if (loop !== this.loop) {
      this.loop = loop;
      this.sources.forEach((s, i) => { s.nextSoundAt = start + 300 + i * (TIMING.previewMs / 2); });
      if (this.kind === 'survive') this.sources[0].gait = GAITS[(loop + 1) % GAITS.length]; // the boots are known by now, so a new one goes first
    }
    const s = this.active(now);
    if (this.kind === 'survive') { s.dist = lerp(13, 2.6, clamp(at / (TIMING.previewMs - 700), 0, 1)); s.everyMs = stepEvery(s.dist); }
    if (at < TIMING.previewMs - 300) tick(s, now, this.events); // a short breath before it starts again
  }
  fire() { /* the click starts the round, and the session handles that */ }
}

/** Locate and Filter: a set of single shots. Hear the walker, look at it, click, and see how close you were. */
export class ShotRound extends Base {
  shots: Shot[] = [];
  trial = 0;
  phase: 'gap' | 'listen' | 'reveal' = 'gap';
  phaseAt: number;
  last: Shot | null = null;
  private readonly order: number[];
  private cfg: typeof LOCATE | typeof FILTER;

  constructor(readonly kind: 'locate' | 'filter', now: number, private rng: Rng, private extraMs = 0) {
    super();
    this.cfg = kind === 'locate' ? LOCATE : FILTER;
    this.phaseAt = now;
    this.order = planAngles(this.cfg.trials, rng);
  }

  get trials() { return this.cfg.trials; }
  get limitMs() { return this.cfg.limitMs + this.extraMs; }
  get target(): Source | null { return this.sources.find((s) => s.kind === 'walker') ?? null; }
  timeLeft(now: number) { return this.phase === 'listen' ? clamp(1 - (now - this.phaseAt) / this.limitMs, 0, 1) : 0; }

  private begin(now: number) {
    this.phase = 'listen'; this.phaseAt = now;
    const az = this.order[this.trial];
    const drift = this.kind === 'filter' ? FILTER.drift[this.trial] * (az > 0 ? -1 : 1) : 0;
    this.sources = [makeSource('walker', az, range(this.rng, this.cfg.dist[0], this.cfg.dist[1]), now, this.rng, { drift })];
    if (this.kind === 'filter') {
      const used = [az], bells = FILTER.bells[this.trial];
      for (let i = 0; i < bells; i++) {
        const b = farFrom(used, FILTER.bellGapDeg, this.rng);
        used.push(b);
        this.sources.push(makeSource('bell', b, range(this.rng, 4, 6), now, this.rng, { nextSoundAt: now + FILTER.bellAfterMs + (i * FILTER.bellEveryMs) / bells }));
      }
    }
  }

  update(now: number) {
    const age = now - this.phaseAt;
    if (this.phase === 'gap') { if (age >= this.cfg.gapMs) this.begin(now); return; }
    if (this.phase === 'listen') {
      for (const s of this.sources) { driftTo(s, now); tick(s, now, this.events); }
      if (age >= this.limitMs) this.resolve(now, true);
      return;
    }
    if (age >= this.cfg.revealMs) {
      this.trial++;
      this.sources = [];
      this.last = null;
      if (this.trial >= this.cfg.trials) this.done = true;
      else { this.phase = 'gap'; this.phaseAt = now; }
    }
  }

  fire(now: number) {
    // The first footstep has to land before a click counts, so a stray double-click cannot waste a shot.
    if (this.phase !== 'listen' || now - this.phaseAt < 250) return;
    this.resolve(now, false);
  }

  private resolve(now: number, timedOut: boolean) {
    const t = this.target!;
    const error = this.aimDeg - t.az;
    const ms = now - this.phaseAt;
    const bell = this.sources.filter((s) => s.kind === 'bell').some((b) => Math.abs(this.aimDeg - b.az) < Math.min(12, Math.abs(error)));
    const points = timedOut ? 0 : shotPoints(error, ms);
    const shot: Shot = { round: this.kind, aim: this.aimDeg, az: t.az, error, ms, points, timedOut, fooled: bell && !timedOut };
    this.shots.push(shot);
    this.last = shot;
    this.points += points;
    this.phase = 'reveal'; this.phaseAt = now;
    this.events.push({ type: 'shot', shot, sources: this.sources });
  }
}

/** Survive: walkers close in from every side, at a pace set by how the player is doing. Nearest first: the loudest steps are the ones about to reach you. */
export class SurviveRound extends Base {
  readonly kind = 'survive' as const;
  hits = 0;
  tags = 0;
  fired = 0;
  errors: number[] = [];
  spawned = 0;
  private nextSpawnAt: number;
  private gaitAt = 0;
  private lastFireAt = -Infinity;

  constructor(readonly startedAt: number, private rng: Rng, private extraMs = 0) { super(); this.nextSpawnAt = startedAt + 300; }

  timeLeftMs(now: number) { return Math.max(0, SURVIVE.ms - (now - this.startedAt)); }
  ready(now: number) { return now - this.lastFireAt >= SURVIVE.cooldownMs; }

  /** 0 is calm, 1 is full pace. Stopping walkers raises it, and one getting through lowers it. */
  get pace() { return clamp((this.hits - this.tags * SURVIVE.easeOff) / (SURVIVE.walkers - 1), 0, 1); }
  private get atOnce() { return this.hits + this.tags === 0 ? 1 : SURVIVE.maxAtOnce; }

  /** The next way of walking in turn, skipping any that is out there now: two together never sound alike. */
  private nextGait(): Gait {
    let g = GAITS[this.gaitAt++ % GAITS.length];
    while (this.sources.some((s) => s.gait === g)) g = GAITS[this.gaitAt++ % GAITS.length];
    return g;
  }

  private spawn(now: number) {
    const k = this.pace;
    const walkMs = lerp(SURVIVE.walkMs[0], SURVIVE.walkMs[1], k) + this.extraMs;
    const az = farFrom([this.aimDeg, ...this.sources.map((s) => s.az)], 30, this.rng);
    this.sources.push(makeSource('walker', az, SURVIVE.startDist, now, this.rng, {
      gait: this.nextGait(),
      speed: (SURVIVE.startDist - SURVIVE.tagDist) / (walkMs / 1000),
      drift: range(this.rng, -3, 3),
      hitDeg: lerp(SURVIVE.hitDeg[0], SURVIVE.hitDeg[1], k),
    }));
    this.spawned++;
    this.nextSpawnAt = now + lerp(SURVIVE.gapMs[0], SURVIVE.gapMs[1], k);
  }

  update(now: number) {
    if (this.done) return;
    const dtSpawn = now >= this.nextSpawnAt && this.sources.length < this.atOnce && this.spawned < SURVIVE.walkers;
    if (dtSpawn) this.spawn(now);
    for (let i = this.sources.length - 1; i >= 0; i--) {
      const s = this.sources[i];
      const t = (now - s.bornAt) / 1000;
      s.dist = SURVIVE.startDist - s.speed * t;
      s.everyMs = stepEvery(s.dist);
      driftTo(s, now);
      tick(s, now, this.events);
      if (s.dist <= SURVIVE.tagDist) {
        this.sources.splice(i, 1);
        this.tags++;
        this.points -= SCORE.tagPenalty;
        this.events.push({ type: 'tagged', source: s, points: -SCORE.tagPenalty });
      }
    }
    const cleared = this.spawned >= SURVIVE.walkers && this.sources.length === 0;
    if (cleared || this.timeLeftMs(now) === 0) { this.sources = []; this.done = true; }
  }

  fire(now: number) {
    if (this.done || !this.ready(now)) return;
    this.lastFireAt = now;
    this.fired++;
    let best: Source | null = null;
    for (const s of this.sources) if (Math.abs(s.az - this.aimDeg) <= s.hitDeg! && (!best || s.dist < best.dist)) best = s;
    if (!best) { this.events.push({ type: 'miss', aim: this.aimDeg }); return; }
    const error = this.aimDeg - best.az;
    const points = survivePoints(error, (best.dist - SURVIVE.tagDist) / (SURVIVE.startDist - SURVIVE.tagDist));
    this.sources.splice(this.sources.indexOf(best), 1);
    this.hits++;
    this.errors.push(error);
    this.points += points;
    this.events.push({ type: 'hit', source: best, aim: this.aimDeg, points, left: this.sources.length });
    // Clearing the area brings the next one sooner, so good players are never left waiting.
    if (this.sources.length === 0) this.nextSpawnAt = Math.min(this.nextSpawnAt, now + 500);
  }
}

export type Round = ShotRound | SurviveRound;

/** Spread a round's walkers over far left, far right and near the middle, always switching sides, so luck does not decide the leaderboard. */
export function planAngles(n: number, rng: Rng): number[] {
  const farLeft = [-ARC, -40], left = [-34, -10], right = [10, 34], farRight = [40, ARC];
  const plan = pick(rng, [[farLeft, right, left, farRight], [farRight, left, right, farLeft], [farLeft, farRight, left, right], [farRight, farLeft, right, left]]);
  return Array.from({ length: n }, (_, i) => Math.round(range(rng, plan[i % 4][0], plan[i % 4][1])));
}

/** A random direction at least `gap` degrees from every one in `taken` (or the best one found, if the arc is crowded). */
export function farFrom(taken: readonly number[], gap: number, rng: Rng): number {
  let best = 0, bestGap = -1;
  for (let i = 0; i < 24; i++) {
    const a = range(rng, -ARC, ARC);
    const g = Math.min(180, ...taken.map((t) => Math.abs(t - a)));
    if (g >= gap) return a;
    if (g > bestGap) { best = a; bestGap = g; }
  }
  return best;
}

/** What a run says about someone's ears. */
export interface HearingStats {
  /** Average miss in degrees over the eight single shots: the headline number. */
  avgError: number;
  bestError: number;
  /** Signed average: minus means the player points left of the sound. */
  bias: number;
  leftError: number | null;
  rightError: number | null;
  avgMs: number;
  fooled: number;
  timeouts: number;
  shots: Shot[];
}
export function hearingStats(shots: readonly Shot[]): HearingStats {
  const taken = shots.filter((s) => !s.timedOut);
  const use = taken.length ? taken : shots;
  const abs = use.map((s) => Math.abs(s.error));
  const side = (f: (s: Shot) => boolean) => { const xs = use.filter(f); return xs.length ? mean(xs.map((s) => Math.abs(s.error))) : null; };
  return {
    avgError: mean(abs), bestError: abs.length ? Math.min(...abs) : 0, bias: mean(use.map((s) => s.error)),
    leftError: side((s) => s.az < 0), rightError: side((s) => s.az > 0),
    avgMs: mean(use.map((s) => s.ms)), fooled: shots.filter((s) => s.fooled).length, timeouts: shots.length - taken.length, shots: [...shots],
  };
}
export const duoExtra = (duo: boolean) => (duo ? DUO_EXTRA_MS : 0);
