import { build } from 'vite';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { cpus, platform, release, tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { withChrome } from './lib/chrome.mjs';

const TIME_SCALE = 32;
const RUNS = parseRuns(process.argv.slice(2));

function parseRuns(args) {
  let runs = 120;
  for (let i = 0; i < args.length; i++) {
    if (args[i] !== '--runs' || !args[i + 1]) throw new Error('Usage: npm run soak -- [--runs N]');
    runs = Number(args[++i]);
    if (!Number.isSafeInteger(runs) || runs < 1) throw new Error('--runs must be a positive whole number.');
  }
  return runs;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function checkErrors(page, label) {
  assert(page.errors.length === 0, `${label} reported browser errors:\n${page.errors.join('\n')}`);
}

const STATE = `(() => {
  const e = window.earshot;
  if (!e) return null;
  const s = e.session;
  const r = s.round;
  return JSON.stringify({
    phase: s.phase,
    roundIndex: s.roundIndex,
    roundKind: r?.kind ?? null,
    roundPhase: r?.phase ?? null,
    trial: r?.trial ?? null,
    fired: r?.fired ?? null,
    phaseAt: s.phaseAt,
    lastInputAt: s.lastInputAt,
    checkPhase: s.check?.phase ?? null,
    flipped: s.flipped,
    soundFlipped: e.sound.flipped,
    sources: s.sources.map(({ id, kind, az, dist }) => ({ id, kind, az, dist })),
    savedScores: e.board.all().length,
    pageState: document.visibilityState,
    focused: document.hasFocus(),
    performanceNow: performance.now(),
    gameClock: e.testClock(),
    paused: e.isPaused(),
    captured: e.capture.active,
    rafFrames: window.__soakRafFrames,
    stormOk: e.storm.ok,
    contextLost: e.stage.gl.getContext('webgl')?.isContextLost() ?? null,
  });
})()`;

async function state(page) {
  const raw = await page.eval(STATE);
  return raw ? JSON.parse(raw) : null;
}

async function waitFor(page, description, predicate, timeoutMs = 7000, keepAlive = false) {
  const until = Date.now() + timeoutMs;
  let lastKeepAlive = Date.now();
  let nudge = 1;
  while (Date.now() < until) {
    const s = await state(page);
    if (s && predicate(s)) return s;
    if (keepAlive && s && ['check', 'intro', 'play'].includes(s.phase) && Date.now() - lastKeepAlive >= 100) {
      await moveMouse(page, nudge = -nudge);
      lastKeepAlive = Date.now();
    }
    await sleep(5);
  }
  throw new Error(`Timed out waiting for ${description}; last state: ${JSON.stringify(await state(page))}; page errors: ${page.errors.join('\n')}`);
}

async function cleanStart(page, visit) {
  const s = await waitFor(page, `visit ${visit} clean start`, (x) => x.phase === 'attract'
    && x.roundKind === null && x.checkPhase === null && x.sources.length === 0
    && !x.flipped && !x.soundFlipped && !x.captured && !x.paused, 6000);
  assert(s, `Visit ${visit} did not return to a clean attract screen.`);
}

// The game holds the mouse while someone plays, so only the distance moved counts. Between runs it is an ordinary pointer.
const mouse = { x: 720, y: 405 };

async function moveMouse(page, dx) {
  mouse.x += dx;
  await page.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: mouse.x, y: mouse.y, button: 'none' });
}

async function press(page) {
  const { x, y } = mouse;
  await page.call('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await page.call('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}

async function clickAt(page, [x, y]) {
  Object.assign(mouse, { x, y });
  await page.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
  await page.call('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await page.call('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}

async function clickButton(page, id) {
  const point = await page.eval(`window.earshot.clientFor(${JSON.stringify(id)})`);
  assert(point, `Could not find game button "${id}".`);
  await clickAt(page, point);
}

function errorDegrees(max = 8) {
  return Math.round(Math.random() * max * 2 - max);
}

async function aimAndFire(page, degrees) {
  const left = await page.eval(`window.earshot.pxToAim(${JSON.stringify(degrees)})`);
  assert(Number.isFinite(left), `Could not map aim ${degrees}° to a mouse movement.`);
  // the game limits a single jump, so a long turn takes a few moves, as with a real mouse
  for (let rest = left; Math.abs(rest) >= 0.5;) { const step = Math.max(-280, Math.min(280, rest)); await moveMouse(page, step); rest -= step; }
  await press(page);
}

async function playWarmUp(page, backwards) {
  // The first walker is in plain sight, so everyone faces it, whichever way round the headset is.
  // The second is in the fog, with a meter for each ear. Both wait for the click.
  for (const step of ['meet', 'guide']) {
    const seen = await waitFor(page, `practice step "${step}"`, (s) => s.phase === 'check' && s.checkPhase === step && s.captured && s.sources.length > 0, 7000, true);
    while ((await state(page)).checkPhase === step) { await aimAndFire(page, seen.sources[0].az + errorDegrees(6)); await sleep(5); }
  }
  for (let attempt = 0; attempt < (backwards ? 2 : 1); attempt++) {
    const listening = await waitFor(page, 'headset check footsteps', (s) => s.phase === 'check'
      && s.checkPhase === 'listen' && s.sources.some((x) => x.kind === 'walker'), 7000, true);
    await sleep(25);
    const az = listening.sources.find((x) => x.kind === 'walker').az;
    const direction = backwards ? -az : az;
    await aimAndFire(page, direction + errorDegrees(6));
    if (backwards && attempt === 0) {
      await waitFor(page, 'first backwards-headset retry', (s) => s.phase === 'check' && s.checkPhase === 'show', 7000, true);
    }
  }
  const next = await waitFor(page, 'headset check completion', (s) => s.phase === 'intro', 7000, true);
  assert(next.flipped === backwards, `Headset check mismatch: expected flipped=${backwards}, got ${next.flipped}.`);
  if (backwards) assert(next.soundFlipped, 'The audio engine did not swap ears after the backwards-headset check.');
}

async function waitForPlay(page, description = 'round start') {
  // a round card stays up until the player clicks
  const until = Date.now() + 7000;
  while (Date.now() < until) {
    const s = await state(page);
    if (s.phase === 'play') return s;
    if (s.phase === 'intro') await press(page);
    await sleep(5);
  }
  throw new Error(`Timed out waiting for ${description}; last state: ${JSON.stringify(await state(page))}`);
}

async function playOneShot(page) {
  await waitFor(page, 'a walker to listen for', (s) => s.phase === 'play' && s.roundKind !== 'survive'
    && s.roundPhase === 'listen' && s.sources.some((x) => x.kind === 'walker'));
  const before = await state(page);
  const target = before.sources.find((x) => x.kind === 'walker');
  await aimAndFire(page, target.az + errorDegrees());
}

async function playShotRound(page) {
  let priorTrial = -1;
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const s = await state(page);
    if (s.phase !== 'play' || s.roundKind === 'survive') return;
    if (s.roundPhase === 'listen' && s.trial !== priorTrial) {
      const target = s.sources.find((x) => x.kind === 'walker');
      if (target) {
        const az = target.az + errorDegrees();
        await aimAndFire(page, az);
        const after = await state(page);
        if (after.phase === 'play' && after.roundPhase === 'listen' && after.trial === s.trial) {
          await sleep(3);
          continue;
        }
        priorTrial = s.trial;
      }
    }
    await sleep(4);
  }
  throw new Error(`Shot round did not finish; last state: ${JSON.stringify(await state(page))}`);
}

async function playSurviveRound(page) {
  let lastSuccessfulFire = -Infinity;
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    const s = await state(page);
    if (s.phase !== 'play') return;
    const targets = s.sources.filter((x) => x.kind === 'walker').sort((a, b) => a.dist - b.dist);
    if (targets.length && Date.now() - lastSuccessfulFire >= 22) {
      const target = targets[0];
      await aimAndFire(page, target.az + errorDegrees());
      const after = await state(page);
      if (after.fired > s.fired) lastSuccessfulFire = Date.now();
    } else {
      await sleep(4);
    }
  }
  throw new Error(`Survive round did not finish; last state: ${JSON.stringify(await state(page))}`);
}

async function playAllRounds(page) {
  let deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const s = await state(page);
    if (s.phase === 'results') return;
    if (s.phase !== 'play') {
      if (s.phase === 'intro') await waitForPlay(page, 'the next round');
      else await sleep(4);
      continue;
    }
    if (s.roundKind === 'survive') await playSurviveRound(page);
    else await playShotRound(page);
    deadline = Date.now() + 15_000;
  }
  throw new Error(`Visit did not reach the result card; last state: ${JSON.stringify(await state(page))}`);
}

function endingFor(index) {
  const cycle = index % 30;
  if (cycle === 0) return 'walkedAwayCheck';
  if (cycle === 1) return 'walkedAwayIntro';
  if (cycle === 2) return 'walkedAwayPlay';
  if (index % 10 === 5) return 'leftResult';
  return 'saved';
}

async function startVisit(page, visit) {
  await cleanStart(page, visit);
  await clickButton(page, 'solo');
  return waitFor(page, `visit ${visit} headset check`, (s) => s.phase === 'check');
}

async function runVisit(page, index) {
  const visit = index + 1;
  const ending = endingFor(index);
  const backwards = ending !== 'walkedAwayCheck' && index % 8 === 4;
  await startVisit(page, visit);

  if (ending === 'walkedAwayCheck') {
    // Let the game apply its own idle timeout, just as when a player leaves the booth.
  } else {
    await playWarmUp(page, backwards);
    if (ending !== 'walkedAwayIntro') {
      await waitForPlay(page);
      if (ending === 'walkedAwayPlay') {
        await playOneShot(page);
      } else {
        await playAllRounds(page);
        if (ending === 'leftResult') {
          await waitFor(page, 'result-card idle reset', (s) => s.phase === 'attract', 5000);
        } else {
          await sleep(60);
          for (const key of 'AMY') await clickButton(page, `key${key}`);
          await clickButton(page, 'save');
          await waitFor(page, 'saved score', (s) => s.phase === 'saved');
          assert((await state(page)).savedScores >= 1, `Visit ${visit} did not persist its score.`);
        }
      }
    }
  }

  if (ending === 'walkedAwayCheck' || ending === 'walkedAwayIntro' || ending === 'walkedAwayPlay') {
    await waitFor(page, `visit ${visit} idle reset`, (s) => s.phase === 'attract', 5000);
  }
  await cleanStart(page, visit);
  return { ending, backwards };
}

async function collectSample(page, completed) {
  await page.call('HeapProfiler.collectGarbage');
  const { metrics } = await page.call('Performance.getMetrics');
  const values = Object.fromEntries(metrics.map(({ name, value }) => [name, value]));
  const s = await state(page);
  return {
    visits: completed,
    heapBytes: values.JSHeapUsedSize,
    domNodes: values.Nodes,
    listeners: values.JSEventListeners,
    savedScores: s.savedScores,
  };
}

function osName() {
  if (platform() === 'darwin') return `macOS ${execFileSync('sw_vers', ['-productVersion'], { encoding: 'utf8' }).trim()}`;
  return `${platform()} ${release()}`;
}

function fmtDuration(ms) {
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}m ${String(total % 60).padStart(2, '0')}s`;
}

function markdownReport({ date, chrome, os, cpu, elapsedMs, outcomes, backwards, samples }) {
  const endingRows = [
    ['Saved score', outcomes.saved],
    ['Walked away during headset check', outcomes.walkedAwayCheck],
    ['Walked away during intro', outcomes.walkedAwayIntro],
    ['Walked away during play', outcomes.walkedAwayPlay],
    ['Left result card without saving', outcomes.leftResult],
  ].map(([label, count]) => `| ${label} | ${count} |`).join('\n');
  const sampleRows = samples.map((s) => `| ${s.visits} | ${(s.heapBytes / 1024 / 1024).toFixed(2)} | ${s.domNodes} | ${s.listeners} | ${s.savedScores} |`).join('\n');
  const heaps = samples.map((s) => s.heapBytes / 1024 / 1024);
  const nodes = samples.map((s) => s.domNodes);
  const listeners = samples.map((s) => s.listeners);
  const scores = samples.map((s) => s.savedScores);
  const range = (xs) => xs.length ? `${Math.min(...xs)} to ${Math.max(...xs)}` : 'no periodic samples';
  const heapRange = heaps.length ? `${Math.min(...heaps).toFixed(2)} to ${Math.max(...heaps).toFixed(2)}` : 'no periodic samples';
  const verdict = samples.length
    ? `Across ${RUNS} browser visits, every visit returned to the clean start screen and the crowd tab reported no page errors. After forced garbage collection, JavaScript heap samples ranged from ${heapRange} MB, DOM nodes from ${range(nodes)}, event listeners from ${range(listeners)}, and saved scores from ${range(scores)}.`
    : `Across ${RUNS} browser visits, every visit returned to the clean start screen and the crowd tab reported no page errors. This run was shorter than 20 visits, so no periodic memory or saved-score samples were collected.`;

  return `# Booth soak test\n\n- Date: ${date}\n- Chrome: ${chrome}\n- OS: ${os}\n- CPU: ${cpu}\n- Visits: ${RUNS}\n- Time scale: ${TIME_SCALE}x\n- Wall time: ${fmtDuration(elapsedMs)}\n\n## Mix of endings\n\n| Ending | Visits |\n|---|---:|\n${endingRows}\n| Backwards headset detected (subset) | ${backwards} |\n\n## Samples\n\n| Visits | JS heap (MB) | DOM nodes | JS event listeners | Saved scores |\n|---:|---:|---:|---:|---:|\n${sampleRows}\n\n## Verdict\n\n${verdict}\n`;
}

const temp = await mkdtemp(join(tmpdir(), 'earshot-booth-soak-'));
const outDir = join(temp, 'build');
const startedAt = Date.now();

try {
  console.log(`Building soak version for ${RUNS} visits at ${TIME_SCALE}x...`);
  await build({ mode: 'soak', build: { outDir, emptyOutDir: true } });
  const gameUrl = `${pathToFileURL(join(outDir, 'index.html')).href}?timeScale=${TIME_SCALE}`;
  const crowdUrl = `${pathToFileURL(join(outDir, 'index.html')).href}?view=crowd`;
  const outcomes = { saved: 0, walkedAwayCheck: 0, walkedAwayIntro: 0, walkedAwayPlay: 0, leftResult: 0 };
  const samples = [];
  let backwards = 0;

  await withChrome(async ({ open }) => {
    const game = await open(gameUrl);
    await game.eval('new Promise((resolve) => document.readyState === "complete" ? resolve(true) : addEventListener("load", () => resolve(true), { once: true }))');
    await game.eval('window.__soakRafFrames = 0; const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (callback) => raf((now) => { window.__soakRafFrames++; callback(now); });');
    await game.call('Performance.enable');
    const crowd = await open(crowdUrl);
    await crowd.eval('new Promise((resolve) => document.readyState === "complete" ? resolve(true) : addEventListener("load", () => resolve(true), { once: true }))');
    await game.call('Page.bringToFront');

    await waitFor(game, 'soak test API', (s) => Boolean(s), 10_000).catch(async (error) => {
      const ready = await game.eval('Boolean(window.earshot)');
      if (!ready) throw error;
    });
    const initial = await state(game);
    assert(initial.phase === 'attract', 'The game did not open on its attract screen.');
    const version = await game.call('Browser.getVersion');
    const chrome = version.product;

    for (let i = 0; i < RUNS; i++) {
      const { ending, backwards: flipped } = await runVisit(game, i);
      outcomes[ending]++;
      if (flipped) backwards++;
      checkErrors(game, 'Player page');
      checkErrors(crowd, 'Crowd page');
      console.log(`Visit ${i + 1}/${RUNS}: ${ending}${flipped ? ', backwards headset' : ''}`);

      if ((i + 1) % 20 === 0) {
        const sample = await collectSample(game, i + 1);
        assert(sample.heapBytes !== undefined && sample.domNodes !== undefined && sample.listeners !== undefined,
          `Performance metrics missing at visit ${i + 1}.`);
        assert(sample.savedScores === outcomes.saved, `Saved score count mismatch at visit ${i + 1}: ${sample.savedScores} !== ${outcomes.saved}.`);
        samples.push(sample);
        console.log(`Visits ${i + 1}/${RUNS}: heap ${(sample.heapBytes / 1024 / 1024).toFixed(2)} MB, ${sample.domNodes} DOM nodes, ${sample.listeners} listeners, ${sample.savedScores} scores`);
      }
    }

    checkErrors(game, 'Player page');
    checkErrors(crowd, 'Crowd page');
    assert(samples.length === Math.floor(RUNS / 20), `Expected ${Math.floor(RUNS / 20)} samples, got ${samples.length}.`);
    const report = markdownReport({
      date: new Date().toISOString().slice(0, 10),
      chrome,
      os: osName(),
      cpu: cpus()[0]?.model ?? 'Unknown',
      elapsedMs: Date.now() - startedAt,
      outcomes,
      backwards,
      samples,
    });
    await writeFile(join(process.cwd(), 'docs', 'booth-soak.md'), report, 'utf8');
    console.log(`Completed ${RUNS} visits in ${fmtDuration(Date.now() - startedAt)}. Report written to docs/booth-soak.md.`);
  }, { args: ['--js-flags=--expose-gc'] });
} finally {
  await rm(temp, { recursive: true, force: true, maxRetries: 5 });
}