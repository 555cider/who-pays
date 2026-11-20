/** Small Web Animations helpers for the quiz screens; all of them do nothing under prefers-reduced-motion. */

import { prefersReducedMotion } from '../../utils/motion';

function run(el: Element | null | undefined, frames: Keyframe[], opts: KeyframeAnimationOptions) {
  if (!el || prefersReducedMotion() || typeof (el as HTMLElement).animate !== 'function') return;
  (el as HTMLElement).animate(frames, opts);
}

/** Tile / card appearing */
export function popIn(el: Element | null | undefined, delay = 0) {
  run(
    el,
    [
      { opacity: 0, transform: 'scale(0.4) translateY(12px)' },
      { opacity: 1, transform: 'scale(1.12) translateY(0)', offset: 0.7 },
      { opacity: 1, transform: 'scale(1)' },
    ],
    { duration: 320, delay, easing: 'ease-out', fill: 'backwards' },
  );
}

/** Tile turning over to show what is behind it */
export function flip(el: Element | null | undefined, delay = 0) {
  run(
    el,
    [
      { transform: 'perspective(400px) rotateY(90deg)', filter: 'brightness(1.3)' },
      { transform: 'perspective(400px) rotateY(0deg)', filter: 'brightness(1)' },
    ],
    { duration: 380, delay, easing: 'cubic-bezier(.2,.8,.3,1.2)', fill: 'backwards' },
  );
}

/** Short pop for a changed number */
export function bump(el: Element | null | undefined) {
  run(el, [{ transform: 'scale(1)' }, { transform: 'scale(1.35)' }, { transform: 'scale(1)' }], {
    duration: 360,
    easing: 'ease-out',
  });
}

/** Side-to-side shake (오답) */
export function shake(el: Element | null | undefined) {
  run(
    el,
    [
      { transform: 'translateX(0)' },
      { transform: 'translateX(-7px)' },
      { transform: 'translateX(6px)' },
      { transform: 'translateX(-4px)' },
      { transform: 'translateX(3px)' },
      { transform: 'translateX(0)' },
    ],
    { duration: 380, easing: 'ease-out' },
  );
}

/** "+3" rising and fading over a chip */
export function floatUp(el: Element | null | undefined) {
  if (!el) return;
  if (prefersReducedMotion()) {
    // No movement: just show the number for a moment.
    (el as HTMLElement).animate?.([{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], {
      duration: 1100,
      fill: 'forwards',
    });
    return;
  }
  (el as HTMLElement).animate?.(
    [
      { opacity: 0, transform: 'translateY(8px) scale(0.7)' },
      { opacity: 1, transform: 'translateY(-6px) scale(1.15)', offset: 0.25 },
      { opacity: 1, transform: 'translateY(-22px) scale(1)', offset: 0.75 },
      { opacity: 0, transform: 'translateY(-34px) scale(1)' },
    ],
    { duration: 1100, easing: 'ease-out', fill: 'forwards' },
  );
}
