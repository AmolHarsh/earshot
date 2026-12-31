import type { Mode, Phase } from '../core/session';
import type { Gait } from '../config';
import type { RoundKind, SourceKind } from '../core/rounds';
export type { Mode };

/** One saved run, as stored on the booth PC. A short name or gamertag and hearing results, nothing else. */
export interface ScoreEntry {
  id: string;
  name: string;
  mode: Mode;
  score: number;
  tier: string;
  avgError: number;        // degrees, average miss over the single shots
  bestError: number;
  leftError: number | null;
  rightError: number | null;
  stopped: number;         // walkers stopped in the last round
  at: number;              // epoch ms
  day: string;             // local calendar day, YYYY-MM-DD: the board resets every day
}
export type NewScore = Omit<ScoreEntry, 'id' | 'day' | 'at'> & { at?: number };

/** The subset of window.localStorage the leaderboard needs, so tests can pass an in-memory fake. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** What the crowd screen draws: everything the player cannot see. Sent about 30 times a second on the same PC. */
export interface LiveState {
  phase: Phase;
  mode: Mode;
  round: RoundKind;
  aim: number;
  score: number;
  /** Seconds left in the round that has a clock, or null. */
  left: number | null;
  sources: { id: number; kind: SourceKind; az: number; dist: number; sounds: number; gait: Gait }[];
  /** The latest shot, kept while it is being shown. */
  shot: { aim: number; az: number | null; label: string; good: boolean; id: number } | null;
  /** Finished run, for the crowd's result card. */
  card: { avgError: number; score: number; tier: string; shots: { aim: number; az: number }[] } | null;
  at: number;
}
