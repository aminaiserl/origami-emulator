/**
 * Converts raw hand landmarks into a stable pointer: smoothed position, pinch with
 * hysteresis and debouncing, and tolerance to short tracking drop-outs.
 * Pure logic — no MediaPipe or DOM dependencies, so it is unit-tested.
 */

export interface Landmark {
  x: number;
  y: number;
  z?: number;
}

export const THUMB_TIP = 4;
export const INDEX_TIP = 8;
export const WRIST = 0;
export const MIDDLE_MCP = 9;

export interface GestureOptions {
  /** Pinch starts below this ratio of thumb–index distance to palm size. */
  pinchOn: number;
  /** Pinch ends above this ratio. */
  pinchOff: number;
  /** Consecutive frames needed to start a pinch. */
  pressFrames: number;
  /** Consecutive frames needed to release a pinch (protects against jitter). */
  releaseFrames: number;
  /** A lost hand is ignored for this long (ms), keeping the last position. */
  lostGraceMs: number;
  /** One Euro filter parameters. */
  minCutoff: number;
  beta: number;
  /** Fraction of the camera frame (centred) mapped onto the whole workspace. */
  activeArea: number;
}

export const DEFAULT_GESTURE_OPTIONS: GestureOptions = {
  pinchOn: 0.33,
  pinchOff: 0.5,
  pressFrames: 2,
  releaseFrames: 3,
  lostGraceMs: 400,
  minCutoff: 1.2,
  beta: 8,
  activeArea: 0.8,
};

export interface GestureSample {
  /** A hand is (or is still considered) visible. */
  present: boolean;
  /** Pointer in workspace coordinates 0..1, already mirrored like a selfie view. */
  x: number;
  y: number;
  pinching: boolean;
  /** Pinch ratio for diagnostics / UI. */
  ratio: number;
  /** The hand disappeared for longer than the grace period while pinching. */
  lost: boolean;
  /**
   * Same pointer in raw camera-frame coordinates 0..1 (mirrored, smoothed), without the
   * active-area stretch. Used by the camera view, where the frame is shown 1:1.
   */
  frameX?: number;
  frameY?: number;
  /** Camera frame width / height, filled in by the tracking loop. */
  frameAspect?: number;
}

class LowPass {
  private y: number | null = null;
  filter(x: number, alpha: number) {
    this.y = this.y === null ? x : alpha * x + (1 - alpha) * this.y;
    return this.y;
  }
  last() {
    return this.y;
  }
  reset() {
    this.y = null;
  }
}

/** One Euro filter (Casiez et al.): smooth when slow, responsive when fast. */
export class OneEuroFilter {
  private x = new LowPass();
  private dx = new LowPass();
  private lastT: number | null = null;
  constructor(
    private minCutoff: number,
    private beta: number,
    private dCutoff = 1,
  ) {}

  private alpha(cutoff: number, dt: number) {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }

  filter(value: number, tMs: number) {
    if (this.lastT === null) {
      this.lastT = tMs;
      this.dx.filter(0, 1);
      return this.x.filter(value, 1);
    }
    const dt = Math.max((tMs - this.lastT) / 1000, 1e-3);
    this.lastT = tMs;
    const prev = this.x.last() ?? value;
    const d = this.dx.filter((value - prev) / dt, this.alpha(this.dCutoff, dt));
    const cutoff = this.minCutoff + this.beta * Math.abs(d);
    return this.x.filter(value, this.alpha(cutoff, dt));
  }

  reset() {
    this.x.reset();
    this.dx.reset();
    this.lastT = null;
  }
}

const d2 = (a: Landmark, b: Landmark) => Math.hypot(a.x - b.x, a.y - b.y);

export function pinchRatio(lm: Landmark[]): number {
  const palm = Math.max(d2(lm[WRIST], lm[MIDDLE_MCP]), 1e-4);
  return d2(lm[THUMB_TIP], lm[INDEX_TIP]) / palm;
}

export class GestureInterpreter {
  readonly opts: GestureOptions;
  private fx: OneEuroFilter;
  private fy: OneEuroFilter;
  private pinching = false;
  private onCount = 0;
  private offCount = 0;
  private lastSeen = -Infinity;
  private last: GestureSample = { present: false, x: 0.5, y: 0.5, pinching: false, ratio: 1, lost: false };

  constructor(opts: Partial<GestureOptions> = {}) {
    this.opts = { ...DEFAULT_GESTURE_OPTIONS, ...opts };
    this.fx = new OneEuroFilter(this.opts.minCutoff, this.opts.beta);
    this.fy = new OneEuroFilter(this.opts.minCutoff, this.opts.beta);
  }

  reset() {
    this.fx.reset();
    this.fy.reset();
    this.pinching = false;
    this.onCount = 0;
    this.offCount = 0;
    this.lastSeen = -Infinity;
    this.last = { present: false, x: 0.5, y: 0.5, pinching: false, ratio: 1, lost: false };
  }

  /** @param landmarks 21 normalized landmarks of one hand (camera image coordinates), or null. */
  update(landmarks: Landmark[] | null, tMs: number): GestureSample {
    if (!landmarks || landmarks.length < 21) {
      if (tMs - this.lastSeen <= this.opts.lostGraceMs) {
        // Short drop-out: keep the last pointer and pinch state.
        this.last = { ...this.last, lost: false };
        return this.last;
      }
      const lost = this.pinching;
      this.pinching = false;
      this.onCount = 0;
      this.offCount = 0;
      this.fx.reset();
      this.fy.reset();
      this.last = { ...this.last, present: false, pinching: false, lost };
      return this.last;
    }

    this.lastSeen = tMs;
    const ratio = pinchRatio(landmarks);
    if (!this.pinching) {
      this.onCount = ratio < this.opts.pinchOn ? this.onCount + 1 : 0;
      if (this.onCount >= this.opts.pressFrames) {
        this.pinching = true;
        this.offCount = 0;
      }
    } else {
      this.offCount = ratio > this.opts.pinchOff ? this.offCount + 1 : 0;
      if (this.offCount >= this.opts.releaseFrames) {
        this.pinching = false;
        this.onCount = 0;
      }
    }

    const t = landmarks[THUMB_TIP];
    const i = landmarks[INDEX_TIP];
    const rawX = 1 - (t.x + i.x) / 2; // selfie mirror
    const rawY = (t.y + i.y) / 2;
    const a = this.opts.activeArea;
    const m = (1 - a) / 2;
    const clamp = (n: number) => Math.max(0, Math.min(1, n));
    const sx = this.fx.filter(rawX, tMs);
    const sy = this.fy.filter(rawY, tMs);
    const x = clamp((sx - m) / a);
    const y = clamp((sy - m) / a);
    this.last = { present: true, x, y, pinching: this.pinching, ratio, lost: false, frameX: clamp(sx), frameY: clamp(sy) };
    return this.last;
  }
}
