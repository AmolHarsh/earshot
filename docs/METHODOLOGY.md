# How Earshot was designed

## The problem

An event booth has three groups to please at once: the player, the people waiting, and the crew who run it all day. Most booth games serve the player and leave the queue looking at someone's back. And most esports skill games test the same thing: how fast you can click what you see.

## The idea

Take away the player's eyes and give them to the crowd. The player hears footsteps in 3D and has to point at them. The crowd sees the answer the whole time. That one change trains a skill aim trainers leave out, and turns the queue into an audience that knows more than the player does.

## Decisions, and why

| Decision | Why |
|---|---|
| Sound turns with your aim | In a [2019 study](https://doi.org/10.1038/s41598-019-54811-w), people whose sound moved as they turned improved most at placing virtual sounds. It also means a sound you look at is equally loud in both ears, which anyone can understand. |
| Every shot shows the answer | You learn from the gap between where you pointed and where it was. The lightning makes that the best moment of the game, not a statistic. |
| Walkers only appear in the front half | Front and back are easy to mix up on headphones. Leaving out the back keeps every answer fair. |
| See first, then hear | The practice shows a walker while you hear it, then takes away the picture, then the meter. It came from the first two players (below). |
| The practice and every round wait for a click | Clicking is half of the game, so the first two practice steps cannot be passed without it, and every round waits until you are ready. |
| The last practice step is as far away as any walker in the game | If you can hear that one, your volume is right for everything after it. It is also the headset check. |
| The headset check is part of playing | It finds a swapped headset, the one mistake that would ruin the whole run. |
| One headline number, in degrees | "My ears miss by 6°" is easy to say and easy to beat. |
| A caller mode | Halls are loud, and not everyone can hear the footsteps. With a friend calling the hour, the same game becomes a test of clear communication. |
| Two walkers at once never sound alike | With the same steps coming from two sides, you cannot tell which is which. Boots, a light tap and a heavy dragging foot are easy to tell apart, and equally loud, so loudness still means distance. |
| Speed only pays if you are accurate | Otherwise fast guessing beats listening. |
| Directions are planned, not random | Every player gets two walkers on each side per round, always switching sides, so the leaderboard rewards hearing and not luck. |

## What the first player changed

I was the first person to play it. My first try was confusing and my second went much better. The scores agreed:

| | First try | Second try |
|---|---|---|
| Average miss | 20.8° | 6.1° |
| Walkers stopped in the last round | 1 of 10 | 5 of 10 |
| Points | 1,773 | 5,596 |

At a booth most people only get one try, so the second try had to become the first. Four changes came out of it:

- The game used to open in solid fog, where nothing shows that moving the mouse turns your head. Now you see the first walker, with a meter for each ear, before the fog closes.
- "Turn until both ears sound the same" was only explained after a wrong answer. Now it is the first thing you learn.
- You hear the bell before the round where you have to ignore it.
- The first walkers in the last round came slower and were easier to hit.

That last change was not enough: when I came back to it, the last round was still too hard. It used to speed up on a fixed clock, even for someone already struggling. Now it follows the player. The first walker comes alone, there are never more than two at once, the pace rises as you stop them, and it eases off when one gets through.

## What the second player changed

The second player had never seen the game, and says their hearing is excellent. They liked the idea and got stuck in several places. Each complaint had a cause I could measure or find in the code:

| What they told me | What was wrong | What changed |
|---|---|---|
| Two bells suddenly rang together, and it was too much | One ring carried about 8 dB more energy than a footstep, and two bells could land on the same moment | A bell is now softer than a step and fades in. The footsteps come first. Only the last try has two bells, and they take turns |
| It was not clear that you have to click. Someone had to tell them | The practice moved on after ten seconds, clicked or not | It waits for the click, and shows a mouse button being pressed when it is time |
| They did not know whether to keep their eyes open | Nothing said so | The game says it: your eyes can't help you find them, but keep them open to see how close you were |
| The pointer slid out of the full screen | The pointer was never held | The game holds the mouse while you play |
| By the last round they were guessing the instructions | Round titles left after three seconds | They stay until you click, and play what is coming |
| They could not hear the footsteps in the last round | Walkers started 15 dB quieter than a close one, and loud thunder after every hit covered the next steps | The farthest step is now 9 dB below the nearest, and the thunder in that round is short and soft |

Two more things changed on the way. The last round said that fast steps mean close, but the steps never sped up. Now they do. And two walkers coming at once used to sound the same. Now each has its own way of walking.

I had tested that you can hear *where* a step is, and never whether it was loud enough. `npm run ears` now checks both.

These are two people, not a study. They showed where to look, and more players will show whether it worked.

## How it was checked

- **Can you really hear the direction?** `npm run ears` renders the real 3D sound and measures the difference between the two ears, then has a player with no eyes find walkers from that alone, near and far. It also compares how loud the near steps, far steps and bells are.
- **Is the scoring fair?** Pretend listeners from "first timer" to "pro" play whole runs in the tests, and each lands in the rank meant for them. Two of them are set from real runs; the faster two are still estimates.
- **Does it reset cleanly?** The tests play 1,000 visitors in a row and check for a clean start each time.
- **Is the player's screen honest?** While the fog is closed, the storm is drawn without any information about where walkers are, so there is nothing to spot.
