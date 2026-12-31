# Building a hearing game with AI that can't hear

Earshot is a game you play with your ears. I built it by directing AI coding agents, and none of them can hear.

That was the real problem to solve. An agent can write 3D sound code that compiles, passes its tests and looks right, while a person in the headset hears mush. So the first thing to build was not the game. It was a pair of ears for the agents.

## Step 1: Give the agent ears

`npm run ears` ([scripts/ear-lab.mjs](scripts/ear-lab.mjs)) opens Chrome, renders the game's real 3D footsteps, and records what reaches each ear.

It answers two questions with numbers:

1. **Does each direction sound different?** It measures how much earlier and louder a step arrives at the nearer ear, from far left to far right.
2. **Is that enough to play?** A "blind bot" gets the two ear signals and nothing else. No position, no screen. It turns its head until both ears match, exactly like a player, then takes its shot.

The first footstep sound let the bot get within 1.3° at worst. After changing the sound, it was within 1° in all 40 tries. That test came first, before the rest of the game was built.

## Step 2: Give it players

Balance is hard to judge without a crowd. So the tests include pretend listeners ([test/helpers.ts](test/helpers.ts)), from "first timer" to "pro". Each has its own hearing error, reaction time and habit of falling for the bell. They play whole runs through the real rules.

They caught a real problem: good players were finishing the last round too easily. It got more walkers, arriving faster.

Then I played it myself, and the estimates turned out to be wrong. The pretend player with the same hearing accuracy as me stopped all ten walkers. I stopped five. Two of the pretend listeners are now set from my runs, the ranks were moved to match, and the opening was rebuilt ([what changed](docs/METHODOLOGY.md#what-the-first-player-changed)).

The last round was still too hard for me after that. It now has at most two walkers at once, and its pace follows how the player is doing.

The second real player found what my ear test had missed. It proved that you can hear *where* a step comes from, but never asked if it was loud enough. Measured, the bells were much louder than the footsteps, and the last round started too quietly. Both are fixed, and the ear test now checks loudness too ([what changed](docs/METHODOLOGY.md#what-the-second-player-changed)).

Pretend players are good for finding mistakes. They do not replace people in headsets.

## Step 3: Give it hands and eyes

A small Chrome driver ([scripts/lib/chrome.mjs](scripts/lib/chrome.mjs)) plays the finished build with real mouse, touch and keyboard input and takes screenshots for the agent to look at. That is how these were found and fixed:

- The headset message was wider than its box.
- When a guess was far off, the walker was outside the picture, so the lightning lit up nothing.
- The storm lowered its quality on a perfectly fast PC, because the "slow computer" limit was set too close to a 50 Hz screen.

## Step 4: Two agents, one checking the other

| Who | Did what |
|---|---|
| **Junie** (JetBrains) | Separate pieces with a clear finish line, each from a written brief |
| **WebStorm** (JetBrains) | Code inspections over the source, tests and scripts. They found an unused method, three fields that should be read-only and a package missing from `package.json`, all now fixed. Run configurations for the game, the booth build and the tests are in `.idea` |
| **A general AI coding agent** | The core game, the test tools above, and the briefs and checks for Junie's work |

Every Junie job has three things in this repo: the [brief](.junie/tasks), the [project rules](.junie/guidelines.md) it had to follow, and the [full log](docs/junie-logs) of what it did.

**Example: the staff headset check.** The brief asked for a volume slider and three buttons that play footsteps in the left ear, both ears or the right ear. Junie built it in one go, with tests, and ran the ear lab on its own work.

Then the review measured the sound coming out of each button. Every side was correct, even with a player's headset set to "backwards". But pressing Left and then Right quickly played both at once, which would confuse the person using it to check a headset. That was fixed, and measured again.

**Example: keeping the mouse in the game.** A player's pointer slid out of the full screen. Junie got [a brief](.junie/tasks/04-mouse-capture.md) for one small piece: the part that asks the browser for the mouse, with six rules for when the browser says no, says yes late or never answers. It wrote [the piece](src/input/mouse-capture.ts) and its tests in one go. The review found one gap: if the browser never answered once, every later try failed as well. That was fixed, with a test, and the other agent wired it into the game.

**Example: two more kinds of footsteps.** Two walkers coming at once sounded the same. Junie got [a brief](.junie/tasks/05-two-more-footsteps.md) for a light step and a heavy one, with numbers to reach for loudness, pitch and length. It reached all of them in one go. But the brief itself was wrong: it asked for a light step so high that over half of its energy was above 6,000 Hz, which gets tiring. The review made that step softer and changed the test to match. A number an agent can reach is only as good as the reason behind it.

**Example: the long booth test.** Junie wrote [the script](scripts/booth-soak.mjs) that plays the finished game in Chrome at 32 times normal speed, but its connection dropped before the full run. The other agent picked it up from there, and the first full run froze around visitor 30. When the picture stuttered right after a shot, the round could end before the game had drawn the answer, and one error stopped everything. That is rare at normal speed, and it is exactly what ruins a day at a booth. The cause is fixed, a test recreates the stutter, and a single bad frame can no longer stop the game. Results are in [docs/booth-soak.md](docs/booth-soak.md).

## What to copy from this

- **Build the sense your agent is missing first.** Ours needed ears. Yours may need something else.
- **Test the risky part before the fun part.** The sound was proven before any screen was drawn.
- **Write briefs with a finish line.** "Done means" is the most useful heading in every brief here.
- **Measure what the user gets,** not what the code says.
