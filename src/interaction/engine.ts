import { add, dist, dot, len, sub, lerp2, type Vec2 } from '../origami/geometry';

/**
 * Source-agnostic drag interaction: the same logic is used for the hand (pinch),
 * mouse, touch and keyboard. All coordinates are world coordinates on the table plane.
 */

export type InputSource = 'hand' | 'mouse' | 'touch' | 'keyboard';

export interface PointerInput {
  source: InputSource;
  /** Point on the table plane, or null when the pointer is outside the workspace. */
  point: Vec2 | null;
  pressed: boolean;
  /** The source lost tracking: abort the current drag without counting it. */
  cancel?: boolean;
}

export interface DragTask {
  kind: 'place' | 'fold';
  grab: Vec2;
  target: Vec2;
  /** How close to `grab` the press must be. */
  grabRadius: number;
  /** How close to `target` the release must be. */
  targetRadius: number;
  /** Minimal progress along the arrow to count a release (protects short tasks). */
  minProgress: number;
  /** After success, play the fold back to 0 (fold-and-unfold crease). */
  returnAfterSuccess?: boolean;
}

export type FeedbackKind = 'miss' | 'too-short' | 'off-target' | 'lost' | 'cancelled';

export type EngineMode = 'idle' | 'dragging' | 'success' | 'revert' | 'done';

export interface EngineView {
  mode: EngineMode;
  /** 0..1 position along the arrow (drives the fold angle). */
  progress: number;
  /** Where the grabbed handle is now (follows the pointer while dragging). */
  dragPoint: Vec2;
  /** Pointer is close enough to the grab point to take it. */
  hoverGrab: boolean;
  /** The handle is inside the target zone. */
  inTarget: boolean;
  activeSource: InputSource | null;
}

export interface EngineCallbacks {
  onComplete?: () => void;
  onFeedback?: (kind: FeedbackKind) => void;
  onGrab?: () => void;
}

const SUCCESS_MS = 320;
const REVERT_MS = 380;
const RETURN_MS = 420;

export function progressAlong(task: DragTask, p: Vec2): number {
  const gt = sub(task.target, task.grab);
  const l2 = dot(gt, gt);
  if (l2 === 0) return 1;
  return Math.max(0, Math.min(1, dot(sub(p, task.grab), gt) / l2));
}

/** Whether releasing the handle at `p` counts the step. */
export function isSuccessfulRelease(task: DragTask, p: Vec2): boolean {
  return dist(p, task.target) <= task.targetRadius && progressAlong(task, p) >= task.minProgress;
}

/** Default tolerances: generous, independent of pixel precision. */
export function makeTask(
  kind: DragTask['kind'],
  grab: Vec2,
  target: Vec2,
  worldScale: number,
  extra: Partial<DragTask> = {},
): DragTask {
  const path = dist(grab, target);
  return {
    kind,
    grab,
    target,
    grabRadius: Math.max(0.3 * worldScale, 0.4),
    targetRadius: Math.max(0.35 * path, 0.45),
    minProgress: 0.6,
    ...extra,
  };
}

const easeOut = (t: number) => 1 - (1 - t) * (1 - t) * (1 - t);

export class InteractionEngine {
  private task: DragTask | null = null;
  private mode: EngineMode = 'idle';
  private progress = 0;
  private dragPoint: Vec2 = { x: 0, y: 0 };
  private grabOffset: Vec2 = { x: 0, y: 0 };
  private activeSource: InputSource | null = null;
  private wasPressed = new Map<InputSource, boolean>();
  private hoverGrab = false;
  private anim = { t: 0, duration: 0, fromP: 0, toP: 0, from: { x: 0, y: 0 }, to: { x: 0, y: 0 }, returning: false };
  private lastMissAt = -Infinity;
  private clock = 0;

  constructor(private callbacks: EngineCallbacks = {}) {}

  setCallbacks(cb: EngineCallbacks) {
    this.callbacks = cb;
  }

  setTask(task: DragTask | null) {
    this.task = task;
    this.mode = 'idle';
    this.progress = 0;
    this.activeSource = null;
    this.hoverGrab = false;
    this.wasPressed.clear();
    if (task) this.dragPoint = { ...task.grab };
  }

  getTask() {
    return this.task;
  }

  /** Feed one pointer sample. Returns true when the input changed the drag state. */
  input(i: PointerInput): void {
    const task = this.task;
    const prev = this.wasPressed.get(i.source) ?? false;
    this.wasPressed.set(i.source, i.pressed && !i.cancel);
    if (!task) return;

    if (this.mode === 'dragging' && this.activeSource === i.source) {
      if (i.cancel) {
        this.startRevert();
        this.callbacks.onFeedback?.('lost');
        return;
      }
      if (i.point) this.moveTo(i.point);
      if (!i.pressed) this.release();
      return;
    }

    if (this.mode !== 'idle') return;
    this.hoverGrab = i.point ? dist(i.point, task.grab) <= task.grabRadius : false;
    if (i.pressed && !prev && !i.cancel && i.point) {
      if (this.hoverGrab) {
        this.mode = 'dragging';
        this.activeSource = i.source;
        this.grabOffset = sub(task.grab, i.point);
        this.moveTo(i.point);
        this.callbacks.onGrab?.();
      } else if (this.clock - this.lastMissAt > 1200) {
        this.lastMissAt = this.clock;
        this.callbacks.onFeedback?.('miss');
      }
    }
  }

  /** Abort a drag in progress (e.g. the user pressed «Повторить шаг»). */
  cancel() {
    if (this.mode === 'dragging') {
      this.startRevert();
      this.callbacks.onFeedback?.('cancelled');
    }
  }

  update(dtMs: number) {
    this.clock += dtMs;
    if (this.mode !== 'success' && this.mode !== 'revert') return;
    const a = this.anim;
    a.t = Math.min(a.duration, a.t + dtMs);
    const k = a.duration === 0 ? 1 : easeOut(a.t / a.duration);
    this.progress = a.fromP + (a.toP - a.fromP) * k;
    this.dragPoint = lerp2(a.from, a.to, k);
    if (a.t < a.duration) return;

    if (this.mode === 'revert') {
      this.mode = 'idle';
      this.activeSource = null;
      this.progress = 0;
      return;
    }
    // success
    if (this.task?.returnAfterSuccess && !a.returning) {
      this.anim = { t: 0, duration: RETURN_MS, fromP: 1, toP: 0, from: this.task.target, to: this.task.grab, returning: true };
      return;
    }
    this.mode = 'done';
    this.activeSource = null;
    this.callbacks.onComplete?.();
  }

  getView(): EngineView {
    const task = this.task;
    return {
      mode: this.mode,
      progress: this.progress,
      dragPoint: this.dragPoint,
      hoverGrab: this.hoverGrab,
      inTarget: task ? this.mode === 'dragging' && isSuccessfulRelease(task, this.dragPoint) : false,
      activeSource: this.activeSource,
    };
  }

  private moveTo(point: Vec2) {
    const task = this.task!;
    this.dragPoint = add(point, this.grabOffset);
    this.progress = progressAlong(task, this.dragPoint);
  }

  private release() {
    const task = this.task!;
    if (isSuccessfulRelease(task, this.dragPoint)) {
      this.mode = 'success';
      this.anim = { t: 0, duration: SUCCESS_MS, fromP: this.progress, toP: 1, from: this.dragPoint, to: task.target, returning: false };
      return;
    }
    const p = this.progress;
    this.startRevert();
    this.callbacks.onFeedback?.(p < 0.3 && len(sub(this.anim.from, task.grab)) < dist(task.grab, task.target) * 0.4 ? 'too-short' : 'off-target');
  }

  private startRevert() {
    const task = this.task!;
    this.mode = 'revert';
    this.anim = { t: 0, duration: REVERT_MS, fromP: this.progress, toP: 0, from: this.dragPoint, to: task.grab, returning: false };
  }
}
