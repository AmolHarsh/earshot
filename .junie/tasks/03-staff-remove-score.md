# Task 3: let staff remove one score

Read `.junie/guidelines.md` first and follow it.

## Why
Players can now type a name of up to 10 letters, and it goes straight onto a big public screen. `src/core/names.ts` replaces well-known offensive words, but no list catches everything. Today the crew's only tool is "Clear today's board", which wipes everyone's score to get rid of one.

## What to build
1. In `Leaderboard` (`src/booth/leaderboard.ts`), a `remove(id: string): boolean` method that deletes one entry and saves, and returns whether it found it.
2. In the staff panel (`src/booth/staff.ts`), a **Latest scores** section showing today's five most recent scores, newest first: name, score, and a **Remove** button for each. It updates when the panel opens and after a removal. Show "No scores yet today." when empty.
3. Remove asks once before deleting, in the same way as "Clear today's board" (the button changes to "Yes, remove"). Only one row can be waiting for confirmation at a time.
4. After removing, tell the other window with `options.channel.send({ type: 'scores' })` so the crowd screen updates at once.
5. Names are typed by the public: always write them with `textContent`, never `innerHTML`.
6. The panel must still fit on a 1280 x 720 screen by scrolling, with every button reachable by keyboard.

## Done means
- Tests in `test/leaderboard.test.ts`: removes only the chosen score, returns false for an unknown id, survives a reload.
- `npm run typecheck && npm test && npm run build` pass. No change to game rules or to the player's or crowd's screens. Do not commit.
