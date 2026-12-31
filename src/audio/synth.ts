import { makeRng, range } from '../core/math';
import type { Gait } from '../config';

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
/** Same energy in every version, so one step never jumps out as louder than the last. */
function evenOut(d: Float32Array, energy: number) {
  let e = 0;
  for (const v of d) e += v * v;
  if (e > 0) for (let i = 0; i < d.length; i++) d[i] *= Math.sqrt(energy / e);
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
function mixMode(out: Float32Array, sr: number, at: number, freq: number, decay: number, amp: number, bend = 0, rise = 0.0006) {
  const start = Math.floor(at * sr);
  let phase = 0;
  for (let i = start; i < out.length; i++) {
    const t = (i - start) / sr;
    const env = Math.exp(-t / decay) * Math.min(1, t / rise);
    if (t > decay * 9) break;
    phase += (TAU * freq * (1 + bend * Math.exp(-t / 0.02))) / sr;
    out[i] += Math.sin(phase) * env * amp;
  }
}

/** Something dragged over the deck: noise that swells and dies away. */
function mixScrape(out: Float32Array, sr: number, rng: () => number, at: number, duration: number, amp: number, hp: number, lp: number) {
  const start = Math.floor(at * sr), n = Math.min(out.length - start, Math.floor(duration * sr));
  if (n <= 0) return;
  const d = new Float32Array(n);
  const rise = range(rng, 0.018, 0.028), decay = range(rng, 0.085, 0.12);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const env = Math.min(1, t / rise) * Math.exp(-t / decay);
    d[i] = (rng() * 2 - 1) * env;
  }
  highpass(d, sr, hp); lowpass(d, sr, lp);
  for (let i = 0; i < n; i++) out[start + i] += d[i] * amp;
}

/** Short sounds seem quieter than long ones, so the tap gets just enough to match the boots. */
const LIGHT_ENERGY = 0.00078;

/** One hard heel on metal: a clack, not a tick. Most of it sits around 1 to 5 kHz, because more above that is tiring to listen to. */
function lightFootstep(sr: number, seed: number) {
  const rng = makeRng(seed);
  const out = new Float32Array(Math.floor(sr * 0.18));
  mixNoise(out, sr, rng, 0, 0.007, 1.5, 1800, 8000);
  for (const [f, d, a] of [[640, 0.032, 0.24], [1480, 0.0272, 0.24], [2550, 0.024, 0.27], [3900, 0.0208, 0.27], [5400, 0.016, 0.16]]) mixMode(out, sr, 0, f * range(rng, 0.95, 1.05), d, a);
  return evenOut(out, sr * LIGHT_ENERGY);
}

/** A thud, then the other foot dragged over the deck. */
function heavyFootstep(sr: number, seed: number) {
  const rng = makeRng(seed);
  const out = new Float32Array(Math.floor(sr * 0.4));
  mixMode(out, sr, 0, range(rng, 78, 105), 0.125, 0.9, 0.35, 0.0012);
  mixNoise(out, sr, rng, 0, 0.014, 1.25, 55, 950);
  mixMode(out, sr, 0, range(rng, 270, 360), 0.09, 0.43, 0.12);
  mixMode(out, sr, 0, range(rng, 680, 850), 0.074, 0.27, 0.08);
  mixScrape(out, sr, rng, 0.035, range(rng, 0.19, 0.23), 1.05, 1800, 9000);
  mixScrape(out, sr, rng, 0.035, range(rng, 0.19, 0.23), 0.58, 240, 1450);
  mixMode(out, sr, 0.035, range(rng, 3400, 3900), 0.075, 0.14);
  mixMode(out, sr, 0.035, range(rng, 5200, 5900), 0.052, 0.1);
  for (let i = Math.floor(sr * 0.34); i < out.length; i++) out[i] *= 1 - (i - sr * 0.34) / (out.length - sr * 0.34);
  return normalise(out, 0.6);
}

/**
 * A boot on a metal deck: heel, then toe. Bright, sharp edges on purpose: the ear finds direction from the tiny
 * time gap between the two ears (low notes) and the shadow of the head (high notes), so a step needs both.
 */
export function footstep(sr: number, seed: number, gait: Gait = 'boots'): Float32Array {
  if (gait === 'light') return lightFootstep(sr, seed);
  if (gait === 'heavy') return heavyFootstep(sr, seed);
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

/** The decoy: a soft bell buoy swinging in the wind. Musical, so nobody mistakes it for a step, and with a rounded start so it never startles. */
export function bell(sr: number, seed: number): Float32Array {
  const rng = makeRng(seed);
  const out = new Float32Array(Math.floor(sr * 1.5));
  const base = 740 * range(rng, 0.99, 1.01);
  for (const [m, d, a] of [[1, 0.42, 1], [2.0, 0.3, 0.42], [2.76, 0.22, 0.2], [5.4, 0.1, 0.06]]) mixMode(out, sr, 0, base * m, d, a, 0, 0.012);
  return normalise(out, 0.6);
}
