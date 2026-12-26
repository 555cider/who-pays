import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, Hand, Siren, X } from 'lucide-react';
import { MEMBER_COLORS } from '../../data/roster';
import { useElementWidth } from '../../games/shared/hooks';
import type { Participant } from '../../types';
import { gameNow } from '../../utils/pause';
import { rand } from '../../utils/random';
import { sound } from '../../utils/sound';
import { isTv } from '../../utils/tv';
import { getBoardGame, optionValues } from '../registry';
import { CrisisBanner, useWinSequence, WinBanner } from '../shared/banners';
import {
  BoardFrame,
  DrawCard,
  playerOf,
  ResultButton,
  TeamList,
  TurnCard,
  UndoButton,
  WinCard,
} from '../shared/BoardFrame';
import { useHuddle } from '../shared/huddle';
import { ARROWS, focusForKeys, keyHome } from '../shared/keyNav';
import { formatClock, LAST_SECONDS, useTurnClock } from '../shared/turnClock';
import {
  HINT_MS,
  HintButton,
  HuddleButton,
  HuddleCard,
  LastMoveMark,
  NoTalkNote,
  TurnTimerRing,
} from '../shared/TurnParts';
import { useLater } from '../shared/useLater';
import { TWO_TAP_BELOW, useTwoTap } from '../shared/useTwoTap';
import type { BoardResult, BoardViewProps, Team } from '../types';
import {
  colOf,
  computerMove,
  forbiddenPoints,
  hintMove,
  isOver,
  newGame,
  OmokState,
  other,
  place,
  randomMove,
  rowOf,
  SIZE,
  Stone,
  threatened,
  toMove,
  undo,
  winningPoints,
} from './engine';

const META = getBoardGame('omok');
const COMPUTER_DELAY = 600;
/** 화점 */
const STAR_POINTS = [
  [3, 3],
  [3, 11],
  [7, 7],
  [11, 3],
  [11, 11],
];

interface MoveLog {
  team: Team;
  player?: Participant;
  /** The move took a point where the opponent would have made five */
  blocked: boolean;
  timeout: boolean;
}

/** A team's one 훈수: the point shown and the move it was for (`moves` index) */
interface HintUse {
  team: Team;
  point: number;
  at: number;
}

/**
 * Keys: the cursor point is a dark square with a white inner edge, above the stones around it (readable on the wood,
 * on black and on white stones; the TV focus ring's wide halo would hide the points next to it)
 */
const CURSOR_STYLE = `
.board-frame .omok-pt:focus-visible {
  outline: max(3px, calc(var(--bu) * 4)) solid #0f172a;
  outline-offset: 0;
  box-shadow: inset 0 0 0 max(2px, calc(var(--bu) * 3)) #fff;
  border-radius: 4px;
  z-index: 5;
}
`;

const stoneName = (s: Stone) => (s === 1 ? '흑' : '백');
const nameOf = (p?: Participant) => p?.name ?? '컴퓨터';

/** "가로" "세로" "대각선" of a winning row */
function lineDirection(line: number[]): string {
  const [a, b] = [line[0], line[line.length - 1]];
  if (rowOf(a) === rowOf(b)) return '가로';
  if (colOf(a) === colOf(b)) return '세로';
  return '대각선';
}

/** "민지 2번 · 현우 1번", one entry per time */
function countByPlayer(players: (Participant | undefined)[]): string {
  const counts = new Map<string, number>();
  for (const p of players) counts.set(nameOf(p), (counts.get(nameOf(p)) ?? 0) + 1);
  return [...counts].map(([name, n]) => `${name} ${n}번`).join(' · ');
}

const StoneDisc: React.FC<{ stone: Stone; className?: string; style?: React.CSSProperties }> = ({
  stone,
  className = '',
  style,
}) => (
  <span
    className={`block rounded-full ${className}`}
    style={{
      background:
        stone === 1
          ? 'radial-gradient(circle at 35% 30%, #6b7280 0%, #1f2937 45%, #030712 100%)'
          : 'radial-gradient(circle at 35% 30%, #ffffff 0%, #f1f5f9 55%, #cbd5e1 100%)',
      boxShadow: stone === 1 ? '0 1px 2px rgba(0,0,0,.5)' : '0 1px 2px rgba(0,0,0,.35), inset 0 0 0 1px #cbd5e1',
      ...style,
    }}
  />
);

/** 훈수 point: an accent ring (dark edges for the wood and both stones) that flashes out once as it appears */
const HINT_RING: React.CSSProperties = {
  border: 'max(2px, calc(var(--bu) * 4)) solid #fbbf24',
  boxShadow: '0 0 0 max(1.5px, calc(var(--bu) * 2)) #0f172a, inset 0 0 0 max(1.5px, calc(var(--bu) * 2)) #0f172a',
};
const HintMark: React.FC = () => (
  <>
    <span className="absolute inset-[4%] rounded-full pointer-events-none z-[3]" style={HINT_RING} />
    <span
      className="absolute inset-[4%] rounded-full pointer-events-none z-[3] motion-safe:animate-ping"
      style={{ ...HINT_RING, animationIterationCount: 1 }}
      aria-hidden
    />
  </>
);

export const OmokView: React.FC<BoardViewProps> = ({ teams, first, options, paused, onFinish, onCancel }) => {
  // Missing or unknown values fall back to the registry default
  const opts = optionValues(META, options);
  const turnMs = opts.turnTime * 1000;
  const level = opts.level;
  const vsComputer = teams.some((t) => t.members.length === 0);
  // The team that moves first plays black (black always opens)
  const black = teams[first === 1 ? 1 : 0];
  const white = teams[first === 1 ? 0 : 1];
  const teamOf = (s: Stone) => (s === 1 ? black : white);
  const stoneOf = (t: Team) => (t === black ? 1 : 2);

  const [game, setGame] = useState<OmokState>(newGame);
  const [log, setLog] = useState<MoveLog[]>([]);
  // The match time leaves out the time 게임 방법 or 경기를 그만둘까요? covered the board
  const [startedAt] = useState(gameNow);
  const endedAt = useRef<number | null>(null);
  /** Point under the mouse */
  const [hover, setHover] = useState<number | null>(null);
  /**
   * Keys: the cursor point (the only point in the Tab order, `data-key-home`), from 천원 at the start. Arrows walk it
   * one point at a time over stones too; it stays put through the other side's move.
   */
  const [cursor, setCursor] = useState(Math.floor((SIZE * SIZE) / 2));
  /** The cursor point has keyboard focus: it previews the stone like the mouse does (stronger: a TV is far away) */
  const [keyFocus, setKeyFocus] = useState(false);
  const [toast, setToast] = useState<{ text: string; id: number } | null>(null);
  /** Between people: the last move can be taken back until the next stone goes down */
  const [undoable, setUndoable] = useState(false);
  /** 무르기 by whom, for the highlights */
  const [undos, setUndos] = useState<(Participant | undefined)[]>([]);
  const [hints, setHints] = useState<HintUse[]>([]);
  /** The 훈수 point on the board right now */
  const [hintShown, setHintShown] = useState<{ point: number; id: number } | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);

  const later = useLater();
  const end = useWinSequence();
  const over = isOver(game);
  const clock = useTurnClock({ active: !over, onTimeout: () => timeUp() });
  const huddle = useHuddle(clock, paused);
  const cellPx = useElementWidth(boardRef) / SIZE;
  const tap = useTwoTap(cellPx);

  const showToast = (text: string | null, ms = 1600) => {
    if (!text) return setToast(null);
    const id = Date.now() + Math.random();
    setToast({ text, id });
    later(() => setToast((t) => (t?.id === id ? null : t)), ms);
  };

  const stone = toMove(game);
  const current = teamOf(stone);
  const opponent = teamOf(other(stone));
  const teamMove = Math.floor(game.moves.length / 2);
  const player = playerOf(current, teamMove);
  const nextPlayer = playerOf(opponent, Math.floor((game.moves.length + 1) / 2));
  const human = current.members.length > 0;
  const canPlay = !over && human;
  const lastMove = game.moves.length ? game.moves[game.moves.length - 1] : null;

  const forbidden = useMemo(() => new Set(over ? [] : forbiddenPoints(game.cells, toMove(game))), [game, over]);
  const inDanger = useMemo(() => !isOver(game) && threatened(game), [game]);

  // Start of every turn (a move or 무르기): the clock
  useEffect(() => {
    if (isOver(game)) return;
    clock.start(human ? turnMs : 0);
    // Once per move: `game` changes exactly when a stone goes down or comes back up
  }, [game]);

  // The computer's move, held while a dialog covers the board (the full delay again after it closes)
  useEffect(() => {
    if (isOver(game) || human || paused) return;
    const think = setTimeout(() => commit(computerMove(game, rand, level), false), COMPUTER_DELAY);
    return () => clearTimeout(think);
  }, [game, paused]);

  // A dialog over the board holds the move's clock; 작전 타임 keeps it held after the dialog closes
  useEffect(() => {
    if (paused && clock.running && !clock.paused) clock.pause();
    else if (!paused && clock.paused && !huddle.active) clock.resume();
  }, [paused, clock.running, clock.paused, huddle.active]);

  // A player on keys with nothing focused (the game's start) starts from the cursor
  useEffect(() => {
    if (canPlay) focusForKeys(keyHome(), true);
  }, [canPlay]);

  // Arrows walk the cursor; at the board's edge they go on to the controls around it (spatial navigation)
  const onBoardKey = (e: React.KeyboardEvent) => {
    const d = ARROWS[e.key];
    if (!d || e.altKey || e.ctrlKey || e.metaKey) return;
    const c = colOf(cursor) + d[0];
    const r = rowOf(cursor) + d[1];
    if (c < 0 || c >= SIZE || r < 0 || r >= SIZE) return;
    e.preventDefault();
    boardRef.current?.querySelector<HTMLElement>(`[data-pt="${r * SIZE + c}"]`)?.focus();
  };

  // A first tap on a touch screen shows the stone; the second tap on the same point places it
  useEffect(() => {
    if (tap.armed === null) return;
    sound.playPluck(0.4);
    showToast('같은 자리 한 번 더 누르면 놓기', 4000);
  }, [tap.armed]);

  function commit(point: number, timeout: boolean) {
    const s = toMove(game);
    const blocked = winningPoints(game.cells, other(s)).includes(point);
    const next = place(game, point);
    setLog((l) => [
      ...l,
      { team: teamOf(s), player: playerOf(teamOf(s), Math.floor(game.moves.length / 2)), blocked, timeout },
    ]);
    huddle.close();
    clock.stop();
    setGame(next);
    setHover(null);
    setHintShown(null);
    // A random move on 시간 초과 stays: taking it back would undo the penalty
    setUndoable(!timeout && !isOver(next));
    tap.reset();
    if (!timeout) showToast(null);
    sound.playThud(0.3);
    if (next.winner) {
      endedAt.current = gameNow();
      end.win(teamOf(next.winner.stone));
    } else if (next.draw) {
      endedAt.current = gameNow();
      end.draw();
    }
  }

  // Time's up: a random legal point, recorded as a timeout
  function timeUp() {
    sound.playWhistle();
    commit(randomMove(game, rand), true);
    showToast('시간 초과 · 무작위 자리에 놓음', 2000);
  }

  // 무르기. Between people: the last move, until the next stone (once in a row). Against the computer: my move and
  // its answer as a pair, on my turn only (not while it thinks), as often as I like. A finished game stays.
  const canUndo =
    !over &&
    (vsComputer
      ? human && game.moves.length >= 2 && !log[log.length - 2]?.timeout
      : undoable && game.moves.length >= 1);
  function takeBack() {
    if (!canUndo) return;
    const n = vsComputer ? 2 : 1;
    let g = game;
    for (let k = 0; k < n; k++) g = undo(g);
    const by = log[log.length - n]?.player;
    huddle.close();
    clock.stop();
    setGame(g);
    setLog((l) => l.slice(0, -n));
    setUndos((u) => [...u, by]);
    setUndoable(false);
    setHover(null);
    setHintShown(null);
    tap.reset();
    showToast(null);
    sound.playWhoosh();
  }

  // 작전 타임 starts the next team's turn: the last move can no longer be taken back
  useEffect(() => {
    if (huddle.team !== null) setUndoable(false);
  }, [huddle.team]);

  // 훈수: once per team of people, the hard level's pick shown on the board for a moment
  const hintUsed = (t: Team) => hints.some((h) => h.team === t);
  function giveHint() {
    if (!canPlay || hintUsed(current)) return;
    const point = hintMove(game);
    const id = Date.now() + Math.random();
    setHints((h) => [...h, { team: current, point, at: game.moves.length }]);
    setUndoable(false);
    setHintShown({ point, id });
    later(() => setHintShown((h) => (h?.id === id ? null : h)), HINT_MS);
    sound.playBeep(988, 0.22, 'triangle', 0.14);
  }

  const press = (i: number, e: React.MouseEvent) => {
    if (!canPlay || game.cells[i] !== 0) return;
    if (forbidden.has(i)) {
      sound.playBeep(220, 0.12, 'square', 0.06);
      showToast('삼삼은 둘 수 없습니다');
      tap.reset();
      return;
    }
    tap.press(String(i), () => commit(i, false), e);
  };

  const finish = () => {
    end.stop();
    const total = game.moves.length;
    const count = (s: Stone) => (s === 1 ? Math.ceil(total / 2) : Math.floor(total / 2));
    const highlights: string[] = [];
    let result: BoardResult;
    if (game.winner) {
      const w = game.winner.stone;
      const decisive = log[log.length - 1];
      highlights.push(`결정타 · ${nameOf(decisive?.player)} · ${total}수째 ${lineDirection(game.winner.line)}`);
      result = {
        standings: [
          { rank: 1, team: teamOf(w), record: `${total}수 만에 오목` },
          { rank: 2, team: teamOf(other(w)), record: `${stoneName(other(w))} · ${count(other(w))}수` },
        ],
        highlights,
      };
    } else {
      result = {
        standings: [black, white].map((t) => ({
          rank: 1,
          team: t,
          record: `무승부 · ${stoneName(stoneOf(t))} ${count(stoneOf(t))}수`,
        })),
        highlights,
      };
    }
    const blocks = countByPlayer(log.filter((m) => m.blocked).map((m) => m.player));
    if (blocks) highlights.push(`위기 막기 · ${blocks}`);
    const timeouts = countByPlayer(log.filter((m) => m.timeout).map((m) => m.player));
    if (timeouts) highlights.push(`시간 초과 · ${timeouts}`);
    const winTeam = game.winner ? teamOf(game.winner.stone) : null;
    for (const h of hints) {
      // The stone at that move went on the hint (a move taken back and played elsewhere does not count)
      const followed = game.moves[h.at] === h.point;
      let line = `훈수 · ${h.team.name}`;
      if (followed && h.team === winTeam)
        line += h.at === total - 1 ? ' · 그 자리로 오목 완성' : ' · 그 자리에 두고 승리';
      highlights.push(line);
    }
    const takeBacks = countByPlayer(undos);
    if (takeBacks) highlights.push(`무르기 · ${takeBacks}`);
    onFinish(result);
  };

  const winner = game.winner ? teamOf(game.winner.stone) : null;
  const winSet = useMemo(() => new Set(game.winner?.line ?? []), [game.winner]);
  const winColor = winner ? MEMBER_COLORS[winner.color].solid : '#0f172a';
  const winStep = end.stage;
  const timed = human && turnMs > 0 && !over;
  const turnLeft = clock.running ? clock.left : turnMs;
  const pending = tap.armed !== null ? Number(tap.armed) : null;
  const preview = canPlay ? (pending ?? hover ?? (keyFocus ? cursor : null)) : null;
  const drawReason = game.cells.every((c) => c !== 0) ? '판이 가득 참' : '둘 곳이 없음';

  const winLine = game.winner?.line;
  // The banner sits on the half of the board away from the five, so the five stays in view
  const bannerAtBottom = !!winLine && winLine.reduce((sum, i) => sum + rowOf(i), 0) / winLine.length < SIZE / 2;
  const board = (
    <div
      ref={boardRef}
      className="board-surface relative w-full aspect-square rounded-xl shadow-md"
      style={{ background: '#e3b96d' }}
      onPointerLeave={() => setHover(null)}
      onKeyDown={onBoardKey}
    >
      <style>{CURSOR_STYLE}</style>
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden>
        {Array.from({ length: SIZE }, (_, k) => (
          <g key={k} stroke="#7c5a2a" strokeWidth={1} vectorEffect="non-scaling-stroke">
            <line x1={0.5} y1={k + 0.5} x2={SIZE - 0.5} y2={k + 0.5} vectorEffect="non-scaling-stroke" />
            <line x1={k + 0.5} y1={0.5} x2={k + 0.5} y2={SIZE - 0.5} vectorEffect="non-scaling-stroke" />
          </g>
        ))}
        {STAR_POINTS.map(([r, c]) => (
          <circle key={`${r}-${c}`} cx={c + 0.5} cy={r + 0.5} r={0.1} fill="#7c5a2a" />
        ))}
      </svg>

      {/* Dims the board under the stones once five is made */}
      <div
        className="absolute inset-0 rounded-xl bg-slate-900 pointer-events-none transition-opacity duration-300"
        style={{ opacity: winStep >= 1 && game.winner ? 0.35 : 0 }}
      />

      <div
        className="absolute inset-0 grid"
        style={{ gridTemplateColumns: `repeat(${SIZE}, 1fr)`, gridTemplateRows: `repeat(${SIZE}, 1fr)` }}
      >
        {game.cells.map((cell, i) => {
          const r = rowOf(i);
          const c = colOf(i);
          const inWin = winSet.has(i);
          const dimmed = winStep >= 1 && game.winner && !inWin;
          const isForbidden = canPlay && forbidden.has(i);
          return (
            <button
              key={i}
              type="button"
              aria-label={`${r + 1}행 ${c + 1}열${cell ? ` ${stoneName(cell)}` : ''}${isForbidden ? ' 삼삼 금지' : ''}${hintShown?.point === i ? ' 훈수' : ''}`}
              // aria-disabled, not disabled: the cursor stays on a stone just placed and walks over stones
              aria-disabled={!canPlay || cell !== 0}
              data-pt={i}
              tabIndex={i === cursor ? 0 : -1}
              data-key-home={i === cursor || undefined}
              {...tap.pointer}
              onPointerEnter={(e) => e.pointerType === 'mouse' && setHover(i)}
              onFocus={(e) => {
                setCursor(i);
                setKeyFocus(e.currentTarget.matches(':focus-visible'));
              }}
              onBlur={() => setKeyFocus(false)}
              onClick={(e) => press(i, e)}
              className={`omok-pt relative flex items-center justify-center outline-none ${
                canPlay && cell === 0 ? 'cursor-pointer' : 'cursor-default'
              }`}
            >
              {cell !== 0 ? (
                <StoneDisc
                  stone={cell}
                  className={`w-[86%] h-[86%] relative transition-[opacity,box-shadow] duration-300 ${
                    i === lastMove && !game.winner ? 'animate-pop-in' : ''
                  }`}
                  style={{
                    opacity: dimmed ? 0.35 : 1,
                    ...(inWin && winStep >= 2 ? { boxShadow: `0 0 0 2px #fff, 0 0 14px 5px ${winColor}` } : {}),
                  }}
                />
              ) : preview === i && !isForbidden ? (
                <StoneDisc
                  stone={stone}
                  className={`w-[86%] h-[86%] ${pending === i ? 'opacity-70 outline-2 outline-dashed outline-offset-1' : hover === i ? 'opacity-45' : 'opacity-70'}`}
                  style={{ outlineColor: MEMBER_COLORS[current.color].solid }}
                />
              ) : isForbidden ? (
                <X className="w-[55%] h-[55%] text-rose-600/80" strokeWidth={3} aria-hidden />
              ) : null}
              {i === lastMove && cell !== 0 && !game.winner && <LastMoveMark />}
              {hintShown?.point === i && cell === 0 && <HintMark />}
            </button>
          );
        })}
      </div>

      {winLine && winStep >= 2 && (
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden>
          {[
            { color: '#ffffff', width: 0.34 },
            { color: winColor, width: 0.18 },
          ].map((s) => (
            <line
              key={s.color}
              x1={colOf(winLine[0]) + 0.5}
              y1={rowOf(winLine[0]) + 0.5}
              x2={colOf(winLine[winLine.length - 1]) + 0.5}
              y2={rowOf(winLine[winLine.length - 1]) + 0.5}
              stroke={s.color}
              strokeWidth={s.width}
              strokeLinecap="round"
            />
          ))}
        </svg>
      )}

      {/* Wide screens: across the bottom edge. Phones show it in the row under the board instead (`noteRow`). */}
      {toast && (
        <div className="hidden lg:block absolute bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 z-20 pointer-events-none whitespace-nowrap rounded-lg bg-slate-900/90 text-white text-sm font-bold px-3 py-1.5">
          {toast.text}
        </div>
      )}

      <WinBanner
        stage={winStep}
        winner={winner}
        title={winner ? '오목 완성!' : '무승부'}
        text={winner ? `${winner.name} 승리 · ${lineDirection(winLine!)}` : `${drawReason} · 공동 1위`}
        place={bannerAtBottom ? 'bottom' : 'top'}
      />
    </div>
  );

  const relaySize = current.members.length;
  const turnSub = !human ? '생각 중…' : relaySize > 1 && huddle.team === null ? <NoTalkNote /> : null;

  let card: React.ReactNode;
  if (winner && game.winner) {
    card = (
      <WinCard
        team={winner}
        player={log[log.length - 1]?.player}
        sub={`${game.moves.length}수째 ${lineDirection(game.winner.line)} 오목`}
      />
    );
  } else if (game.draw) {
    card = <DrawCard teams={[black, white]} reason={drawReason} sub={`${game.moves.length}수 · 두 팀 공동 1위`} />;
  } else {
    card = (
      <TurnCard
        team={current}
        player={player}
        mood={
          inDanger || (timed && clock.running && !clock.paused && turnLeft <= LAST_SECONDS * 1000) ? 'sweat' : 'normal'
        }
        badge={
          <span className="flex items-center gap-1" title={`${stoneName(stone)}돌 차례`}>
            <StoneDisc stone={stone} className="w-4 h-4" />
            {stoneName(stone)}
          </span>
        }
        relay={relaySize ? { at: (teamMove % relaySize) + 1, size: relaySize } : undefined}
        sub={turnSub}
        next={[{ team: opponent, player: nextPlayer }]}
        action={
          <div className="flex items-center gap-1.5">
            {/* Same order as 4목: 작전 타임 always at the right end */}
            {human && <HintButton used={hintUsed(current)} enabled={canPlay} onHint={giveHint} />}
            <HuddleButton team={current} huddle={huddle} enabled={canPlay} />
          </div>
        }
        aside={timed ? <TurnTimerRing left={turnLeft} total={turnMs} paused={clock.paused} /> : undefined}
      />
    );
  }

  const turn = (
    <div className="flex flex-col gap-3">
      {card}
      {over && <ResultButton onClick={finish} disabled={winStep < 3} />}
      {huddle.team !== null && <HuddleCard team={current} huddle={huddle} />}
    </div>
  );
  // Phones: notes under the board, where they cover no point (wide screens put them across the board's bottom edge)
  const noteText = toast?.text ?? (canPlay ? `빈 점을 ${cellPx < TWO_TAP_BELOW ? '두 번 ' : ''}누르면 놓기` : null);
  const noteRow = (
    <div
      className={`lg:hidden h-10 flex items-center justify-center gap-2 px-3 rounded-2xl text-sm font-bold whitespace-nowrap transition-colors ${
        toast ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'
      } ${noteText ? '' : 'invisible'}`}
      aria-live="polite"
    >
      {!toast && <Hand className="w-4 h-4 shrink-0" aria-hidden />}
      <span className="truncate">{noteText}</span>
    </div>
  );
  const panel = (
    <>
      {noteRow}
      <TeamList
        teams={[black, white]}
        current={over ? -1 : current.index}
        winner={winner?.index}
        progress={(t) => {
          const s = stoneOf(t);
          const placed = s === 1 ? Math.ceil(game.moves.length / 2) : Math.floor(game.moves.length / 2);
          return { icon: <StoneDisc stone={s} className="w-5 h-5" />, label: stoneName(s), value: placed, unit: '수' };
        }}
      />
    </>
  );

  const status = (
    <>
      <span>
        <b className="text-slate-800">{over ? game.moves.length : game.moves.length + 1}</b>
        {over ? '수' : '수째'}
      </span>
      {/* TV: the bar is one side panel wide, so the danger mark takes the clock's place */}
      {!(isTv && inDanger) && (
        <span className="flex items-center gap-1">
          <Clock className="w-3.5 h-3.5" aria-hidden />
          {formatClock((endedAt.current ?? gameNow()) - startedAt)}
        </span>
      )}
      {inDanger && (
        <span className="flex items-center gap-1 rounded-full bg-slate-900 text-amber-300 px-2 py-0.5 whitespace-nowrap">
          <Siren className="w-3.5 h-3.5 text-rose-400" aria-hidden />
          위기
        </span>
      )}
    </>
  );

  return (
    <BoardFrame
      game={META}
      status={status}
      actions={
        <UndoButton
          onUndo={takeBack}
          can={canUndo}
          title={vsComputer ? '내 수와 컴퓨터 수를 함께 취소' : '방금 둔 수 취소 (다음 수 전까지)'}
        />
      }
      onCancel={onCancel}
      finished={over}
      turn={turn}
      alert={
        !over && (
          <CrisisBanner at={inDanger ? game.moves.length : null} text={`${opponent.name}이 다음 수에 오목 완성 가능`} />
        )
      }
      board={board}
      tvScale={1.22}
      turnTeam={over ? null : current}
      panel={panel}
    />
  );
};
