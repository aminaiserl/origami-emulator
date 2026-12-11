import { frameToView } from './mapping';

describe('frameToView (object-fit: cover)', () => {
  it('is identity when aspects match', () => {
    expect(frameToView(0.2, 0.7, 16 / 9, 1600, 900)).toEqual({ x: 0.2, y: 0.7 });
  });

  it('crops top and bottom of a 4:3 frame on a wide view', () => {
    // 4:3 frame on 16:9 view: visible height fraction = (4/3)/(16/9) = 0.75.
    const c = frameToView(0.5, 0.5, 4 / 3, 1600, 900);
    expect(c.x).toBeCloseTo(0.5);
    expect(c.y).toBeCloseTo(0.5);
    expect(frameToView(0.3, 0.125, 4 / 3, 1600, 900).y).toBeCloseTo(0);
    expect(frameToView(0.3, 0.875, 4 / 3, 1600, 900).y).toBeCloseTo(1);
    expect(frameToView(0.3, 0.875, 4 / 3, 1600, 900).x).toBeCloseTo(0.3);
  });

  it('crops the sides of a wide frame on a portrait view', () => {
    // 16:9 frame on 9:16 view: visible width fraction = (9/16)/(16/9).
    const vis = 9 / 16 / (16 / 9);
    const left = 0.5 - vis / 2;
    expect(frameToView(left, 0.4, 16 / 9, 900, 1600).x).toBeCloseTo(0);
    expect(frameToView(0.5 + vis / 2, 0.4, 16 / 9, 900, 1600).x).toBeCloseTo(1);
    expect(frameToView(0.5, 0.4, 16 / 9, 900, 1600).y).toBeCloseTo(0.4);
  });

  it('falls back to the input for unknown sizes', () => {
    expect(frameToView(0.1, 0.2, 0, 100, 100)).toEqual({ x: 0.1, y: 0.2 });
  });
});
