import { useEffect } from 'react';
import { isTv } from '../../utils/tv';

/**
 * Boards played with arrow keys and Enter (a TV remote, a keyboard). Each board marks the one control a player on keys
 * starts from with `data-key-home` (4목: a column, 오목: the cursor point, 윷놀이: 윷 던지기 or a landing spot). When a
 * move takes the focused control away, the game puts focus back there; a pointer user's focus is never moved.
 */

const NAV_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Tab']);
/** The last input was a navigation key (a TV starts that way: it has no pointer) */
let byKeys = isTv;
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => NAV_KEYS.has(e.key) && (byKeys = true), true);
  window.addEventListener('pointerdown', () => (byKeys = false), true);
}

export const ARROWS: Record<string, [number, number]> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
};

const dialogOpen = () => !!document.querySelector('[role="dialog"], dialog[open]');

/** Focus is on nothing a player can use: the page itself, a removed element or a disabled one */
export function focusLost(): boolean {
  const a = document.activeElement;
  return !a || a === document.body || !a.isConnected || (a as HTMLButtonElement).disabled === true;
}

/** Focus `el` for a player on keys; `onlyIfLost` leaves focus that is still on a usable control */
export function focusForKeys(el: Element | null | undefined, onlyIfLost = false) {
  if (!(el instanceof HTMLElement) || !byKeys || dialogOpen()) return;
  if (onlyIfLost && !focusLost()) return;
  el.focus();
}

/** The board's `data-key-home` control */
export const keyHome = () => document.querySelector('.board-frame [data-key-home]');

/**
 * Back to the board's `data-key-home` once the current render has landed, from a button that goes away or can no
 * longer be used (`from`: it moves focus off that button too)
 */
export function focusKeyHomeSoon(from?: Element | null) {
  setTimeout(() => focusForKeys(keyHome(), !from || document.activeElement !== from), 0);
}

/**
 * Keys on a board, for every game (in BoardFrame):
 * - A held Enter repeats nothing: the focused control stays put once pressed (aria-disabled), and a repeat would play
 *   the next move (the next throw, the next player's stone) from it.
 * - An arrow or Enter pressed while focus is lost (the control went away under it) lands on the board's
 *   `data-key-home` instead of wherever spatial navigation would start from (the app header). A board whose pieces are
 *   still moving marks itself `data-key-wait` (no home yet): the key does nothing, and the game focuses the home once
 *   the move has played out. A board with neither leaves the key to spatial navigation.
 */
export function useBoardKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && e.repeat) {
        e.preventDefault();
        return;
      }
      if (!(e.key in ARROWS || e.key === 'Enter') || !focusLost() || dialogOpen()) return;
      const home = keyHome();
      if (home instanceof HTMLElement) {
        e.preventDefault();
        home.focus();
      } else if (document.querySelector('.board-frame [data-key-wait]')) e.preventDefault();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
}
