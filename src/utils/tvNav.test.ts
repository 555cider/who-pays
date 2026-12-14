import { describe, expect, it } from 'vitest';
import { spatialPick } from './tvNav';

const box = (left: number, top: number, w = 100, h = 50) => ({ left, top, right: left + w, bottom: top + h });

describe('spatialPick', () => {
  // 3×2 grid of cards, a lone button far below on the left
  const grid = [box(0, 0), box(120, 0), box(240, 0), box(0, 70), box(120, 70), box(240, 70), box(0, 400)];

  it('moves along the row and between rows', () => {
    expect(spatialPick(grid[0], grid, 'ArrowRight')).toBe(1);
    expect(spatialPick(grid[1], grid, 'ArrowDown')).toBe(4);
    expect(spatialPick(grid[5], grid, 'ArrowUp')).toBe(2);
    expect(spatialPick(grid[4], grid, 'ArrowLeft')).toBe(3);
  });

  it('reaches content scrolled out of view (negative or past-the-screen boxes)', () => {
    const above = box(0, -300);
    expect(spatialPick(grid[0], [above, ...grid], 'ArrowUp')).toBe(0);
    expect(spatialPick(grid[3], grid, 'ArrowDown')).toBe(6);
  });

  it('prefers the control straight ahead over a closer one off to the side', () => {
    const from = box(0, 0);
    const side = box(400, 60);
    const straight = box(0, 150);
    expect(spatialPick(from, [side, straight], 'ArrowDown')).toBe(1);
  });

  it('gives -1 when nothing lies that way', () => {
    expect(spatialPick(grid[2], grid, 'ArrowRight')).toBe(-1);
    expect(spatialPick(grid[0], grid, 'ArrowUp')).toBe(-1);
  });
});
