import { describe, expect, it } from 'vitest';
import { STATION_COUNT, STATION_XY } from './engine';
import { SHORTCUTS, makeView, pieceAt, project, shortcutOf, sideSlots } from './view';

/** TV, desktop, laptop and phone fields */
const FIELDS = [
  [868, 590],
  [1500, 790],
  [960, 500],
  [374, 374],
];

describe('yut field', () => {
  it('keeps every station on the field and straight lines straight', () => {
    for (const [w, h] of FIELDS) {
      const view = makeView(w, h, 6);
      for (let s = 0; s < STATION_COUNT; s++) {
        const p = project(view, STATION_XY[s].x, STATION_XY[s].y);
        expect(p.x).toBeGreaterThan(0);
        expect(p.x).toBeLessThan(w);
        expect(p.y).toBeGreaterThan(h * 0.2);
        expect(p.y).toBeLessThan(h);
      }
      const [a, b, c] = [5, 22, 15].map((s) => project(view, STATION_XY[s].x, STATION_XY[s].y));
      expect((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)).toBeCloseTo(0, 3);
    }
  });

  it('gives each waiting or arrived piece its own spot beside the mat, inside the field', () => {
    for (const [w, h] of FIELDS)
      for (let n = 1; n <= 12; n++)
        for (const side of [1, -1] as const) {
          const view = makeView(w, h, n);
          const slots = sideSlots(view, n, side);
          expect(slots).toHaveLength(n);
          expect(new Set(slots.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)).size).toBe(n);
          for (const p of slots) {
            expect(Math.abs(p.x - w / 2) + pieceAt(view, p.s) * 0.3).toBeLessThanOrEqual(w / 2);
            expect((p.x - w / 2) * side).toBeGreaterThan(0);
          }
        }
  });

  it('has a spot for everyone in a crowd', () => {
    for (const [w, h] of FIELDS)
      for (const n of [12, 20, 40])
        for (const side of [1, -1] as const) {
          const slots = sideSlots(makeView(w, h, n), n, side);
          expect(slots).toHaveLength(n);
          expect(new Set(slots.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)).size).toBe(n);
          for (const p of slots) {
            expect(p.x).toBeGreaterThan(0);
            expect(p.x).toBeLessThan(w);
            expect(p.y).toBeGreaterThan(0);
            expect(p.y).toBeLessThan(h);
          }
        }
  });

  it('lights the shortcut of the station it starts from', () => {
    SHORTCUTS.forEach((route, i) => expect(shortcutOf(route[0])).toBe(i));
    expect(shortcutOf(3)).toBe(-1);
  });
});
