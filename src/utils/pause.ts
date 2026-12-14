/**
 * Game pause while a dialog sits over a bet game (게임 방법, the back button's 경기를 그만둘까요?). One switch for the
 * shared pieces every game runs on: the frame loop (`useGameLoop`), delayed steps (`useTimers`), the 3-2-1
 * countdown, sound and music. The game clock (`gameNow`, the loop's `ts`) leaves the paused time out, so a game
 * picks up exactly where it stopped.
 */

let paused = false;
let pausedAt = 0;
let pausedTotal = 0;
const listeners = new Set<(paused: boolean) => void>();

export function isGamePaused(): boolean {
  return paused;
}

export function setGamePaused(on: boolean): void {
  if (on === paused) return;
  paused = on;
  const now = performance.now();
  if (on) pausedAt = now;
  else pausedTotal += now - pausedAt;
  listeners.forEach((fn) => fn(on));
}

/** Called on every pause and resume */
export function onGamePause(fn: (paused: boolean) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Milliseconds spent paused so far (the frame loop takes them off the frame time) */
export function pausedMs(): number {
  return pausedTotal;
}

/** `performance.now()` without the paused time; stands still while paused */
export function gameNow(): number {
  return (paused ? pausedAt : performance.now()) - pausedTotal;
}

/**
 * `setTimeout` that holds while the game is paused and runs out the time it had left once it resumes. Returns the
 * cancel function.
 */
export function pausableTimeout(fn: () => void, ms: number): () => void {
  let left = ms;
  let since = 0;
  let id: ReturnType<typeof setTimeout> | undefined;
  let over = false;
  const run = () => {
    since = performance.now();
    id = setTimeout(() => {
      over = true;
      stop();
      fn();
    }, left);
  };
  const stop = onGamePause((on) => {
    if (over) return;
    if (on) {
      clearTimeout(id);
      id = undefined;
      left = Math.max(0, left - (performance.now() - since));
    } else run();
  });
  if (!paused) run();
  return () => {
    over = true;
    clearTimeout(id);
    stop();
  };
}
