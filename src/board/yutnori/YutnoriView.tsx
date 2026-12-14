import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CircleOff,
  Flag,
  Flame,
  Hand,
  MousePointerClick,
  Plus,
  RotateCw,
  Siren,
  Swords,
  Trophy,
  Undo2,
  Zap,
} from 'lucide-react';
import { MEMBER_COLORS, type Mood } from '../../data/roster';
import { yutSfx } from '../../games/yut/sfx';
import { sound } from '../../utils/sound';
import { celebrate } from '../../games/shared/hooks';
import confetti from 'canvas-confetti';
import { prefersReducedMotion } from '../../utils/motion';
import { rand } from '../../utils/random';
import { BoardFrame, ResultButton, TeamList, TurnCard, UndoButton, WinCard, playerOf } from '../shared/BoardFrame';
import { focusForKeys, keyHome } from '../shared/keyNav';
import { TEAM_FILL } from '../shared/teamColor';
import type { BoardResult, BoardViewProps, Team } from '../types';
import { getBoardGame } from '../registry';
import { Board, type BoardPop, type Flight, type LastMove, type Stack, type Target } from './Board';
import {
  FINISHED,
  HOME,
  RESULT_LABEL,
  RESULT_STEPS,
  applyMove,
  applyThrow,
  catchingThrow,
  createGame,
  highlights,
  homeCount,
  legalMoves,
  standings,
  teamPieces,
  threats,
  throwChoices,
  throwYut,
  type Move,
  type ThrowResult,
  type YutnoriEvent,
  type YutnoriState,
} from './engine';
import { LogCard, Sticks, ifWord, stackName } from './parts';

const META = getBoardGame('yutnori');
const HOP_MS = 150;
const ROLL_MS = 700;
/** A lone possible move plays itself after this pause */
const AUTO_MS = 700;
/** How long the winner card stays on the board */
const END_MS = 2200;
/** How long a 낙 that ends the turn holds the next throw (its 낙! has faded by then) */
const NAK_HOLD_MS = 1200;

interface Moment {
  key: number;
  tone: 'rose' | 'dark' | 'light';
  Icon: React.FC<{ className?: string }>;
  title: string;
  sub?: string;
}

/** The turn is an extra throw earned by 윷·모 or a capture */
function isExtra(g: YutnoriState): boolean {
  const last = g.log[g.log.length - 1];
  return (
    g.phase === 'throw' &&
    !!last &&
    last.team === g.current &&
    last.turn === g.turns[g.current] &&
    (last.kind === 'bonus' || last.kind === 'capture')
  );
}

function stacksOf(g: YutnoriState, skip: ReadonlySet<number>): Stack[] {
  const by = new Map<string, Stack>();
  g.pieces.forEach((p, i) => {
    if (p.pos < 0 || skip.has(i)) return;
    const key = `${p.team}:${p.pos}`;
    const s = by.get(key);
    if (s) s.count++;
    else by.set(key, { key, team: p.team, pos: p.pos, count: 1 });
  });
  return [...by.values()];
}

/**
 * Keys typed into a field or an open dialog are not the board's. Space on a focused enabled button presses that
 * button: buttons lose focus after a tap or click (BoardFrame, header), so only one reached with Tab keeps it.
 */
function foreignKey(e: KeyboardEvent): boolean {
  const t = e.target;
  if (t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return true;
  if (e.key === ' ' && t instanceof HTMLButtonElement && !t.disabled) return true;
  return !!document.querySelector('[role="dialog"], dialog[open]');
}

/** A hand result pressed again this soon is the same finger bouncing, not another throw */
const HAND_GAP_MS = 350;

/** Steps a result walks, for button labels and tooltips */
const stepsText = (r: ThrowResult) => (r === 'nak' ? '무효' : RESULT_STEPS[r] < 0 ? '1칸 뒤' : `${RESULT_STEPS[r]}칸`);

export const YutnoriView: React.FC<BoardViewProps> = ({ teams, first, options, paused, onFinish, onCancel }) => {
  const [game, setGame] = useState(() =>
    createGame(teams.length, first, { pieces: options.pieces, nak: options.nak === 1 }),
  );
  /** Sticks thrown by hand on the table: the players press what came up (registry `sticks`) */
  const hand = options.sticks === 1;
  const perTeam = game.perTeam;
  /** The move just played, until the next one */
  const [last, setLast] = useState<LastMove | null>(null);
  /** A 낙 that passed the turn plays out before the hand-over card and the next throw */
  const [nakHold, setNakHold] = useState(false);
  /** A stack walking: the state before the move, the walking pieces and the station they stand on */
  const [walk, setWalk] = useState<{ before: YutnoriState; pieces: number[]; at: number } | null>(null);
  const [rolling, setRolling] = useState(false);
  const [sel, setSel] = useState(0);
  /** Show only the moves of the stack on this station */
  const [focus, setFocus] = useState<number | null>(null);
  // Confetti still falling must not follow the players to the result screen or the lobby
  useEffect(
    () => () => {
      try {
        confetti.reset();
      } catch {
        // No confetti canvas
      }
    },
    [],
  );
  /** A tapped destination several stacks can reach: waiting for the stack */
  const [asking, setAsking] = useState<Target | null>(null);
  const [moment, setMoment] = useState<Moment | null>(null);
  /** The sticks on screen fell off the mat (the last throw was 낙) */
  const [sticksOff, setSticksOff] = useState(false);
  /** States before each hand-typed result since the last piece moved, for 무르기 of a wrong press */
  const [handPrev, setHandPrev] = useState<YutnoriState[]>([]);
  /** When the last hand result went in: a second press within HAND_GAP_MS is a double tap, not a throw */
  const handAt = useRef(0);
  const [pops, setPops] = useState<BoardPop[]>([]);
  const [flight, setFlight] = useState<Flight | null>(null);
  /** Team whose pieces were just caught, until its next turn */
  const [caught, setCaught] = useState<{ team: number; count: number } | null>(null);
  const keyRef = useRef(0);
  /** A throw or a move is playing out (blocks a second tap before the re-render) */
  const acting = useRef(false);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const later = useCallback((fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timers.current.delete(id);
      fn();
    }, ms);
    timers.current.add(id);
  }, []);
  useEffect(() => {
    const t = timers.current;
    return () => {
      t.forEach(clearTimeout);
      yutSfx.cancel();
    };
  }, []);

  const nameOf = useCallback((team: number, turn: number) => playerOf(teams[team], turn)?.name ?? '컴퓨터', [teams]);
  const busy = rolling || nakHold || walk !== null || game.phase === 'done';
  const team = teams[game.current];
  const tc = { ...MEMBER_COLORS[team.color], fill: TEAM_FILL[team.color] };
  const extra = isExtra(game);

  const pop = useCallback(
    (p: Omit<BoardPop, 'key'>, ms: number) => {
      const key = ++keyRef.current;
      // one pop at a time: a new one replaces what is still fading
      setPops([{ ...p, key }]);
      later(() => setPops((ps) => ps.filter((x) => x.key !== key)), ms);
    },
    [later],
  );

  const handle = useCallback(
    (events: YutnoriEvent[], before: YutnoriState, after: YutnoriState) => {
      const who = (t: number) => nameOf(t, before.turns[t]);
      for (const e of events) {
        switch (e.type) {
          case 'throw':
            setSticksOff(false);
            yutSfx.result(e.result);
            pop({ text: `${RESULT_LABEL[e.result]}!`, tone: 'result' }, 900);
            if (e.bonus) later(() => yutSfx.bonus(), 250);
            break;
          case 'nak': {
            setSticksOff(true);
            // whoosh off the mat, a thud on the floor, then the falling 무효 call
            sound.playWhoosh();
            later(() => sound.playThud(0.5), 140);
            later(() => sound.playBeep(440, 0.12, 'triangle', 0.08), 300);
            later(() => sound.playBeep(294, 0.22, 'triangle', 0.07), 400);
            pop({ text: '낙!', sub: '던짐 무효', tone: 'nak' }, 1400);
            if (after.current !== e.team) {
              setNakHold(true);
              later(() => setNakHold(false), NAK_HOLD_MS);
            }
            setMoment({
              key: ++keyRef.current,
              tone: 'dark',
              Icon: CircleOff,
              title: `낙! ${who(e.team)} 던짐 무효`,
              sub: after.phase === 'move' ? '앞서 나온 결과만 씀' : `${teams[after.current].name} 차례`,
            });
            break;
          }
          case 'capture': {
            const victim = teams[e.victim];
            const vName = MEMBER_COLORS[victim.color].name;
            yutSfx.capture();
            later(() => yutSfx.bonus(), 450);
            pop(
              { text: '잡았다!', sub: `${vName} ${stackName(e.count)} 출발점으로`, at: e.station, tone: 'capture' },
              1700,
            );
            setFlight({ key: ++keyRef.current, from: e.station, team: e.victim, count: e.count });
            later(() => setFlight(null), 1500);
            setCaught({ team: e.victim, count: e.count });
            const sub = `${who(e.team)} · ${RESULT_LABEL[e.result]} · 한 번 더`;
            setMoment(
              e.reversal
                ? {
                    key: ++keyRef.current,
                    tone: 'dark',
                    Icon: Zap,
                    title: `역전! ${e.nearFinish ? '도착 직전 ' : ''}${stackName(e.count)} 잡기`,
                    sub,
                  }
                : {
                    key: ++keyRef.current,
                    tone: 'dark',
                    Icon: Swords,
                    title: `잡았다! ${victim.name} ${stackName(e.count)}`,
                    sub,
                  },
            );
            break;
          }
          case 'stack':
            yutSfx.bonus();
            break;
          case 'arrive':
            if (after.phase !== 'done') {
              yutSfx.arrive(false);
              setMoment({
                key: ++keyRef.current,
                tone: 'light',
                Icon: Flag,
                title: `${teams[e.team].name} ${stackName(e.count)} 도착`,
                sub: `${e.home} / ${before.perTeam} 도착`,
              });
            }
            break;
          case 'discard':
            setMoment({
              key: ++keyRef.current,
              tone: 'light',
              Icon: Undo2,
              title: '백도 · 판에 말이 없어 버림',
              sub: `${teams[after.current].name} 차례`,
            });
            break;
          case 'turn':
            setCaught((c) => (c && c.team === e.team ? null : c));
            break;
          case 'finish': {
            const w = teams[e.winner];
            celebrate({
              particles: 110,
              originY: 0.5,
              colors: [MEMBER_COLORS[w.color].solid, '#ffffff', '#facc15'],
              fanfare: () => yutSfx.arrive(true),
            });
            setMoment({
              key: ++keyRef.current,
              tone: 'dark',
              Icon: Trophy,
              title: `${w.name} 승리`,
              sub: `말 ${before.perTeam}개 모두 도착 · ${who(e.winner)} 마무리`,
            });
            pop({ text: `${w.name} 승리`, sub: `말 ${before.perTeam}개 모두 도착`, tone: 'big' }, END_MS);
            break;
          }
        }
      }
    },
    [later, nameOf, pop, teams],
  );

  // the final board stays until 결과 보기
  const result = useMemo<BoardResult | null>(
    () =>
      game.phase !== 'done'
        ? null
        : {
            standings: standings(game).map((r) => ({
              rank: r.rank,
              team: teams[r.team],
              record:
                r.home === game.perTeam
                  ? `말 ${game.perTeam}개 모두 도착 · ${game.throwCount}번 던짐`
                  : `${r.home ? `${r.home}동 도착` : '도착 없음'} · ${r.left}칸 남음`,
            })),
            highlights: highlights(game, nameOf),
          },
    [game, nameOf, teams],
  );

  /** Sticks thrown by hand: the result pressed counts at once (the table already heard the sticks) */
  const doHandThrow = useCallback(
    (r: ThrowResult) => {
      if (busy || acting.current || game.phase !== 'throw') return;
      const now = performance.now();
      if (now - handAt.current < HAND_GAP_MS) return;
      const step = applyThrow(game, r);
      if (step.state === game) return;
      handAt.current = now;
      setHandPrev((h) => [...h, game]);
      setMoment(null);
      setFocus(null);
      setAsking(null);
      setGame(step.state);
      setSel(step.state.pending.length - 1);
      handle(step.events, game, step.state);
    },
    [busy, game, handle],
  );

  /** 무르기 of the last hand result (pressed by mistake): back to the state before it */
  const undoHand = useCallback(() => {
    const prev = handPrev[handPrev.length - 1];
    if (!prev || busy || acting.current) return;
    setHandPrev((h) => h.slice(0, -1));
    setGame(prev);
    setSel(Math.max(0, prev.pending.length - 1));
    setMoment(null);
    setFocus(null);
    setAsking(null);
    setSticksOff(false);
    sound.playWhoosh();
  }, [handPrev, busy]);

  const doThrow = useCallback(() => {
    if (busy || acting.current || game.phase !== 'throw') return;
    acting.current = true;
    const before = game;
    const step = throwYut(game, rand);
    setMoment(null);
    setFocus(null);
    setAsking(null);
    setRolling(true);
    yutSfx.clack();
    later(
      () => {
        acting.current = false;
        setRolling(false);
        setGame(step.state);
        setSel(step.state.pending.length - 1);
        handle(step.events, before, step.state);
      },
      prefersReducedMotion() ? 200 : ROLL_MS,
    );
  }, [busy, game, handle, later]);

  const doMove = useCallback(
    (m: Move) => {
      if (busy || acting.current) return;
      acting.current = true;
      const before = game;
      const step = applyMove(game, m);
      setHandPrev([]);
      setFocus(null);
      setAsking(null);
      setMoment(null);
      setLast(null);
      const finish = () => {
        acting.current = false;
        setWalk(null);
        setLast({ from: m.from, to: m.to });
        setGame(step.state);
        setSel(0);
        handle(step.events, before, step.state);
      };
      if (prefersReducedMotion()) {
        finish();
        return;
      }
      setWalk({ before, pieces: m.pieces, at: m.from === HOME ? HOME : m.from });
      m.path.forEach((st, k) => {
        later(() => {
          setWalk((w) => (w ? { ...w, at: st } : w));
          if (st !== FINISHED) yutSfx.hop(k);
        }, k * HOP_MS);
      });
      later(finish, m.path.length * HOP_MS + 120);
    },
    [busy, game, handle, later],
  );

  // moves for the chosen result
  const moves = useMemo(() => (busy ? [] : legalMoves(game)), [busy, game]);
  const usable = useMemo(() => [...new Set(moves.map((m) => m.use))], [moves]);
  const active = usable.includes(sel)
    ? sel
    : (usable.find((u) => game.pending[u] === game.pending[sel]) ?? usable[0] ?? -1);
  /** Chip shown as chosen: the one pressed, even when an equal result earlier in the row does the moving */
  const shownSel = game.pending[sel] !== undefined && game.pending[sel] === game.pending[active] ? sel : active;
  const chosen = moves.filter((m) => m.use === active);
  const shown = focus === null ? chosen : chosen.filter((m) => m.from === focus);
  const targets: Target[] = useMemo(() => {
    const by = new Map<number, Move[]>();
    for (const m of shown) by.set(m.to, [...(by.get(m.to) ?? []), m]);
    return [...by].map(([to, ms]) => ({ to, moves: ms }));
  }, [shown]);
  const movable = new Set(chosen.filter((m) => m.from >= 0).map((m) => m.from));
  const askingFrom = new Set(asking ? asking.moves.map((m) => m.from) : []);
  // A new piece can land on (stack onto) one of my movable pieces: tapping that piece picks it, so the waiting
  // piece needs its own pick (「새 말」), after which the piece on the board becomes the landing spot
  const homeStacks = chosen.some((m) => m.from === HOME && movable.has(m.to));

  // a single possible move plays itself
  // (held while a dialog covers the board)
  useEffect(() => {
    if (busy || paused || game.phase !== 'move' || moves.length !== 1) return;
    const id = setTimeout(() => doMove(moves[0]), AUTO_MS);
    return () => clearTimeout(id);
  }, [busy, doMove, game.phase, moves, paused]);

  const onTarget = (t: Target) => {
    // several stacks reach the same spot: ask which (a waiting piece through a button); the same spot again drops the
    // question (a remote has no Escape)
    if (t.moves.length === 1) doMove(t.moves[0]);
    else setAsking((a) => (a?.to === t.to ? null : t));
  };
  const onStack = (station: number) => {
    if (asking) {
      const m = asking.moves.find((mv) => mv.from === station);
      if (m) {
        doMove(m);
        return;
      }
    }
    setAsking(null);
    setFocus((f) => (f === station ? null : station));
  };

  const choices = useMemo(() => throwChoices(game), [game]);

  // Several stacks reach the spot pressed: a player on keys goes to the first stack that can go (`data-key-ask`)
  useEffect(() => {
    if (asking) focusForKeys(document.querySelector('.board-frame [data-key-ask]'));
  }, [asking]);

  // A player on keys whose control went away with the throw or the move (윷 던지기, a landing spot) lands on what the
  // turn needs next: 윷 던지기 on a new throw, a landing spot when a result is to be used (`data-key-home`)
  const settled = busy ? null : `${game.phase}:${game.throwCount}:${game.log.length}:${game.pending.length}`;
  useEffect(() => {
    if (settled !== null && !paused) focusForKeys(keyHome(), true);
  }, [settled, paused]);

  // keyboard: Space throws (number keys 1-7 report a hand throw), Escape clears a focus or a question
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (foreignKey(e)) return;
      if (e.key === ' ') {
        // a Space pressed while pieces walk must not scroll the page either
        e.preventDefault();
        // a held Space repeats: only the press itself throws, or the extra throw would go by itself
        if (!e.repeat && !hand && game.phase === 'throw') doThrow();
      } else if (hand && /^[1-9]$/.test(e.key) && !e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey) {
        const r = choices[Number(e.key) - 1];
        if (r && game.phase === 'throw') doHandThrow(r);
      } else if (e.key === 'Escape') {
        setFocus(null);
        setAsking(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [choices, doHandThrow, doThrow, game.phase, hand]);

  // board pieces: the walking stack is drawn on its own so it can ease between stations
  const view = walk ? walk.before : game;
  const walking = new Set(walk ? walk.pieces : []);
  const stacks = stacksOf(view, walking);
  const hop: Stack | null =
    walk && walk.at !== HOME ? { key: 'hop', team: view.current, pos: walk.at, count: walk.pieces.length } : null;

  // caption: the moment, else the most dangerous stack, else the goal line
  const threat = game.phase !== 'done' ? threats(game, game.current)[0] : undefined;
  let caption: Moment | null = moment;
  if (!caption && threat) {
    const tName = teams[threat.team].name;
    const c = catchingThrow(game, game.current, threat.station);
    const mine = MEMBER_COLORS[team.color].name;
    caption = {
      key: -1,
      tone: 'rose',
      Icon: Siren,
      title: `${tName} ${stackName(threat.count)} 도착 직전`,
      sub: c
        ? c.from === HOME
          ? `${mine} 새 말이 ${ifWord(RESULT_LABEL[c.result])} 잡기`
          : RESULT_STEPS[c.result] < 0
            ? `${mine} 말이 바로 앞 · 백도면 잡기`
            : `${mine} 말이 ${c.steps}칸 뒤 · ${ifWord(RESULT_LABEL[c.result])} 잡기`
        : threat.wins
          ? `들어오면 ${tName} 1등`
          : `${threat.dist}칸 남음`,
    };
  }

  // team badges: one per team
  const threatTeams = new Map<number, number>();
  if (game.phase !== 'done')
    for (const t of threats(game, game.current)) if (!threatTeams.has(t.team)) threatTeams.set(t.team, t.count);
  const badge = (t: Team) => {
    const base =
      'h-6 px-2 rounded-full text-[length:calc(var(--bu)*11)] font-black inline-flex items-center gap-1 whitespace-nowrap';
    if (t.index === game.current && extra && game.phase !== 'done')
      return (
        <span className={`${base} text-white`} style={{ background: TEAM_FILL[t.color] }}>
          <RotateCw className="w-3 h-3" />한 번 더
        </span>
      );
    if (caught && caught.team === t.index)
      return (
        <span className={`${base} bg-slate-100 text-slate-600`}>
          <Undo2 className="w-3 h-3" />
          {stackName(caught.count)} 잡힘
        </span>
      );
    if (threatTeams.has(t.index))
      return (
        <span className={`${base} bg-rose-600 text-white`}>
          <Flame className="w-3 h-3" />
          {stackName(threatTeams.get(t.index)!)} 도착 직전
        </span>
      );
    return null;
  };

  const player = playerOf(team, game.turns[game.current]);
  const next = [1, 2]
    .map((k) => (game.current + k) % teams.length)
    .filter((i, k, a) => i !== game.current && a.indexOf(i) === k)
    .map((i) => ({ team: teams[i], player: playerOf(teams[i], game.turns[i]) }));
  const onBoard = game.pieces.filter((p) => p.team === game.current && p.pos >= 0).length;
  const home = homeCount(game, game.current);

  const throwPhase = game.phase === 'throw';
  const hint: React.ReactNode = throwPhase ? (
    hand ? (
      <>
        나온 결과를 누름
        <span className="pointer-coarse:hidden">{` · 숫자 키 1~${choices.length}`}</span>
      </>
    ) : game.pending.length ? (
      '던진 뒤 한꺼번에 고름'
    ) : (
      '윷·모·잡기면 한 번 더'
    )
  ) : game.phase === 'move' ? (
    '결과를 바꿔 누르면 갈 곳도 바뀜'
  ) : (
    ''
  );

  // face of the mover: happy on an extra throw, shocked right after being caught, sweating under threat
  const mood: Mood =
    game.phase === 'done'
      ? 'happy'
      : extra
        ? 'happy'
        : caught?.team === game.current
          ? 'shock'
          : threat
            ? 'sweat'
            : 'normal';
  const turnCard =
    game.phase === 'done' ? (
      <WinCard team={team} player={player} byLabel="마무리" sub={`말 ${perTeam}개 모두 도착`} />
    ) : (
      <TurnCard
        team={team}
        player={player}
        mood={mood}
        verb={extra ? '한 번 더' : '차례'}
        sub={`도착 ${home} · 판 위 ${onBoard} · 대기 ${perTeam - home - onBoard}`}
        next={next}
      />
    );

  const panel = (
    <>
      <div className="rounded-2xl bg-white border border-slate-200 p-3">
        <div className="hidden lg:flex items-center justify-between">
          <div className="text-xs font-bold text-slate-500">쓸 결과</div>
          <div className="text-xs text-slate-500">{hint}</div>
        </div>
        <div className="mt-1 h-14 flex items-center gap-3">
          {/* Hand throws have no sticks on screen: the results start at the left */}
          {!hand && <Sticks faces={game.sticks} rolling={rolling} height={44} off={sticksOff} />}
          <div className="flex items-center gap-2 overflow-x-auto min-w-0">
            {game.pending.map((r, i) => {
              const ok = usable.includes(i) || usable.some((u) => game.pending[u] === r);
              // two equal results (도·도) move alike: the one pressed shows as chosen, not both
              const on = game.phase === 'move' && i === shownSel;
              return (
                <button
                  key={i}
                  type="button"
                  disabled={game.phase !== 'move' || !ok || busy}
                  // → from the board's right edge lands on the chosen result
                  data-key-panel={on || undefined}
                  onClick={() => {
                    setSel(i);
                    setFocus(null);
                    setAsking(null);
                  }}
                  title={
                    ok
                      ? `${RESULT_LABEL[r]}(${Math.abs(RESULT_STEPS[r])}칸)으로 움직일 말 고르기`
                      : '판에 말이 없어 아직 못 씀'
                  }
                  className={`w-15 h-14 rounded-xl border-2 flex flex-col items-center justify-center shrink-0 transition-colors ${
                    on
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : ok
                        ? 'bg-white border-slate-300 hover:border-slate-500 cursor-pointer'
                        : 'bg-white border-slate-200 text-slate-300'
                  }`}
                >
                  <span className="text-2xl font-black leading-none">{RESULT_LABEL[r]}</span>
                  <span
                    className={`text-[length:calc(var(--bu)*11)] font-bold ${on ? 'text-white/70' : 'text-slate-500'}`}
                  >
                    {stepsText(r)}
                  </span>
                </button>
              );
            })}
            {throwPhase && game.pending.length > 0 && (
              <span
                title="한 번 더 던질 차례"
                className="w-15 h-14 rounded-xl border-2 border-dashed flex flex-col items-center justify-center shrink-0"
                style={{ borderColor: tc.solid, color: tc.ink }}
              >
                <RotateCw className="w-5 h-5" />
                <span className="text-[length:calc(var(--bu)*11)] font-black">한 번 더</span>
              </span>
            )}
            {!game.pending.length && throwPhase && (
              <span className="text-sm text-slate-500">{rolling ? '던지는 중' : '던지면 결과가 여기에 쌓임'}</span>
            )}
          </div>
        </div>
        {result ? (
          <div className="mt-2 lg:mt-3 h-14 lg:h-16 flex items-center">
            <ResultButton onClick={() => onFinish(result)} />
          </div>
        ) : throwPhase && hand ? (
          // Same place and height as 윷 던지기: one button per result the sticks on the table can show
          <div role="group" aria-label="실물 윷 결과" className="mt-2 lg:mt-3 h-14 lg:h-16 flex gap-1.5">
            {choices.map((r, i) => {
              const nak = r === 'nak';
              return (
                <button
                  key={r}
                  type="button"
                  onClick={() => doHandThrow(r)}
                  // aria-disabled, not disabled: the pressed result keeps a remote's focus while it plays out
                  aria-disabled={busy}
                  data-key-home={i === 0 || undefined}
                  title={`${RESULT_LABEL[r]} · ${stepsText(r)} (${i + 1})`}
                  className={`flex-1 min-w-0 rounded-2xl border-2 flex flex-col items-center justify-center leading-none cursor-pointer shadow active:translate-y-px aria-disabled:opacity-60 aria-disabled:cursor-default ${
                    nak
                      ? 'bg-white border-rose-600 text-rose-700 hover:bg-rose-50'
                      : extra
                        ? 'border-transparent text-white hover:brightness-110'
                        : 'border-slate-900 bg-slate-900 text-white hover:bg-slate-700 hover:border-slate-700'
                  }`}
                  style={!nak && extra ? { background: tc.fill } : undefined}
                >
                  <span className="text-lg lg:text-xl font-black whitespace-nowrap">{RESULT_LABEL[r]}</span>
                  {/* The number key for it: no keyboard on a touch screen */}
                  <span
                    className={`mt-1 text-[length:calc(var(--bu)*11)] font-bold tabular-nums pointer-coarse:hidden ${nak ? 'text-rose-600' : 'opacity-70'}`}
                  >
                    {i + 1}
                  </span>
                </button>
              );
            })}
          </div>
        ) : throwPhase ? (
          <button
            type="button"
            onClick={doThrow}
            // aria-disabled, not disabled: 윷 던지기 keeps a remote's focus while the sticks roll (Enter throws)
            aria-disabled={busy}
            data-key-home
            title={extra ? '한 번 더 던지기 (Space)' : '윷 던지기 (Space)'}
            className={`mt-2 lg:mt-3 w-full h-14 lg:h-16 rounded-2xl text-white text-2xl font-black flex items-center justify-center gap-2 shadow cursor-pointer aria-disabled:opacity-60 aria-disabled:cursor-default ${
              extra ? 'hover:brightness-110' : 'bg-slate-900 hover:bg-slate-700'
            }`}
            style={extra ? { background: tc.fill } : undefined}
          >
            {extra ? <RotateCw className="w-7 h-7" /> : <Hand className="w-7 h-7" />}
            {extra ? '한 번 더 던지기' : '윷 던지기'}
          </button>
        ) : (
          <div className="mt-2 lg:mt-3 h-14 lg:h-16 rounded-2xl border-2 border-dashed border-slate-300 flex items-center justify-center gap-2 text-base font-bold text-slate-700 px-2 text-center">
            <MousePointerClick className="w-5 h-5 shrink-0" />
            {walk
              ? '이동 중'
              : moves.length === 1
                ? '움직일 곳이 하나라 바로 이동'
                : asking
                  ? '갈 수 있는 말이 여럿 · 움직일 말을 누름'
                  : focus === HOME
                    ? '판 위 내 말을 누르면 업힘'
                    : '판에서 갈 곳을 누르면 이동'}
            {!asking && homeStacks && (
              <button
                type="button"
                onClick={() => setFocus((f) => (f === HOME ? null : HOME))}
                aria-pressed={focus === HOME}
                title="대기 말을 고름 · 이어서 판 위 내 말을 누르면 업힘"
                className="ml-1 h-10 px-3 rounded-xl text-sm font-black flex items-center gap-1 shrink-0 cursor-pointer border-2"
                style={
                  focus === HOME
                    ? { background: tc.fill, borderColor: tc.fill, color: '#fff' }
                    : { borderColor: tc.solid, color: tc.ink }
                }
              >
                <Plus className="w-4 h-4" />새 말
              </button>
            )}
            {asking?.moves.some((m) => m.from === HOME) && (
              <button
                type="button"
                onClick={() => doMove(asking.moves.find((m) => m.from === HOME)!)}
                data-key-ask
                title="출발 대기 중인 말을 새로 올림"
                className="ml-1 h-10 px-3 rounded-xl text-white text-sm font-black flex items-center gap-1 shrink-0 cursor-pointer hover:brightness-110"
                style={{ background: tc.fill }}
              >
                <Plus className="w-4 h-4" />새 말
              </button>
            )}
          </div>
        )}
      </div>
      <TeamList
        teams={teams}
        current={game.phase === 'done' ? -1 : game.current}
        winner={game.winner}
        progress={(t) => {
          const ps = teamPieces(walk ? walk.before : game, t.index);
          const done = ps.filter((p) => p.pos === FINISHED).length;
          const wait = ps.filter((p) => p.pos === HOME).length;
          return { label: '도착', value: done, total: ps.length, note: `판 위 ${ps.length - done - wait}` };
        }}
        badge={badge}
      />
      <LogCard game={game} teams={teams} nameOf={nameOf} />
    </>
  );

  const board = (
    <div className="w-full flex flex-col gap-2" data-key-wait={(busy && game.phase !== 'done') || undefined}>
      <div className="h-11 sm:h-13">
        {caption ? (
          <div
            key={caption.key}
            className={`h-full min-w-0 overflow-hidden rounded-2xl px-3 sm:px-4 flex items-center justify-center gap-2 sm:gap-3 shadow animate-pop-in ${
              caption.tone === 'rose'
                ? 'bg-rose-600 text-white'
                : caption.tone === 'dark'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-300 text-slate-900'
            }`}
          >
            <caption.Icon className="w-5 h-5 sm:w-6 sm:h-6 shrink-0" />
            <span className="text-[length:calc(var(--bu)*15)] sm:text-xl font-black whitespace-nowrap">
              {caption.title}
            </span>
            {caption.sub && (
              <span className="text-[length:calc(var(--bu)*11)] sm:text-sm font-bold opacity-80 truncate">
                {caption.sub}
              </span>
            )}
          </div>
        ) : (
          <div className="h-full flex items-center justify-center gap-2 text-xs sm:text-sm text-slate-500">
            <Flag className="w-4 h-4 shrink-0" />
            {/* 「윷·모·잡기면 한 번 더」 is the throw card's own hint, not repeated here */}
            <span>
              말 {perTeam}개가 먼저 다 들어온 팀이 1등
              {game.nak && <span className="hidden sm:inline">{' · 낙은 무효'}</span>}
            </span>
          </div>
        )}
      </div>
      <Board
        teams={teams}
        current={view.current}
        stacks={stacks}
        hop={hop}
        targets={targets}
        movable={movable}
        asking={askingFrom}
        focus={focus}
        flight={flight}
        pops={pops}
        last={walk ? null : last}
        onTarget={onTarget}
        onStack={onStack}
      />
    </div>
  );

  return (
    <BoardFrame
      game={META}
      status={<span>{game.throwCount}번 던짐</span>}
      actions={
        hand && game.phase !== 'done' ? (
          <UndoButton onUndo={undoHand} can={handPrev.length > 0 && !busy} title="잘못 누른 결과 지우기" />
        ) : undefined
      }
      onCancel={onCancel}
      finished={game.phase === 'done'}
      // The caption line above the board and the gap
      boardExtra="calc(var(--spacing) * 15)"
      // Phones: the sticks and 윷 던지기 stay in view under the board
      boardPhoneHeight="max(352px, 100svh - 460px)"
      turnTeam={game.phase === 'done' ? null : team}
      splash={
        busy
          ? null
          : {
              key: `${game.current}:${game.turns[game.current]}`,
              team,
              player: playerOf(team, game.turns[game.current]),
            }
      }
      turn={turnCard}
      board={board}
      panel={panel}
    />
  );
};
