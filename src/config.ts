/** Logical canvas size. Everything is drawn in these units and scaled to fit any booth screen. */
export const W = 1920;
export const H = 1080;

/** Directions are in degrees: 0 is straight ahead, minus is left, plus is right. */
export const AIM_MAX = 90;
/** Walkers only appear inside this arc, so every sound has one clear direction (nothing directly behind the player). */
export const ARC = 72;

/** How loud things are. The ear lab (`npm run ears`) checks these with the real 3D sound. */
export const SOUND = {
  /** Distance fall-off. Gentle enough that a walker at the far end of the last round is still easy to hear. */
  refDist: 3, rolloff: 0.5,
  /** A bell rings on where a step is over at once, so at the same level it drowns the steps. */
  bell: 0.34,
  /** A bell fades in over its first rings instead of starting at full strength. */
  bellFadeIn: [0.45, 0.7, 1] as const,
} as const;

export const TIMING = {
  /** A round card stays up until the player clicks. This is the shortest it shows, so a stray click cannot skip it. */
  cardMinMs: 900,
  /** One loop of what the next round sounds like. */
  previewMs: 4200,
  /** Nobody moved the mouse for this long mid-run: they walked away, so reset for the next fan. */
  roundIdleMs: 14_000,
  /** Practice and round cards allow longer, because people stop to read. */
  readIdleMs: 25_000,
  /** The mouse was let go mid-run (Esc, or another window) and nobody came back. */
  pausedMs: 20_000,
  resultsIdleMs: 30_000,
  savedMs: 6500,
} as const;

/**
 * The practice, in three steps: a walker you can see, one hidden in the fog with a meter for each ear, and one by ear alone.
 * The first two wait for the player to click, because the click is half of what they teach.
 * The last answer also tells us whether the headset is on the right way round.
 */
export const CHECK = {
  /** How far to the side the first two walkers stand, and how close counts as facing them. */
  meetAz: 28, meetDist: 4.6, meetDeg: 10,
  guideAz: 40, guideDist: 4.6,
  fogMs: 2600,
  /** The last one stands as far away as anything in the game, so whoever hears it has the volume right for the rest. */
  az: 50, dist: 14, passDeg: 34, maxTries: 3, giveUpMs: 20_000, showMs: 1700,
} as const;

export const LOCATE = { trials: 4, limitMs: 7000, revealMs: 1900, gapMs: 450, dist: [4, 7] as const } as const;

export const FILTER = {
  trials: 4, limitMs: 8000, revealMs: 1900, gapMs: 450, dist: [4, 7] as const,
  /** Bells per trial, and how fast the walker moves sideways (degrees per second). */
  bells: [1, 1, 1, 2] as const,
  drift: [0, 5, 5, 8] as const,
  bellGapDeg: 38,
  /** The footsteps come first and alone. Two bells take turns, evenly spaced, so they never ring together. */
  bellAfterMs: 900, bellEveryMs: 1500,
} as const;

/** How a walker walks, so two at once can be told apart by ear: heel and toe, one quick light tap, or a heavy thud with a dragging foot. */
export const GAITS = ['boots', 'light', 'heavy'] as const;
export type Gait = (typeof GAITS)[number];

/**
 * The last round follows the player. It starts calm, speeds up as walkers are stopped, and eases off when one gets through.
 * Each pair below runs from the calm start to full pace.
 */
export const SURVIVE = {
  ms: 30_000,
  startDist: 14,
  tagDist: 1.3,
  /** Time a walker needs to reach you. */
  walkMs: [12_000, 6000] as const,
  /** Time between walkers. */
  gapMs: [4000, 1300] as const,
  walkers: 10,
  /** Time between steps, from far away to right in front of you: faster really does mean closer. */
  stepMs: [500, 290] as const,
  /** How many can be out there together, once the first one has been dealt with. The first always comes alone. */
  maxAtOnce: 2,
  /** How many stops one walker getting through takes back from the pace. */
  easeOff: 2,
  /** How close a shot has to be, in degrees. */
  hitDeg: [24, 13] as const,
  cooldownMs: 600,
} as const;

/** Extra listening time when a friend is calling the direction out loud. */
export const DUO_EXTRA_MS = 3000;

export const SCORE = {
  perfectDeg: 3,
  zeroDeg: 40,
  accuracy: 700,
  speed: 300,
  fastMs: 1200,
  slowMs: 6000,
  surviveHit: 200,
  surviveAim: 150,
  surviveFar: 150,
  tagPenalty: 100,
} as const;

/** Hearing ranks, lowest to highest, by total score. */
export const TIERS = [
  { name: 'Lost in the Fog', min: 0 },
  { name: 'Tuned In', min: 2000 },
  { name: 'Sharp Ears', min: 5000 },
  { name: 'Bat Sense', min: 8500 },
  { name: 'Human Sonar', min: 11500 },
] as const;
