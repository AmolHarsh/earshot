# Task 5: two more kinds of footsteps

Read `.junie/guidelines.md` first and follow it.

## Why
In the last round two walkers can come at once. They sound the same, so a player cannot tell which step belongs to whom. Each walker should have its own way of walking. This task is only the sound; choosing who gets which is done separately.

## What to build
In `src/audio/synth.ts`, give `footstep` a third argument: `footstep(sr: number, seed: number, gait: Gait = 'boots'): Float32Array`. `Gait` is already in `src/config.ts`.

- **`boots`**: today's sound. The samples must stay exactly the same as now, for every seed.
- **`light`**: one quick, crisp tap, like a hard heel on metal. A single hit, no toe after it. Higher than the boots.
- **`heavy`**: a deep thud, then a foot dragging over the metal deck: a short scrape that rises and dies away. Lower than the boots.

Use the helpers already in the file, and add one if you need it. Every sound is made from maths with a seed: small differences between seeds, nothing else random. Both should sound like someone walking on the same metal deck, not like a bell, a beep or static.

## Numbers to reach
Measured at 48 kHz, for every seed from 1 to 12. "Loudness" is the A-weighted energy of the loudest 100 ms, in dB, compared with `boots` at the same seed.

| | `light` | `heavy` |
|---|---|---|
| Loudness, compared with `boots` | within 2 dB | within 2 dB |
| Spectral centroid, compared with `boots` | at least 1.4 times | at most 0.7 times |
| Time until 90% of the energy is out | under 60 ms | 130 to 300 ms |
| Share of energy below 1,200 Hz | at least 10% | at least 10% |
| Share of energy above 3,000 Hz | at least 10% | at least 10% |

The two shares matter most: the ear uses the low part for the tiny time gap between the ears, and the high part for the shadow of the head. A step without both cannot be placed.

Also: peak at most 0.9, no bad numbers, at most 0.45 seconds long, and faded to silence at the end (last sample below 0.01).

## Done means
- Tests in `test/synth.test.ts` for every number above, with the measuring code in the test file. Do not loosen a number to make a test pass.
- A test that `footstep(sr, seed)` and `footstep(sr, seed, 'boots')` are the same samples.
- Only `src/audio/synth.ts` and `test/synth.test.ts` change. No new packages.
- `npm run typecheck && npm test` pass. Do not commit.

## Changed afterwards
The brief asked for a `light` step much higher than the boots, and Junie delivered that. Over half of its energy was above 6,000 Hz, which is tiring to hear again and again, so the tap was made softer by hand. The centroid number for `light` no longer applies. Instead it must have at most half the low thump of the boots and no more above 6,000 Hz than they have.
