/** Fixed-size frame-time window used for the booth's rolling FPS estimate. */
export class RollingFps {
  private readonly deltas: Float64Array;
  private count = 0;
  private cursor = 0;
  private last: number | null = null;

  constructor(capacity = 60) {
    this.deltas = new Float64Array(Math.max(1, Math.floor(capacity)));
  }

  frame(now: number): number {
    if (this.last !== null) {
      const delta = now - this.last;
      if (Number.isFinite(delta) && delta > 0) {
        this.deltas[this.cursor] = delta;
        this.cursor = (this.cursor + 1) % this.deltas.length;
        this.count = Math.min(this.count + 1, this.deltas.length);
      }
    }
    this.last = now;
    return this.average();
  }

  average(): number {
    if (this.count === 0) return 0;
    let total = 0;
    for (let i = 0; i < this.count; i++) total += this.deltas[i];
    return 1000 / (total / this.count);
  }
}

/** Approximate localStorage's UTF-16 payload size, excluding browser-specific overhead. */
export function estimateStorageBytes(value: string | null): number {
  return value === null ? 0 : value.length * 2;
}

export function formatElapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return [hours, minutes, remainder].map((part) => String(part).padStart(2, '0')).join(':');
}

export const VOLUME_STORAGE_KEY = 'earshot.v1.volume';

export function parseStoredVolume(value: string | null): number | null {
  if (value === null || value.trim() === '') return null;
  const volume = Number(value);
  return Number.isFinite(volume) && volume >= 0 && volume <= 1 ? volume : null;
}

export function formatVolume(volume: number): string {
  return `${Math.round(volume * 100)}%`;
}