import { clamp, makeRng, type Rng } from '../src/core/math';
import { ShotRound, SurviveRound } from '../src/core/rounds';
import { Session, type Mode, type RunResult, type SaveOutcome } from '../src/core/session';

/**
 * Pretend listeners. `sd` is how far off their pointing usually is, in degrees; `ms` is how long they listen before clicking;
 * `readMs` is how long they look at a new instruction first.
 * The first two are set from the first real player: a 21 degree average miss on their first run, 6 on their second.
 * The faster two are still estimates.
 */
export interface Listener { sd: number; ms: number; fooled: number; surviveMs: number; readMs: number }
export const LISTENERS = {
  firstTimer: { sd: 25, ms: 5500, fooled: 0.25, surviveMs: 5200, readMs: 4500 },
  secondTry: { sd: 8, ms: 5200, fooled: 0.08, surviveMs: 4300, readMs: 2500 },
  gamer: { sd: 5.5, ms: 3400, fooled: 0.02, surviveMs: 2500, readMs: 1500 },
  pro: { sd: 2.5, ms: 1900, fooled: 0, surviveMs: 1400, readMs: 1000 },
} satisfies Record<string, Listener>;

const gauss = (rng: Rng) => Math.sqrt(-2 * Math.log(Math.max(1e-9, rng()))) * Math.cos(2 * Math.PI * rng());

export function memorySaver() {
  const saved: { result: RunResult; name: string }[] = [];
  return {
    saved,
    save(result: RunResult, name: string): SaveOutcome { saved.push({ result, name }); return { rankToday: 1, playersToday: saved.length, beatShare: 1, isTopToday: true }; },
  };
}

/** Play from the start screen to the result card at 60 updates a second, reacting only to what this listener could have heard. */
export function playRun(s: Session, who: Listener, seed: number, from: number, mode: Mode = 'solo') {
  const rng = makeRng(seed);
  let t = from, actAt = Infinity, key = '';
  s.start(t, mode);
  for (let i = 0; i < 60 * 240 && s.phase !== 'results' && s.phase !== 'attract'; i++) {
    t += 1000 / 60;
    s.update(t); s.events.length = 0;
    const r = s.round;
    if (s.phase === 'check' && (s.check?.phase === 'meet' || s.check?.phase === 'guide')) {
      if (t - s.check.phaseAt > who.readMs) { s.look(s.check.sources[0].az, t); s.fire(t); }
    } else if (s.phase === 'intro') {
      if (t - s.phaseAt > who.readMs) s.fire(t);
    } else if (s.phase === 'check' && s.check?.phase === 'listen') {
      if (t - s.check.phaseAt > who.ms * 0.7) { s.look(s.check.sources[0].az + gauss(rng) * who.sd * 0.5, t); s.fire(t); }
    } else if (r instanceof ShotRound && r.phase === 'listen') {
      const k = `${r.kind}${r.trial}`;
      if (k !== key) { key = k; actAt = r.phaseAt + who.ms * (0.75 + rng() * 0.5); }
      if (t >= actAt) {
        const bell = r.sources.find((x) => x.kind === 'bell'), at = bell && rng() < who.fooled ? bell : r.target!;
        s.look(clamp(at.az + gauss(rng) * who.sd, -90, 90), t); s.fire(t); actAt = Infinity;
      }
    } else if (r instanceof SurviveRound) {
      if (key !== 'survive') { key = 'survive'; actAt = t + who.surviveMs; }
      const near = [...r.sources].sort((a, b) => a.dist - b.dist)[0];
      if (!near) actAt = Math.max(actAt, t + who.surviveMs * 0.6);
      else if (t >= actAt) { s.look(clamp(near.az + gauss(rng) * who.sd, -90, 90), t); s.fire(t); actAt = t + who.surviveMs * (0.8 + rng() * 0.4); }
    }
  }
  return { t, result: s.result };
}
