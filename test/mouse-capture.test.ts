import { MouseCapture } from '../src/input/mouse-capture';

type LockRequest = () => void | Promise<void>;

function makeElement(requestPointerLock?: LockRequest) {
  const element = document.createElement('div');
  if (requestPointerLock) Object.defineProperty(element, 'requestPointerLock', { value: requestPointerLock });
  return element as HTMLElement & { requestPointerLock?: LockRequest };
}

function setPointerLockElement(element: Element | null) {
  Object.defineProperty(document, 'pointerLockElement', {
    configurable: true,
    value: element,
  });
}

function pointerLockChange() {
  document.dispatchEvent(new Event('pointerlockchange'));
}

function pointerLockError() {
  document.dispatchEvent(new Event('pointerlockerror'));
}

function mouseMove(movementX: number) {
  const event = new MouseEvent('mousemove');
  Object.defineProperty(event, 'movementX', { value: movementX });
  document.dispatchEvent(event);
}

describe('MouseCapture', () => {
  beforeEach(() => {
    vi.useRealTimers();
    setPointerLockElement(null);
    Object.defineProperty(document, 'exitPointerLock', {
      configurable: true,
      value: vi.fn(() => {
        setPointerLockElement(null);
        pointerLockChange();
      }),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    const testDocument = document as unknown as {
      pointerLockElement?: Element | null;
      exitPointerLock?: () => void;
    };
    delete testDocument.pointerLockElement;
    delete testDocument.exitPointerLock;
  });

  it('reports unsupported elements and safely resolves capture as false', async () => {
    const capture = new MouseCapture({ element: makeElement(), onMove: vi.fn(), onLost: vi.fn() });

    expect(capture.supported).toBe(false);
    await expect(capture.capture()).resolves.toBe(false);
    expect(capture.active).toBe(false);
  });

  it('waits for pointerlockchange with a legacy void request and reports browser loss', async () => {
    const onLost = vi.fn();
    const element = makeElement(vi.fn());
    const capture = new MouseCapture({ element, onMove: vi.fn(), onLost });
    const result = capture.capture();

    expect(capture.supported).toBe(true);
    expect(element.requestPointerLock).toHaveBeenCalledTimes(1);
    setPointerLockElement(element);
    pointerLockChange();
    await expect(result).resolves.toBe(true);
    expect(capture.active).toBe(true);

    setPointerLockElement(null);
    pointerLockChange();
    expect(capture.active).toBe(false);
    expect(onLost).toHaveBeenCalledTimes(1);
  });

  it('accepts a successful request promise and handles promise and event failures', async () => {
    const successfulElement = makeElement(() => Promise.resolve());
    const successful = new MouseCapture({ element: successfulElement, onMove: vi.fn(), onLost: vi.fn() });
    await expect(successful.capture()).resolves.toBe(true);

    const rejectedElement = makeElement(() => Promise.reject(new Error('denied')));
    const rejected = new MouseCapture({ element: rejectedElement, onMove: vi.fn(), onLost: vi.fn() });
    await expect(rejected.capture()).resolves.toBe(false);

    const throwingElement = makeElement(() => {
      throw new Error('denied');
    });
    const throwing = new MouseCapture({ element: throwingElement, onMove: vi.fn(), onLost: vi.fn() });
    await expect(throwing.capture()).resolves.toBe(false);

    const erroredElement = makeElement(vi.fn());
    const errored = new MouseCapture({ element: erroredElement, onMove: vi.fn(), onLost: vi.fn() });
    const result = errored.capture();
    pointerLockError();
    await expect(result).resolves.toBe(false);
  });

  it('coalesces requests and returns true immediately when already captured', async () => {
    const request = vi.fn();
    const element = makeElement(request);
    const capture = new MouseCapture({ element, onMove: vi.fn(), onLost: vi.fn() });
    const first = capture.capture();
    const second = capture.capture();

    expect(second).toBe(first);
    expect(request).toHaveBeenCalledTimes(1);
    setPointerLockElement(element);
    pointerLockChange();
    await expect(first).resolves.toBe(true);

    const alreadyCaptured = capture.capture();
    await expect(alreadyCaptured).resolves.toBe(true);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('releases a lock that arrives after release was requested', async () => {
    const exitPointerLock = document.exitPointerLock;
    const onLost = vi.fn();
    const element = makeElement(vi.fn());
    const capture = new MouseCapture({ element, onMove: vi.fn(), onLost });
    const result = capture.capture();
    capture.release();

    await expect(result).resolves.toBe(false);
    setPointerLockElement(element);
    pointerLockChange();
    expect(exitPointerLock).toHaveBeenCalledTimes(1);
    expect(capture.active).toBe(false);
    expect(onLost).not.toHaveBeenCalled();
  });

  it('releases a promise-backed lock that succeeds after release', async () => {
    let resolveRequest!: () => void;
    const request = new Promise<void>((resolve) => {
      resolveRequest = resolve;
    });
    const exitPointerLock = document.exitPointerLock;
    const element = makeElement(() => request);
    const capture = new MouseCapture({ element, onMove: vi.fn(), onLost: vi.fn() });
    const result = capture.capture();
    capture.release();

    await expect(result).resolves.toBe(false);
    setPointerLockElement(element);
    resolveRequest();
    await Promise.resolve();
    expect(exitPointerLock).toHaveBeenCalledTimes(1);
    expect(capture.active).toBe(false);
  });

  it('clamps captured horizontal movement and ignores zero or uncaptured movement', async () => {
    const onMove = vi.fn();
    const element = makeElement(vi.fn());
    const capture = new MouseCapture({ element, onMove, onLost: vi.fn() });
    mouseMove(40);
    expect(onMove).not.toHaveBeenCalled();

    const result = capture.capture();
    setPointerLockElement(element);
    pointerLockChange();
    await expect(result).resolves.toBe(true);

    mouseMove(500);
    mouseMove(-450);
    mouseMove(0);
    expect(onMove.mock.calls).toEqual([[300], [-300]]);
  });

  it('times out after one second and releases a late lock', async () => {
    vi.useFakeTimers();
    const exitPointerLock = document.exitPointerLock;
    const element = makeElement(vi.fn());
    const capture = new MouseCapture({ element, onMove: vi.fn(), onLost: vi.fn() });
    const result = capture.capture();

    await vi.advanceTimersByTimeAsync(999);
    expect(capture.active).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await expect(result).resolves.toBe(false);

    setPointerLockElement(element);
    pointerLockChange();
    expect(exitPointerLock).toHaveBeenCalledTimes(1);
    expect(capture.active).toBe(false);
  });

  it('can still capture after a request the browser never answered', async () => {
    vi.useFakeTimers();
    const element = makeElement(vi.fn());
    const capture = new MouseCapture({ element, onMove: vi.fn(), onLost: vi.fn() });
    const first = capture.capture();
    await vi.advanceTimersByTimeAsync(1000);
    await expect(first).resolves.toBe(false);

    const second = capture.capture();
    setPointerLockElement(element);
    pointerLockChange();
    await expect(second).resolves.toBe(true);
    expect(capture.active).toBe(true);
  });

  it('releases an active lock without reporting it as a browser loss', async () => {
    const onLost = vi.fn();
    const element = makeElement(vi.fn());
    const capture = new MouseCapture({ element, onMove: vi.fn(), onLost });
    const result = capture.capture();
    setPointerLockElement(element);
    pointerLockChange();
    await expect(result).resolves.toBe(true);

    capture.release();
    expect(document.exitPointerLock).toHaveBeenCalledTimes(1);
    expect(capture.active).toBe(false);
    expect(onLost).not.toHaveBeenCalled();
  });
});
