import { TIMING } from '../config';
import { makeRng } from './math';
import { cleanName, MAX_NAME, NAME_CHARS } from './names';
import { CheckRound, duoExtra, hearingStats, Preview, ShotRound, SurviveRound, type HearingStats, type Round, type RoundEvent, type RoundKind, type Shot } from './rounds';
import { tierFor } from './scoring';

export type Phase = 'attract' | 'check' | 'intro' | 'play' | 'results' | 'saved';
export type Mode = 'solo' | 'duo';
export const ROUND_ORDER: RoundKind[] = ['locate', 'filter', 'survive'];

export interface RunResult {
  mode: Mode;
  total: number;
  tier: string;
  points: Record<RoundKind, number>;
  hearing: HearingStats;
  survive: { hits: number; tags: number; fired: number };
}
export interface SaveOutcome { rankToday: number; playersToday: number; beatShare: number; isTopToday: boolean }

export type SessionEvent =
  | { type: 'phase'; phase: Phase }
  | { type: 'roundStart'; kind: RoundKind }
  | { type: 'roundEnd'; kind: RoundKind; points: number }
  | { type: 'round'; event: RoundEvent }
  | { type: 'abandoned' }
  | { type: 'saved'; name: string; outcome: SaveOutcome };

export interface SessionDeps {
  /** Persist a finished run. Kept outside the session so the rules stay testable and storage-free. */
  save(result: RunResult, name: string): SaveOutcome;
  /** Seed per run; tests pass fixed seeds, the booth uses the clock. */
  seed?(): number;
}

/**
 * One booth visit: start screen, practice, three rounds, result card, and back.
 * Every run builds fresh round objects, so nothing carries over from one player to the next.
 */
export class Session {
  phase: Phase = 'attract';
  phaseAt: number;
  mode: Mode = 'solo';
  /** The headset is on backwards, so the sound engine swaps left and right for this player only. */
  flipped = false;
  aimDeg = 0;
  roundIndex = 0;
  check: CheckRound | null = null;
  /** What the next round sounds like, shown while its title is up. */
  preview: Preview | null = null;
  round: Round | null = null;
  points: Record<RoundKind, number> = { locate: 0, filter: 0, survive: 0 };
  shots: Shot[] = [];
  survive = { hits: 0, tags: 0, fired: 0 };
  result: RunResult | null = null;
  saveOutcome: SaveOutcome | null = null;
  savedName = '';
  name = '';
  lastInputAt: number;
  runsStarted = 0;
  runsFinished = 0;
  events: SessionEvent[] = [];
  private seeds = 0;

  constructor(private deps: SessionDeps, now: number) { this.phaseAt = now; this.lastInputAt = now; }

  get kind(): RoundKind { return ROUND_ORDER[this.roundIndex]; }
  get score(): number {
    return this.points.locate + this.points.filter + this.points.survive + (this.phase === 'play' && this.round ? this.round.points : 0);
  }
  /** Whatever is making noise right now, for the sound engine and the crowd screen. */
  get sources() { return (this.phase === 'check' ? this.check : this.phase === 'intro' ? this.preview : this.phase === 'play' ? this.round : null)?.sources ?? []; }

  private setPhase(phase: Phase, now: number) { this.phase = phase; this.phaseAt = now; this.events.push({ type: 'phase', phase }); }

  /** Back to a clean start screen: after a save, when a player walks away, or when staff press reset. */
  reset(now: number) {
    this.check = null; this.preview = null; this.round = null; this.roundIndex = 0; this.aimDeg = 0;
    this.points = { locate: 0, filter: 0, survive: 0 };
    this.shots = []; this.survive = { hits: 0, tags: 0, fired: 0 };
    this.result = null; this.saveOutcome = null; this.savedName = ''; this.name = '';
    this.flipped = false; this.mode = 'solo';
    this.lastInputAt = now;
    this.setPhase('attract', now);
  }

  /** `aim` is where the player is already pointing, so the first walker can stand next to it. `practised` skips to the headset check. */
  start(now: number, mode: Mode = 'solo', aim = 0, practised = false) {
    if (this.phase !== 'attract') return;
    this.reset(now);
    this.mode = mode;
    this.aimDeg = aim;
    this.runsStarted++;
    // With a caller the player may have no headset on, so there is nothing to check.
    if (mode === 'duo') return this.beginIntro(now);
    this.check = new CheckRound(now, this.rng(), aim, practised);
    this.setPhase('check', now);
  }

  private rng() { return makeRng(this.deps.seed ? this.deps.seed() + this.seeds++ : (Date.now() ^ (++this.seeds * 0x9e3779b1)) >>> 0); }

  private beginIntro(now: number) {
    // solo players have just met a walker in the practice, so round one needs no preview
    this.preview = this.kind === 'locate' && this.mode === 'solo' ? null : new Preview(this.kind, now, this.rng());
    this.setPhase('intro', now);
  }

  private beginRound(now: number) {
    this.preview = null;
    const extra = duoExtra(this.mode === 'duo');
    this.round = this.kind === 'survive' ? new SurviveRound(now, this.rng(), extra) : new ShotRound(this.kind, now, this.rng(), extra);
    this.round.aim(this.aimDeg);
    this.events.push({ type: 'roundStart', kind: this.kind });
    this.setPhase('play', now);
  }

  private endRound(now: number) {
    const r = this.round!;
    this.points[r.kind] = r.points;
    if (r instanceof ShotRound) this.shots.push(...r.shots);
    else this.survive = { hits: r.hits, tags: r.tags, fired: r.fired };
    this.events.push({ type: 'roundEnd', kind: r.kind, points: r.points });
    this.round = null;
    if (this.roundIndex < ROUND_ORDER.length - 1) { this.roundIndex++; return this.beginIntro(now); }
    const total = Math.max(0, this.score);
    this.result = { mode: this.mode, total, tier: tierFor(total).name, points: { ...this.points }, hearing: hearingStats(this.shots), survive: this.survive };
    this.runsFinished++;
    this.lastInputAt = now;
    this.setPhase('results', now);
  }

  update(now: number) {
    const idle = now - this.lastInputAt;
    const reading = this.phase === 'check' || this.phase === 'intro';
    if ((reading || this.phase === 'play') && idle > (reading ? TIMING.readIdleMs : TIMING.roundIdleMs)) {
      this.events.push({ type: 'abandoned' });
      return this.reset(now);
    }
    switch (this.phase) {
      case 'check': {
        const c = this.check!;
        c.update(now); this.drain(c.events);
        if (c.last?.result === 'flipped') this.flipped = true;
        if (c.done) { this.check = null; this.beginIntro(now); }
        break;
      }
      case 'intro':
        if (this.preview) { this.preview.update(now); this.drain(this.preview.events); }
        break; // the card stays until the player clicks
      case 'play': this.round!.update(now); this.drain(this.round!.events); if (this.round!.done) this.endRound(now); break;
      case 'results': if (idle > TIMING.resultsIdleMs) this.reset(now); break;
      case 'saved': if (now - this.phaseAt >= TIMING.savedMs) this.reset(now); break;
    }
  }
  private drain(list: RoundEvent[]) { for (const event of list) this.events.push({ type: 'round', event }); list.length = 0; }

  look(deg: number, now: number) {
    this.aimDeg = deg; this.lastInputAt = now;
    this.check?.aim(deg); this.round?.aim(deg);
  }
  fire(now: number) {
    this.lastInputAt = now;
    if (this.phase === 'check' && this.check) { this.check.fire(now); this.drain(this.check.events); if (this.check.last?.result === 'flipped') this.flipped = true; }
    else if (this.phase === 'intro') { if (now - this.phaseAt >= TIMING.cardMinMs) this.beginRound(now); }
    else if (this.phase === 'play' && this.round) { this.round.fire(now); this.drain(this.round.events); }
  }

  // ---- name (result card)

  typeName(ch: string, now: number) {
    const c = ch.toUpperCase();
    if (this.phase !== 'results' || c.length !== 1 || !NAME_CHARS.includes(c)) return;
    this.lastInputAt = now;
    if (this.name.length < MAX_NAME) this.name += c;
  }
  backspace(now: number) { if (this.phase !== 'results') return; this.lastInputAt = now; this.name = this.name.slice(0, -1); }

  submit(now: number) {
    if (this.phase !== 'results' || !this.result) return;
    this.savedName = cleanName(this.name);
    this.saveOutcome = this.deps.save(this.result, this.savedName);
    this.events.push({ type: 'saved', name: this.savedName, outcome: this.saveOutcome });
    this.setPhase('saved', now);
  }
}
