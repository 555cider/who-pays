import { describe, expect, it } from 'vitest';
import {
  clockLeft,
  formatClock,
  idleClock,
  pauseClock,
  resumeClock,
  startClock,
  stopClock,
  thinkMs,
  tickClock,
  TurnClock,
} from './turnClock';

/** Ticks every 200 ms from `from` to `to`, collecting the events */
function run(c: TurnClock, from: number, to: number) {
  const events: { at: number; event: string }[] = [];
  for (let t = from; t <= to; t += 200) {
    const r = tickClock(c, t);
    c = r.clock;
    if (r.event) events.push({ at: t, event: r.event });
  }
  return { clock: c, events };
}

describe('turn clock', () => {
  it('counts down from the limit and shows the full limit between turns', () => {
    const c = startClock(10_000, 1000);
    expect(clockLeft(c, 1000)).toBe(10_000);
    expect(clockLeft(c, 4000)).toBe(7000);
    expect(clockLeft(c, 20_000)).toBe(0);
    expect(clockLeft(stopClock(c), 20_000)).toBe(10_000);
  });

  it('ticks once per second in the last five seconds, then times out once', () => {
    const { events } = run(startClock(10_000, 0), 0, 12_000);
    expect(events.filter((e) => e.event === 'tick').map((e) => e.at)).toEqual([5000, 6000, 7000, 8000, 9000]);
    expect(events.filter((e) => e.event === 'timeout').map((e) => e.at)).toEqual([10_000]);
  });

  it('stops for a pause: no tick, no timeout, the same time left after resuming', () => {
    let c = startClock(10_000, 0);
    c = pauseClock(c, 3000);
    expect(clockLeft(c, 3000)).toBe(7000);
    const paused = run(c, 3000, 40_000);
    expect(paused.events).toEqual([]);
    expect(clockLeft(paused.clock, 40_000)).toBe(7000);
    c = resumeClock(paused.clock, 40_000);
    expect(clockLeft(c, 41_000)).toBe(6000);
    expect(run(c, 40_000, 48_000).events.at(-1)).toEqual({ at: 47_000, event: 'timeout' });
  });

  it('leaves pauses out of the think time', () => {
    let c = startClock(0, 0);
    c = pauseClock(c, 2000);
    expect(thinkMs(c, 12_000)).toBe(2000);
    c = resumeClock(c, 32_000);
    expect(thinkMs(c, 35_000)).toBe(5000);
  });

  it('never times out without a limit, nor before a turn starts', () => {
    expect(run(startClock(0, 0), 0, 60_000).events).toEqual([]);
    expect(run(idleClock(10_000), 0, 60_000).events).toEqual([]);
    // Pause and resume outside a turn change nothing
    expect(pauseClock(idleClock(), 5)).toEqual(idleClock());
    expect(resumeClock(idleClock(), 5)).toEqual(idleClock());
  });

  it('formats m:ss', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(29_999)).toBe('0:29');
    expect(formatClock(30_000)).toBe('0:30');
    expect(formatClock(125_000)).toBe('2:05');
    expect(formatClock(-5)).toBe('0:00');
  });
});
