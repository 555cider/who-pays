import { useCallback, useEffect, useState } from 'react';
import { sound } from '../../utils/sound';
import type { Team } from '../types';
import type { TurnClockApi } from './turnClock';

/** 작전 타임: once per team, this long, for teams with someone to talk to */
export const HUDDLE_MS = 30_000;

export interface HuddleState {
  active: { team: number; until: number } | null;
  /** `Team.index` of teams that used theirs */
  used: readonly number[];
}

export const noHuddle: HuddleState = { active: null, used: [] };

/** A team of one (or the computer) has nobody to talk to; one per team; one at a time */
export const canHuddle = (s: HuddleState, team: Team): boolean =>
  team.members.length >= 2 && !s.used.includes(team.index) && s.active === null;

export const beginHuddle = (s: HuddleState, team: Team, now: number): HuddleState =>
  canHuddle(s, team) ? { active: { team: team.index, until: now + HUDDLE_MS }, used: [...s.used, team.index] } : s;

export const endHuddle = (s: HuddleState): HuddleState => (s.active ? { ...s, active: null } : s);

export const huddleLeft = (s: HuddleState, now: number): number => (s.active ? Math.max(0, s.active.until - now) : 0);

/**
 * 작전 타임 of a board screen, tied to its turn clock: starting pauses the move's countdown, 끝내기 or running out
 * resumes it. A stone going down ends it too (`close`; the move stops the clock anyway). While `paused` (a dialog
 * covers the board) its own 30 s stand still as well.
 */
export function useHuddle(clock: TurnClockApi, paused = false) {
  const [state, setState] = useState<HuddleState>(noHuddle);
  const [pausedAt, setPausedAt] = useState<number | null>(null);

  // Hold the 작전 타임 countdown while a dialog is up: push its end back by the time it stood still
  useEffect(() => {
    if (paused) {
      setPausedAt(Date.now());
      return;
    }
    if (pausedAt === null) return;
    const held = Date.now() - pausedAt;
    setPausedAt(null);
    setState((s) => (s.active ? { ...s, active: { ...s.active, until: s.active.until + held } } : s));
    // Only on the switch itself
  }, [paused]);

  const start = useCallback(
    (team: Team) => {
      if (!canHuddle(state, team)) return false;
      clock.pause();
      setState(beginHuddle(state, team, Date.now()));
      sound.playBeep(660, 0.18, 'triangle', 0.12);
      return true;
    },
    [state, clock],
  );
  const end = useCallback(() => {
    if (!state.active) return;
    clock.resume();
    setState(endHuddle);
  }, [state, clock]);
  const close = useCallback(() => setState(endHuddle), []);

  // Runs out on the clock's own tick
  useEffect(() => {
    if (pausedAt === null && state.active && clock.now >= state.active.until) end();
  }, [clock.now, state.active, end, pausedAt]);

  return {
    /** The team in 작전 타임, as `Team.index`; null = none */
    team: state.active?.team ?? null,
    active: state.active !== null,
    left: huddleLeft(state, pausedAt ?? clock.now),
    used: (team: Team) => state.used.includes(team.index),
    can: (team: Team) => canHuddle(state, team),
    start,
    end,
    close,
  };
}

export type HuddleApi = ReturnType<typeof useHuddle>;
