import { RefObject, useEffect } from 'react';

const FOCUSABLE =
  'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Focus of an open dialog (`ref` = the `role="dialog"` box): focus moves in (to `initial`, else the first control,
 * unless something inside already has it), the rest of the page turns inert so Tab and the remote's arrow keys stay
 * in the dialog, and on close focus returns to where it was (the button that opened it).
 */
export function useDialogFocus(
  ref: RefObject<HTMLElement | null>,
  open = true,
  initial?: RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    const box = ref.current;
    if (!open || !box) return;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const madeInert: HTMLElement[] = [];
    for (let node: HTMLElement = box; node.parentElement && node !== document.body; node = node.parentElement) {
      for (const sib of node.parentElement.children) {
        if (sib !== node && sib instanceof HTMLElement && !sib.inert) {
          sib.inert = true;
          madeInert.push(sib);
        }
      }
    }
    if (!box.contains(document.activeElement)) {
      (initial?.current ?? box.querySelector<HTMLElement>(FOCUSABLE))?.focus({ preventScroll: true });
    }
    return () => {
      for (const el of madeInert) el.inert = false;
      const now = document.activeElement;
      const lost = !now || now === document.body || box.contains(now);
      if (lost && before?.isConnected) before.focus({ preventScroll: true });
    };
    // The refs are fixed for the dialog's life
  }, [open]);
}
