import React, { useCallback, useRef, useState } from 'react';

/** Touch targets smaller than this (CSS px) need a second tap to act */
export const TWO_TAP_BELOW = 44;

/**
 * One rule for every board: a mouse click or a key acts at once; a finger on a small target first arms it (the game
 * shows a preview there) and a second tap on the same target acts. Spread `pointer` on each target (or a parent),
 * call `press(key, act)` from its click handler, and draw the preview where `armed === key`.
 */
export function useTwoTap(targetSize: number) {
  const [armed, setArmed] = useState<string | null>(null);
  const lastPointer = useRef<string>('mouse');
  const needed = targetSize < TWO_TAP_BELOW;

  const press = useCallback(
    (key: string, act: () => void, e?: React.MouseEvent) => {
      // detail 0 = a click synthesized from the keyboard
      const fromKeyboard = e?.detail === 0;
      if (!needed || fromKeyboard || lastPointer.current !== 'touch' || armed === key) {
        setArmed(null);
        act();
        return;
      }
      setArmed(key);
    },
    [needed, armed],
  );
  const reset = useCallback(() => setArmed(null), []);
  const pointer = { onPointerDown: (e: React.PointerEvent) => (lastPointer.current = e.pointerType) };

  return { armed, press, reset, pointer };
}
