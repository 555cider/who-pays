import React, { useEffect, useRef, useState } from 'react';
import { Hourglass, Lightbulb, Siren, Timer } from 'lucide-react';
import { MEMBER_COLORS } from '../../data/roster';
import { useElementWidth, useLatest } from '../../games/shared/hooks';
import { prefersReducedMotion } from '../../utils/motion';
import { gameNow } from '../../utils/pause';
import { rand } from '../../utils/random';
import { sound } from '../../utils/sound';
import { isTv } from '../../utils/tv';
import { getBoardGame, optionValues } from '../registry';
import { BoardCaption, CrisisBanner, useWinSequence, WinBanner } from '../shared/banners';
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
import { focusForKeys, keyHome } from '../shared/keyNav';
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
import { useTwoTap } from '../shared/useTwoTap';
import type { BoardViewProps, Team } from '../types';
import {
  canDrop,
  COLS,
  computerMove,
  drop,
  FourState,
  hintMove,
  isOver,
  Level,
  lineLabel,
  newGame,
  other,
  randomColumn,
  ROWS,
  undo as undoMove,
  winningColumns,
} from './engine';
import { fourResult, HintUse, MoveMeta } from './result';

const META = getBoardGame('four');
const DROP_MS = 420;
/** After a stone lands, a second impatient Enter is not yet the next player's: the cursor still stands on that column */
const KEY_GUARD_MS = 400;
const THINK_MS = 600;
const TIMEOUT_MS = 900;

/** Board-local CSS: cell size, the falling stone, the winning line drawing itself */
const STYLE = `
.four { --pad: calc(var(--bu) * 10); --cell: calc((100cqw - var(--pad) * 2) / ${COLS}); }
.four-w { width: calc(var(--cell) * ${COLS} + var(--pad) * 2); }
.four-col { position: relative; }
/* Keys: a white frame round the whole column, above its neighbours (the TV focus ring is dark on a dark board) */
.board-frame .four-col:focus-visible { outline: calc(var(--bu) * 5) solid #fff; outline-offset: calc(var(--bu) * -1); box-shadow: 0 0 0 calc(var(--bu) * 9) rgba(15, 23, 42, .55); z-index: 4; }
.four-cell { width: var(--cell); height: var(--cell); position: relative; }
.four-hole { position: absolute; inset: 9%; border-radius: 9999px; background: #f1f5f9; box-shadow: inset 0 3px 4px rgba(15, 23, 42, .35); }
.four-disc { position: absolute; inset: 9%; border-radius: 9999px; box-shadow: 0 2px 3px rgba(0,0,0,.35); transition: filter .4s, transform .4s, box-shadow .4s; }
.four-disc::after { content: ''; position: absolute; inset: 16%; border-radius: 9999px; border: 2px solid rgba(255,255,255,.28); box-shadow: inset 0 -2px 3px rgba(0,0,0,.18); }
.four-dim { filter: brightness(.42) saturate(.7); }
.four-win { box-shadow: 0 0 0 4px #fff, 0 0 22px 8px rgba(255,255,255,.75); z-index: 3; transform: scale(1.06); }
.four-drop { animation: four-drop ${DROP_MS}ms cubic-bezier(.45, 0, 1, 1) both; }
@keyframes four-drop {
  0% { transform: translateY(calc(var(--cell) * var(--fall) * -1)); }
  72% { transform: translateY(0); }
  86% { transform: translateY(calc(var(--cell) * -0.08)); }
  100% { transform: translateY(0); }
}
.four-hint-col { background: rgba(255, 255, 255, .2); box-shadow: inset 0 0 0 calc(var(--bu) * 3) #fff; }
.four-hint-ring { position: absolute; inset: 3%; border-radius: 9999px; border: calc(var(--bu) * 4) solid #fff; box-shadow: 0 0 calc(var(--bu) * 14) calc(var(--bu) * 4) rgba(255, 255, 255, .7); z-index: 2; display: flex; align-items: center; justify-content: center; }
.four-line { stroke-dasharray: 1; animation: four-line .45s ease-out both; }
@keyframes four-line { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
@media (prefers-reduced-motion: reduce) { .four-drop, .four-line { animation: none; } }
`;

/** Stone fill in a team color */
function discBackground(team: Team): string {
  const { solid } = MEMBER_COLORS[team.color];
  return `radial-gradient(circle at 35% 30%, color-mix(in srgb, ${solid} 50%, white) 0%, ${solid} 45%, color-mix(in srgb, ${solid} 72%, black) 100%)`;
}

const isComputer = (t: Team) => t.members.length === 0;

const NO_HOVER = '(hover: none)';
/** A touch screen with no mouse: nothing previews on hover, so the row above the board only holds the second-tap stone */
function useNoHover(): boolean {
  const [noHover, setNoHover] = useState(() => !!window.matchMedia?.(NO_HOVER).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(NO_HOVER);
    if (!mq) return;
    const on = () => setNoHover(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return noHover;
}

export const FourView: React.FC<BoardViewProps> = ({ teams, first, options, paused, onFinish, onCancel }) => {
  // Missing or unknown values fall back to the registry default
  const values = optionValues(META, options);
  const turnMs = values.turnTime * 1000;
  const level = values.level as Level;
  const vsComputer = teams.some(isComputer);
  const [game, setGame] = useState<FourState>(() => newGame(first === 1 ? 1 : 0));
  const [busy, setBusy] = useState(false);
  /** Column under the mouse or the keyboard focus */
  const [hover, setHover] = useState<number | null>(null);
  /** Column a player on keys starts from (`data-key-home`): the middle one, then the last one focused */
  const [homeCol, setHomeCol] = useState(Math.floor(COLS / 2));
  const [danger, setDanger] = useState(0);
  const [timeoutFlash, setTimeoutFlash] = useState(false);
  const [live, setLive] = useState('');
  /** Team play: the last move may be taken back until the next team plays, calls 작전 타임 or takes its 훈수 */
  const [undoable, setUndoable] = useState(false);
  /** 훈수 taken, at most one per team */
  const [hints, setHints] = useState<HintUse[]>([]);
  /** The 훈수 on the board for `HINT_MS`, at the move it was taken before */
  const [hintShown, setHintShown] = useState<HintUse | null>(null);

  const startedAt = useRef(gameNow());
  const endedAt = useRef<number | null>(null);
  const meta = useRef<MoveMeta[]>([]);
  const columnsRef = useRef<HTMLDivElement>(null);
  /** The next `game` comes from 무르기: no falling stone */
  const undone = useRef(false);

  const later = useLater();
  const end = useWinSequence();
  const gameRef = useLatest(game);
  const pausedRef = useLatest(paused);
  const over = isOver(game);
  const clock = useTurnClock({ active: !over, onTimeout: () => timeUp() });
  const huddle = useHuddle(clock, paused);
  const tap = useTwoTap(useElementWidth(columnsRef) / COLS);
  // The row above the board, in cells: a full one where a mouse previews the stone, a slim one on touch screens
  const dropRow = useNoHover() ? 0.5 : 1;

  const side = game.turn;
  const team = teams[side];
  const teamMoves = (s: number) => game.moves.filter((m) => m.side === s).length;
  const player = playerOf(team, teamMoves(side));
  const human = !isComputer(team);
  const canAct = !over && !busy && human && !timeoutFlash;
  const last = game.moves[game.moves.length - 1];
  const beforeLast = game.moves[game.moves.length - 2];
  // Against the computer: my move and its answer go back together, as often as wanted, while it is my turn
  const canUndo =
    canAct &&
    (vsComputer
      ? !!last &&
        !!beforeLast &&
        isComputer(teams[last.side]) &&
        !isComputer(teams[beforeLast.side]) &&
        !beforeLast.timeout
      : undoable);

  const doDrop = (col: number, timeout = false) => {
    const g = gameRef.current;
    if (!canDrop(g, col)) return;
    const n = g.moves.filter((m) => m.side === g.turn).length;
    meta.current[g.moves.length] = { player: playerOf(teams[g.turn], n), thinkMs: clock.think() };
    huddle.close();
    clock.stop();
    setBusy(true);
    setHover(null);
    tap.reset();
    setHintShown(null);
    // A move played for a player whose time ran out stays: taking it back would undo the penalty
    setUndoable(!timeout && !isComputer(teams[g.turn]));
    setGame(drop(g, col, { timeout }));
  };

  const takeBack = () => {
    if (!canUndo) return;
    const g = vsComputer ? undoMove(undoMove(game)) : undoMove(game);
    meta.current.length = g.moves.length;
    undone.current = true;
    clock.stop();
    huddle.close();
    setHover(null);
    tap.reset();
    setHintShown(null);
    setUndoable(false);
    sound.playWhoosh();
    setGame(g);
  };

  const giveHint = () => {
    const g = gameRef.current;
    if (!canAct || hints.some((h) => h.side === g.turn)) return;
    const hint: HintUse = { side: g.turn, at: g.moves.length, col: hintMove(g) };
    setHints((hs) => [...hs, hint]);
    setHintShown(hint);
    setUndoable(false);
    setLive(`훈수: ${hint.col + 1}열`);
    sound.playBeep(1046.5, 0.35, 'triangle', 0.14);
    later(() => setHintShown((h) => (h === hint ? null : h)), HINT_MS);
  };
  const doDropRef = useLatest(doDrop);

  // Time's up: say so, then a random column for the player
  const timeUp = () => {
    const moves = gameRef.current.moves.length;
    setTimeoutFlash(true);
    setHover(null);
    tap.reset();
    setLive('시간 초과, 무작위 열에 놓음');
    sound.playWhistle();
    later(() => {
      const g = gameRef.current;
      if (g.moves.length === moves && !isOver(g)) doDropRef.current(randomColumn(g), true);
    }, TIMEOUT_MS);
  };

  const landedAt = useRef(-Infinity);
  // After every move: let the stone fall, then end the game or start the next side's turn
  useEffect(() => {
    const local: ReturnType<typeof setTimeout>[] = [];
    const tookBack = undone.current;
    undone.current = false;
    const settle = () => {
      setBusy(false);
      setTimeoutFlash(false);
      setDanger(0);
      if (isOver(game)) {
        endedAt.current = gameNow();
        if (game.winner !== null) {
          setLive(`${teams[game.winner].name} 4목 완성, 승리`);
          end.win(teams[game.winner]);
        } else {
          setLive('판이 가득 차서 무승부');
          end.draw();
        }
        return;
      }
      if (game.moves.length && !tookBack) landedAt.current = performance.now();
      const threats = winningColumns(game, other(game.turn)).length;
      setDanger(threats);
      clock.start(isComputer(teams[game.turn]) ? 0 : turnMs);
      // A dialog over the board holds the new turn's clock too
      if (pausedRef.current) clock.pause();
      const nextTeam = teams[game.turn];
      const nextPlayer = playerOf(nextTeam, game.moves.filter((m) => m.side === game.turn).length);
      setLive(
        (tookBack ? '무르기, ' : '') +
          `${nextTeam.name} ${nextPlayer?.name ?? '컴퓨터'} 차례` +
          (threats ? `, 위기: 상대가 다음 수에 4목 가능` : ''),
      );
    };
    if (game.moves.length && !tookBack) {
      sound.playThud(0.6);
      local.push(setTimeout(settle, prefersReducedMotion() ? 60 : DROP_MS));
    } else settle();
    return () => local.forEach(clearTimeout);
    // `teams` and `turnMs` stay fixed for the screen's life; the clock and win callbacks are stable
  }, [game]);

  // The computer thinks for a moment, then plays; a dialog over the board holds it
  useEffect(() => {
    if (busy || over || paused || !isComputer(team)) return;
    const id = setTimeout(() => doDropRef.current(computerMove(gameRef.current, rand, level)), THINK_MS);
    return () => clearTimeout(id);
  }, [busy, over, paused, team, level, doDropRef, gameRef]);

  // A dialog over the board stops the move's clock; closing it starts it again unless 작전 타임 still holds it
  const { pause: pauseClock, resume: resumeClock } = clock;
  useEffect(() => {
    if (paused) pauseClock();
    else if (!huddle.active) resumeClock();
  }, [paused, huddle.active, pauseClock, resumeClock]);

  // A first tap on a touch screen picks the column: a soft pluck
  useEffect(() => {
    if (tap.armed !== null) sound.playPluck(Number(tap.armed) / (COLS - 1), 0.04);
  }, [tap.armed]);

  // The focused column stays focused through a move; show its preview again once the next turn can play. A player on
  // keys with nothing focused (the game's start) starts from the home column.
  useEffect(() => {
    if (!canAct) return;
    focusForKeys(keyHome(), true);
    const el = document.activeElement;
    if (el instanceof HTMLElement && el.dataset.col && el.matches(':focus-visible')) setHover(Number(el.dataset.col));
  }, [canAct]);

  // 작전 타임 starts the next team's turn: the last move can no longer be taken back
  useEffect(() => {
    if (huddle.team === null) return;
    setLive(`${teams[huddle.team].name} 작전 타임 30초`);
    setUndoable(false);
  }, [huddle.team, teams]);

  const onColumn = (col: number, e: React.MouseEvent) => {
    if (!canAct || !canDrop(game, col)) return;
    // detail 0: pressed with a key, not a pointer
    if (e.detail === 0 && performance.now() - landedAt.current < KEY_GUARD_MS) return;
    tap.press(String(col), () => doDrop(col), e);
  };

  const finish = () => {
    end.stop();
    onFinish(fourResult(teams, game, meta.current, hints));
  };

  // ---- derived view state ----
  const hinted = hintShown && hintShown.at === game.moves.length && !busy && !over ? hintShown.col : null;
  const winSet = new Set(game.line?.map(([c, r]) => `${c},${r}`));
  const won = game.winner !== null;
  const winner = won ? teams[game.winner!] : null;
  const armed = tap.armed !== null ? Number(tap.armed) : null;
  const picked = canAct ? (armed ?? hover) : null;
  const shownPreview = picked !== null && canDrop(game, picked) ? picked : null;
  const turnColor = MEMBER_COLORS[team.color];
  const elapsed = (endedAt.current ?? gameNow()) - startedAt.current;
  const timed = human && turnMs > 0 && !over;
  const turnLeft = clock.running ? clock.left : turnMs;
  const relaySize = team.members.length;
  const otherTeam = teams[other(side)];
  const nextUp = { team: otherTeam, player: playerOf(otherTeam, teamMoves(other(side))) };

  const turnCard = over ? (
    winner ? (
      <WinCard
        team={winner}
        player={meta.current[game.moves.length - 1]?.player}
        sub={`${game.moves.length}수째 ${lineLabel(game.line!)}`}
      />
    ) : (
      <DrawCard teams={teams} reason="판이 가득 참" sub={`${game.moves.length}수 · 두 팀 공동 1위`} />
    )
  ) : (
    <TurnCard
      team={team}
      player={player}
      mood={
        timeoutFlash
          ? 'shock'
          : danger > 0 || (timed && clock.running && !clock.paused && turnLeft <= LAST_SECONDS * 1000)
            ? 'sweat'
            : 'normal'
      }
      relay={relaySize ? { at: (teamMoves(side) % relaySize) + 1, size: relaySize } : undefined}
      sub={!human ? '생각 중…' : relaySize > 1 && huddle.team === null ? <NoTalkNote /> : null}
      next={[nextUp]}
      action={
        human ? (
          <div className="flex items-center gap-1.5">
            <HintButton used={hints.some((h) => h.side === side)} enabled={canAct} onHint={giveHint} />
            <HuddleButton team={team} huddle={huddle} enabled={canAct} />
          </div>
        ) : null
      }
      aside={timed ? <TurnTimerRing left={turnLeft} total={turnMs} paused={clock.paused} /> : null}
    />
  );

  const teamList = (
    <TeamList
      teams={teams}
      current={over ? -1 : side}
      winner={game.winner}
      progress={(t) => ({
        icon: <span className="block w-5 h-5 rounded-full" style={{ background: discBackground(t) }} />,
        label: '놓은 돌',
        value: teamMoves(t.index),
        unit: '개',
      })}
    />
  );

  const status = (
    <>
      <span className="whitespace-nowrap">
        <b className="text-slate-800">{over ? game.moves.length : game.moves.length + 1}</b>
        {over ? '수' : '수째'}
      </span>
      {/* TV: the bar is one side panel wide, so in danger the columns to block take the clock's place */}
      {!(isTv && !over && danger > 0) && (
        <span className="hidden sm:flex items-center gap-1">
          <Timer className="w-3.5 h-3.5" aria-hidden />
          {formatClock(elapsed)}
        </span>
      )}
      {!over && danger > 0 && (
        <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-900 text-amber-300 whitespace-nowrap">
          <Siren className="w-3.5 h-3.5" aria-hidden />
          {!isTv && <span className="hidden sm:inline">위기 · </span>}막을 곳 {danger}군데
        </span>
      )}
    </>
  );

  const board = (
    <div className="four flex flex-col items-center gap-2" style={{ '--row': dropRow } as React.CSSProperties}>
      <style>{STYLE}</style>
      {/* Row above the board: the stone about to drop over the chosen column, or the 훈수 bulb */}
      <div className="four-w relative" style={{ height: 'calc(var(--cell) * var(--row))' }}>
        {hinted !== null && hinted !== shownPreview && (
          <div
            className="absolute top-0 h-full flex justify-center"
            style={{ left: `calc(var(--pad) + var(--cell) * ${hinted})`, width: 'var(--cell)' }}
            aria-hidden
          >
            <div className="h-full aspect-square p-[9%]">
              <div className="w-full h-full rounded-full bg-white flex items-center justify-center shadow">
                <Lightbulb className="w-1/2 h-1/2 text-slate-900" />
              </div>
            </div>
          </div>
        )}
        {shownPreview !== null && (
          <>
            <div
              className="absolute top-0 h-full flex justify-center"
              style={{ left: `calc(var(--pad) + var(--cell) * ${shownPreview})`, width: 'var(--cell)' }}
              aria-hidden
            >
              <div className="relative h-full aspect-square">
                <div className="four-disc" style={{ background: discBackground(team) }} />
              </div>
            </div>
            {armed === shownPreview && (
              <div
                className="absolute top-1/2 -translate-y-1/2 px-3 py-1 rounded-lg bg-slate-900 text-white text-xs font-bold whitespace-nowrap z-10"
                style={
                  shownPreview >= COLS / 2
                    ? { right: `calc(var(--pad) + var(--cell) * ${COLS - shownPreview} + 6px)` }
                    : { left: `calc(var(--pad) + var(--cell) * ${shownPreview + 1} + 6px)` }
                }
              >
                같은 열 한 번 더 누르면 놓기
              </div>
            )}
          </>
        )}
      </div>
      <div className="four-w relative">
        <WinBanner
          stage={end.stage}
          winner={winner}
          title={winner ? '4목 완성!' : '무승부'}
          text={winner ? `${winner.name} 승리 · ${lineLabel(game.line!)}` : '판이 가득 참 · 공동 1위'}
        />
        {!over && timeoutFlash && (
          <BoardCaption
            icon={<Hourglass className="w-8 h-8 text-amber-300" aria-hidden />}
            title="시간 초과"
            text="무작위 열에 놓음"
          />
        )}
        <div
          className="board-surface relative rounded-2xl bg-slate-800 shadow-xl overflow-hidden"
          style={{ padding: 'var(--pad)' }}
          onPointerLeave={(e) => {
            if (e.pointerType === 'mouse') setHover(null);
          }}
        >
          <div ref={columnsRef} className="flex">
            {Array.from({ length: COLS }, (_, c) => {
              const open = canDrop(game, c);
              const active = shownPreview === c;
              const hint = hinted === c;
              return (
                <button
                  key={c}
                  type="button"
                  data-col={c}
                  aria-label={`${c + 1}열${game.cols[c].length < ROWS ? '' : ', 꽉 참'}${hint ? ', 훈수' : ''}`}
                  // aria-disabled, not disabled: the focused column keeps focus while the stone falls
                  aria-disabled={!canAct || !open}
                  {...tap.pointer}
                  onPointerEnter={(e) => {
                    if (e.pointerType === 'mouse' && canAct) setHover(open ? c : null);
                  }}
                  data-key-home={c === homeCol || undefined}
                  onFocus={(e) => {
                    setHomeCol(c);
                    // Keyboard focus previews; a tap also focuses, and must not count as its first tap
                    if (canAct && open && e.currentTarget.matches(':focus-visible')) setHover(c);
                  }}
                  onClick={(e) => onColumn(c, e)}
                  className={`four-col flex flex-col rounded-xl outline-none ${
                    canAct && open ? 'cursor-pointer' : 'cursor-default'
                  } ${hint ? 'four-hint-col' : active ? 'bg-white/15 ring-2 ring-white/40' : ''}`}
                >
                  {Array.from({ length: ROWS }, (_, i) => {
                    const r = ROWS - 1 - i;
                    const stone = game.cols[c][r];
                    const isLast = last && last.col === c && last.row === r;
                    const top = r === game.cols[c].length;
                    const landing = active && top;
                    const inLine = winSet.has(`${c},${r}`);
                    return (
                      <div key={r} className="four-cell">
                        <div className="four-hole" />
                        {hint && top && (
                          <div className="four-hint-ring" aria-hidden>
                            {!landing && <Lightbulb className="w-2/5 h-2/5 text-slate-900" />}
                          </div>
                        )}
                        {landing && (
                          <div
                            className="absolute rounded-full border-[3px] border-dashed"
                            style={{ inset: '9%', borderColor: turnColor.solid, background: `${turnColor.solid}33` }}
                          />
                        )}
                        {stone !== undefined && (
                          <div
                            className={[
                              'four-disc',
                              isLast && busy ? 'four-drop' : '',
                              won && end.stage >= 1 ? (inLine ? 'four-win' : 'four-dim') : '',
                            ].join(' ')}
                            style={
                              {
                                background: discBackground(teams[stone]),
                                '--fall': ROWS - r,
                              } as React.CSSProperties
                            }
                          >
                            {isLast && !won && <LastMoveMark />}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </button>
              );
            })}
          </div>
          {won && end.stage >= 2 && game.line && (
            <svg
              className="absolute pointer-events-none z-10"
              style={{
                inset: 'var(--pad)',
                width: `calc(100% - var(--pad) * 2)`,
                height: `calc(100% - var(--pad) * 2)`,
              }}
              viewBox={`0 0 ${COLS} ${ROWS}`}
              aria-hidden
            >
              {(() => {
                const [a, b] = [game.line[0], game.line[game.line.length - 1]];
                const p = { x1: a[0] + 0.5, y1: ROWS - 0.5 - a[1], x2: b[0] + 0.5, y2: ROWS - 0.5 - b[1] };
                const ink = MEMBER_COLORS[winner!.color].ink;
                return (
                  <>
                    <line
                      {...p}
                      pathLength={1}
                      className="four-line"
                      stroke={ink}
                      strokeWidth={0.2}
                      strokeLinecap="round"
                    />
                    <line
                      {...p}
                      pathLength={1}
                      className="four-line"
                      stroke="#fff"
                      strokeWidth={0.11}
                      strokeLinecap="round"
                    />
                  </>
                );
              })()}
            </svg>
          )}
        </div>
      </div>
      <div className="sr-only" aria-live="polite">
        {live}
      </div>
    </div>
  );

  return (
    <BoardFrame
      game={META}
      status={status}
      actions={
        <UndoButton
          onUndo={takeBack}
          can={canUndo}
          title={vsComputer ? '내 수와 컴퓨터 수를 함께 취소' : '방금 한 수 취소'}
        />
      }
      onCancel={onCancel}
      finished={over}
      alert={
        !over && (
          <CrisisBanner
            at={!busy && danger > 0 ? game.moves.length : null}
            text={`${otherTeam.name}이 다음 수에 4목 완성 가능`}
          />
        )
      }
      board={board}
      // The drop row above the board is one cell (half on touch screens) more than its 7 × 6, plus the gap
      boardAspect={COLS / (ROWS + dropRow)}
      boardExtra="calc(var(--spacing) * 2)"
      tvScale={1.22}
      turnTeam={over ? null : team}
      turn={
        <div className="flex flex-col gap-3">
          {turnCard}
          {over && <ResultButton onClick={finish} disabled={end.stage < 3} />}
          {huddle.team !== null && <HuddleCard team={teams[huddle.team]} huddle={huddle} />}
        </div>
      }
      panel={teamList}
    />
  );
};
