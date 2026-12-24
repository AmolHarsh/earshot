/** Logical canvas size. Everything is drawn in these units and scaled to fit any booth screen. */
export const W = 1920;
export const H = 1080;

/** Directions are in degrees: 0 is straight ahead, minus is left, plus is right. */
export const AIM_MAX = 90;
/** Walkers only appear inside this arc, so every sound has one clear direction (nothing directly behind the player). */
export const ARC = 72;

export const TIMING = {
  introMs: 3000,
  /** Nobody moved the mouse for this long mid-run: they walked away, so reset for the next fan. */
  roundIdleMs: 14_000,
  resultsIdleMs: 30_000,
  savedMs: 6500,
} as const;

/**
 * The warm-up. Meet a walker you can see, then find one in the fog by ear.
 * The answer in the fog also tells us whether the headset is on the right way round.
 */
export const CHECK = {
  /** How far to the side the first walker stands, how close counts as facing it, and when to move on regardless. */
  meetAz: 28, meetDist: 4.6, meetDeg: 10, meetMs: 10_000,
  fogMs: 2200,
  az: 50, dist: 3.5, passDeg: 34, maxTries: 3, giveUpMs: 12_000, showMs: 1500,
} as const;

export const LOCATE = { trials: 4, limitMs: 7000, revealMs: 1900, gapMs: 450, dist: [4, 7] as const } as const;

export const FILTER = {
  trials: 4, limitMs: 8000, revealMs: 1900, gapMs: 450, dist: [4, 7] as const,
  /** Bells per trial, and how fast the walker moves sideways (degrees per second). */
  bells: [1, 1, 2, 2] as const,
  drift: [0, 5, 5, 8] as const,
  bellGapDeg: 38,
} as const;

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
