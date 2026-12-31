# Earshot

**Find the people walking in the fog, just by listening.**

A two-minute game for an esports event booth. You put on the headset and stand inside a storm cloud. All you see is fog. Somewhere around you, footsteps. Turn until they are dead ahead, click, and lightning shows how close you were. Behind you, a big screen shows the crowd everything you can't see.

### [Play it now](https://amolharsh.github.io/earshot/) (headphones on)

Or see [the player's and the crowd's screens together](https://amolharsh.github.io/earshot/?view=split).

Built for the Cloud9 x JetBrains "Sky's The Limit" Hackathon 2026, **Category 3: Event Mini Game**.

![A shot in Earshot: the lightning shows the walker 23 degrees left of the crosshair](docs/img/answer.png)

| What the player sees | What the crowd sees |
|---|---|
| ![Only fog](docs/img/player.png) | ![The crowd screen with walkers, the bell and the player's aim](docs/img/crowd.png) |

## Why hearing

Hearing where someone is before you see them is a core skill in tactical shooters. Aim trainers work on your eyes and hands. Earshot works on your ears.

It is a skill that can be trained. In a [2019 Imperial College London study](https://doi.org/10.1038/s41598-019-54811-w), people got better at placing virtual sounds after a few 12-minute sessions in which they were shown the right answer each time. The group whose sound also moved as they turned improved the most. Earshot works the same way: the sound turns with your aim, and every shot shows the answer.

It also makes a better booth. In most booth games the crowd watches someone else have fun. Here the crowd knows something the player doesn't.

## How it plays

1. **Practice.** Three short steps, no points. You see a walker and hear the steps change as you turn to face it. Then the fog closes, and a meter for each ear helps you find the next one. Then you do it by ear alone. The first two wait until you have turned and clicked. The last answer is also a headset check: point at the mirror image twice and the game knows the headset is on backwards, and swaps the sides for you.
2. **Find them.** One walker at a time. Look at the sound and click.
3. **Ignore the bell.** You hear the bell and the footsteps in turn, then both together in the fog. Only footsteps count.
4. **They're coming.** Thirty seconds, up to ten walkers, never more than two at once. It speeds up as you stop them and eases off when one gets through. Louder and faster means closer. They walk in three different ways (boots, a light tap, a heavy dragging foot), and two at once never sound alike.

Each round starts when you click, so there is time to read.

Then one number to tell your friends: **"my ears miss by 6°"**, a map of every shot, which ear is weaker, and one tip.

**Too loud for a headset?** Pick *Let a friend guide you*. Your friend reads the big screen and shouts the hour ("two o'clock!") while you play blind. It has its own leaderboard, and it means people who can't hear the footsteps can still play.

![The practice: a walker in plain sight, with a meter for each ear](docs/img/warm-up.png)

Best with headphones and a mouse. Touch and keyboard (arrow keys and space) work too. No sign-in. Played before? Skip the practice.

## Run it

Needs [Node 22](https://nodejs.org) or newer.

```bash
npm ci
npm run booth
```

- Player: http://127.0.0.1:4173
- Crowd screen, in a second window on the second monitor: http://127.0.0.1:4173/?view=crowd
- Both on one display: http://127.0.0.1:4173/?view=split

`npm run build` makes a single file, `dist/index.html`, with everything inside. It opens straight from disk with no Wi-Fi. **Use headphones**: the direction is lost on speakers.

## Built for a booth

- **No network at all.** The two windows talk to each other on the same PC. Scores are kept in the browser and survive a restart.
- **Clean start for every player.** Scores, headset swap and sounds all reset. Someone who walks away is cleared within 25 seconds.
- **The mouse stays in the game.** It cannot slide off the screen or onto the crowd's monitor. Esc lets go and pauses.
- **Staff panel:** Ctrl+Alt+S, or hold the top-left corner for three seconds on touch. Set the volume, test each ear of the headset, or take a single name off the board.
- **Today's board only**, back to empty at midnight. Players type a first name or gamertag, up to 10 letters, and nothing else. Offensive names are replaced. Staff can export a spreadsheet.
- **Slower PC?** The storm gets softer, not the game slower.

## How we know the sound works

`npm run ears` renders the game's real 3D footsteps in Chrome and measures them the way two ears would. Then a player with no eyes gets only those two ear signals and has to find the walker. After three footsteps it was within 1° in all 40 tries. The same test runs for each of the three kinds of footsteps from the farthest distance, where the worst of 120 tries missed by 1.3°. People are less exact than that, but it shows the direction really is in the sound. It also checks loudness: the farthest footstep stays within 10 dB of the nearest, and a bell never drowns the step beside it.

`npm test` covers the rules, scoring, leaderboard and sounds, and plays 1,000 pretend visitors in a row.

## How it's made

TypeScript, WebGL, canvas and Web Audio. No game engine, no libraries at run time, and no image or sound files: the storm is one shader, the characters are drawn in code, and every sound is generated from maths. All names, art and sounds are original.

| Folder | What's in it |
|---|---|
| `src/core` | The rules, with no screen or clock, so tests can play them |
| `src/audio` | The generated sounds and the 3D engine |
| `src/render` | Storm, characters, player and crowd screens |
| `src/booth` | Leaderboard, link between windows, staff panel |

### Tools

- **WebStorm**: its code inspections checked the source, tests and scripts, and what they found is fixed. Run configurations for the game, the booth build and the tests are in `.idea/runConfigurations`.
- **Junie**, JetBrains' coding agent: builds separate pieces from written briefs. The briefs are in [`.junie/tasks`](.junie/tasks), its rules in [`.junie/guidelines.md`](.junie/guidelines.md) and its full logs in [`docs/junie-logs`](docs/junie-logs).
- The core game was built with a general AI coding agent, which also drafted Junie's briefs and checked its work.

How AI that can't hear built a game about hearing: [AI_SHOWCASE.md](AI_SHOWCASE.md). Design decisions: [docs/METHODOLOGY.md](docs/METHODOLOGY.md).

## License

[MIT](LICENSE)
