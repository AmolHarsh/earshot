# Task 4: keep the mouse inside the game

Read `.junie/guidelines.md` first and follow it.

## Why
A new player turned far to one side and the mouse pointer slid out of the full-screen game. At a booth it is worse: the crowd screen is a second monitor, so the pointer can wander onto it. Browsers solve this with the [Pointer Lock API](https://developer.mozilla.org/en-US/docs/Web/API/Pointer_Lock_API): the pointer disappears and the page only gets how far the mouse moved.

This task is only the small piece that talks to the browser. Pausing the game, the messages and the wiring in `src/main.ts` are done separately.

## What to build
A new file, `src/input/mouse-capture.ts`, with a class and nothing else exported except its options type:

```ts
export interface MouseCaptureOptions {
  element: HTMLElement;
  /** How far the mouse moved sideways, in CSS pixels. Only called while captured. */
  onMove(dx: number): void;
  /** The browser let go without us asking: the player pressed Esc or switched window. */
  onLost(): void;
}
export class MouseCapture {
  readonly supported: boolean;
  get active(): boolean;
  /** Ask for the mouse. Call it from a click. Resolves true once we have it, false if the browser says no. Never rejects. */
  capture(): Promise<boolean>;
  /** Give the mouse back on purpose. Does not call onLost. */
  release(): void;
}
```

1. `supported` is false when the element has no `requestPointerLock`; then `capture()` resolves false and nothing throws.
2. Older browsers return nothing from `requestPointerLock()`, newer ones return a promise that can reject. Handle both, and the `pointerlockchange` and `pointerlockerror` events. One `capture()` call resolves exactly once.
3. Calling `capture()` while already captured resolves true at once. Calling it twice before the browser answers must not ask twice: both calls get the same answer.
4. If `release()` is called while a request is still waiting, the mouse must not stay captured when the browser says yes late.
5. Some browsers now and then report one wild jump while captured. Limit each `dx` to plus or minus 300, and ignore zero.
6. If the browser never answers, `capture()` resolves false after one second. A yes that arrives after that is given straight back.

## Done means
- Tests in `test/mouse-capture.test.ts` for each numbered point, using a fake element and fake timers. jsdom has no pointer lock, so the test sets `document.pointerLockElement` itself.
- No other source file changes. No new packages.
- `npm run typecheck && npm test` pass. Do not commit.
