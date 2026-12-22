import { SCORE, TIERS } from '../config';
import { clamp } from './math';

/** 1 for a shot within a few degrees, falling to 0 for a shot that is nowhere near. */
export function accuracyShare(errorDeg: number): number {
  const t = clamp(1 - (Math.abs(errorDeg) - SCORE.perfectDeg) / (SCORE.zeroDeg - SCORE.perfectDeg), 0, 1);
  return t ** 1.5;
}
export function speedShare(ms: number): number {
  return clamp(1 - (ms - SCORE.fastMs) / (SCORE.slowMs - SCORE.fastMs), 0, 1);
}
/** Points for one Locate or Filter shot. Speed only pays when the shot is accurate, so guessing fast is worthless. */
export function shotPoints(errorDeg: number, ms: number): number {
  const a = accuracyShare(errorDeg);
  return Math.round(SCORE.accuracy * a + SCORE.speed * a * speedShare(ms));
}
/** Points for stopping a walker in Survive: aim, plus a bonus for hearing it while it is still far away. */
export function survivePoints(errorDeg: number, farShare: number): number {
  return Math.round(SCORE.surviveHit + SCORE.surviveAim * accuracyShare(errorDeg) + SCORE.surviveFar * clamp(farShare, 0, 1));
}
export function tierFor(total: number) {
  let t: (typeof TIERS)[number] = TIERS[0];
  for (const x of TIERS) if (total >= x.min) t = x;
  return t;
}
export function nextTier(total: number) { return TIERS.find((t) => t.min > total) ?? null; }

/** The way a teammate would say it: 0 degrees is 12 o'clock, 30 degrees right is 1 o'clock. */
export function clockCall(az: number): string {
  const h = ((Math.round(az / 30) % 12) + 12) % 12;
  return `${h === 0 ? 12 : h} o'clock`;
}
