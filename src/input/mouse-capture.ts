export interface MouseCaptureOptions {
  element: HTMLElement;
  /** How far the mouse moved sideways, in CSS pixels. Only called while captured. */
  onMove(dx: number): void;
  /** The browser let go without us asking: the player pressed Esc or switched window. */
  onLost(): void;
}

type PointerLockRequest = () => void | Promise<void>;
type CaptureAttempt = {
  promise: Promise<boolean>;
  resolve(value: boolean): void;
  timeout: ReturnType<typeof setTimeout>;
  abandoned: boolean;
};

export class MouseCapture {
  readonly supported: boolean;

  private readonly element: HTMLElement & { requestPointerLock?: PointerLockRequest };
  private readonly onMove: MouseCaptureOptions['onMove'];
  private readonly onLost: MouseCaptureOptions['onLost'];
  private isActive = false;
  private pending: CaptureAttempt | undefined;
  private abandonedAttempt: CaptureAttempt | undefined;
  private releaseOnLock = false;

  constructor(options: MouseCaptureOptions) {
    this.element = options.element as HTMLElement & { requestPointerLock?: PointerLockRequest };
    this.onMove = options.onMove;
    this.onLost = options.onLost;
    this.supported = typeof this.element.requestPointerLock === 'function';

    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    document.addEventListener('pointerlockerror', this.handlePointerLockError);
    document.addEventListener('mousemove', this.handleMouseMove);
  }

  get active(): boolean {
    return this.isActive;
  }

  capture(): Promise<boolean> {
    if (!this.supported) return Promise.resolve(false);
    if (this.isActive || document.pointerLockElement === this.element) {
      this.isActive = true;
      return Promise.resolve(true);
    }
    if (this.pending) return this.pending.promise;
    // we want the mouse again, so a late yes to an earlier request is welcome after all
    this.releaseOnLock = false;
    this.abandonedAttempt = undefined;

    let resolve!: (value: boolean) => void;
    const promise = new Promise<boolean>((complete) => {
      resolve = complete;
    });
    const attempt: CaptureAttempt = {
      promise,
      resolve,
      timeout: setTimeout(() => {
        attempt.abandoned = true;
        this.abandonedAttempt = attempt;
        this.releaseOnLock = true;
        this.finishAttempt(attempt, false);
      }, 1000),
      abandoned: false,
    };
    this.pending = attempt;

    try {
      const request = this.element.requestPointerLock;
      if (!request) {
        this.finishAttempt(attempt, false);
        return promise;
      }
      const result = request.call(this.element);
      if (result && typeof result.then === 'function') {
        Promise.resolve(result).then(
          () => this.handleRequestSuccess(attempt),
          () => this.handleRequestFailure(attempt),
        );
      }
    } catch {
      this.finishAttempt(attempt, false);
    }

    return promise;
  }

  release(): void {
    if (this.pending) {
      const attempt = this.pending;
      attempt.abandoned = true;
      this.abandonedAttempt = attempt;
      this.releaseOnLock = true;
      this.finishAttempt(attempt, false);
    }

    if (this.isActive || document.pointerLockElement === this.element) {
      this.isActive = false;
      if (document.pointerLockElement === this.element) {
        this.releaseOnLock = false;
        document.exitPointerLock?.();
      } else {
        this.releaseOnLock = true;
      }
    }
  }

  private readonly handlePointerLockChange = (): void => {
    if (document.pointerLockElement === this.element) {
      if (this.releaseOnLock) {
        this.releaseOnLock = false;
        this.abandonedAttempt = undefined;
        document.exitPointerLock?.();
        return;
      }
      this.isActive = true;
      if (this.pending) this.finishAttempt(this.pending, true);
      return;
    }

    if (this.isActive) {
      this.isActive = false;
      this.onLost();
    }
  };

  private readonly handlePointerLockError = (): void => {
    this.abandonedAttempt = undefined;
    this.releaseOnLock = false;
    if (this.pending) this.finishAttempt(this.pending, false);
  };

  private readonly handleMouseMove = (event: Event): void => {
    if (!this.isActive) return;
    const dx = (event as MouseEvent).movementX;
    if (!Number.isFinite(dx) || dx === 0) return;
    this.onMove(Math.max(-300, Math.min(300, dx)));
  };

  private handleRequestSuccess(attempt: CaptureAttempt): void {
    if (attempt.abandoned) {
      if (this.abandonedAttempt !== attempt) return;
      this.abandonedAttempt = undefined;
      if (document.pointerLockElement === this.element) {
        this.releaseLateLock();
      } else {
        this.releaseOnLock = true;
      }
      return;
    }
    if (this.pending !== attempt) return;
    this.isActive = true;
    this.finishAttempt(attempt, true);
  }

  private handleRequestFailure(attempt: CaptureAttempt): void {
    if (attempt.abandoned) {
      if (this.abandonedAttempt === attempt) {
        this.abandonedAttempt = undefined;
        this.releaseOnLock = false;
      }
      return;
    }
    this.finishAttempt(attempt, false);
  }

  private releaseLateLock(): void {
    this.abandonedAttempt = undefined;
    this.releaseOnLock = false;
    this.isActive = false;
    document.exitPointerLock?.();
  }

  private finishAttempt(attempt: CaptureAttempt, result: boolean): void {
    if (this.pending !== attempt) return;
    clearTimeout(attempt.timeout);
    this.pending = undefined;
    attempt.resolve(result);
  }
}