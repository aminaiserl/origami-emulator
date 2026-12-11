import { hingeMaxAngle, isFlatHinge } from './fold';
import { cross, norm, sub, v, type Vec2 } from './geometry';
import type { Hinge } from './types';

/**
 * Hinge angle for a drag progress 0..1. For flat folds the angle is chosen so that the
 * projection of the grabbed point onto the table follows the pointer: p = (1 − cos θ) / 2.
 */
export function hingeAngle(h: Hinge, progress: number): number {
  const p = Math.max(0, Math.min(1, progress));
  if (isFlatHinge(h)) return Math.acos(1 - 2 * p);
  return hingeMaxAngle(h) * p;
}

/**
 * Rotation axis (unit, in the paper plane) for a hinge so that a positive rotation lifts
 * the moving side towards +z for valley folds and towards −z for mountain folds.
 */
export function hingeAxis(h: Hinge, sidePoint: Vec2): Vec2 {
  const [a, b] = h.line;
  const d = norm(sub(b, a));
  const toSide = sub(sidePoint, a);
  // z of (d × n) has the sign of cross(d, toSide).
  const liftsUp = cross(d, toSide) > 0;
  const wantUp = h.dir === 'valley';
  return liftsUp === wantUp ? d : v(-d.x, -d.y);
}

export const smoothstep = (t: number) => {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
};
