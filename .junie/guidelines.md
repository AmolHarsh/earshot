# Earshot: guidelines for Junie

Earshot is a two-minute hearing game for an esports event booth (Cloud9 x JetBrains hackathon, Category 3). The player sees only fog and finds walkers by 3D sound in a headset, while a second screen shows the crowd everything. It must run all day on one booth PC with no Wi-Fi.

## Stack
- TypeScript (strict), Vite, WebGL for the storm, canvas 2D for everything else, Web Audio for sound. No game engine, no runtime dependencies, no asset files.
- Tests: Vitest (`npm test`). Type check: `npm run typecheck`. Build: `npm run build` (one self-contained `dist/index.html` that also runs from `file://`).
- `npm run ears` renders the real 3D sound in headless Chrome and checks that direction can be heard.

## Layout
- `src/core/`: pure game rules (rounds, scoring, session state machine, coaching). No DOM, no timers: time is always passed in as `now` (ms).
- `src/input/`: keeps the mouse inside the game while someone plays.
- `src/audio/`: `synth.ts` makes every sound from maths (pure functions); `engine.ts` places them around the player.
- `src/booth/`: leaderboard in localStorage, the channel between windows, staff tools.
- `src/render/`: drawing only. Reads state, never changes the rules.
- `src/main.ts`: wires input, sound, drawing and the loop. `?view=crowd` is the crowd screen, `?view=split` shows both on one display.
- `scripts/lib/chrome.mjs`: a tiny Chrome driver for browser checks. `test/helpers.ts`: pretend listeners who play whole runs.

## Rules
- The player's screen must never hint at where a walker is before a shot. Only sound may. The one exception is the practice: its first walker is there to be seen, and its second comes with a meter for each ear.
- Booth first: every run resets cleanly, nothing grows without bound, nothing needs the network.
- Keep rules in `src/core` testable with a fake clock; add or update tests with every logic change.
- Original names, artwork and sounds only. Do not reference or recreate any game publisher's content.
- Player data is a nickname of up to 10 letters (`src/core/names.ts`) and hearing results. Never ask for full names, emails or photos.
- Plain, short English on screen, large and high contrast. No em dashes in on-screen text.
- Before finishing a task `npm run typecheck && npm test` must pass. Do not commit.
