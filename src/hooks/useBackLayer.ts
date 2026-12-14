import { useEffect, useRef } from 'react';

/**
 * Back button (browser, phone, TV remote) as a stack of layers: a screen off the lobby (game, result), a dialog. Each
 * open layer owns one history entry, so a back press closes the top layer instead of leaving the app; a layer closed
 * by its own button or Esc takes its entry with it.
 *
 * The entries carry only their depth (`whoPaysDepth`); one reconcile step keeps the entry count equal to the open
 * layers: it pushes missing entries and goes back over extra ones with a single `history.go`.
 */

/** What a layer does on a back press: close itself, or `'stay'` (it keeps its entry: a game asking first). */
export type BackHandler = () => 'stay' | void;

const KEY = 'whoPaysDepth';

interface Layer {
  onBack: BackHandler;
}

const stack: Layer[] = [];
/** Depth of the entry the page was loaded on (a reload inside a game keeps its entries; they stay below ours) */
let base: number | null = null;
/** Our own `history.go` is on its way: the popstate it causes is not a back press */
let moving = false;
let scheduled = false;

function depth(): number {
  const d = (history.state as Record<string, unknown> | null)?.[KEY];
  return typeof d === 'number' ? d : 0;
}

function reconcile() {
  if (moving || base === null) return;
  const want = base + stack.length;
  let have = depth();
  if (have > want) {
    moving = true;
    history.go(want - have);
    return;
  }
  while (have < want) {
    have++;
    history.pushState({ ...(history.state as object | null), [KEY]: have }, '');
  }
}

/** Layers open and close in the same commit (leave = dialog + game): one history move for all of them */
function schedule() {
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => {
    scheduled = false;
    reconcile();
  });
}

function onPop() {
  if (moving) {
    moving = false;
    reconcile();
    return;
  }
  const have = depth();
  if (base !== null && have < base) base = have;
  const keep = Math.max(0, have - (base ?? 0));
  // Back over one or more entries: top layers first, until one stays
  for (let i = stack.length - 1; i >= keep; i--) {
    const layer = stack[i];
    stack.splice(i, 1);
    if (layer.onBack() === 'stay') {
      stack.splice(i, 0, layer);
      break;
    }
  }
  reconcile();
}

function init() {
  if (base !== null) return;
  base = depth();
  window.addEventListener('popstate', onPop);
}

/**
 * While `active`, a back press calls `onBack` instead of the page going back. `onBack` closes the layer (its state
 * turns `active` off) or returns `'stay'`. Closing the layer any other way removes its history entry.
 */
export function useBackLayer(active: boolean, onBack: BackHandler) {
  const handler = useRef(onBack);
  useEffect(() => {
    handler.current = onBack;
  });
  useEffect(() => {
    if (!active) return;
    init();
    const layer: Layer = { onBack: () => handler.current() };
    stack.push(layer);
    schedule();
    return () => {
      const i = stack.indexOf(layer);
      // Already gone when a back press closed it
      if (i < 0) return;
      stack.splice(i, 1);
      schedule();
    };
  }, [active]);
}
