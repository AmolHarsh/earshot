import { bell, footstep } from '../src/audio/synth';

const SR = 48_000;
/** Share of the energy above `hz`, by a simple difference filter. */
function brightShare(d: Float32Array) { let hi = 0, all = 0; for (let i = 1; i < d.length; i++) { hi += ((d[i] - d[i - 1]) / 2) ** 2; all += d[i] ** 2; } return hi / all; }

describe('Made-from-maths sounds', () => {
  it('are clean: no silence, no clipping, no bad numbers, and they fade out fully', () => {
    for (let seed = 1; seed < 12; seed++) for (const d of [footstep(SR, seed), bell(SR, seed)]) {
      const peak = d.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      expect(Number.isFinite(peak)).toBe(true);
      expect(peak).toBeGreaterThan(0.4); expect(peak).toBeLessThanOrEqual(0.901);
      expect(Math.abs(d[d.length - 1])).toBeLessThan(0.03);
    }
  });
  it('gives footsteps the sharp high notes ears need for direction', () => expect(brightShare(footstep(SR, 3))).toBeGreaterThan(0.05));
  it('never repeats the same step twice in a row, but the same seed is always the same step', () => {
    expect(footstep(SR, 1)).toEqual(footstep(SR, 1));
    expect(footstep(SR, 1)).not.toEqual(footstep(SR, 2));
  });
});
