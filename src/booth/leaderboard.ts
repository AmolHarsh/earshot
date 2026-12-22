import type { BoardSource } from './board-source';
import type { Mode, NewScore, ScoreEntry, StorageLike } from './types';

export const STORAGE_KEY = 'earshot.v2.scores';
const MAX_ENTRIES = 5000;

/** Local calendar day (booth time), so "today's" board resets at midnight where the event is. */
export function dayKey(ts: number): string {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const byScore = (a: ScoreEntry, b: ScoreEntry) => b.score - a.score || a.at - b.at;

/**
 * The booth leaderboard. Lives entirely in the browser's local storage on the booth PC: no server, no Wi-Fi.
 * Survives page reloads and crashes, caps its size, and recovers from a corrupted store instead of breaking the game.
 */
export class Leaderboard implements BoardSource {
  private entries: ScoreEntry[] = [];

  constructor(private storage: StorageLike, private now: () => number = Date.now, private key = STORAGE_KEY) {
    this.reload();
  }

  /** Re-read from storage, e.g. when another window (the big screen, or the game) saved a score. */
  reload() {
    const raw = this.storage.getItem(this.key);
    if (!raw) { this.entries = []; return; }
    try {
      const parsed = JSON.parse(raw);
      this.entries = Array.isArray(parsed) ? parsed.filter(isEntry) : [];
    } catch {
      // Keep the unreadable data for a human to look at, then start clean so the booth keeps running.
      this.storage.setItem(`${this.key}.corrupt.${this.now()}`, raw);
      this.entries = [];
      this.persist();
    }
  }

  private persist() {
    if (this.entries.length > MAX_ENTRIES) this.entries = this.entries.slice(this.entries.length - MAX_ENTRIES);
    try {
      this.storage.setItem(this.key, JSON.stringify(this.entries));
    } catch {
      // Storage full: drop the oldest half and try once more.
      this.entries = this.entries.slice(Math.floor(this.entries.length / 2));
      try { this.storage.setItem(this.key, JSON.stringify(this.entries)); } catch { /* Keep this run usable if storage remains full. */ }
    }
  }

  add(score: NewScore): { entry: ScoreEntry; rankToday: number; playersToday: number; beatShare: number } {
    const at = score.at ?? this.now();
    const entry: ScoreEntry = { ...score, at, day: dayKey(at), id: `${at.toString(36)}-${Math.random().toString(36).slice(2, 8)}` };
    const before = this.preview(entry.score, entry.mode);
    this.entries.push(entry);
    this.persist();
    const today = this.todayAll(entry.mode);
    return { entry, rankToday: today.indexOf(entry) + 1, playersToday: today.length, beatShare: before.beatShare };
  }

  /** Solo and "with a caller" runs are different games, so they are ranked separately. */
  private todayAll(mode?: Mode): ScoreEntry[] {
    const d = dayKey(this.now());
    return this.entries.filter((e) => e.day === d && (!mode || e.mode === mode)).sort(byScore);
  }

  all(): ScoreEntry[] { return [...this.entries]; }
  today(limit = 10, mode?: Mode): ScoreEntry[] { return this.todayAll(mode).slice(0, limit); }
  playersToday(mode?: Mode): number { return this.todayAll(mode).length; }

  preview(score: number, mode: Mode = 'solo') {
    const today = this.todayAll(mode);
    const better = today.filter((e) => e.score >= score).length;
    const lower = today.filter((e) => e.score < score).length;
    return { rank: better + 1, of: today.length, beatShare: today.length ? lower / today.length : 1 };
  }

  /** The most accurate solo ears today: the smallest average miss, in degrees. */
  bestEarsToday(): ScoreEntry | undefined {
    return this.todayAll('solo').sort((a, b) => a.avgError - b.avgError || a.at - b.at)[0];
  }

  allTimeBest(): ScoreEntry | undefined { return [...this.entries].sort(byScore)[0]; }

  /** Staff action: remove one saved score by id. Returns whether it was found. */
  remove(id: string): boolean {
    const index = this.entries.findIndex((entry) => entry.id === id);
    if (index < 0) return false;
    this.entries.splice(index, 1);
    this.persist();
    return true;
  }

  /** Staff action: wipe one day's scores (today by default). Returns how many were removed. */
  clearDay(day = dayKey(this.now())): number {
    const n = this.entries.length;
    this.entries = this.entries.filter((e) => e.day !== day);
    this.persist();
    return n - this.entries.length;
  }

  /** Every saved run as CSV, for the event team. */
  toCSV(entries: readonly ScoreEntry[] = this.entries): string {
    const head = ['day', 'time', 'name', 'mode', 'score', 'rank_name', 'avg_miss_deg', 'best_miss_deg', 'left_miss_deg', 'right_miss_deg', 'walkers_stopped'];
    const deg = (v: number | null) => (v === null ? '' : v.toFixed(1));
    const rows = [...entries].sort((a, b) => a.at - b.at).map((e) => [
      e.day, new Date(e.at).toTimeString().slice(0, 8), e.name, e.mode, e.score, e.tier, deg(e.avgError), deg(e.bestError), deg(e.leftError), deg(e.rightError), e.stopped,
    ].map(csvValue).join(','));
    return [head.join(','), ...rows].join('\n') + '\n';
  }
}

function csvValue(value: string | number): string {
  const text = String(value);
  return (/[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text);
}

function isEntry(e: unknown): e is ScoreEntry {
  const x = e as ScoreEntry;
  return !!x && typeof x === 'object' && typeof x.name === 'string' && typeof x.score === 'number' && Number.isFinite(x.score)
    && typeof x.at === 'number' && typeof x.day === 'string' && (x.mode === 'solo' || x.mode === 'duo') && Number.isFinite(x.avgError);
}

/** In-memory storage for tests and for browsers that block local storage (private windows). */
export class MemoryStorage implements StorageLike {
  private m = new Map<string, string>();
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
  keys() { return [...this.m.keys()]; }
}
