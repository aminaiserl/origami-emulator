import { describe, expect, it } from 'vitest';
import { GestureInterpreter, INDEX_TIP, MIDDLE_MCP, OneEuroFilter, pinchRatio, THUMB_TIP, WRIST, type Landmark } from './gesture';

/** Synthetic hand: palm size 0.2, thumb–index distance `gap`, fingertips around (cx, cy). */
function hand(gap: number, cx = 0.5, cy = 0.5): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 21 }, () => ({ x: cx, y: cy + 0.1 }));
  lm[WRIST] = { x: cx, y: cy + 0.3 };
  lm[MIDDLE_MCP] = { x: cx, y: cy + 0.1 };
  lm[THUMB_TIP] = { x: cx - gap / 2, y: cy };
  lm[INDEX_TIP] = { x: cx + gap / 2, y: cy };
  return lm;
}

const OPEN = 0.15; // ratio 0.75
const PINCH = 0.03; // ratio 0.15
const MIDDLE = 0.08; // ratio 0.4 — between on and off thresholds

describe('pinch detection', () => {
  it('computes the thumb–index ratio relative to palm size', () => {
    expect(pinchRatio(hand(OPEN))).toBeCloseTo(0.75);
    expect(pinchRatio(hand(PINCH))).toBeCloseTo(0.15);
  });

  it('starts a pinch only after consecutive pinched frames', () => {
    const g = new GestureInterpreter();
    expect(g.update(hand(OPEN), 0).pinching).toBe(false);
    expect(g.update(hand(PINCH), 33).pinching).toBe(false);
    expect(g.update(hand(PINCH), 66).pinching).toBe(true);
  });

  it('uses hysteresis: a half-open hand keeps the current state', () => {
    const g = new GestureInterpreter();
    g.update(hand(PINCH), 0);
    g.update(hand(PINCH), 33);
    for (let i = 2; i < 10; i++) expect(g.update(hand(MIDDLE), i * 33).pinching).toBe(true);
    const g2 = new GestureInterpreter();
    for (let i = 0; i < 10; i++) expect(g2.update(hand(MIDDLE), i * 33).pinching).toBe(false);
  });

  it('ignores a single jittery open frame while pinching', () => {
    const g = new GestureInterpreter();
    g.update(hand(PINCH), 0);
    g.update(hand(PINCH), 33);
    expect(g.update(hand(OPEN), 66).pinching).toBe(true);
    expect(g.update(hand(PINCH), 99).pinching).toBe(true);
    g.update(hand(OPEN), 132);
    g.update(hand(OPEN), 165);
    expect(g.update(hand(OPEN), 198).pinching).toBe(false);
  });

  it('a short tracking drop-out keeps the pinch and position', () => {
    const g = new GestureInterpreter();
    g.update(hand(PINCH, 0.4, 0.4), 0);
    const before = g.update(hand(PINCH, 0.4, 0.4), 33);
    const during = g.update(null, 200);
    expect(during.present).toBe(true);
    expect(during.pinching).toBe(true);
    expect(during.lost).toBe(false);
    expect(during.x).toBeCloseTo(before.x);
  });

  it('a long drop-out while pinching is reported as lost (cancel, not release)', () => {
    const g = new GestureInterpreter();
    g.update(hand(PINCH), 0);
    g.update(hand(PINCH), 33);
    const s = g.update(null, 600);
    expect(s.present).toBe(false);
    expect(s.pinching).toBe(false);
    expect(s.lost).toBe(true);
    expect(g.update(null, 700).lost).toBe(false);
  });

  it('mirrors x like a selfie view and maps the central area to the workspace', () => {
    const g = new GestureInterpreter();
    const s = g.update(hand(OPEN, 0.2, 0.5), 0);
    expect(s.x).toBeCloseTo((0.8 - 0.1) / 0.8);
    expect(s.y).toBeCloseTo(0.5);
    expect(g.update(hand(OPEN, 0.02, 0.02), 1000).x).toBe(1);
  });

  it('also reports raw mirrored frame coordinates for the camera view', () => {
    const g = new GestureInterpreter();
    const s = g.update(hand(OPEN, 0.2, 0.3), 0);
    expect(s.frameX).toBeCloseTo(0.8);
    expect(s.frameY).toBeCloseTo(0.3);
  });
});

describe('OneEuroFilter', () => {
  it('reduces jitter of a still pointer', () => {
    const f = new OneEuroFilter(1.2, 8);
    const out: number[] = [];
    for (let i = 0; i < 60; i++) out.push(f.filter(0.5 + (i % 2 ? 0.01 : -0.01), i * 33));
    const tail = out.slice(30);
    const spread = Math.max(...tail) - Math.min(...tail);
    expect(spread).toBeLessThan(0.02);
  });
});
