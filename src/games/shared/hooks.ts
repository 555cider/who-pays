import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import confetti from 'canvas-confetti';
import { Participant } from '../../types';
import { sound } from '../../utils/sound';
import { isGamePaused, onGamePause, pausedMs } from '../../utils/pause';

/** A ref that always holds the latest value, for callbacks read inside long-lived loops and timers. */
export function useLatest<T>(value: T) {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

/**
 * requestAnimationFrame loop for a game screen. `frame(dt, ts)` runs on every animation frame while `running` is
 * true, with `dt` in seconds clamped to `maxDt` (a backgrounded tab must not jump the simulation). The latest
 * `frame` is always used, so the loop is started once and never restarted by re-renders. Speed-ups (2배속,
 * slow motion) stay in `frame`: games scale `dt` differently. While the game is paused (`utils/pause`) `frame` is not
 * called, and `ts` leaves the paused time out.
 */
export function useGameLoop(frame: (dt: number, ts: number) => void, running: boolean, maxDt = 0.05): void {
  const frameRef = useLatest(frame);
  const runningRef = useLatest(running);
  useEffect(() => {
    let raf = 0;
    let last = 0;
    const tick = (now: number) => {
      if (isGamePaused()) {
        last = 0;
      } else {
        const ts = now - pausedMs();
        const dt = last ? Math.min(maxDt, Math.max(0, ts - last) / 1000) : 0;
        last = ts;
        if (runningRef.current) frameRef.current(dt, ts);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [frameRef, runningRef, maxDt]);
}

/** The game is paused under a dialog (`utils/pause`) */
export function useGamePaused(): boolean {
  return useSyncExternalStore(subscribePause, isGamePaused);
}
const subscribePause = (fn: () => void) => onGamePause(fn);

/** 2배속 toggle: the state for the HUD button and a ref for the animation loop. */
export function useFastToggle() {
  const [fast, setFast] = useState(false);
  const fastRef = useLatest(fast);
  return { fast, fastRef, toggleFast: () => setFast((f) => !f) };
}

/** Width of an element in CSS pixels, kept up to date as it resizes. */
export function useElementWidth<T extends HTMLElement>(ref: React.RefObject<T | null>, initial = 0): number {
  const [width, setWidth] = useState(initial);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}

/** Width and height of an element in CSS pixels, kept up to date as it resizes. */
export function useElementSize<T extends HTMLElement>(ref: React.RefObject<T | null>, initial = { w: 0, h: 0 }) {
  const [size, setSize] = useState(initial);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () =>
      setSize((s) =>
        s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight },
      );
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

/** Players by id, and their name (empty for an unknown id). */
export function usePlayers(participants: readonly Participant[]) {
  return useMemo(() => {
    const byId = new Map(participants.map((p) => [p.id, p]));
    return { byId, nameOf: (id: string | null | undefined) => (id ? (byId.get(id)?.name ?? '') : '') };
  }, [participants]);
}

/** The winning moment: fanfare and a confetti burst (skipped under reduced motion). */
export function celebrate(
  opts: { particles?: number; originY?: number; spread?: number; colors?: string[]; fanfare?: () => void } = {},
): void {
  (opts.fanfare ?? (() => sound.playVictoryFanfare()))();
  try {
    confetti({
      disableForReducedMotion: true,
      particleCount: opts.particles ?? 100,
      spread: opts.spread ?? 90,
      origin: { y: opts.originY ?? 0.6 },
      colors: opts.colors,
    });
  } catch {
    // Confetti is decoration: a missing canvas must not stop the game from finishing
  }
}
