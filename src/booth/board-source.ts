import type { Mode, ScoreEntry } from './types';

/** What the screens read from the leaderboard. Implemented by Leaderboard (src/booth/leaderboard.ts). */
export interface BoardSource {
  /** Today's best runs, highest score first; ties go to whoever set the score first. */
  today(limit?: number, mode?: Mode): ScoreEntry[];
  playersToday(mode?: Mode): number;
  /** Where a score would land today, before it is saved. */
  preview(score: number, mode?: Mode): { rank: number; of: number; beatShare: number };
  bestEarsToday(): ScoreEntry | undefined;
  allTimeBest(): ScoreEntry | undefined;
}
