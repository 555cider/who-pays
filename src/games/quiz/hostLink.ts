import { useEffect, useRef, useState } from 'react';
import { useLatest } from '../shared/hooks';
import { QuizPhase } from './types';

/**
 * 진행자 창: a second window of the same browser (laptop screen) that shows the MC the answer
 * while the main window is on the TV. No server — the two windows talk over BroadcastChannel.
 */

export const CHANNEL_NAME = 'who-pays-quiz-host';
const WINDOW_NAME = 'who-pays-quiz-host';

export interface HostPlayer {
  id: string;
  name: string;
  emoji: string;
  score: number;
  rank: number;
  danger: boolean;
  /** Can answer this question (tiebreak: only the tied players) */
  eligible: boolean;
  /** Answered wrong on this question */
  locked: boolean;
}

export interface HostState {
  title: string;
  emoji: string;
  phase: QuizPhase;
  started: boolean;
  /** A dialog on the main window holds the quiz; presses wait until it closes */
  paused: boolean;
  /** "3 / 5", "연장 2" */
  counter: string;
  tiebreak: boolean;
  final: boolean;
  multiplier: number;
  label?: string;
  answer?: string;
  hint?: string;
  /** Points a correct answer gives right now (question phase) */
  points?: number;
  secsLeft: number;
  canUndo: boolean;
  /** Reveal: who got it, or why it was revealed */
  revealText?: string;
  /** Tiebreak intro: what the tiebreak decides */
  tiebreakText?: string;
  players: HostPlayer[];
}

/** 'space' lets the main window choose 패스 or 다음 문제 from the live phase, like its own Space key */
export type HostAction = 'award' | 'wrong' | 'unlock' | 'skip' | 'next' | 'undo' | 'space';

/** sid: one id per running quiz screen, so a stray second tab never takes the host's presses */
export type MainMessage = { t: 'state'; sid: string; s: HostState } | { t: 'end'; sid: string } | { t: 'ping' };
export type HostMessage = { t: 'hello' } | { t: 'here' } | { t: 'act'; sid: string; a: HostAction; id?: string };

/** Main posts its state at least this often; the host shows 연결 끊김 after HOST_SILENCE_MS without it */
const HEARTBEAT_MS = 1000;
export const HOST_SILENCE_MS = 3500;

export const hostLinkSupported = typeof window !== 'undefined' && 'BroadcastChannel' in window;

let hostWin: Window | null = null;

export function isHostWindow(): boolean {
  return new URLSearchParams(window.location.search).get('host') === 'quiz';
}

/** Opens (or brings forward) the 진행자 창. Must run from a click. */
export function openHostWindow(): boolean {
  if (hostWin && !hostWin.closed) {
    hostWin.focus();
    return true;
  }
  const url = `${window.location.pathname}?host=quiz`;
  hostWin = window.open(url, WINDOW_NAME, 'popup=yes,width=760,height=820');
  return !!hostWin;
}

/**
 * Whether a 진행자 창 is open: one opened from here that isn't closed, or any that answers a ping
 * (so the state survives a reload of this window).
 */
export function useHostWindowOpen(): boolean {
  const [open, setOpen] = useState(() => !!hostWin && !hostWin.closed);
  useEffect(() => {
    if (!hostLinkSupported) return;
    const ch = new BroadcastChannel(CHANNEL_NAME);
    let lastHere = 0;
    ch.onmessage = (ev: MessageEvent<HostMessage>) => {
      if (ev.data?.t === 'here' || ev.data?.t === 'hello') lastHere = Date.now();
    };
    const tick = () => {
      ch.postMessage({ t: 'ping' } satisfies MainMessage);
      setOpen((!!hostWin && !hostWin.closed) || Date.now() - lastHere < 2500);
    };
    tick();
    const id = window.setInterval(tick, 800);
    return () => {
      window.clearInterval(id);
      ch.close();
    };
  }, []);
  return open;
}

/** Main window side: publishes the quiz state and runs actions sent from the 진행자 창 */
export function useHostLinkMain(state: HostState, onAction: (a: HostAction, id?: string) => void): void {
  const stateRef = useLatest(state);
  const actionRef = useLatest(onAction);
  const chRef = useRef<BroadcastChannel | null>(null);
  const sid = useRef('');
  if (!sid.current) sid.current = Math.random().toString(36).slice(2) + Date.now().toString(36);

  useEffect(() => {
    if (!hostLinkSupported) return;
    const ch = new BroadcastChannel(CHANNEL_NAME);
    chRef.current = ch;
    const me = sid.current;
    const postState = () => ch.postMessage({ t: 'state', sid: me, s: stateRef.current } satisfies MainMessage);
    const end = () => ch.postMessage({ t: 'end', sid: me } satisfies MainMessage);
    ch.onmessage = (ev: MessageEvent<HostMessage>) => {
      const m = ev.data;
      if (m?.t === 'hello') postState();
      else if (m?.t === 'act' && m.sid === me) actionRef.current(m.a, m.id);
    };
    postState();
    const beat = window.setInterval(postState, HEARTBEAT_MS);
    // effect cleanup does not run on reload / tab close
    window.addEventListener('pagehide', end);
    return () => {
      window.clearInterval(beat);
      window.removeEventListener('pagehide', end);
      end();
      ch.close();
      chRef.current = null;
    };
  }, []);

  const json = JSON.stringify(state);
  useEffect(() => {
    chRef.current?.postMessage({ t: 'state', sid: sid.current, s: stateRef.current } satisfies MainMessage);
  }, [json]);
}
