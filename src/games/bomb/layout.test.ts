import { describe, expect, it } from 'vitest';
import { MIDDLE_ROWS, middleOf, sceneOf, seatSpots } from './layout';

const H = Object.values(MIDDLE_ROWS).reduce((a, b) => a + b, 0);

describe('middleOf', () => {
  // TV field and phone field
  for (const [w, h] of [
    [947, 640],
    [390, 437],
  ])
    it(`keeps the words and the fuse off every head and name tag (${w}×${h})`, () => {
      const sc = sceneOf(w, h, h * 0.2);
      for (let m = 2; m <= 12; m++) {
        const spots = seatSpots(sc, m, false);
        const box = middleOf(sc, spots, (s) => s * 0.3);
        expect(box.u).toBeGreaterThan(sc.ry * 0.45);
        const [x0, x1, y0, y1] = [sc.cx - box.w / 2, sc.cx + box.w / 2, box.top, box.top + box.u * H];
        expect(y1).toBeLessThanOrEqual(h);
        for (const p of spots) {
          const apart =
            p.x + p.s * 0.47 <= x0 ||
            p.x - p.s * 0.47 >= x1 ||
            p.y - p.s * 0.95 >= y1 - 0.5 ||
            p.y + sc.tag * 1.35 <= y0 + 0.5;
          expect(apart, `${m} players, seat at ${p.x.toFixed(0)},${p.y.toFixed(0)}`).toBe(true);
        }
      }
    });
});
