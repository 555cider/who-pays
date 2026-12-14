/** Box of an on-screen item, as `getBoundingClientRect` gives it */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export type ArrowKey = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight';

export const isArrowKey = (key: string): key is ArrowKey =>
  key === 'ArrowUp' || key === 'ArrowDown' || key === 'ArrowLeft' || key === 'ArrowRight';

/**
 * Index of the item an arrow key moves to in a laid-out grid, or -1 at the edge (no wrap), so the key is left to the
 * page (the TV's spatial navigation then leaves the group). Left·right stay on the row; up·down take the nearest row
 * that way and, in it, the item closest in x. Works for any column count and for groups stacked one under another.
 */
export function arrowTarget(boxes: readonly Box[], from: number, key: ArrowKey): number {
  const a = boxes[from];
  if (!a) return -1;
  const cx = (b: Box) => (b.left + b.right) / 2;
  const cy = (b: Box) => (b.top + b.bottom) / 2;
  const horizontal = key === 'ArrowLeft' || key === 'ArrowRight';
  const sign = key === 'ArrowRight' || key === 'ArrowDown' ? 1 : -1;
  let best = -1;
  let bestMain = Infinity;
  let bestCross = Infinity;
  boxes.forEach((b, i) => {
    if (i === from) return;
    if (horizontal) {
      // Same row: the vertical spans overlap
      if (b.bottom <= a.top || b.top >= a.bottom) return;
      const d = (cx(b) - cx(a)) * sign;
      if (d <= 1 || d >= bestMain) return;
      best = i;
      bestMain = d;
    } else {
      const d = (cy(b) - cy(a)) * sign;
      // Another row: its center is past this item's edge
      if (d <= (a.bottom - a.top) / 2) return;
      const cross = Math.abs(cx(b) - cx(a));
      // Rows a few px apart count as one; nearest row first, then nearest in x
      if (d < bestMain - 4 || (Math.abs(d - bestMain) <= 4 && cross < bestCross)) {
        best = i;
        bestMain = d;
        bestCross = cross;
      }
    }
  });
  return best;
}

/**
 * Index of the box nearest below (`down`) or above `from`, for leaving a text field, or -1. Horizontal distance
 * counts double so the control right under the field wins over a closer one off to the side.
 */
export function verticalNeighbor(boxes: readonly Box[], from: Box, down: boolean): number {
  let best = -1;
  let bestScore = Infinity;
  boxes.forEach((b, i) => {
    const gapY = down ? b.top - from.bottom : from.top - b.bottom;
    if (gapY < -1) return;
    const gapX = Math.max(0, b.left - from.right, from.left - b.right);
    const score = Math.max(0, gapY) + 2 * gapX;
    if (score < bestScore) {
      best = i;
      bestScore = score;
    }
  });
  return best;
}
