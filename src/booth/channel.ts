import { STORAGE_KEY } from './leaderboard';
import type { LiveState } from './types';

export type BoothMessage = { type: 'scores' } | { type: 'live'; live: LiveState };

/**
 * Keeps the player's window and the crowd screen in step, on one PC, with no network.
 * BroadcastChannel carries the live picture; storage events are the backup for saved scores.
 */
export class BoothChannel {
  private bc: BroadcastChannel | null = null;
  private handlers: ((m: BoothMessage) => void)[] = [];

  constructor() {
    try { this.bc = new BroadcastChannel('earshot'); this.bc.onmessage = (e) => this.emit(e.data as BoothMessage); } catch { this.bc = null; }
    window.addEventListener('storage', (e) => { if (e.key === STORAGE_KEY) this.emit({ type: 'scores' }); });
  }
  on(h: (m: BoothMessage) => void) { this.handlers.push(h); }
  private emit(m: BoothMessage) { for (const h of this.handlers) h(m); }
  send(m: BoothMessage) { this.bc?.postMessage(m); }
}
