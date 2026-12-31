import { bell, footstep } from '../src/audio/synth';

const SR = 48_000;
/** Share of the energy above `hz`, by a simple difference filter. */
function brightShare(d: Float32Array) { let hi = 0, all = 0; for (let i = 1; i < d.length; i++) { hi += ((d[i] - d[i - 1]) / 2) ** 2; all += d[i] ** 2; } return hi / all; }

function spectrum(samples: Float32Array) {
  let n = 1;
  while (n < samples.length) n *= 2;
  const re = new Float64Array(n), im = new Float64Array(n);
  re.set(samples);
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; }
  }
  for (let size = 2; size <= n; size *= 2) {
    const angle = -2 * Math.PI / size, stepRe = Math.cos(angle), stepIm = Math.sin(angle);
    for (let start = 0; start < n; start += size) {
      let wr = 1, wi = 0;
      for (let offset = 0; offset < size / 2; offset++) {
        const even = start + offset, odd = even + size / 2;
        const tr = wr * re[odd] - wi * im[odd], ti = wr * im[odd] + wi * re[odd];
        re[odd] = re[even] - tr; im[odd] = im[even] - ti;
        re[even] += tr; im[even] += ti;
        [wr, wi] = [wr * stepRe - wi * stepIm, wr * stepIm + wi * stepRe];
      }
    }
  }
  return Array.from({ length: n / 2 + 1 }, (_, i) => ({ hz: i * SR / n, power: re[i] ** 2 + im[i] ** 2 }));
}

function aWeight(hz: number) {
  if (hz === 0) return 0;
  const f2 = hz ** 2;
  const ra = (12194 ** 2 * f2 ** 2) / ((f2 + 20.6 ** 2) * (f2 + 12194 ** 2) * Math.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)));
  return ra ** 2 * 10 ** 0.2;
}

function loudestAWeighted100ms(d: Float32Array) {
  const size = SR / 10, hop = SR / 100;
  let loudest = 0;
  for (let start = 0; start + size <= d.length; start += hop) {
    const frame = d.slice(start, start + size);
    const energy = spectrum(frame).reduce((sum, bin) => sum + bin.power * aWeight(bin.hz), 0);
    loudest = Math.max(loudest, energy);
  }
  return loudest;
}

function acousticMetrics(d: Float32Array) {
  const bins = spectrum(d), total = bins.reduce((sum, bin) => sum + bin.power, 0);
  const energy = d.reduce((sum, sample) => sum + sample ** 2, 0);
  const centroid = bins.reduce((sum, bin) => sum + bin.hz * bin.power, 0) / total;
  const below = bins.filter(bin => bin.hz < 1200).reduce((sum, bin) => sum + bin.power, 0) / total;
  const above = bins.filter(bin => bin.hz > 3000).reduce((sum, bin) => sum + bin.power, 0) / total;
  const shrill = bins.filter(bin => bin.hz > 6000).reduce((sum, bin) => sum + bin.power, 0) / total;
  let accumulated = 0, end = 0;
  for (; end < d.length; end++) {
    accumulated += d[end] ** 2;
    if (accumulated >= energy * 0.9) break;
  }
  return { centroid, below, above, shrill, energy90Ms: (end + 1) * 1000 / SR };
}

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
  it('keeps the default boots samples exactly and makes light and heavy steps meet their acoustic targets', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const boots = footstep(SR, seed, 'boots');
      expect(footstep(SR, seed)).toEqual(boots);
      const bootsMetrics = acousticMetrics(boots);
      const bootsLoudness = loudestAWeighted100ms(boots);
      for (const gait of ['light', 'heavy'] as const) {
        const step = footstep(SR, seed, gait);
        const metrics = acousticMetrics(step);
        const loudnessDb = 10 * Math.log10(loudestAWeighted100ms(step) / bootsLoudness);
        const peak = step.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
        expect(Math.abs(loudnessDb), `${gait} loudness seed ${seed}`).toBeLessThanOrEqual(2);
        if (gait === 'light') {
          // told apart by being one short hit with little thump in it, and never by being shriller than the boots
          expect(metrics.below / bootsMetrics.below, `light thump seed ${seed}`).toBeLessThanOrEqual(0.5);
          expect(metrics.shrill, `light shrillness seed ${seed}`).toBeLessThanOrEqual(bootsMetrics.shrill);
          expect(metrics.energy90Ms, `light duration seed ${seed}`).toBeLessThan(60);
        } else {
          expect(metrics.centroid / bootsMetrics.centroid, `heavy centroid seed ${seed}`).toBeLessThanOrEqual(0.7);
          expect(metrics.energy90Ms, `heavy duration seed ${seed}`).toBeGreaterThanOrEqual(130);
          expect(metrics.energy90Ms, `heavy duration seed ${seed}`).toBeLessThanOrEqual(300);
        }
        expect(metrics.below, `${gait} low energy share seed ${seed}`).toBeGreaterThanOrEqual(0.1);
        expect(metrics.above, `${gait} high energy share seed ${seed}`).toBeGreaterThanOrEqual(0.1);
        expect(Number.isFinite(peak), `${gait} finite seed ${seed}`).toBe(true);
        expect(peak, `${gait} peak seed ${seed}`).toBeLessThanOrEqual(0.9);
        expect(step.length, `${gait} length seed ${seed}`).toBeLessThanOrEqual(SR * 0.45);
        expect(Math.abs(step[step.length - 1]), `${gait} tail seed ${seed}`).toBeLessThan(0.01);
      }
    }
  });
});
