import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { Hand, Hourglass, Move as MoveIcon, TimerOff, Trophy, X, Zap } from 'lucide-react';
import { CharacterSprite } from '../../components/character/MemberCharacter';
import { MEMBER_COLORS, type Mood } from '../../data/roster';
import type { Participant } from '../../types';
import { prefersReducedMotion } from '../../utils/motion';
import { gameNow } from '../../utils/pause';
import { sound } from '../../utils/sound';
import { isTv } from '../../utils/tv';
import { getBoardGame, optionValues } from '../registry';
import { BoardFrame, playerOf, ResultButton, TeamList, TurnCard, UndoButton, WinCard } from '../shared/BoardFrame';
import { useHuddle } from '../shared/huddle';
import { LAST_SECONDS, useTurnClock } from '../shared/turnClock';
import { HuddleButton, HuddleCard, NoTalkNote, SvgLastMoveMark, TurnTimerRing } from '../shared/TurnParts';
import { TWO_TAP_BELOW, useTwoTap } from '../shared/useTwoTap';
import type { BoardResult, BoardViewProps, Team } from '../types';
import { KEY_DIR, startCell, stepCursor } from './cursor';
import {
  applyMove,
  canMove,
  type DiamondState,
  hasAnyMove,
  longestChain,
  longestJump,
  makeBoard,
  type MoveRecord,
  movesFrom,
  newGame,
  occupancy,
  piecesHome,
  ranking,
  remaining,
  ROUND_LIMIT,
  roundOf,
  targetOf,
  timeoutMove,
  undoMove,
} from './engine';

const META = getBoardGame('diamond');
const SQ3 = Math.sqrt(3);
const PAD = 1.25;
const HOP_MS = 170;
/** How long the big chain banner and the arrival label stay up after the piece lands */
const BANNER_MS = 1500;
const LABEL_MS = 800;
/** How long a move played on time-out stays on the board with its 시간 초과 label */
const TIMEOUT_MS = 1400;
/** A press on the cell just moved to this soon after is the rest of a double click, not a tap to skip the replay */
const SAME_TAP_MS = 300;
/** The same for the confirm key: a second press this soon after a move is the player's own double press, not a skip */
const SAME_KEY_MS = 600;
/** Chains this long (or a new longest) get the big banner */
const BIG_CHAIN = 3;

const xy = (b: ReturnType<typeof makeBoard>, c: number): [number, number] => {
  const { q, r } = b.cells[c];
  return [SQ3 * (q + r / 2), 1.5 * r];
};

function hexPoints(x: number, y: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i + 30);
    pts.push(`${(x + r * Math.cos(a)).toFixed(3)},${(y + r * Math.sin(a)).toFixed(3)}`);
  }
  return pts.join(' ');
}

/** A gentle arc between two cells, so a chain of jumps reads as hops */
function arc(a: [number, number], b: [number, number], lift = 0.55): string {
  const [x1, y1] = a;
  const [x2, y2] = b;
  const L = Math.hypot(x2 - x1, y2 - y1);
  const nx = -(y2 - y1) / L;
  const ny = (x2 - x1) / L;
  const mx = (x1 + x2) / 2 + nx * lift;
  const my = (y1 + y2) / 2 + ny * lift;
  return `M${x1.toFixed(3)} ${y1.toFixed(3)} Q${mx.toFixed(3)} ${my.toFixed(3)} ${x2.toFixed(3)} ${y2.toFixed(3)}`;
}

/** The move being played out on the board: the piece hops along `rec.path`, then the banner and labels linger */
interface Show {
  rec: MoveRecord;
  /** Cells of the path reached so far */
  step: number;
  landed: boolean;
  big: boolean;
  /** Longest chain of the game so far */
  best: boolean;
  /** Entered its target arm with this move */
  entered: boolean;
}

const nameOf = (team: Team, teamMove: number) => playerOf(team, teamMove)?.name ?? team.name;

function buildResult(st: DiamondState, teams: Team[], startedAt: number): BoardResult {
  const standings = ranking(st).map((r) => {
    const record =
      r.team === st.winner
        ? r.home === st.pieces
          ? `말 ${st.pieces}개 모두 도착`
          : `말 ${r.home}개 도착 · 막힌 칸 ${st.pieces - r.home}개 인정`
        : st.end === 'rounds' && r.rank === 1
          ? // The leader's line is the result headline: say why it won (short, the ranking row does not wrap)
            `${ROUND_LIMIT}바퀴 끝 · 남은 거리 ${r.remaining}칸`
          : `남은 거리 ${r.remaining}칸 · 도착 ${r.home}개`;
    return { rank: r.rank, team: teams[r.team], record };
  });
  const highlights: string[] = [];
  const longest = st.log.reduce<MoveRecord | null>((a, r) => (r.hops > (a?.hops ?? 0) ? r : a), null);
  if (longest) highlights.push(`최장 연속 점프 ${longest.hops}번 · ${nameOf(teams[longest.team], longest.teamMove)}`);
  const sums = new Map<string, number>();
  for (const r of st.log) {
    if (!r.hops) continue;
    const who = nameOf(teams[r.team], r.teamMove);
    sums.set(who, (sums.get(who) ?? 0) + r.hops);
  }
  const top = [...sums].sort((a, b) => b[1] - a[1])[0];
  if (top) highlights.push(`점프 합계 최다 ${top[1]}번 · ${top[0]}`);
  const timeouts = new Map<string, number>();
  for (const r of st.log) {
    if (!r.timeout) continue;
    const who = nameOf(teams[r.team], r.teamMove);
    timeouts.set(who, (timeouts.get(who) ?? 0) + 1);
  }
  if (timeouts.size) highlights.push(`시간 초과 · ${[...timeouts].map(([who, n]) => `${who} ${n}번`).join(' · ')}`);
  const minutes = Math.max(1, Math.round((gameNow() - startedAt) / 60000));
  highlights.push(`총 ${st.log.length}번 이동 · ${minutes}분`);
  if (st.end === 'rounds') highlights.unshift(`${ROUND_LIMIT}바퀴 한도로 끝 · 남은 거리로 순위`);
  return { standings, highlights };
}

function winConfetti(color: string) {
  if (prefersReducedMotion()) return;
  try {
    for (const x of [0.3, 0.7])
      confetti({ particleCount: 70, spread: 75, origin: { x, y: 0.45 }, colors: [color, '#ffffff', '#facc15'] });
  } catch {
    // Confetti is decoration only
  }
}

export const DiamondView: React.FC<BoardViewProps> = ({ teams, first, options, paused, onFinish, onCancel }) => {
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
  const [game, setGame] = useState(() => newGame(teams.length, options.pieces ?? 6, first));
  const [startedAt] = useState(gameNow);
  const board = makeBoard(game.pieces);
  const [sel, setSel] = useState<number | null>(null);
  /** The last move can be taken back until the next player picks a piece */
  const [undoable, setUndoable] = useState(false);
  const [show, setShow] = useState<Show | null>(null);
  /** Cell and time of the last move, to tell the second click of a double click from a tap that skips the replay */
  const lastPlay = useRef<{ cell: number; at: number } | null>(null);

  // Board scale, to decide on the two-tap confirm
  const boxRef = useRef<HTMLDivElement>(null);
  const [pitch, setPitch] = useState(60);
  const view = useMemo(() => {
    const pts = board.cells.map((_, i) => xy(board, i));
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const x = Math.min(...xs) - PAD;
    const y = Math.min(...ys) - PAD;
    return { x, y, w: Math.max(...xs) - x + PAD, h: Math.max(...ys) - y + PAD, pts };
  }, [board]);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setPitch((el.clientWidth / view.w) * SQ3));
    ro.observe(el);
    return () => ro.disconnect();
  }, [view.w]);
  // A finger on a small cell arms the destination first; a second tap moves
  const tt = useTwoTap(pitch);
  /** Destination waiting for its confirming tap */
  const armed = tt.armed === null ? null : Number(tt.armed);
  // For the hint text: the same test as the two-tap rule (last pointer was a finger, cells are small)
  const [touch, setTouch] = useState(false);
  const twoTapHint = touch && pitch < TWO_TAP_BELOW;
  const onPointerDown = (e: React.PointerEvent) => {
    tt.pointer.onPointerDown(e);
    setTouch(e.pointerType === 'touch');
  };

  const occ = useMemo(() => occupancy(game), [game]);
  const moves = useMemo(() => (sel === null ? null : movesFrom(game, sel, occ)), [game, sel, occ]);
  const longest = moves ? longestJump(moves) : null;

  // Keyboard and remote: a cursor cell on the board, shown while the board has focus and keys are in use
  const [cur, setCur] = useState(0);
  const [focused, setFocused] = useState(false);
  /** Keys drive the board (on TV from the start); a pointer press hands it back to taps */
  const [kbd, setKbd] = useState(isTv);
  /** The x where a run of up/down presses started, so the cursor keeps to a column */
  const colX = useRef<number | null>(null);
  /** Each team's last cursor cell, where its next turn starts */
  const teamCur = useRef(new Map<number, number>());
  /** Focus given by the game itself (turn start), which must not count as a key press */
  const autoFocus = useRef(false);

  const turnTeam = teams[game.turn];
  const over = game.end !== null;
  const cursorOn = focused && kbd && show === null && !over && !paused;
  const curMove = cursorOn ? moves?.get(cur) : undefined;
  // The route drawn as arrows: the armed or cursor destination, else the longest jump
  const shownPath = armed !== null && moves?.get(armed) ? moves.get(armed)! : (curMove ?? longest);
  // Missing or unknown values fall back to the registry default
  const turnMs = optionValues(META, options).turnTime * 1000;
  const timed = turnMs > 0 && !over;
  const clock = useTurnClock({ active: !over, onTimeout: () => timeUp() });
  const huddle = useHuddle(clock, paused);
  const replaying = show !== null;

  // A turn starts once the move before has played out (and again after 무르기)
  useEffect(() => {
    if (game.end === null && !replaying) clock.start(turnMs);
    // Once per turn: `game` changes exactly when a move is made or taken back
  }, [game, replaying]);
  // A dialog over the board or 작전 타임 holds the clock; a new turn under a dialog is held too
  const hold = paused || huddle.team !== null;
  useEffect(() => {
    if (hold) clock.pause();
    else clock.resume();
    // `clock` is a new object every render; its functions are stable
  }, [hold, huddle.team, game, replaying]);
  const arrived = game.end === 'arrival';
  // The card's team at the end: the arrived team, or the leader when the round limit ran out
  const leader = game.end === 'rounds' ? ranking(game)[0].team : (game.winner ?? game.turn);
  // While a move plays out, the card still shows who made it; at the end, the team's last mover
  const actorTeam = over ? teams[leader] : show ? teams[show.rec.team] : turnTeam;
  const actor = over
    ? playerOf(actorTeam, Math.max(0, game.teamMoves[leader] - 1))
    : show
      ? playerOf(actorTeam, show.rec.teamMove)
      : playerOf(turnTeam, game.teamMoves[game.turn]);

  // Hop the piece along its path, then let the banner linger
  useEffect(() => {
    if (!show) return;
    if (!show.landed) {
      const t = setTimeout(
        () => {
          const step = show.step + 1;
          const landed = step >= show.rec.path.length - 1;
          if (show.rec.hops) sound.playPluck(Math.min(1, 0.25 + step * 0.12));
          else sound.playThud(0.25);
          if (landed) {
            // The end plays once here; the result screen is silent
            if (arrived) {
              sound.playVictoryFanfare();
              winConfetti(MEMBER_COLORS[teams[show.rec.team].color].solid);
            } else if (over) sound.playFinishLine(false);
            else if (show.big) sound.playReveal();
            else if (show.entered) sound.playFinishLine(false);
          }
          setShow({ ...show, step, landed });
        },
        show.step === 0 && !show.rec.hops ? 0 : HOP_MS,
      );
      return () => clearTimeout(t);
    }
    // The final move stays on the board (burst, 도착 label) until 결과 보기
    if (over) return;
    const t = setTimeout(
      () => setShow(null),
      show.big ? BANNER_MS : show.rec.timeout ? TIMEOUT_MS : show.entered ? LABEL_MS : 0,
    );
    return () => clearTimeout(t);
  }, [show, over, arrived, teams]);

  const { reset: resetTap } = tt;
  const deselect = useCallback(() => {
    setSel(null);
    resetTap();
  }, [resetTap]);

  const play = (from: number, to: number, timeout = false) => {
    const before = longestChain(game.log);
    const next = applyMove(game, from, to, { timeout });
    const rec = next.log[next.log.length - 1];
    const target = targetOf(game, rec.team);
    const entered = board.arm[from] !== target && board.arm[to] === target;
    const best = rec.hops >= 2 && rec.hops > before;
    huddle.close();
    clock.stop();
    setGame(next);
    setSel(null);
    tt.reset();
    // A move played on time-out stays: taking it back would hand the team a fresh clock
    setUndoable(next.end === null && !timeout);
    lastPlay.current = { cell: to, at: performance.now() };
    setShow({ rec, step: 0, landed: false, big: rec.hops >= BIG_CHAIN || best, best, entered });
  };

  // Time's up: the move that brings the team closest to its target arm
  function timeUp() {
    const pick = timeoutMove(game);
    if (!pick) return;
    sound.playWhistle();
    play(pick.from, pick.to, true);
  }

  /** `e` is absent for the board's own confirm key, which moves at once (no two-tap) */
  const tapCell = (cell: number, e?: React.MouseEvent) => {
    if (over) return;
    if (show) {
      // The second click of a double click on the cell just moved to must not cut the hops, sound and banner short
      const lp = lastPlay.current;
      if (lp && lp.cell === cell && performance.now() - lp.at < SAME_TAP_MS) return;
      // Any other tap during the replay skips it
      setShow(null);
    }
    if (occ[cell] === game.turn) {
      if (cell === sel) return deselect();
      setSel(cell);
      tt.reset();
      setUndoable(false);
      sound.playTick();
      return;
    }
    if (sel !== null && moves?.has(cell)) {
      const from = sel;
      if (!e) return play(from, cell);
      let moved = false;
      tt.press(
        String(cell),
        () => {
          moved = true;
          play(from, cell);
        },
        e,
      );
      // The first of two taps only arms the cell
      if (!moved) sound.playTick();
      return;
    }
    deselect();
  };

  // 작전 타임 starts the next team's turn: the last move can no longer be taken back
  useEffect(() => {
    if (huddle.team !== null) setUndoable(false);
    // 작전 타임 turns itself off once used and 끝내기 goes with its card: focus left on neither comes back to the board
    if (!over && !paused && focusFree()) focusBoard();
  }, [huddle.team]);

  const undo = () => {
    if (!undoable || !game.log.length) return;
    huddle.close();
    setGame(undoMove(game));
    setShow(null);
    setUndoable(false);
    deselect();
    sound.playWhoosh();
    // 무르기 hides itself; focus goes back to the board instead of falling to the page
    focusBoard();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && deselect();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [deselect]);

  function focusBoard() {
    const el = boxRef.current;
    if (!el || document.activeElement === el) return;
    autoFocus.current = true;
    el.focus({ preventScroll: true });
    autoFocus.current = false;
  }
  /**
   * The board may take focus when nothing else holds it: the page, the board, or a control just turned off (the
   * browser drops focus from a disabled button only later). A control the players moved to keeps it.
   */
  const focusFree = () => {
    const a = document.activeElement;
    return !a || a === document.body || (a as HTMLButtonElement).disabled === true || !!boxRef.current?.contains(a);
  };

  const moveCursor = (c: number) => {
    setCur(c);
    teamCur.current.set(game.turn, c);
  };

  const used = new Set(game.seats);
  const target = targetOf(game, game.turn);
  const round = roundOf(game);

  // Where each piece is drawn: the moving one follows its path during the replay
  const drawAt = (team: number, piece: number): number => {
    if (show && !show.landed && show.rec.team === team && show.rec.piece === piece) return show.rec.path[show.step];
    return game.pos[team][piece];
  };
  const movable = useMemo(() => {
    const s = new Set<number>();
    if (over) return s;
    for (const c of game.pos[game.turn]) if (canMove(game, c, occ)) s.add(c);
    return s;
  }, [game, occ, over]);

  // A turn starts with the cursor on the team's piece nearest its last spot, and the board takes focus
  // (before paint, so the cursor never shows a frame on the last mover's cell)
  useLayoutEffect(() => {
    if (over || replaying) return;
    const c = startCell(view.pts, movable.size ? [...movable] : game.pos[game.turn], teamCur.current.get(game.turn));
    if (c !== null) setCur(c);
    colX.current = null;
    if (!paused && focusFree()) focusBoard();
    // Once per turn, like the clock
  }, [game, replaying]);
  // A dialog over the board (나가기 확인) may leave focus on the page when it closes
  useEffect(() => {
    if (!paused && !over && focusFree()) focusBoard();
  }, [paused]);
  // The cursor stays on screen when the board is taller than the window (TV 960×540 stacks it under the turn card):
  // the page scrolls just enough to show the cursor cell with a cell's margin around it, below the sticky app header
  useEffect(() => {
    if (!cursorOn) return;
    const { q, r } = board.cells[cur];
    const cell = boxRef.current?.querySelector(`polygon[data-cell="${q},${r}"]`)?.getBoundingClientRect();
    if (!cell) return;
    const head = Math.max(0, document.querySelector('header')?.getBoundingClientRect().bottom ?? 0);
    const top = cell.top - cell.height - head;
    const bottom = cell.bottom + cell.height;
    if (top < 0) window.scrollBy({ top, behavior: 'instant' });
    else if (bottom > window.innerHeight) window.scrollBy({ top: bottom - window.innerHeight, behavior: 'instant' });
  }, [cur, cursorOn]);
  // At the end (once the last move has landed) 결과 보기 takes focus
  const resultRef = useRef<HTMLDivElement>(null);
  const landed = !show || show.landed;
  useEffect(() => {
    if (!over || !landed || paused || !focusFree()) return;
    const btn = resultRef.current?.querySelector('button');
    // No jump of the page under a finger or mouse (the board and the win card stay put); keys need it on screen
    btn?.focus({ preventScroll: true });
    if (kbd) btn?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }, [over, landed]);

  const onBoardKey = (e: React.KeyboardEvent) => {
    if (paused || over) return;
    const dir = KEY_DIR[e.key];
    const ok = e.key === 'Enter' || e.key === ' ';
    // With a modifier the key belongs to the browser (Alt+Left goes back)
    if ((!dir && !ok) || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (show) {
      // Like a tap, a key skips the move being played out; the next team's cursor appears. A second confirm right
      // after the move is part of the press that made it and must not cut its hops, sound and banner short
      e.preventDefault();
      const lp = lastPlay.current;
      if (ok && lp && performance.now() - lp.at < SAME_KEY_MS) return;
      if (!e.repeat) setShow(null);
      return;
    }
    if (!kbd) {
      // The first key only brings the cursor back
      e.preventDefault();
      setKbd(true);
      return;
    }
    if (dir) {
      const vertical = dir === 'up' || dir === 'down';
      const next = stepCursor(view.pts, cur, dir, vertical ? (colX.current ?? view.pts[cur][0]) : undefined);
      // Off the board's edge: let spatial navigation take focus to the controls beside it
      if (next < 0) return;
      e.preventDefault();
      if (vertical) colX.current ??= view.pts[cur][0];
      else colX.current = null;
      moveCursor(next);
      return;
    }
    e.preventDefault();
    // Holding the key must not pick a piece and move it in one go
    if (e.repeat) return;
    teamCur.current.set(game.turn, cur);
    tapCell(cur);
  };

  const pct = (c: number) => {
    const [x, y] = view.pts[c];
    return { left: `${((x - view.x) / view.w) * 100}%`, top: `${((y - view.y) / view.h) * 100}%` };
  };

  const nextTeams = (() => {
    const out: { team: Team; player?: Participant }[] = [];
    const from = show ? show.rec.team : game.turn;
    // Two teams alternate, so the second next is the mover's own next member
    for (let i = 1; i <= 2; i++) {
      const t = (from + i) % teams.length;
      const extra = t === from && !show ? 1 : 0;
      out.push({ team: teams[t], player: playerOf(teams[t], game.teamMoves[t] + extra) });
    }
    return out;
  })();

  const seatName = (team: number) => MEMBER_COLORS[teams[team].color].name;
  const ownerOf = (seat: (typeof game.seats)[number]) => game.seats.indexOf(seat);

  let sub: React.ReactNode;
  if (game.end === 'rounds') {
    sub = `${ROUND_LIMIT}바퀴 한도로 끝 · 남은 거리 ${remaining(game, leader)}칸`;
  } else if (show) {
    const parts = [show.rec.hops ? `${show.rec.hops}연속 점프` : '한 칸 이동'];
    if (show.rec.timeout) parts.unshift('시간 초과');
    if (show.entered) parts.push('목표 진영 입성');
    if (arrived) parts.push('도착');
    sub = parts.join(' · ');
  } else if (timed && turnTeam.members.length > 1 && huddle.team === null) sub = <NoTalkNote />;
  else if (sel !== null) sub = `말 1개 고름 · 갈 수 있는 칸 ${moves?.size ?? 0}곳`;
  else {
    const owner = ownerOf(target);
    // The team's own arm is its color, already in the team name; the ring beside leaves room for one fact
    sub = `맞은편 ${owner >= 0 ? `${seatName(owner)} 진영` : '빈 진영'}으로`;
  }

  let hint: { icon: React.ReactNode; text: string; cancel: boolean };
  const ic = 'w-5 h-5 text-slate-500 shrink-0';
  if (show?.rec.timeout)
    hint = {
      icon: <TimerOff className={ic} />,
      text: '시간 초과 · 남은 거리를 가장 줄이는 수로 자동 이동',
      cancel: false,
    };
  else if (show)
    hint = {
      icon: <Hourglass className={ic} />,
      text: `${nameOf(turnTeam, game.teamMoves[game.turn])} 차례로 넘어가는 중`,
      cancel: false,
    };
  else if (sel !== null && !moves?.size)
    hint = {
      icon: <Hand className={ic} />,
      text: `이 말은 갈 칸이 없음 · 다른 말${kbd ? '에서 확인' : '을 누름'}`,
      cancel: true,
    };
  else if (armed !== null) hint = { icon: <MoveIcon className={ic} />, text: '한 번 더 누르면 이동', cancel: true };
  else if (sel !== null)
    hint = {
      icon: <MoveIcon className={ic} />,
      text: kbd
        ? '갈 칸에서 확인 · 고른 말에서 확인은 취소'
        : `갈 칸을 ${twoTapHint ? '두 번 ' : ''}누르면 이동 · 숫자는 연속 점프 횟수`,
      cancel: true,
    };
  else
    hint = {
      icon: <Hand className={ic} />,
      text: kbd ? '방향키로 말에 가서 확인' : '움직일 말을 누름',
      cancel: false,
    };

  const moodOf = (team: number): Mood => {
    if (game.end === 'rounds') return team === leader ? 'happy' : 'normal';
    if (show?.landed && (show.big || show.entered || arrived)) return team === show.rec.team ? 'happy' : 'shock';
    return 'normal';
  };

  const pieceGrad = (t: number) => `dm-piece-${t}`;
  /** The move before this turn, marked until the next move (the replay draws its own while it plays) */
  const last = !show && !over ? game.log.at(-1) : undefined;
  const active = MEMBER_COLORS[turnTeam.color];
  const sc = show ? MEMBER_COLORS[teams[show.rec.team].color] : active;

  const svg = (
    <svg
      viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
      className="absolute inset-0 w-full h-full"
      role="img"
      aria-label="다이아몬드 게임 판"
      data-turn={game.turn}
      data-end={game.end ?? undefined}
      onPointerDown={onPointerDown}
    >
      <defs>
        {teams.map((t) => (
          <radialGradient key={t.index} id={pieceGrad(t.index)} cx="38%" cy="32%" r="70%">
            <stop offset="0" stopColor="#fff" stopOpacity=".95" />
            <stop offset=".28" stopColor={MEMBER_COLORS[t.color].solid} />
            <stop offset="1" stopColor={MEMBER_COLORS[t.color].ink} />
          </radialGradient>
        ))}
        <filter id="dm-glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation=".28" />
        </filter>
        <marker
          id="dm-arrow"
          viewBox="0 0 10 10"
          refX="7"
          refY="5"
          markerWidth="3"
          markerHeight="3"
          orient="auto-start-reverse"
        >
          <path d="M0 0 L10 5 L0 10 z" fill={active.ink} />
        </marker>
      </defs>

      {/* Tiles: arms in their team's color, the current team's target a little stronger */}
      {board.cells.map((_, c) => {
        const [x, y] = view.pts[c];
        const arm = board.arm[c];
        const owner = arm && used.has(arm) ? ownerOf(arm) : -1;
        const fill = owner >= 0 ? MEMBER_COLORS[teams[owner].color].solid : '#eef2f6';
        const op = owner >= 0 ? (arm === target && !over ? 0.3 : 0.16) : 1;
        return <polygon key={c} points={hexPoints(x, y, 0.97)} fill={fill} fillOpacity={op} />;
      })}
      {/* Empty target arm (3 teams): outline it so the goal is visible */}
      {!used.has(target) &&
        !over &&
        board.armCells[target].map((c) => {
          const [x, y] = view.pts[c];
          return (
            <polygon
              key={`t${c}`}
              points={hexPoints(x, y, 0.97)}
              fill={active.solid}
              fillOpacity={0.12}
              stroke={active.solid}
              strokeOpacity={0.35}
              strokeWidth={0.05}
            />
          );
        })}
      {board.cells.map((_, c) => {
        const [x, y] = view.pts[c];
        return (
          <g key={`h${c}`}>
            <circle cx={x} cy={y} r={0.34} fill="#cbd5e1" />
            <circle cx={x} cy={y + 0.05} r={0.28} fill="#94a3b8" fillOpacity={0.35} />
          </g>
        );
      })}

      {/* The last move until the next one: its start dashed, its jumps faintly (the end gets SvgLastMoveMark) */}
      {last && (
        <g pointerEvents="none" aria-label="직전 수 출발 칸">
          {last.path.slice(1).map((c, i) => (
            <path
              key={`lp${i}`}
              d={arc(view.pts[last.path[i]], view.pts[c], 0.75)}
              fill="none"
              stroke={MEMBER_COLORS[teams[last.team].color].ink}
              strokeOpacity={0.3}
              strokeWidth={0.16}
              strokeLinecap="round"
            />
          ))}
          <circle
            cx={view.pts[last.path[0]][0]}
            cy={view.pts[last.path[0]][1]}
            r={0.5}
            fill="none"
            stroke={MEMBER_COLORS[teams[last.team].color].ink}
            strokeWidth={0.1}
            strokeDasharray=".2 .15"
          />
        </g>
      )}

      {/* Selected piece: every jump route faintly, the longest (or the armed one) as arrows */}
      {moves && (
        <g>
          {(() => {
            const drawn = new Set<string>();
            const out: React.ReactNode[] = [];
            for (const m of moves.values()) {
              for (let i = 0; i + 1 < m.path.length; i++) {
                const k = `${m.path[i]}>${m.path[i + 1]}`;
                if (drawn.has(k)) continue;
                drawn.add(k);
                out.push(
                  <path
                    key={k}
                    d={arc(view.pts[m.path[i]], view.pts[m.path[i + 1]])}
                    fill="none"
                    stroke={active.solid}
                    strokeOpacity={0.45}
                    strokeWidth={0.13}
                    strokeDasharray=".28 .2"
                    strokeLinecap="round"
                  />,
                );
              }
            }
            return out;
          })()}
          {shownPath &&
            shownPath.path
              .slice(1)
              .map((c, i) => (
                <path
                  key={`p${i}`}
                  d={arc(view.pts[shownPath.path[i]], view.pts[c])}
                  fill="none"
                  stroke={active.ink}
                  strokeWidth={0.2}
                  strokeLinecap="round"
                  markerEnd="url(#dm-arrow)"
                />
              ))}
          {[...moves.values()].map((m) => {
            const [x, y] = view.pts[m.to];
            const isArmed = armed === m.to;
            if (!m.hops)
              return (
                <g key={`m${m.to}`}>
                  {isArmed && <circle cx={x} cy={y} r={0.8} fill="none" stroke={active.ink} strokeWidth={0.12} />}
                  <circle cx={x} cy={y} r={0.52} fill="#fff" stroke={active.solid} strokeWidth={0.13} />
                  <circle cx={x} cy={y} r={0.16} fill={active.solid} />
                </g>
              );
            const big = m === shownPath;
            return (
              <g key={`m${m.to}`}>
                {isArmed && <circle cx={x} cy={y} r={0.86} fill="none" stroke={active.ink} strokeWidth={0.12} />}
                <circle
                  cx={x}
                  cy={y}
                  r={big ? 0.66 : 0.56}
                  fill={active.solid}
                  fillOpacity={big ? 0.95 : 0.55}
                  stroke={active.ink}
                  strokeWidth={0.1}
                />
                <text x={x} y={y + 0.24} textAnchor="middle" fontSize={0.66} fontWeight={900} fill="#fff">
                  {m.hops}
                </text>
              </g>
            );
          })}
          {shownPath &&
            shownPath.path.slice(1, -1).map((c, i) => {
              const [x, y] = view.pts[c];
              return (
                <g key={`n${c}`}>
                  <circle cx={x} cy={y} r={0.3} fill="#fff" stroke={active.ink} strokeWidth={0.08} />
                  <text x={x} y={y + 0.11} textAnchor="middle" fontSize={0.32} fontWeight={800} fill={active.ink}>
                    {i + 1}
                  </text>
                </g>
              );
            })}
        </g>
      )}

      {/* Replay of a jump chain: glowing trail and numbered landings */}
      {show && show.rec.hops > 0 && (
        <g>
          {show.rec.path.slice(1, show.step + 1).map((c, i) => (
            <path
              key={`g${i}`}
              d={arc(view.pts[show.rec.path[i]], view.pts[c], 0.75)}
              fill="none"
              stroke={sc.solid}
              strokeOpacity={0.35}
              strokeWidth={0.7}
              strokeLinecap="round"
              filter="url(#dm-glow)"
            />
          ))}
          {show.rec.path.slice(1, show.step + 1).map((c, i) => (
            <path
              key={`l${i}`}
              d={arc(view.pts[show.rec.path[i]], view.pts[c], 0.75)}
              fill="none"
              stroke={sc.ink}
              strokeWidth={0.18}
              strokeLinecap="round"
            />
          ))}
          <circle
            cx={view.pts[show.rec.path[0]][0]}
            cy={view.pts[show.rec.path[0]][1]}
            r={0.5}
            fill="none"
            stroke={sc.ink}
            strokeWidth={0.1}
            strokeDasharray=".2 .15"
          />
        </g>
      )}

      {/* Pieces, keyed so a move slides */}
      {game.pos.map((cells, t) =>
        cells.map((_, i) => {
          const c = drawAt(t, i);
          const [x, y] = view.pts[c];
          const isSel = sel === c && t === game.turn;
          const mine = t === game.turn && !show && !over;
          const dim = (sel !== null || (show && show.rec.hops > 0)) && t !== (show ? show.rec.team : game.turn);
          const r = isSel ? 0.74 : 0.62;
          const dy = isSel ? -0.12 : 0;
          return (
            <g
              key={`${t}-${i}`}
              style={{ transform: `translate(${x}px, ${y}px)`, transition: `transform ${HOP_MS - 30}ms ease-out` }}
            >
              {mine && sel === null && movable.has(c) && (
                <circle r={0.86} fill="none" stroke={MEMBER_COLORS[teams[t].color].solid} strokeWidth={0.14} />
              )}
              {isSel && (
                <>
                  <circle cy={0.1} r={0.9} fill="#0f172a" fillOpacity={0.18} />
                  <circle
                    cy={-0.12}
                    r={0.92}
                    fill="#fff"
                    stroke={MEMBER_COLORS[teams[t].color].ink}
                    strokeWidth={0.14}
                  />
                </>
              )}
              <circle cy={dy + 0.06} r={r} fill="#0f172a" fillOpacity={0.18} />
              <circle
                cy={dy}
                r={r}
                fill={`url(#${pieceGrad(t)})`}
                stroke="#fff"
                strokeWidth={0.07}
                opacity={dim ? 0.78 : 1}
              />
            </g>
          );
        }),
      )}

      {last && <SvgLastMoveMark x={view.pts[last.path.at(-1)!][0]} y={view.pts[last.path.at(-1)!][1]} d={1.24} />}

      {/* Landing: burst and chain count on the piece */}
      {show?.landed &&
        (show.rec.hops >= 2 || show.entered || arrived) &&
        (() => {
          const end = show.rec.path[show.rec.path.length - 1];
          const [x, y] = view.pts[end];
          return (
            <g pointerEvents="none">
              {Array.from({ length: 12 }, (_, i) => {
                const a = (Math.PI * 2 * i) / 12;
                const o = i % 2 ? 1.5 : 1.85;
                return (
                  <line
                    key={i}
                    x1={x + Math.cos(a) * 1.05}
                    y1={y + Math.sin(a) * 1.05}
                    x2={x + Math.cos(a) * o}
                    y2={y + Math.sin(a) * o}
                    stroke="#f59e0b"
                    strokeWidth={0.14}
                    strokeLinecap="round"
                  />
                );
              })}
              <circle cx={x} cy={y} r={1} fill="#fff" stroke="#f59e0b" strokeWidth={0.12} />
              <circle
                cx={x}
                cy={y}
                r={0.8}
                fill={`url(#${pieceGrad(show.rec.team)})`}
                stroke="#fff"
                strokeWidth={0.08}
              />
              {show.rec.path.slice(1, -1).map((c, i) => {
                const [px, py] = view.pts[c];
                return (
                  <g key={c}>
                    <circle cx={px} cy={py} r={0.36} fill={sc.ink} stroke="#fff" strokeWidth={0.08} />
                    <text x={px} y={py + 0.13} textAnchor="middle" fontSize={0.4} fontWeight={900} fill="#fff">
                      {i + 1}
                    </text>
                  </g>
                );
              })}
              {show.rec.hops > 0 && (
                <>
                  <circle cx={x + 0.62} cy={y - 0.62} r={0.36} fill={sc.ink} stroke="#fff" strokeWidth={0.08} />
                  <text x={x + 0.62} y={y - 0.49} textAnchor="middle" fontSize={0.4} fontWeight={900} fill="#fff">
                    {show.rec.hops}
                  </text>
                </>
              )}
            </g>
          );
        })()}

      {/* Keyboard cursor: a neutral double hex ring, apart from the round selection and destination marks */}
      {cursorOn && (
        <g pointerEvents="none">
          <polygon
            points={hexPoints(view.pts[cur][0], view.pts[cur][1], 1.04)}
            fill="none"
            stroke="#fff"
            strokeWidth={0.4}
            strokeLinejoin="round"
          />
          <polygon
            points={hexPoints(view.pts[cur][0], view.pts[cur][1], 1.04)}
            fill="none"
            stroke="#0f172a"
            strokeWidth={0.2}
            strokeLinejoin="round"
          />
        </g>
      )}

      {/* Hit areas: a whole hex per cell (clicks are handled on the board box). No pointer cursor on TV: its spatial
          navigation treats `cursor: pointer` as a focus stop and would walk into the hexes past the board's edge */}
      {board.cells.map((cell, c) => {
        const [x, y] = view.pts[c];
        const dest = moves?.get(c);
        const actionable = !over && (occ[c] === game.turn || dest !== undefined || sel !== null);
        return (
          <polygon
            key={`x${c}`}
            points={hexPoints(x, y, 1)}
            fill="transparent"
            data-cell={`${cell.q},${cell.r}`}
            data-team={occ[c] >= 0 ? occ[c] : undefined}
            data-hops={dest ? dest.hops : undefined}
            className={actionable && !isTv ? 'cursor-pointer' : undefined}
          />
        );
      })}
    </svg>
  );

  // Chip over the longest route's end while choosing
  const chip = shownPath && shownPath.hops >= 2 && !show && (
    <div className="absolute pointer-events-none" style={{ ...pct(shownPath.to), transform: 'translate(-50%, -190%)' }}>
      <span
        className="flex items-center gap-1 px-2 py-0.5 rounded-full text-white text-xs md:text-sm font-black whitespace-nowrap shadow"
        style={{ background: active.ink }}
      >
        <Zap className="w-3.5 h-3.5" aria-hidden />
        {shownPath.hops}연속 점프
      </span>
    </div>
  );

  const showActor = show ? playerOf(teams[show.rec.team], show.rec.teamMove) : undefined;
  const banner = show?.landed && show.big && (
    <div
      className="absolute left-1/2 top-1/2 pointer-events-none"
      style={{ transform: 'translate(-50%, -50%) rotate(-5deg)' }}
    >
      <div className="animate-pop-in flex flex-col items-center whitespace-nowrap">
        <div className="flex items-end gap-1">
          {showActor && (
            <CharacterSprite
              character={showActor.character}
              color={showActor.color}
              accessory={showActor.accessory}
              mood="happy"
              className="w-16 h-16 md:w-24 md:h-24"
            />
          )}
          <div
            className="text-white font-black italic leading-none text-[56px] md:text-[96px]"
            style={{
              WebkitTextStroke: `3px ${sc.ink}`,
              paintOrder: 'stroke fill',
              textShadow: `0 4px 0 ${sc.ink}, 0 10px 24px rgba(0,0,0,.35)`,
            }}
          >
            {show.rec.hops}연속
          </div>
        </div>
        <div
          className="-mt-1 md:-mt-2 text-white font-black italic leading-none text-[40px] md:text-[64px]"
          style={{
            WebkitTextStroke: `3px ${sc.ink}`,
            paintOrder: 'stroke fill',
            textShadow: `0 4px 0 ${sc.ink}, 0 10px 24px rgba(0,0,0,.35)`,
          }}
        >
          점프!
        </div>
        {show.best && (
          <div className="mt-2 flex items-center gap-1 px-3 py-1 rounded-full bg-slate-900 text-white text-xs md:text-sm font-bold">
            <Trophy className="w-4 h-4 text-amber-300" aria-hidden />
            이번 판 최장 기록
          </div>
        )}
      </div>
    </div>
  );

  const armedChip = armed !== null && (
    <div className="absolute pointer-events-none" style={{ ...pct(armed), transform: 'translate(-50%, 70%)' }}>
      <span
        className="px-2 py-0.5 rounded-full text-white text-xs font-bold whitespace-nowrap shadow"
        style={{ background: active.ink }}
      >
        한 번 더 누르면 이동
      </span>
    </div>
  );

  const timeoutLabel = show?.rec.timeout && (
    <div
      className="absolute pointer-events-none"
      style={{ ...pct(show.rec.path[show.rec.path.length - 1]), transform: 'translate(-50%, -190%)' }}
    >
      <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-900 text-white text-xs md:text-sm font-black shadow whitespace-nowrap">
        <TimerOff className="w-3.5 h-3.5" aria-hidden />
        시간 초과
      </span>
    </div>
  );

  const enteredLabel = show?.landed && (show.entered || arrived) && (
    <div
      className="absolute pointer-events-none"
      style={{ ...pct(show.rec.path[show.rec.path.length - 1]), transform: 'translate(-50%, 85%)' }}
    >
      <span className="px-2 py-0.5 rounded-md bg-amber-400 text-amber-950 text-xs md:text-sm font-black shadow whitespace-nowrap">
        {arrived ? '도착' : '입성'}
      </span>
    </div>
  );

  return (
    <BoardFrame
      game={META}
      status={
        <>
          <span className="whitespace-nowrap">
            <b className="text-slate-900">{round}</b>바퀴째
          </span>
          <span className="hidden sm:inline">
            이동 <b className="text-slate-900">{game.log.length}</b>번
          </span>
        </>
      }
      actions={<UndoButton onUndo={undo} can={undoable && !over} title="방금 한 이동 취소" />}
      onCancel={onCancel}
      finished={over}
      board={
        <div className="board-surface w-full bg-white border border-slate-200 rounded-2xl p-1 lg:p-2">
          <div
            ref={boxRef}
            className="relative w-full"
            // The cursor shows where focus is; the page's focus ring around the whole board would only add noise
            style={{ aspectRatio: `${view.w} / ${view.h}`, outline: 'none', boxShadow: 'none' }}
            tabIndex={0}
            aria-label="다이아몬드 게임 판 · 방향키로 칸 이동, 확인으로 말 고르기와 이동"
            data-cursor={cursorOn ? `${board.cells[cur].q},${board.cells[cur].r}` : undefined}
            data-sel={sel !== null ? `${board.cells[sel].q},${board.cells[sel].r}` : undefined}
            onKeyDown={onBoardKey}
            onFocus={(e) => {
              setFocused(true);
              // Reached by keys (Tab, spatial navigation): show the cursor right away
              if (!autoFocus.current && e.currentTarget.matches(':focus-visible')) setKbd(true);
            }}
            onBlur={() => setFocused(false)}
            onPointerDown={() => setKbd(false)}
            // One click handler for every cell: a handler on each hex would make each one a stop for the TV's
            // spatial navigation
            onClick={(e) => {
              const hit = (e.target as Element).closest?.('polygon[data-cell]');
              const c = hit ? board.id.get(hit.getAttribute('data-cell')!) : undefined;
              if (c === undefined) return;
              // Keys pick up from the last tapped cell
              if (!over && !show) moveCursor(c);
              colX.current = null;
              tapCell(c, e);
            }}
          >
            {svg}
            {chip}
            {armedChip}
            {enteredLabel}
            {timeoutLabel}
            {banner}
          </div>
        </div>
      }
      boardAspect={view.w / view.h}
      // The white box's padding and border
      boardExtra="calc(var(--spacing) * 4 + 2px)"
      turnTeam={over ? null : show ? teams[show.rec.team] : turnTeam}
      splash={
        show || over
          ? null
          : {
              key: game.log.length,
              team: turnTeam,
              player: playerOf(turnTeam, game.teamMoves[game.turn]),
              sub: `${seatName(game.turn)} 진영 · ${round}바퀴째`,
            }
      }
      turn={
        // The mover beams right after a long chain, an arrival or the finish
        over ? (
          <WinCard
            team={actorTeam}
            player={actor}
            verb={arrived ? '승리' : '1위'}
            byLabel={arrived ? '결정타' : '마지막 수'}
            sub={sub}
          />
        ) : (
          <div className="flex flex-col gap-3">
            <TurnCard
              team={actorTeam}
              player={actor}
              mood={
                show
                  ? moodOf(show.rec.team)
                  : timed && clock.running && !clock.paused && clock.left <= LAST_SECONDS * 1000
                    ? 'sweat'
                    : 'normal'
              }
              sub={sub}
              next={nextTeams}
              action={timed ? <HuddleButton team={actorTeam} huddle={huddle} enabled={!show} /> : undefined}
              aside={
                timed ? (
                  <TurnTimerRing
                    // While a move plays out: empty for a time-out, full otherwise (the next turn has not started)
                    left={clock.running ? clock.left : show?.rec.timeout ? 0 : turnMs}
                    total={turnMs}
                    paused={clock.paused}
                  />
                ) : undefined
              }
            />
            {huddle.team !== null && <HuddleCard team={teams[huddle.team]} huddle={huddle} />}
          </div>
        )
      }
      panel={
        <>
          {over ? (
            // Same height as the hint row, so the team list does not move
            <div ref={resultRef} className="h-16 flex items-center">
              <ResultButton onClick={() => onFinish(buildResult(game, teams, startedAt))} />
            </div>
          ) : (
            <div className="h-16 flex items-center justify-between gap-2 px-4 bg-white border border-slate-200 rounded-2xl">
              <div className="flex items-center gap-2.5 text-base font-semibold text-slate-700 min-w-0">
                {hint.icon}
                <span className="leading-snug break-keep">
                  {/* A long hint never starts a line with its separator: the dot stays with the word before it */}
                  {hint.text.split(' · ').map((part, i, all) => {
                    if (i === all.length - 1) return <React.Fragment key={i}>{part}</React.Fragment>;
                    const k = part.lastIndexOf(' ') + 1;
                    return (
                      <React.Fragment key={i}>
                        {part.slice(0, k)}
                        <span className="whitespace-nowrap">{part.slice(k)} ·</span>{' '}
                      </React.Fragment>
                    );
                  })}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  deselect();
                  // The button hides once nothing is picked; focus goes back to the board
                  focusBoard();
                }}
                title="말 선택 취소 (Esc)"
                className={`shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 active:translate-y-px text-xs font-bold text-slate-700 cursor-pointer ${
                  hint.cancel ? '' : 'invisible'
                }`}
              >
                <X className="w-3.5 h-3.5" aria-hidden />
                선택 취소
              </button>
            </div>
          )}
          <TeamList
            teams={teams}
            current={over ? -1 : show ? show.rec.team : game.turn}
            winner={over ? leader : null}
            progress={(t) => {
              const left = remaining(game, t.index);
              return {
                label: '도착',
                value: piecesHome(game, t.index),
                total: game.pieces,
                note: hasAnyMove(game, t.index, occ) || left === 0 ? `남은 ${left}칸` : '막힘',
              };
            }}
          />
        </>
      }
    />
  );
};
