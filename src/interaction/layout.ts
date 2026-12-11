import { SIZES } from '../origami/catalog';
import { add, scale as scaleV, v, type Bounds, type Vec2 } from '../origami/geometry';
import type { OrigamiModel, PreparedStep, SizeId } from '../origami/types';
import { makeTask, type DragTask } from './engine';

/**
 * World layout of the table: where the paper stack and the workspace are, and how
 * sheet coordinates map to world (table-plane) coordinates.
 */
export interface Layout {
  /** World units per sheet unit. */
  scale: number;
  workCenter: Vec2;
  stackPos: Vec2;
  /** Half extents of the chosen sheet in world units. */
  sheetHalf: Vec2;
  /** Region framed by the camera while folding. */
  foldRegion: Bounds;
  /** Region framed while choosing paper / moving the sheet. */
  placeRegion: Bounds;
  /** Work mat half extents. */
  matHalf: Vec2;
}

export function sheetHalfExtents(model: OrigamiModel): Vec2 {
  return model.format === 'square' ? v(1, 1) : v(1, Math.SQRT2);
}

export function computeLayout(model: OrigamiModel, size: SizeId, aspect: number): Layout {
  const s = SIZES[size].scale;
  const unit = sheetHalfExtents(model);
  const maxS = SIZES.large.scale;
  const matHalf = v(unit.x * maxS + 0.45, unit.y * maxS + 0.45);
  const workCenter = v(0, 0);
  const portrait = !(aspect >= 1);
  const stackPos = portrait ? v(0, matHalf.y + unit.y * maxS * 0.75 + 0.7) : v(-(matHalf.x + unit.x * maxS + 0.9), 0);
  const stackHalf = v(unit.x * maxS + 0.4, unit.y * maxS + 0.4);
  const foldRegion: Bounds = { minX: -matHalf.x, maxX: matHalf.x, minY: -matHalf.y, maxY: matHalf.y };
  const placeRegion: Bounds = {
    minX: Math.min(foldRegion.minX, stackPos.x - stackHalf.x),
    maxX: Math.max(foldRegion.maxX, stackPos.x + stackHalf.x),
    minY: Math.min(foldRegion.minY, stackPos.y - stackHalf.y),
    maxY: Math.max(foldRegion.maxY, stackPos.y + stackHalf.y),
  };
  return { scale: s, workCenter, stackPos, sheetHalf: scaleV(unit, s), foldRegion, placeRegion, matHalf };
}

export function sheetToWorld(layout: Layout, p: Vec2): Vec2 {
  return add(layout.workCenter, scaleV(p, layout.scale));
}

export function placeTask(layout: Layout): DragTask {
  return makeTask('place', layout.stackPos, layout.workCenter, layout.scale, {
    grabRadius: Math.max(layout.sheetHalf.x, layout.sheetHalf.y, 0.6),
    targetRadius: Math.max(1.1, layout.sheetHalf.x),
    minProgress: 0.5,
  });
}

export function foldTask(layout: Layout, step: PreparedStep): DragTask {
  return makeTask('fold', sheetToWorld(layout, step.grab), sheetToWorld(layout, step.target), layout.scale, {
    returnAfterSuccess: Boolean(step.def.crease),
  });
}
