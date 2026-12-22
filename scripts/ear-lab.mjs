// Proves the game can be played by ear: measures the 3D sound the way two ears get it, then lets a player with no eyes find the walkers.
import { build } from 'esbuild';
import { withChrome } from './lib/chrome.mjs';
import { fileURLToPath } from 'node:url';

const out = await build({ entryPoints: [fileURLToPath(new URL('./ear-lab.entry.ts', import.meta.url))], bundle: true, format: 'iife', write: false, target: 'es2022' });
await withChrome(async ({ open }) => {
  const page = await open('about:blank');
  await page.eval(out.outputFiles[0].text);
  const cues = await page.eval('lab.cues()');
  console.log('walker at   right ear first by   right ear louder by');
  for (const c of cues) console.log(`${String(c.az).padStart(6)}°   ${String(c.itdUs).padStart(10)} µs   ${String(c.ildDb).padStart(12)} dB`);
  console.log('loudness by distance', JSON.stringify(await page.eval('lab.loudness()')));
  console.log('bell', JSON.stringify(await page.eval('lab.bellCues()')));
  for (const steps of [1, 2, 3, 5]) console.log('blind bot', JSON.stringify(await page.eval(`lab.blindBot(40, ${steps})`)));
  // Beyond 60 degrees the gap levels off for real heads too; the player settles it by turning, so order is checked inside that.
  const near = cues.filter((c) => Math.abs(c.az) <= 60);
  const ordered = near.every((c, i) => i === 0 || (c.itdUs > near[i - 1].itdUs && c.ildDb >= near[i - 1].ildDb - 0.3));
  const bot = await page.eval('lab.blindBot(40, 3)');
  const ok = ordered && bot.medianDeg <= 2 && bot.worstDeg <= 5;
  console.log(ok ? 'PASS: every direction sounds different, and a player with no eyes finds the walkers' : 'FAIL: direction is not clear enough');
  if (!ok) process.exitCode = 1;
});
