import { describe, expect, it } from 'vitest';
import { arrowTarget, Box, verticalNeighbor } from './arrowNav';

/** Cards of `cols` columns, 100×80 with 10 px gaps; `top` shifts a second group down */
const grid = (count: number, cols: number, top = 0): Box[] =>
  Array.from({ length: count }, (_, i) => {
    const left = (i % cols) * 110;
    const t = top + Math.floor(i / cols) * 90;
    return { left, top: t, right: left + 100, bottom: t + 80 };
  });

describe('arrowTarget', () => {
  // 10 luck games in 3 columns (last row 1 card), then a quiz group of 1 below it
  const boxes = [...grid(10, 3), ...grid(1, 3, 400)];

  it('moves along the row and stops at its ends (no wrap)', () => {
    expect(arrowTarget(boxes, 0, 'ArrowRight')).toBe(1);
    expect(arrowTarget(boxes, 1, 'ArrowLeft')).toBe(0);
    expect(arrowTarget(boxes, 2, 'ArrowRight')).toBe(-1);
    expect(arrowTarget(boxes, 3, 'ArrowLeft')).toBe(-1);
    expect(arrowTarget(boxes, 9, 'ArrowRight')).toBe(-1);
  });

  it('moves to the same column in the next row', () => {
    expect(arrowTarget(boxes, 1, 'ArrowDown')).toBe(4);
    expect(arrowTarget(boxes, 4, 'ArrowUp')).toBe(1);
    expect(arrowTarget(boxes, 0, 'ArrowUp')).toBe(-1);
  });

  it('takes the nearest card of a shorter last row, then the next group', () => {
    expect(arrowTarget(boxes, 8, 'ArrowDown')).toBe(9);
    expect(arrowTarget(boxes, 9, 'ArrowDown')).toBe(10);
    expect(arrowTarget(boxes, 10, 'ArrowDown')).toBe(-1);
    expect(arrowTarget(boxes, 10, 'ArrowUp')).toBe(9);
  });

  it('handles a single row (mode switch)', () => {
    const two = grid(2, 2);
    expect(arrowTarget(two, 0, 'ArrowRight')).toBe(1);
    expect(arrowTarget(two, 1, 'ArrowRight')).toBe(-1);
    expect(arrowTarget(two, 0, 'ArrowDown')).toBe(-1);
    expect(arrowTarget(two, 1, 'ArrowUp')).toBe(-1);
  });
});

describe('verticalNeighbor', () => {
  const field: Box = { left: 0, top: 100, right: 300, bottom: 140 };
  const boxes: Box[] = [
    { left: 0, top: 0, right: 40, bottom: 40 }, // above, left
    { left: 0, top: 160, right: 40, bottom: 200 }, // right under the field
    { left: 320, top: 150, right: 360, bottom: 190 }, // closer in y but off to the side
    { left: 0, top: 400, right: 300, bottom: 440 }, // further down
  ];

  it('takes the control right below or above', () => {
    expect(verticalNeighbor(boxes, field, true)).toBe(1);
    expect(verticalNeighbor(boxes, field, false)).toBe(0);
  });

  it('returns -1 with nothing that way', () => {
    expect(verticalNeighbor(boxes.slice(1), field, false)).toBe(-1);
  });
});
