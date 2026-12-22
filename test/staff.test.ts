import type { Engine } from '../src/audio/engine';
import type { BoothChannel } from '../src/booth/channel';
import { Leaderboard, MemoryStorage } from '../src/booth/leaderboard';
import { createStaffPanel } from '../src/booth/staff';
import type { NewScore } from '../src/booth/types';

const now = new Date(2026, 5, 15, 12).getTime();
const score = (name: string, at: number): NewScore => ({ name, mode: 'solo', score: at - now + 100, tier: 'Tuned In', avgError: 9, bestError: 2, leftError: 8, rightError: 10, stopped: 6, at });

describe('staff panel score removal', () => {
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    document.body.replaceChildren();
    document.head.replaceChildren();
  });

  it('shows recent scores safely and confirms one removal at a time', () => {
    vi.useFakeTimers();
    const storage = new MemoryStorage();
    const board = new Leaderboard(storage, () => now);
    const saved = ['OLDER', 'SECOND', 'THIRD', 'FOURTH', 'FIFTH', '<img src=x>']
      .map((name, index) => board.add(score(name, now + index)).entry);
    const channel = { send: vi.fn(), on: vi.fn() } as unknown as BoothChannel;
    const sound = {
      enabled: true,
      getVolume: () => 0.9,
      setEnabled: vi.fn(),
      setVolume: vi.fn(),
      unlock: vi.fn(),
      testHeadset: vi.fn(),
    } as unknown as Engine;
    const panel = createStaffPanel({ board, channel, sound, storage, health: () => ({ fps: 60, uptimeMs: 0, runsStarted: 0, runsSaved: 0 }) });
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', code: 'KeyS', ctrlKey: true, altKey: true, bubbles: true, cancelable: true }));

    expect(panel.isOpen()).toBe(true);
    const latest = document.querySelector<HTMLDivElement>('[data-latest-scores]')!;
    const buttons = () => Array.from(latest.querySelectorAll<HTMLButtonElement>('[data-remove]'));
    expect(Array.from(latest.querySelectorAll('.earshot-staff-score-name')).map((node) => node.textContent))
      .toEqual(['<img src=x>', 'FIFTH', 'FOURTH', 'THIRD', 'SECOND']);
    expect(latest.querySelector('img')).toBeNull();

    buttons()[0].click();
    expect(buttons().filter((button) => button.textContent === 'Yes, remove').map((button) => button.dataset.remove))
      .toEqual([saved[5].id]);
    buttons().find((button) => button.dataset.remove === saved[4].id)!.click();
    expect(buttons().filter((button) => button.textContent === 'Yes, remove').map((button) => button.dataset.remove))
      .toEqual([saved[4].id]);

    document.querySelector<HTMLButtonElement>('[data-clear]')!.click();
    expect(document.querySelector('[data-clear]')!.textContent).toBe('Yes, clear 6 scores');
    expect(buttons().some((button) => button.textContent === 'Yes, remove')).toBe(false);
    document.querySelector<HTMLButtonElement>('[data-cancel]')!.click();

    buttons().find((button) => button.dataset.remove === saved[5].id)!.click();
    buttons().find((button) => button.dataset.remove === saved[5].id)!.click();
    expect(board.all().some((entry) => entry.id === saved[5].id)).toBe(false);
    expect(channel.send).toHaveBeenCalledWith({ type: 'scores' });

    while (board.all().length > 0) {
      buttons()[0].click();
      buttons().find((button) => button.textContent === 'Yes, remove')!.click();
    }
    expect(latest.textContent).toBe('No scores yet today.');
    expect(channel.send).toHaveBeenCalledTimes(saved.length);
  });
});