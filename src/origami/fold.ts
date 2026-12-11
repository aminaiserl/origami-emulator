import {
  boundsOf,
  clipPolygon,
  dist,
  polygonArea,
  reflectPoint,
  sideOf,
  sub,
  dot,
  norm,
  add,
  scale,
  v,
  type Line,
  type Vec2,
} from './geometry';
import type { Facet, Hinge, PaperState, Piece, PreparedStep, StepDef } from './types';

const MIN_AREA = 1e-6;

export function hingeMaxAngle(h: Hinge): number {
  return h.maxAngle ?? Math.PI;
}

export function isFlatHinge(h: Hinge): boolean {
  return Math.abs(hingeMaxAngle(h) - Math.PI) < 1e-9;
}

/** Re-numbers layers densely 0..n keeping their order. */
export function normalizeLayers<T extends { layer: number }>(facets: T[]): T[] {
  const levels = [...new Set(facets.map((f) => f.layer))].sort((a, b) => a - b);
  const rank = new Map(levels.map((l, i) => [l, i]));
  return facets.map((f) => ({ ...f, layer: rank.get(f.layer)! }));
}

export function stateBounds(state: PaperState) {
  return boundsOf(state.facets.flatMap((f) => f.pts));
}

/** Splits the facets of `before` into static and moving pieces for each hinge. */
export function splitPieces(before: PaperState, hinges: Hinge[]): Piece[] {
  let pieces: Piece[] = before.facets.map((f) => ({ ...f, hinge: -1, endLayer: f.layer }));
  hinges.forEach((h, i) => {
    const next: Piece[] = [];
    for (const p of pieces) {
      if (p.hinge !== -1 || (h.groups && !h.groups.includes(p.group))) {
        next.push(p);
        continue;
      }
      if (h.side === 'all') {
        next.push({ ...p, hinge: i });
        continue;
      }
      const sign: 1 | -1 = sideOf(h.line, h.side) > 0 ? 1 : -1;
      const moving = clipPolygon(p.pts, h.line, sign);
      const staying = clipPolygon(p.pts, h.line, sign === 1 ? -1 : 1);
      const movingOk = moving.length >= 3 && Math.abs(polygonArea(moving)) > MIN_AREA;
      const stayingOk = staying.length >= 3 && Math.abs(polygonArea(staying)) > MIN_AREA;
      if (movingOk && stayingOk) {
        next.push({ ...p, id: `${p.id}s`, pts: staying });
        next.push({ ...p, id: `${p.id}m`, pts: moving, hinge: i });
      } else if (movingOk) {
        next.push({ ...p, hinge: i });
      } else {
        next.push(p);
      }
    }
    pieces = next;
  });
  return pieces;
}

/** Segment of `line` that lies over the given polygons (for drawing creases). */
export function lineOverPolygons(line: Line, polys: Vec2[][]): Line | null {
  const [a, b] = line;
  const d = norm(sub(b, a));
  let tMin = Infinity;
  let tMax = -Infinity;
  for (const poly of polys) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      const sp = sideOf(line, p);
      const sq = sideOf(line, q);
      const pts: Vec2[] = [];
      if (Math.abs(sp) < 1e-9) pts.push(p);
      if ((sp > 1e-9 && sq < -1e-9) || (sp < -1e-9 && sq > 1e-9)) {
        const t = sp / (sp - sq);
        pts.push(v(p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t));
      }
      for (const x of pts) {
        const t = dot(sub(x, a), d);
        tMin = Math.min(tMin, t);
        tMax = Math.max(tMax, t);
      }
    }
  }
  if (!isFinite(tMin) || tMax - tMin < 1e-6) return null;
  return [add(a, scale(d, tMin)), add(a, scale(d, tMax))];
}

/** Computes everything the renderer and the interaction engine need for one step. */
export function prepareStep(before: PaperState, def: StepDef, index: number): PreparedStep {
  if (def.hinges.length === 0) throw new Error(`Step ${index} has no hinges`);
  const pieces = splitPieces(before, def.hinges);
  const layers = before.facets.map((f) => f.layer);
  const top = Math.max(...layers);
  const bottom = Math.min(...layers);

  // Flat result of the hinge rotations.
  const moved: Piece[] = pieces.map((p) => {
    if (p.hinge < 0) return p;
    const h = def.hinges[p.hinge];
    if (!isFlatHinge(h) || def.crease) return p;
    const layer = h.dir === 'valley' ? top + (top - p.layer) + 1 : bottom - (p.layer - bottom) - 1;
    return {
      ...p,
      pts: p.pts.map((pt) => reflectPoint(pt, h.line)).reverse(),
      up: !p.up,
      layer,
      group: h.setGroup ?? p.group,
    };
  });
  const normalized = normalizeLayers(moved);
  const endLayerById = new Map(normalized.map((p) => [p.id, p.layer]));
  const finalPieces = pieces.map((p) => ({ ...p, endLayer: endLayerById.get(p.id) ?? p.layer }));

  let after: PaperState;
  const morph = Boolean(def.result);
  if (def.result) {
    after = { facets: normalizeLayers(def.result.facets), creases: def.result.creases };
  } else if (def.crease) {
    const crease = lineOverPolygons(
      def.hinges[0].line,
      pieces.map((p) => p.pts),
    );
    after = { facets: before.facets, creases: crease ? [...before.creases, crease] : before.creases };
  } else {
    after = {
      facets: normalized.map(({ hinge: _h, endLayer: _e, ...f }) => f as Facet),
      // A turn-over mirrors the whole sheet, creases included.
      creases: before.creases.map((c) => {
        const turn = def.hinges.find((h) => h.side === 'all' && isFlatHinge(h));
        return turn ? ([reflectPoint(c[0], turn.line), reflectPoint(c[1], turn.line)] as Line) : c;
      }),
    };
  }

  const h0 = def.hinges[0];
  const target = def.target ?? reflectPoint(def.grab, h0.line);
  return { index, def, before, pieces: finalPieces, after, grab: def.grab, target, morph };
}

/** Sequentially prepares all steps of a model. */
export class ModelBuilder {
  state: PaperState;
  readonly steps: PreparedStep[] = [];

  constructor(initial: PaperState) {
    this.state = initial;
  }

  add(def: StepDef): PreparedStep {
    const prepared = prepareStep(this.state, def, this.steps.length);
    this.steps.push(prepared);
    this.state = prepared.after;
    return prepared;
  }

  bounds() {
    return stateBounds(this.state);
  }
}

/** Vertical axis through the middle of the current shape (for «переверните»). */
export function turnOverLine(state: PaperState): Line {
  const b = stateBounds(state);
  const cx = (b.minX + b.maxX) / 2;
  return [v(cx, b.minY - 1), v(cx, b.maxY + 1)];
}

export function rectFacet(id: string, w: number, h: number, up: boolean, group = 'P'): Facet {
  return {
    id,
    pts: [v(-w / 2, -h / 2), v(w / 2, -h / 2), v(w / 2, h / 2), v(-w / 2, h / 2)],
    layer: 0,
    up,
    group,
  };
}

export function facet(
  id: string,
  pts: Vec2[],
  layer: number,
  group: string,
  opts: { up?: boolean; both?: boolean } = {},
): Facet {
  // Keep counter-clockwise order so front faces point to +z.
  const ordered = polygonArea(pts) < 0 ? [...pts].reverse() : pts;
  return { id, pts: ordered, layer, group, up: opts.up ?? true, both: opts.both ?? true };
}

export { dist };
