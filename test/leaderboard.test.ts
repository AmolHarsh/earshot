import { Leaderboard, MemoryStorage, STORAGE_KEY } from '../src/booth/leaderboard';
import type { NewScore } from '../src/booth/types';

const now = new Date(2026, 5, 15, 12).getTime();
const score = (name: string, value: number, over: Partial<NewScore> = {}): NewScore => ({ name, mode: 'solo', score: value, tier: 'Tuned In', avgError: 9, bestError: 2, leftError: 8, rightError: 10, stopped: 6, at: now, ...over });
const board = (storage = new MemoryStorage(), at = now) => new Leaderboard(storage, () => at);

describe('Leaderboard', () => {
  it('ranks today’s scores, earlier score first on a tie, and survives a reload', () => {
    const st = new MemoryStorage(), b = board(st);
    b.add(score('LOW', 100, { at: now - 5 })); b.add(score('AAA', 900, { at: now - 4 }));
    expect(b.add(score('BBB', 900, { at: now - 3 })).rankToday).toBe(2);
    expect(board(st).today().map((e) => e.name)).toEqual(['AAA', 'BBB', 'LOW']);
  });
  it('keeps solo and caller runs apart', () => {
    const b = board();
    b.add(score('SOL', 500)); b.add(score('DUO', 9000, { mode: 'duo', avgError: 1 }));
    expect(b.today(10, 'solo').map((e) => e.name)).toEqual(['SOL']);
    expect(b.preview(600, 'solo').rank).toBe(1);
    expect(b.bestEarsToday()?.name).toBe('SOL');
  });
  it('starts fresh each day but keeps the history', () => {
    const st = new MemoryStorage();
    board(st).add(score('OLD', 5000, { at: now - 86_400_000 }));
    const b = board(st);
    expect(b.today()).toHaveLength(0);
    expect(b.allTimeBest()?.name).toBe('OLD');
  });
  it('recovers from damaged storage and keeps a copy for staff', () => {
    const st = new MemoryStorage(); st.setItem(STORAGE_KEY, '{oops');
    const b = board(st); b.add(score('NEW', 10));
    expect(b.today()).toHaveLength(1);
    expect(st.keys().some((k) => k.includes('corrupt'))).toBe(true);
  });
  it('exports a spreadsheet the event team can open', () => {
    const b = board(); b.add(score('C9X', 1234, { leftError: null }));
    const [head, row] = b.toCSV().trim().split('\n').map((l) => l.split(','));
    expect(head).toHaveLength(row.length);
    expect(row).toContain('C9X'); expect(row[head.indexOf('left_miss_deg')]).toBe('');
  });
  it('clears only today', () => {
    const st = new MemoryStorage(), b = board(st);
    b.add(score('OLD', 1, { at: now - 86_400_000 })); b.add(score('NOW', 2));
    expect(b.clearDay()).toBe(1); expect(b.all()).toHaveLength(1);
  });
  it('removes only the chosen score and persists the removal', () => {
    const st = new MemoryStorage(), b = board(st);
    const first = b.add(score('ONE', 100)).entry;
    const second = b.add(score('TWO', 200)).entry;

    expect(b.remove(first.id)).toBe(true);
    expect(b.all().map((entry) => entry.id)).toEqual([second.id]);
    expect(board(st).all().map((entry) => entry.id)).toEqual([second.id]);
  });
  it('returns false when the score id is unknown', () => {
    expect(board().remove('missing')).toBe(false);
  });
});
