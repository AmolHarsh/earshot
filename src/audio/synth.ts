import { makeRng, range } from '../core/math';

/**
 * Every sound in Earshot is generated from maths: no audio files, nothing to license, nothing to download.
 * These functions are pure (sample rate and seed in, samples out), so tests can check them without a sound card.
 */

const TAU = Math.PI * 2;

/** One-pole high-pass, in place. */
function highpass(d: Float32Array, sr: number, hz: number) {
  const a = Math.exp((-TAU * hz) / sr);
  let prevIn = 0, prevOut = 0;
  for (let i = 0; i < d.length; i++) { const x = d[i]; prevOut = a * (prevOut + x - prevIn); prevIn = x; d[i] = prevOut; }
}
/** One-pole low-pass, in place. */
function lowpass(d: Float32Array, sr: number, hz: number) {
  const a = 1 - Math.exp((-TAU * hz) / sr);
  let y = 0;
  for (let i = 0; i < d.length; i++) { y += a * (d[i] - y); d[i] = y; }
}
function normalise(d: Float32Array, peak: number) {
  let m = 0;
  for (const v of d) m = Math.max(m, Math.abs(v));
  if (m > 0) for (let i = 0; i < d.length; i++) d[i] *= peak / m;
  return d;
}
function mixNoise(out: Float32Array, sr: number, rng: () => number, at: number, decay: number, amp: number, hp: number, lp: number) {
  const start = Math.floor(at * sr);
  const n = Math.min(out.length - start, Math.floor(decay * 7 * sr));
  if (n <= 0) return;
  const d = new Float32Array(n);
  for (let i = 0; i < n; i++) d[i] = (rng() * 2 - 1) * Math.exp(-i / sr / decay);
  highpass(d, sr, hp); lowpass(d, sr, lp);
  for (let i = 0; i < n; i++) out[start + i] += d[i] * amp;
}
function mixMode(out: Float32Array, sr: number, at: number, freq: number, decay: number, amp: number, bend = 0) {
  const start = Math.floor(at * sr);
  let phase = 0;
  for (let i = start; i < out.length; i++) {
    const t = (i - start) / sr;
    const env = Math.exp(-t / decay) * Math.min(1, t / 0.0006);
    if (t > decay * 9) break;
    phase += (TAU * freq * (1 + bend * Math.exp(-t / 0.02))) / sr;
    out[i] += Math.sin(phase) * env * amp;
  }
}

/**
 * A boot on a metal deck: heel, then toe. Bright, sharp edges on purpose: the ear finds direction from the tiny
 * time gap between the two ears (low notes) and the shadow of the head (high notes), so a step needs both.
 */
export function footstep(sr: number, seed: number): Float32Array {
  const rng = makeRng(seed);
  const out = new Float32Array(Math.floor(sr * 0.3));
  const toe = range(rng, 0.075, 0.1);
  mixMode(out, sr, 0, range(rng, 88, 110), 0.028, 0.5, 0.9);
  mixNoise(out, sr, rng, 0, 0.0028, 1.5, 900, 14000);
  mixNoise(out, sr, rng, 0.002, 0.026, 0.8, 1700, 11000);
  mixMode(out, sr, toe, range(rng, 125, 155), 0.018, 0.2, 0.5);
  mixNoise(out, sr, rng, toe, 0.002, 0.85, 1500, 15000);
  mixNoise(out, sr, rng, toe, 0.03, 0.34, 1800, 11000);
  for (const [f, d, a] of [[610, 0.05, 0.15], [1130, 0.045, 0.13], [1890, 0.035, 0.1], [2740, 0.03, 0.08], [4120, 0.022, 0.06], [5650, 0.016, 0.05]]) {
    mixMode(out, sr, 0, f * range(rng, 0.96, 1.04), d, a);
    mixMode(out, sr, toe, f * range(rng, 0.96, 1.04), d, a * 0.5);
  }
  return normalise(out, 0.9);
}

/** The decoy: a soft bell buoy swinging in the wind. Musical, so nobody mistakes it for a step. */
export function bell(sr: number, seed: number): Float32Array {
  const rng = makeRng(seed);
  const out = new Float32Array(Math.floor(sr * 1.5));
  const base = 740 * range(rng, 0.99, 1.01);
  for (const [m, d, a] of [[1, 0.42, 1], [2.0, 0.3, 0.5], [2.76, 0.22, 0.34], [5.4, 0.1, 0.16], [8.9, 0.05, 0.08]]) mixMode(out, sr, 0, base * m, d, a);
  mixNoise(out, sr, rng, 0, 0.002, 0.25, 2500, 12000);
  return normalise(out, 0.6);
}
