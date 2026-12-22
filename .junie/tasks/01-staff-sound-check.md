# Task 1: headset tools in the staff panel

Read `.junie/guidelines.md` first and follow it.

## Why
Earshot is played by ear, so the crew's most common job will be "I can't hear it" or "it's too loud". The staff panel (`src/booth/staff.ts`, opened with Ctrl+Alt+S or a 3-second hold in the top-left corner on touch) has only a sound on/off button today.

## What to build
1. A **Headset** section between Booth health and Controls with:
   - A volume slider, 0 to 100 in steps of 5, using `Engine.setVolume` / `getVolume` (0..1). Show the number next to it.
   - Three buttons, **Left ear**, **Both**, **Right ear**. Each plays three footsteps from hard left (-90°), straight ahead (0°) or hard right (+90°) through the same 3D path as the game. Add one small public method to `src/audio/engine.ts` for this. It must reuse the existing voices, not create new panner nodes, and must work when no game is running. It must ignore the "headset is on backwards" swap, so staff hear the true sides.
2. Remember the volume on this PC across reloads (key `earshot.v1.volume` through the `storage` object already passed in). Ignore values that are missing, not a number, or out of range. Apply it at start-up, before the first sound.
3. Pure helpers (parsing the stored volume, formatting) go in `src/booth/staff-metrics.ts` with tests in `test/staff-metrics.test.ts`.
4. Keyboard and screen-reader friendly: a real `<input type="range">` with a label, visible focus, no layout jump.

## Done means
- `npm run typecheck && npm test && npm run build` pass, and `npm run ears` still passes.
- No change to game rules or to the player's or crowd's screens. Do not commit.
