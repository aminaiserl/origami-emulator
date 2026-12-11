import { describe, expect, it } from 'vitest';
import { getModels, MODEL_IDS } from './catalog';
import { dist, pointInPolygon, polygonArea } from './geometry';

const EXPECTED_STEPS = { crane: 15, plane: 10, boat: 13 } as const;

describe.each(MODEL_IDS)('model %s', (id) => {
  const model = getModels()[id];

  it('has the expected number of real folding steps', () => {
    expect(model.steps).toHaveLength(EXPECTED_STEPS[id]);
  });

  it('every step has text, a grab point on a moving piece and a distinct target', () => {
    for (const step of model.steps) {
      expect(step.def.title.length).toBeGreaterThan(3);
      expect(step.def.instruction.length).toBeGreaterThan(10);
      expect(step.def.doneHint.length).toBeGreaterThan(5);
      const moving = step.pieces.filter((p) => p.hinge === 0);
      expect(moving.length, `step ${step.index} moves nothing`).toBeGreaterThan(0);
      const onSheet = moving.some((p) => pointInPolygon(step.grab, p.pts, 1e-4));
      expect(onSheet, `step ${step.index} grab is not on the moving flap`).toBe(true);
      expect(dist(step.grab, step.target)).toBeGreaterThan(0.1);
    }
  });

  it('every intermediate shape is valid', () => {
    for (const step of model.steps) {
      expect(step.after.facets.length).toBeGreaterThan(0);
      for (const f of step.after.facets) {
        expect(f.pts.length).toBeGreaterThanOrEqual(3);
        expect(Math.abs(polygonArea(f.pts))).toBeGreaterThan(1e-6);
        expect(Number.isInteger(f.layer)).toBe(true);
      }
    }
  });

  it('flat folds conserve paper area', () => {
    for (const step of model.steps) {
      if (step.morph) continue;
      const a = (fs: { pts: { x: number; y: number }[] }[]) => fs.reduce((s, f) => s + Math.abs(polygonArea(f.pts)), 0);
      expect(a(step.after.facets)).toBeCloseTo(a(step.before.facets), 6);
    }
  });

  it('steps chain: each step starts from the previous result', () => {
    model.steps.forEach((step, i) => {
      if (i === 0) expect(step.before).toBe(model.initial);
      else expect(step.before).toBe(model.steps[i - 1].after);
    });
  });
});

describe('known geometry', () => {
  it('plane: top corner lands on the centre line', () => {
    const s = getModels().plane.steps[1];
    expect(s.target.x).toBeCloseTo(0);
    expect(s.target.y).toBeCloseTo(Math.SQRT2 - 1);
  });
  it('crane: first fold makes a triangle of half the area on top', () => {
    const s = getModels().crane.steps[0];
    expect(s.target).toEqual({ x: expect.closeTo(-1), y: expect.closeTo(-1) });
    const top = s.after.facets.filter((f) => f.layer === 1);
    expect(top.reduce((a, f) => a + Math.abs(polygonArea(f.pts)), 0)).toBeCloseTo(2);
  });
  it('boat: folding the top half down reaches the bottom edge', () => {
    const s = getModels().boat.steps[0];
    expect(s.target.y).toBeCloseTo(-Math.SQRT2);
  });
});
