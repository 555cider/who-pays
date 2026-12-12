import { useCallback, useEffect, useState } from 'react';

/** Browser full screen (Fullscreen API) of the whole page; `supported` is false where the page can't ask (iPhone Safari) */
export function useFullscreen() {
  const supported = typeof document !== 'undefined' && document.fullscreenEnabled === true;
  const [isFull, setIsFull] = useState(() => supported && !!document.fullscreenElement);
  useEffect(() => {
    if (!supported) return;
    const onChange = () => setIsFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, [supported]);
  const toggle = useCallback(() => {
    const done = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    // Refused (no user gesture, a policy): the button just stays as it is
    done.catch(() => {});
  }, []);
  return { supported, isFull, toggle };
}

/**
 * Keeps the screen on while `active` (Screen Wake Lock, where supported). The browser drops the lock whenever the tab
 * is hidden, so it is taken again when the tab shows; it is let go when `active` turns false.
 */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let done = false;
    let asking = false;
    const request = () => {
      if (done || asking || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      asking = true;
      navigator.wakeLock
        .request('screen')
        .then(
          (l) => {
            if (done) l.release().catch(() => {});
            else lock = l;
          },
          // Refused (battery saver, a policy): the screen just follows its own timeout
          () => {},
        )
        .finally(() => {
          asking = false;
        });
    };
    request();
    document.addEventListener('visibilitychange', request);
    return () => {
      done = true;
      document.removeEventListener('visibilitychange', request);
      lock?.release().catch(() => {});
    };
  }, [active]);
}
