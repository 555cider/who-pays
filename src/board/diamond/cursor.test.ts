import { describe, expect, it } from 'vitest';
import { startCell, stepCursor } from './cursor';
import { makeBoard } from './engine';

const SQ3 = Math.sqrt(3);

function setup(pieces: number) {
  const b = makeBoard(pieces);
  const pts = b.cells.map(({ q, r }) => [SQ3 * (q + r / 2), 1.5 * r] as const);
  const at = (q: number, r: number) => b.id.get(`${q},${r}`)!;
  return { b, pts, at };
}

describe('stepCursor', () => {
  it('moves left and right within the row and stops at its end', () => {
    const { pts, at } = setup(6);
    expect(stepCursor(pts, at(0, 0), 'right')).toBe(at(1, 0));
    expect(stepCursor(pts, at(0, 0), 'left')).toBe(at(-1, 0));
    // Row r=0 of the small star (between the side notches) runs q -3..3
    expect(stepCursor(pts, at(3, 0), 'right')).toBe(-1);
    expect(stepCursor(pts, at(-3, 0), 'left')).toBe(-1);
  });

  it('keeps to a column on repeated up and down presses', () => {
    const { pts, at } = setup(6);
    const x0 = pts[at(0, 0)][0];
    let c = at(0, 0);
    const xs: number[] = [];
    for (let i = 0; i < 4; i++) {
      c = stepCursor(pts, c, 'up', x0);
      xs.push(pts[c][0]);
    }
    // Zigzag around the start column, never more than half a cell off
    for (const x of xs) expect(Math.abs(x - x0)).toBeLessThan(1);
    // And back down to where it started
    for (let i = 0; i < 4; i++) c = stepCursor(pts, c, 'down', x0);
    expect(c).toBe(at(0, 0));
  });

  it('ends at the tip of an arm and beside a short row', () => {
    const { pts, at } = setup(6);
    // Top tip (r=-6) has one cell; nothing above it
    expect(stepCursor(pts, at(3, -6), 'up')).toBe(-1);
    // From the far left of row r=-3 the short row above (r=-4, q 1..3) is out of reach
    expect(stepCursor(pts, at(-3, -3), 'up')).toBe(-1);
    // Bottom tip
    expect(stepCursor(pts, at(-3, 6), 'down')).toBe(-1);
  });

  it('reaches every cell of the big board from the middle', () => {
    const { b, pts } = setup(10);
    const seen = new Set<number>([b.id.get('0,0')!]);
    const queue = [...seen];
    while (queue.length) {
      const c = queue.pop()!;
      for (const d of ['left', 'right', 'up', 'down'] as const) {
        const n = stepCursor(pts, c, d);
        if (n >= 0 && !seen.has(n)) {
          seen.add(n);
          queue.push(n);
        }
      }
    }
    expect(seen.size).toBe(b.cells.length);
  });
});

describe('startCell', () => {
  it('keeps the previous spot when it is still a candidate, else the nearest', () => {
    const { pts, at } = setup(6);
    // Three cells of the bottom arm
    const cells = [at(-3, 6), at(-2, 5), at(-1, 4)];
    expect(startCell(pts, cells, at(-2, 5))).toBe(at(-2, 5));
    expect(startCell(pts, cells, at(-4, 3))).toBe(at(-2, 5));
    // No previous spot: the one nearest the middle
    expect(startCell(pts, cells)).toBe(at(-1, 4));
    expect(startCell(pts, [])).toBeNull();
  });
});
