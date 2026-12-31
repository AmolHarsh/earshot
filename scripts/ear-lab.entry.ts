import { bellLevel } from '../src/audio/engine';
import { bell, footstep } from '../src/audio/synth';
import { SOUND, SURVIVE, type Gait } from '../src/config';

const SR = 48_000;

/** Render one step exactly as the game does (HRTF panner), heard by someone facing `yaw`, with the walker at `az` (degrees, right is +). */
async function hear(az: number, yaw: number, dist: number, seed: number, make = footstep, level = 1) {
  const data = make(SR, seed);
  const ctx = new OfflineAudioContext(2, data.length + 2048, SR);
  const buf = ctx.createBuffer(1, data.length, SR);
  buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const g = ctx.createGain(); g.gain.value = level;
  const rel = ((az - yaw) * Math.PI) / 180;
  const p = new PannerNode(ctx, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: SOUND.refDist, rolloffFactor: SOUND.rolloff, positionX: Math.sin(rel) * dist, positionY: 0, positionZ: -Math.cos(rel) * dist });
  src.connect(g).connect(p).connect(ctx.destination); src.start();
  const out = await ctx.startRendering();
  return [out.getChannelData(0), out.getChannelData(1)] as const;
}
const energy = (d: Float32Array) => { let s = 0; for (const v of d) s += v * v; return s; };

/** Arrival-time gap between the ears in microseconds (positive: the right ear heard it first), by cross-correlation. */
function itd(l: Float32Array, r: Float32Array) {
  const max = 48, n = Math.min(l.length, 14_000), c: number[] = [];
  for (let k = -max; k <= max; k++) { let s = 0; for (let i = max; i < n - max; i++) s += l[i + k] * r[i]; c.push(s); }
  let b = 1; for (let i = 1; i < c.length - 1; i++) if (c[i] > c[b]) b = i;
  const den = c[b - 1] - 2 * c[b] + c[b + 1];
  const frac = den ? (0.5 * (c[b - 1] - c[b + 1])) / den : 0;
  return ((b - max + frac) / SR) * 1e6;
}
const ild = (l: Float32Array, r: Float32Array) => 10 * Math.log10(energy(r) / energy(l));

(globalThis as unknown as { lab: unknown }).lab = {
  /** How the two ears differ as the walker moves around a listener who faces straight ahead. */
  async cues() {
    const rows = [];
    for (let az = -90; az <= 90; az += 10) { const [l, r] = await hear(az, 0, 6, 7); rows.push({ az, itdUs: Math.round(itd(l, r)), ildDb: +ild(l, r).toFixed(1) }); }
    return rows;
  },
  async loudness() {
    const rows = [];
    for (const d of [2, 4, 6, 9, 12, SURVIVE.startDist]) { const [l, r] = await hear(0, 0, d, 7); rows.push({ m: d, db: +(10 * Math.log10(energy(l) + energy(r))).toFixed(1) }); }
    const [l, r] = await hear(0, 0, 4, 5, bell, bellLevel(3));
    return { steps: rows, bellAt4m: +(10 * Math.log10(energy(l) + energy(r))).toFixed(1) };
  },
  /** A player with no eyes: it only gets the two ear signals, turns towards the earlier ear, and fires after `steps` steps. */
  async blindBot(trials: number, steps: number, dist = 6, gait: Gait = 'boots') {
    const errs: number[] = [];
    let s = 12345; const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296);
    for (let t = 0; t < trials; t++) {
      const az = Math.round(rnd() * 160 - 80); let yaw = 0;
      for (let k = 0; k < steps; k++) { const [l, r] = await hear(az, yaw, dist, 100 + t * 10 + k, (sr, seed) => footstep(sr, seed, gait)); yaw += Math.max(-60, Math.min(60, itd(l, r) / 9)); yaw = Math.max(-95, Math.min(95, yaw)); }
      errs.push(Math.abs(yaw - az));
    }
    errs.sort((a, b) => a - b);
    return { gait, trials, steps, dist, medianDeg: +errs[Math.floor(errs.length / 2)].toFixed(1), p90Deg: +errs[Math.floor(errs.length * 0.9)].toFixed(1), worstDeg: +errs[errs.length - 1].toFixed(1) };
  },
  async bellCues() { const rows = []; for (const az of [-60, -20, 20, 60]) { const [l, r] = await hear(az, 0, 6, 3, bell); rows.push({ az, ildDb: +ild(l, r).toFixed(1) }); } return rows; },
};
