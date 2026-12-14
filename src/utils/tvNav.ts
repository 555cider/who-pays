import { isArrowKey, type ArrowKey, type Box } from './arrowNav';

/**
 * Remote arrow keys for the whole page (TV only), in place of the WebView's own spatial navigation. That one only
 * looks at what is on screen, so with the page scrolled a pinned bar (sticky header, fixed start bar) is always the
 * nearest thing up or down and the content scrolled out of view can never be reached again. Here page content comes
 * first, wherever it is scrolled; a pinned bar is picked only when no content lies that way.
 *
 * Runs after the page's own handlers (bubble phase on window): a grid, a board cursor or a text field that handles
 * the key calls preventDefault and this stays out of it.
 */

const FOCUSABLE =
  'button, [href], input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"]), [role="radio"], [role="checkbox"]';

/**
 * Index of the box an arrow key moves to from `from`, or -1. A box counts when it lies that way (its center past
 * `from`'s center, and it does not start behind `from`'s far edge); the score is the gap along the key plus twice the
 * sideways offset, so the control straight ahead wins over a closer one off to the side.
 */
export function spatialPick(from: Box, boxes: readonly Box[], key: ArrowKey): number {
  const horizontal = key === 'ArrowLeft' || key === 'ArrowRight';
  const sign = key === 'ArrowRight' || key === 'ArrowDown' ? 1 : -1;
  const cx = (b: Box) => (b.left + b.right) / 2;
  const cy = (b: Box) => (b.top + b.bottom) / 2;
  let best = -1;
  let bestScore = Infinity;
  boxes.forEach((b, i) => {
    const ahead = horizontal ? (cx(b) - cx(from)) * sign : (cy(b) - cy(from)) * sign;
    if (ahead <= 1) return;
    let gap: number;
    let side: number;
    if (horizontal) {
      gap = sign > 0 ? b.left - from.right : from.left - b.right;
      side = Math.max(0, b.top - from.bottom, from.top - b.bottom);
    } else {
      gap = sign > 0 ? b.top - from.bottom : from.top - b.bottom;
      side = Math.max(0, b.left - from.right, from.left - b.right);
    }
    // Overlapping along the key (a tall box beside a short one) counts as touching
    const score = Math.max(0, gap) + 2 * side + (horizontal ? 0 : Math.abs(cx(b) - cx(from)) / 1000);
    if (score < bestScore) {
      best = i;
      bestScore = score;
    }
  });
  return best;
}

function pinned(el: Element): boolean {
  for (let n: Element | null = el; n && n !== document.body; n = n.parentElement) {
    const p = getComputedStyle(n).position;
    if (p === 'fixed' || p === 'sticky') return true;
  }
  return false;
}

function usable(el: HTMLElement): boolean {
  if ((el as HTMLButtonElement).disabled || el.closest('[inert]')) return false;
  if (el.getClientRects().length === 0) return false;
  const s = getComputedStyle(el);
  return s.visibility !== 'hidden' && s.pointerEvents !== 'none';
}

/** Scroll `el` into view clear of the pinned bars at the top and bottom of the screen */
function reveal(el: HTMLElement, bars: HTMLElement[]) {
  let top = 0;
  let bottom = innerHeight;
  for (const b of bars) {
    const r = b.getBoundingClientRect();
    if (r.height > innerHeight / 3) continue;
    // Upper or lower half, not the screen edge: the TV layout pins the header inside the safe area
    if (r.top + r.height / 2 < innerHeight / 2) top = Math.max(top, r.bottom);
    else bottom = Math.min(bottom, r.top);
  }
  const r = el.getBoundingClientRect();
  const margin = 12;
  if (r.top < top + margin) scrollBy(0, r.top - top - margin);
  else if (r.bottom > bottom - margin) scrollBy(0, Math.min(r.bottom - bottom + margin, r.top - top - margin));
}

function onKey(e: KeyboardEvent) {
  if (e.defaultPrevented || !isArrowKey(e.key) || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const from = document.activeElement as HTMLElement | null;
  // Nothing focused: the WebView's own navigation finds a start
  if (!from || from === document.body) return;
  const horizontal = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
  // Left·right move the caret in a text field being edited
  if (horizontal && isField(from) && !from.readOnly) return;
  const dialogs = [...document.querySelectorAll<HTMLElement>('[role="dialog"], [role="alertdialog"]')].filter(
    (d) => d.getClientRects().length > 0,
  );
  const scope: ParentNode = dialogs.at(-1) ?? document;
  const all = [...scope.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el !== from && usable(el));
  const content = all.filter((el) => !pinned(el));
  const bars = all.filter((el) => pinned(el));
  const a = from.getBoundingClientRect();
  let next =
    content[
      spatialPick(
        a,
        content.map((el) => el.getBoundingClientRect()),
        e.key,
      )
    ];
  next ??=
    bars[
      spatialPick(
        a,
        bars.map((el) => el.getBoundingClientRect()),
        e.key,
      )
    ];
  e.preventDefault();
  // Text with nothing to focus in it (a long rules text, a ranking taller than the screen) is read by scrolling: up·down
  // scroll it while it can, before the focus jumps past it to a dialog's buttons or a pinned bar. With nothing that
  // way at all, the key scrolls or does nothing, rather than letting the WebView jump somewhere unrelated.
  if (!horizontal) {
    const sign = e.key === 'ArrowDown' ? 1 : -1;
    const box = scrollBox(scope, from);
    const passesText = !next || (box ? !box.contains(next) : pinned(next));
    if (passesText && canScroll(box, sign)) {
      scrollStep(box, sign);
      return;
    }
  }
  if (!next) return;
  // Always focus without the browser's scroll: the TV WebView opens the on-screen keyboard on a text field it scrolls
  // to, while passing through a field should not. Inside a dialog scroll its body; on the page, clear of the pinned
  // header and start bar.
  next.focus({ preventScroll: true });
  if (dialogs.length) next.scrollIntoView({ block: 'nearest' });
  else if (!pinned(next)) reveal(next, [...document.querySelectorAll<HTMLElement>('header, [data-start-bar]')]);
}

function scrollable(el: Element): boolean {
  const s = getComputedStyle(el).overflowY;
  return (s === 'auto' || s === 'scroll') && el.scrollHeight > el.clientHeight + 1;
}

/** The box up·down scroll: the one around `from`, else a dialog's scrolling body; null = the page */
function scrollBox(scope: ParentNode, from: HTMLElement): Element | null {
  for (let n = from.parentElement; n && n !== document.body; n = n.parentElement) if (scrollable(n)) return n;
  return scope === document ? null : ([...scope.querySelectorAll('*')].find(scrollable) ?? null);
}

function canScroll(box: Element | null, sign: number): boolean {
  const top = box ? box.scrollTop : scrollY;
  const max = box ? box.scrollHeight - box.clientHeight : document.documentElement.scrollHeight - innerHeight;
  return sign > 0 ? top < max - 1 : top > 1;
}

/** Most of a screen: what was at the bottom edge stays in view */
function scrollStep(box: Element | null, sign: number) {
  const top = sign * Math.round((box ? box.clientHeight : innerHeight) * 0.6);
  if (box) box.scrollBy({ top });
  else scrollBy({ top });
}

const TEXT_FIELD = 'textarea, input:not([type]), input[type=text], input[type=search]';
const isField = (t: EventTarget | null): t is HTMLInputElement | HTMLTextAreaElement =>
  t instanceof HTMLElement && t.matches(TEXT_FIELD);

/**
 * Text fields under the remote. The TV WebView opens the on-screen keyboard on any text field the focus reaches and
 * then keeps the arrow keys from the page, so passing through a field would trap the remote. A field is read-only
 * while the focus merely sits on it (no keyboard, arrows move on); OK makes it editable and opens the keyboard.
 * Once the keyboard is closed again (back), the shell hands up·down to `__tvLeaveField`, replayed here as the key the
 * field's own handler and this navigation expect.
 */
function installFieldGuard() {
  let unlocking = false;
  document.addEventListener('focusin', (e) => {
    const t = e.target;
    if (unlocking || !isField(t) || t.readOnly) return;
    t.readOnly = true;
    t.dataset.tvLocked = '';
  });
  document.addEventListener('focusout', (e) => {
    const t = e.target;
    if (unlocking || !isField(t) || !('tvLocked' in t.dataset)) return;
    t.readOnly = false;
    delete t.dataset.tvLocked;
  });
  window.addEventListener(
    'keydown',
    (e) => {
      const t = e.target;
      if (e.key !== 'Enter' || !isField(t) || !('tvLocked' in t.dataset)) return;
      e.preventDefault();
      e.stopPropagation();
      // Refocus as editable inside the key press: the WebView opens the keyboard for it
      unlocking = true;
      t.readOnly = false;
      delete t.dataset.tvLocked;
      t.blur();
      t.focus({ preventScroll: true });
      unlocking = false;
    },
    true,
  );

  const shell = (window as { WhoPaysTV?: { setEditing(on: boolean): void } }).WhoPaysTV;
  if (!shell) return;
  document.addEventListener('focusin', (e) => shell.setEditing(isField(e.target)));
  document.addEventListener('focusout', (e) => {
    if (!isField(e.relatedTarget)) shell.setEditing(false);
  });
  (window as { __tvLeaveField?: (key: string) => void }).__tvLeaveField = (key) => {
    const field = document.activeElement;
    if (isField(field)) field.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  };
}

export function installTvNav() {
  window.addEventListener('keydown', onKey);
  installFieldGuard();
}
