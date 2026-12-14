import type React from 'react';
import { verticalNeighbor } from './arrowNav';
import { isTv } from './tv';

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/**
 * TV: a text field keeps every arrow key in the WebView, so up·down move the focus to the control above or below
 * (inside the open dialog, if any). Left·right still move the caret.
 */
export function leaveFieldVertically(e: React.KeyboardEvent<HTMLElement>): void {
  if (!isTv || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || e.nativeEvent.isComposing) return;
  const field = e.currentTarget;
  const scope: ParentNode = field.closest('[role="dialog"]') ?? document;
  const items = [...scope.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => el !== field && el.getClientRects().length > 0,
  );
  const next =
    items[
      verticalNeighbor(
        items.map((el) => el.getBoundingClientRect()),
        field.getBoundingClientRect(),
        e.key === 'ArrowDown',
      )
    ];
  if (!next) return;
  e.preventDefault();
  next.focus();
}
