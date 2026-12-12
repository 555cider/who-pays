import { useCallback, useEffect, useRef, useState } from 'react';
import { useLatest } from '../../games/shared/hooks';
import { sound } from '../../utils/sound';

/** The last seconds of a move: the ring turns red and every second ticks */
export const LAST_SECONDS = 5;

/**
 * One move's clock. Pure: every function takes the time, so tests drive it without timers.
 * A turn starts with a limit (0 = no limit, still measures think time), can pause for 작전 타임 and stops on a move.
 */
export interface TurnClock {
  /** Between `startClock` and `stopClock` */
  running: boolean;
  /** Limit of the current turn in ms; 0 = no countdown */
  limitMs: number;
  startedAt: number;
  /** When the countdown reaches zero; null while paused, stopped or unlimited */
  deadline: number | null;
  /** When the pause began; null = not paused */
  pausedAt: number | null;
  /** Countdown left at the pause */
  pausedLeft: number | null;
  /** Paused time of this turn so far (finished pauses only) */
  pausedMs: number;
  /** Last second that ticked */
  lastTick: number | null;
  /** The countdown hit zero this turn (fires once) */
  timedOut: boolean;
}

export const idleClock = (limitMs = 0): TurnClock => ({
  running: false,
  limitMs,
  startedAt: 0,
  deadline: null,
  pausedAt: null,
  pausedLeft: null,
  pausedMs: 0,
  lastTick: null,
  timedOut: false,
});

export const startClock = (limitMs: number, now: number): TurnClock => ({
  ...idleClock(limitMs),
  running: true,
  startedAt: now,
  deadline: limitMs > 0 ? now + limitMs : null,
});

/** A stone went down (or the game ended): the limit stays for the full ring shown until the next turn starts */
export const stopClock = (c: TurnClock): TurnClock => idleClock(c.limitMs);

export function pauseClock(c: TurnClock, now: number): TurnClock {
  if (!c.running || c.pausedAt !== null) return c;
  return {
    ...c,
    pausedAt: now,
    pausedLeft: c.deadline !== null ? Math.max(0, c.deadline - now) : null,
    deadline: null,
  };
}

export function resumeClock(c: TurnClock, now: number): TurnClock {
  if (!c.running || c.pausedAt === null) return c;
  return {
    ...c,
    pausedAt: null,
    pausedMs: c.pausedMs + (now - c.pausedAt),
    deadline: c.pausedLeft !== null ? now + c.pausedLeft : null,
    pausedLeft: null,
  };
}

/** Countdown left in ms: the full limit before a turn starts, frozen while paused */
export function clockLeft(c: TurnClock, now: number): number {
  if (c.deadline !== null) return Math.max(0, c.deadline - now);
  return c.pausedLeft ?? c.limitMs;
}

/** Time the player spent on this move, pauses left out */
export function thinkMs(c: TurnClock, now: number): number {
  if (!c.running) return 0;
  const pausing = c.pausedAt !== null ? now - c.pausedAt : 0;
  return Math.max(0, now - c.startedAt - c.pausedMs - pausing);
}

export type ClockEvent = 'tick' | 'timeout' | null;

/** Advance to `now`: a tick once per second in the last seconds, a timeout once at zero */
export function tickClock(c: TurnClock, now: number): { clock: TurnClock; event: ClockEvent } {
  if (c.deadline === null || c.timedOut) return { clock: c, event: null };
  const left = c.deadline - now;
  if (left <= 0) return { clock: { ...c, timedOut: true, lastTick: 0 }, event: 'timeout' };
  const secs = Math.ceil(left / 1000);
  if (secs <= LAST_SECONDS && c.lastTick !== secs) return { clock: { ...c, lastTick: secs }, event: 'tick' };
  return { clock: c, event: null };
}

/** "m:ss" of a duration in ms */
export function formatClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * The screen's clock: `now` re-renders every 200 ms while `active` (elapsed time, rings), the turn countdown ticks
 * in its last seconds and calls `onTimeout` once at zero. Pause and resume around 작전 타임.
 */
export function useTurnClock({ active, onTimeout }: { active: boolean; onTimeout: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  const clock = useRef<TurnClock>(idleClock());
  const onTimeoutRef = useLatest(onTimeout);

  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => {
      const t = Date.now();
      const { clock: next, event } = tickClock(clock.current, t);
      clock.current = next;
      setNow(t);
      if (event === 'tick') sound.playTick();
      else if (event === 'timeout') onTimeoutRef.current();
    }, 200);
    return () => clearInterval(id);
  }, [active, onTimeoutRef]);

  const apply = useCallback((f: (c: TurnClock, t: number) => TurnClock) => {
    const t = Date.now();
    clock.current = f(clock.current, t);
    setNow(t);
  }, []);
  const start = useCallback((limitMs: number) => apply((_, t) => startClock(limitMs, t)), [apply]);
  const stop = useCallback(() => apply(stopClock), [apply]);
  const pause = useCallback(() => apply(pauseClock), [apply]);
  const resume = useCallback(() => apply(resumeClock), [apply]);
  const think = useCallback(() => thinkMs(clock.current, Date.now()), []);

  const c = clock.current;
  return {
    now,
    /** A turn is being timed (between `start` and `stop`) */
    running: c.running,
    /** Countdown left in ms; between turns the last limit */
    left: clockLeft(c, now),
    paused: c.pausedAt !== null,
    start,
    stop,
    pause,
    resume,
    /** Think time of the current move so far */
    think,
  };
}

export type TurnClockApi = ReturnType<typeof useTurnClock>;
