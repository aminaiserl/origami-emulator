import { describe, expect, it, vi } from 'vitest';
import { InteractionEngine, isSuccessfulRelease, makeTask, type PointerInput } from './engine';

const task = () => makeTask('fold', { x: 0, y: 0 }, { x: 2, y: 0 }, 1);
const mouse = (x: number, y: number, pressed: boolean): PointerInput => ({ source: 'mouse', point: { x, y }, pressed });

function drag(engine: InteractionEngine, path: [number, number][], source: PointerInput['source'] = 'mouse') {
  const [first, ...rest] = path;
  engine.input({ source, point: { x: first[0], y: first[1] }, pressed: false });
  engine.input({ source, point: { x: first[0], y: first[1] }, pressed: true });
  for (const [x, y] of rest) engine.input({ source, point: { x, y }, pressed: true });
  const [lx, ly] = path[path.length - 1];
  engine.input({ source, point: { x: lx, y: ly }, pressed: false });
}

describe('InteractionEngine', () => {
  it('ignores presses outside the grab zone and reports a miss', () => {
    const onFeedback = vi.fn();
    const e = new InteractionEngine({ onFeedback });
    e.setTask(task());
    e.input(mouse(1.5, 1.5, true));
    expect(e.getView().mode).toBe('idle');
    expect(onFeedback).toHaveBeenCalledWith('miss');
  });

  it('the grabbed point follows the pointer and drives the progress', () => {
    const e = new InteractionEngine();
    e.setTask(task());
    e.input(mouse(0.1, 0.1, true));
    expect(e.getView().mode).toBe('dragging');
    e.input(mouse(1.1, 0.1, true));
    expect(e.getView().progress).toBeCloseTo(0.5);
    // grab offset is kept: handle stays at the grab point + movement
    expect(e.getView().dragPoint.x).toBeCloseTo(1);
  });

  it('counts a release inside the target zone and completes once', () => {
    const onComplete = vi.fn();
    const e = new InteractionEngine({ onComplete });
    e.setTask(task());
    drag(e, [[0, 0], [1, 0.2], [1.8, 0.25]]);
    expect(e.getView().mode).toBe('success');
    e.update(200);
    e.update(500);
    e.update(500);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(e.getView().mode).toBe('done');
    expect(e.getView().progress).toBe(1);
  });

  it('returns the sheet when released outside the target and allows a retry', () => {
    const onComplete = vi.fn();
    const onFeedback = vi.fn();
    const e = new InteractionEngine({ onComplete, onFeedback });
    e.setTask(task());
    drag(e, [[0, 0], [0.9, 0]]);
    expect(e.getView().mode).toBe('revert');
    expect(onFeedback).toHaveBeenCalledWith('off-target');
    e.update(1000);
    expect(e.getView().mode).toBe('idle');
    expect(e.getView().progress).toBe(0);
    drag(e, [[0, 0], [2, 0]]);
    e.update(1000);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('a tiny drag is reported as too short', () => {
    const onFeedback = vi.fn();
    const e = new InteractionEngine({ onFeedback });
    e.setTask(task());
    drag(e, [[0, 0], [0.1, 0]]);
    expect(onFeedback).toHaveBeenCalledWith('too-short');
  });

  it('losing the hand cancels the drag without counting it', () => {
    const onComplete = vi.fn();
    const onFeedback = vi.fn();
    const e = new InteractionEngine({ onComplete, onFeedback });
    e.setTask(task());
    e.input({ source: 'hand', point: { x: 0, y: 0 }, pressed: true });
    e.input({ source: 'hand', point: { x: 2, y: 0 }, pressed: true });
    e.input({ source: 'hand', point: null, pressed: false, cancel: true });
    expect(onFeedback).toHaveBeenCalledWith('lost');
    e.update(1000);
    expect(onComplete).not.toHaveBeenCalled();
    expect(e.getView().mode).toBe('idle');
  });

  it('another source cannot interfere with an active drag', () => {
    const e = new InteractionEngine();
    e.setTask(task());
    e.input({ source: 'hand', point: { x: 0, y: 0 }, pressed: true });
    e.input(mouse(0, 0, false));
    e.input(mouse(-3, 0, true));
    expect(e.getView().activeSource).toBe('hand');
    expect(e.getView().mode).toBe('dragging');
  });

  it('crease steps play the fold back before completing', () => {
    const onComplete = vi.fn();
    const e = new InteractionEngine({ onComplete });
    e.setTask({ ...task(), returnAfterSuccess: true });
    drag(e, [[0, 0], [2, 0]]);
    e.update(400);
    expect(onComplete).not.toHaveBeenCalled();
    e.update(500);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(e.getView().progress).toBe(0);
  });

  it('a short task cannot be completed without moving (min progress)', () => {
    const t = makeTask('fold', { x: 0, y: 0 }, { x: 0.3, y: 0 }, 1);
    expect(t.targetRadius).toBeGreaterThan(0.3);
    expect(isSuccessfulRelease(t, { x: 0, y: 0 })).toBe(false);
    expect(isSuccessfulRelease(t, { x: 0.3, y: 0.1 })).toBe(true);
  });

  it('tolerance does not require pixel precision', () => {
    const t = task();
    expect(isSuccessfulRelease(t, { x: 1.7, y: 0.4 })).toBe(true);
    expect(isSuccessfulRelease(t, { x: 1.2, y: 0 })).toBe(false);
  });
});
