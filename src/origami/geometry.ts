// 2D vector helpers and flat-folding geometry for convex paper facets.

export interface Vec2 {
  x: number;
  y: number;
}

export const v = (x: number, y: number): Vec2 => ({ x, y });
export const add = (a: Vec2, b: Vec2): Vec2 => v(a.x + b.x, a.y + b.y);
export const sub = (a: Vec2, b: Vec2): Vec2 => v(a.x - b.x, a.y - b.y);
export const scale = (a: Vec2, k: number): Vec2 => v(a.x * k, a.y * k);
export const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;
export const cross = (a: Vec2, b: Vec2): number => a.x * b.y - a.y * b.x;
export const len = (a: Vec2): number => Math.hypot(a.x, a.y);
export const dist = (a: Vec2, b: Vec2): number => len(sub(a, b));
export const norm = (a: Vec2): Vec2 => {
  const l = len(a);
  return l === 0 ? v(0, 0) : scale(a, 1 / l);
};
export const lerp2 = (a: Vec2, b: Vec2, t: number): Vec2 => v(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
export const mid = (a: Vec2, b: Vec2): Vec2 => lerp2(a, b, 0.5);

export type Line = [Vec2, Vec2];

/** Signed side of point p relative to the directed line a→b (positive = left). */
export function sideOf(line: Line, p: Vec2): number {
  return cross(sub(line[1], line[0]), sub(p, line[0]));
}

/** Mirror point p across the (infinite) line. */
export function reflectPoint(p: Vec2, line: Line): Vec2 {
  const [a, b] = line;
  const d = norm(sub(b, a));
  const ap = sub(p, a);
  const proj = add(a, scale(d, dot(ap, d)));
  return sub(scale(proj, 2), p);
}

/** Orthogonal projection of p onto the infinite line. */
export function projectOnLine(p: Vec2, line: Line): Vec2 {
  const [a, b] = line;
  const d = norm(sub(b, a));
  return add(a, scale(d, dot(sub(p, a), d)));
}

/** Distance from p to the infinite line. */
export function distToLine(p: Vec2, line: Line): number {
  return dist(p, projectOnLine(p, line));
}

const EPS = 1e-9;

/**
 * Clips a convex polygon by the half-plane on the side `sign` of the line
 * (sign > 0 keeps the left side). Sutherland–Hodgman for a single edge.
 */
export function clipPolygon(points: Vec2[], line: Line, sign: 1 | -1): Vec2[] {
  const out: Vec2[] = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const cur = points[i];
    const next = points[(i + 1) % n];
    const sc = sideOf(line, cur) * sign;
    const sn = sideOf(line, next) * sign;
    const curIn = sc >= -EPS;
    if (curIn) out.push(cur);
    if ((sc > EPS && sn < -EPS) || (sc < -EPS && sn > EPS)) {
      const t = sc / (sc - sn);
      out.push(lerp2(cur, next, t));
    }
  }
  return dedupe(out);
}

function dedupe(points: Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (!last || dist(last, p) > 1e-7) out.push(p);
  }
  if (out.length > 1 && dist(out[0], out[out.length - 1]) <= 1e-7) out.pop();
  return out;
}

export function polygonArea(points: Vec2[]): number {
  let a = 0;
  for (let i = 0; i < points.length; i++) {
    a += cross(points[i], points[(i + 1) % points.length]);
  }
  return a / 2;
}

/** Point-in-convex-or-simple polygon with a tolerance (points on the boundary count). */
export function pointInPolygon(p: Vec2, points: Vec2[], tolerance = 1e-6): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i];
    const b = points[j];
    if (distToSegment(p, a, b) <= tolerance) return true;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

export function distToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  if (l2 === 0) return dist(p, a);
  const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2));
  return dist(p, add(a, scale(ab, t)));
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function boundsOf(points: Vec2[]): Bounds {
  const b: Bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const p of points) {
    b.minX = Math.min(b.minX, p.x);
    b.minY = Math.min(b.minY, p.y);
    b.maxX = Math.max(b.maxX, p.x);
    b.maxY = Math.max(b.maxY, p.y);
  }
  return b;
}

/**
 * Line from `apex` along the bisector of the angle between directions to `a` and `b`,
 * extended by `length`. Used for "fold an edge onto another edge" folds.
 */
export function bisectorLine(apex: Vec2, a: Vec2, b: Vec2, length = 4): Line {
  const d = norm(add(norm(sub(a, apex)), norm(sub(b, apex))));
  return [apex, add(apex, scale(d, length))];
}
