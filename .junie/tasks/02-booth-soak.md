# Task 2: booth soak test in a real browser

Read `.junie/guidelines.md` first and follow it.

## Why
Category 3 asks for a clean reset between players and steady performance under long use. `test/session.test.ts` already plays 1,000 pretend players against the rules. Prove the same for the real thing: the built game, drawing and making sound in Chrome.

## What to build
`scripts/booth-soak.mjs`, run with `npm run soak` (options: `--runs N`, default 120):
- Build with `vite build --mode soak` into a temporary folder and open it from `file://` using `scripts/lib/chrome.mjs`. That build exposes `window.earshot` (see the end of `src/main.ts`) and accepts `?timeScale=` up to 32. No new dependencies.
- Play full visits with real mouse events: start, headset check, three rounds, initials, save. Use `earshot.clientForAim(degrees)` and `earshot.clientFor(buttonId)` for positions, and walker directions from `earshot.session.sources`, with some error added. Mix in people who walk away mid-run, people who leave the result card, and headsets worn backwards.
- After every visit check the game is back on a clean start screen: phase `attract`, no round, no sources, headset swap off. Fail loudly if not.
- Every 20 visits record, after a forced garbage collection: JS heap, DOM nodes, JS event listeners (`Performance.getMetrics`), and saved scores.
- Watch the crowd screen too: keep a second tab open on `?view=crowd` for the whole test and check it has no page errors.
- Use the time scale so the default finishes in about 5 minutes, and state it in the report.
- Write `docs/booth-soak.md`: date, Chrome version, OS and CPU model only, visits, mix of endings, a table of samples, and a two-sentence plain-English verdict that only claims what was measured.

## Done means
- `npm run typecheck && npm test` pass, and `npm run build` output contains no test hook (`window.earshot`).
- One full default run has been completed and its real report is in `docs/booth-soak.md`. Do not commit.
