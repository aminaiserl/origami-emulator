import { describe, expect, it } from 'vitest';
import { prepareStep, rectFacet, splitPieces, turnOverLine } from './fold';
import { polygonArea, v } from './geometry';
import type { PaperState } from './types';

const square = (): PaperState => ({ facets: [rectFacet('S', 2, 2, false)], creases: [] });
const area = (s: PaperState) => s.facets.reduce((a, f) => a + Math.abs(polygonArea(f.pts)), 0);

describe('flat folding', () => {
  it('splits a facet by a hinge line into static and moving pieces', () => {
    const pieces = splitPieces(square(), [{ line: [v(0, -2), v(0, 2)], side: v(-1, 0), dir: 'valley' }]);
    expect(pieces).toHaveLength(2);
    const moving = pieces.find((p) => p.hinge === 0)!;
    expect(Math.abs(polygonArea(moving.pts))).toBeCloseTo(2);
    expect(moving.pts.every((p) => p.x <= 1e-9)).toBe(true);
  });

  it('valley fold puts the flap on top, mirrored and flipped', () => {
    const step = prepareStep(
      square(),
      { title: '', instruction: '', doneHint: '', kind: 'valley', hinges: [{ line: [v(0, -2), v(0, 2)], side: v(-1, 0), dir: 'valley' }], grab: v(-1, 0) },
      0,
    );
    expect(step.target.x).toBeCloseTo(1);
    const flap = step.after.facets.find((f) => f.id === 'Sm')!;
    const base = step.after.facets.find((f) => f.id === 'Ss')!;
    expect(flap.layer).toBeGreaterThan(base.layer);
    expect(flap.up).toBe(true);
    expect(flap.pts.every((p) => p.x >= -1e-9)).toBe(true);
    expect(area(step.after)).toBeCloseTo(4);
  });

  it('mountain fold puts the flap below', () => {
    const step = prepareStep(
      square(),
      { title: '', instruction: '', doneHint: '', kind: 'mountain', hinges: [{ line: [v(0, -2), v(0, 2)], side: v(-1, 0), dir: 'mountain' }], grab: v(-1, 0) },
      0,
    );
    const flap = step.after.facets.find((f) => f.id === 'Sm')!;
    const base = step.after.facets.find((f) => f.id === 'Ss')!;
    expect(flap.layer).toBeLessThan(base.layer);
  });

  it('turn over mirrors everything and reverses layer order', () => {
    const folded = prepareStep(
      square(),
      { title: '', instruction: '', doneHint: '', kind: 'valley', hinges: [{ line: [v(-2, 0), v(2, 0)], side: v(0, 1), dir: 'valley' }], grab: v(0, 1) },
      0,
    ).after;
    const turned = prepareStep(
      folded,
      { title: '', instruction: '', doneHint: '', kind: 'turn', hinges: [{ line: turnOverLine(folded), side: 'all', dir: 'valley' }], grab: v(1, -1) },
      1,
    );
    expect(turned.pieces.every((p) => p.hinge === 0)).toBe(true);
    const topBefore = folded.facets.reduce((a, b) => (a.layer > b.layer ? a : b));
    const same = turned.after.facets.find((f) => f.id === topBefore.id)!;
    expect(same.layer).toBe(0);
  });

  it('crease step keeps geometry and adds a crease line', () => {
    const step = prepareStep(
      square(),
      { title: '', instruction: '', doneHint: '', kind: 'crease', crease: true, hinges: [{ line: [v(0, -5), v(0, 5)], side: v(-1, 0), dir: 'valley' }], grab: v(-1, 0) },
      0,
    );
    expect(step.after.facets).toEqual(square().facets);
    expect(step.after.creases).toHaveLength(1);
    expect(step.after.creases[0][0].y).toBeCloseTo(-1);
    expect(step.after.creases[0][1].y).toBeCloseTo(1);
  });
});
