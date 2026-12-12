/**
 * 윷놀이 정식판: teams of 2-4 pieces (`perTeam`, 4 by default) on the traditional 29-station board (station
 * layout and paths come from the race game in `src/games/yut/engine.ts`). A turn throws until no extra throw is
 * owed (윷·모 and captures earn one), then spends every result on a piece in any order. Pieces of one team on one
 * station stack (업기) and move together; stopping on an opponent's station sends all its pieces home. The first
 * team with all its pieces home wins and the game ends there; the others rank by pieces home, then by steps
 * still to go. With 낙 on, a throw can fall off the mat and count for nothing.
 *
 * Throws come in through `applyThrow` (sticks thrown by hand, typed in) or `throwYut` (sticks rolled with `rng`,
 * then the same `applyThrow`).
 *
 * Pure TS: state in, new state and events out. Randomness only through an `Rng` argument.
 */
import type { Rng } from '../../utils/random';
import {
  CENTER,
  FINISHED,
  HOME,
  RESULT_LABEL as STICK_LABEL,
  RESULT_STEPS,
  distanceToFinish,
  forwardPath,
  throwSticks,
  type YutResult,
} from '../../games/yut/engine';

export { CENTER, FINISHED, HOME, RESULT_STEPS };
export type { YutResult };

/** A throw as it landed: a result, or 낙 (off the mat, the throw counts for nothing) */
export type ThrowResult = YutResult | 'nak';

export const RESULT_LABEL: Record<ThrowResult, string> = { ...STICK_LABEL, nak: '낙' };

/** Results a hand throw can report, in the order a picker lists them */
const HAND_RESULTS: YutResult[] = ['do', 'gae', 'geol', 'yut', 'mo', 'backdo'];

// 낙 = 윷가락이 멍석 밖으로 떨어진 던짐, 무효(민속 규칙). 5% 는 윷 앱 관행값(모두의 윷놀이 확률표).
export const NAK_RATE = 0.05;

export const DEFAULT_PIECES = 4;

export interface GameOptions {
  /** Pieces per team (registry `pieces`) */
  pieces?: number;
  /** 낙 on (registry `nak`) */
  nak?: boolean;
}

/** Steps from home to the finish (a waiting piece) */
export const START_DISTANCE = distanceToFinish(HOME);
/** A stack this close to the finish (one 모 or less) is 도착 직전 */
export const NEAR_FINISH = 5;
/** Stations whose stop sends the next move down a diagonal */
export const SHORTCUTS = new Set([5, 10, CENTER]);
/** A capture is 역전 only when the caught stack had walked at least this far */
const REVERSAL_STEPS = 10;

/** One step back from a station when the piece has no trail to follow */
const PREV: number[] = (() => {
  const p: number[] = [];
  for (let i = 0; i < 20; i++) p[i] = i === 0 ? 19 : i - 1;
  p[20] = 5;
  p[21] = 20;
  p[22] = 21;
  p[23] = 22;
  p[24] = 23;
  p[25] = 10;
  p[26] = 25;
  p[27] = 22;
  p[28] = 27;
  return p;
})();

export interface Piece {
  team: number;
  /** Station, HOME (waiting) or FINISHED */
  pos: number;
  /** Stations walked since leaving home, for 백도 */
  trail: number[];
}

export type Phase = 'throw' | 'move' | 'done';

export type LogKind =
  | 'bonus'
  | 'new'
  | 'move'
  | 'stack'
  | 'shortcut'
  | 'arrive'
  | 'capture'
  | 'back'
  | 'discard'
  | 'nak';

/** One line of the game record. `turn` is the team's turn number, so `playerOf(team, turn)` names the thrower. */
export interface LogEntry {
  team: number;
  turn: number;
  /** 'nak' only on a 'nak' line */
  result: ThrowResult;
  kind: LogKind;
  /** Pieces involved: the stack after 업기, pieces home, pieces caught */
  count: number;
  /** Team whose pieces were caught */
  victim?: number;
  /** The capture put the catcher ahead of the caught team */
  reversal?: boolean;
  /** The caught stack was 도착 직전 */
  nearFinish?: boolean;
  /** Where it ended: the shortcut station, the capture station */
  station?: number;
  /** Pieces home after an arrival */
  home?: number;
}

export interface YutnoriState {
  teamCount: number;
  /** Pieces per team */
  perTeam: number;
  /** 낙 can happen on a rolled throw and may be reported for a hand throw */
  nak: boolean;
  /** `perTeam` per team: team t owns indices t*perTeam .. (t+1)*perTeam-1 */
  pieces: Piece[];
  current: number;
  /** Turns each team has finished; `turns[current]` is the running turn's number */
  turns: number[];
  phase: Phase;
  /** Thrown results not used yet, in throw order */
  pending: YutResult[];
  /** Throws still owed this turn */
  throwsLeft: number;
  /** Faces of the last throw (true = flat) */
  sticks: boolean[] | null;
  throwCount: number;
  winner: number | null;
  /** Oldest first */
  log: LogEntry[];
}

export interface Move {
  /** Index into `pending` */
  use: number;
  result: YutResult;
  /** Station or HOME */
  from: number;
  /** Pieces moving together */
  pieces: number[];
  /** Stations walked; the last is the destination (FINISHED = 도착) */
  path: number[];
  to: number;
  /** Opponent pieces sent home */
  captures: number[];
  /** Own pieces already on `to` (업기) */
  joins: number[];
  /** Stops on 모·뒷모·방, so the next move takes the diagonal */
  shortcut: boolean;
}

export type YutnoriEvent =
  | { type: 'throw'; team: number; result: YutResult; sticks: boolean[]; bonus: boolean }
  /** The throw fell off the mat: nothing added, no extra throw, results already thrown stay */
  | { type: 'nak'; team: number; sticks: boolean[] }
  | { type: 'move'; team: number; move: Move }
  | {
      type: 'capture';
      team: number;
      result: YutResult;
      victim: number;
      station: number;
      count: number;
      reversal: boolean;
      nearFinish: boolean;
    }
  | { type: 'stack'; team: number; station: number; count: number }
  | { type: 'arrive'; team: number; count: number; home: number }
  | { type: 'discard'; team: number; results: YutResult[] }
  | { type: 'again'; team: number }
  | { type: 'turn'; team: number }
  | { type: 'finish'; winner: number };

export interface Step {
  state: YutnoriState;
  events: YutnoriEvent[];
}

/** `first` is the team that throws first */
export function createGame(teamCount: number, first = 0, opts: GameOptions = {}): YutnoriState {
  const perTeam = Math.max(1, Math.floor(opts.pieces ?? DEFAULT_PIECES));
  return {
    teamCount,
    perTeam,
    nak: opts.nak ?? false,
    pieces: Array.from({ length: teamCount * perTeam }, (_, i) => ({
      team: Math.floor(i / perTeam),
      pos: HOME,
      trail: [],
    })),
    current: first,
    turns: Array(teamCount).fill(0),
    phase: 'throw',
    pending: [],
    throwsLeft: 1,
    sticks: null,
    throwCount: 0,
    winner: null,
    log: [],
  };
}

const onBoard = (pos: number) => pos >= 0;

function clone(s: YutnoriState): YutnoriState {
  return {
    ...s,
    pieces: s.pieces.map((p) => ({ ...p, trail: [...p.trail] })),
    turns: [...s.turns],
    pending: [...s.pending],
    log: [...s.log],
  };
}

export function teamPieces(s: YutnoriState, team: number): Piece[] {
  return s.pieces.slice(team * s.perTeam, (team + 1) * s.perTeam);
}

export function homeCount(s: YutnoriState, team: number): number {
  return teamPieces(s, team).filter((p) => p.pos === FINISHED).length;
}

/** Steps the team's pieces still have to go (waiting pieces count from the start) */
export function stepsLeft(s: YutnoriState, team: number): number {
  return teamPieces(s, team).reduce((sum, p) => sum + distanceToFinish(p.pos), 0);
}

/** Steps walked by the team's pieces; higher is ahead */
export function progress(s: YutnoriState, team: number): number {
  return s.perTeam * START_DISTANCE - stepsLeft(s, team);
}

function stepBack(p: Piece): number {
  return p.trail.length >= 2 ? p.trail[p.trail.length - 2] : PREV[p.pos];
}

/** Every move `team` could make with `results` (one per distinct result, mover group and destination) */
function movesFor(s: YutnoriState, team: number, results: readonly YutResult[]): Move[] {
  const own: number[] = [];
  for (let i = team * s.perTeam; i < (team + 1) * s.perTeam; i++) own.push(i);
  // mover groups: each occupied station moves as one stack; one waiting piece may enter
  const groups = new Map<number, number[]>();
  for (const i of own) {
    const pos = s.pieces[i].pos;
    if (pos === FINISHED) continue;
    if (pos === HOME) {
      if (!groups.has(HOME)) groups.set(HOME, [i]);
      continue;
    }
    const g = groups.get(pos);
    if (g) g.push(i);
    else groups.set(pos, [i]);
  }
  const out: Move[] = [];
  const seen = new Set<YutResult>();
  results.forEach((result, use) => {
    if (seen.has(result)) return;
    seen.add(result);
    const steps = RESULT_STEPS[result];
    for (const [from, pieces] of groups) {
      let path: number[];
      if (steps < 0) {
        if (from === HOME) continue;
        path = [stepBack(s.pieces[pieces[0]])];
      } else {
        path = forwardPath(from, steps);
      }
      const to = path[path.length - 1];
      const captures: number[] = [];
      const joins: number[] = [];
      if (onBoard(to)) {
        s.pieces.forEach((p, i) => {
          if (p.pos !== to) return;
          if (p.team === team) joins.push(i);
          else captures.push(i);
        });
      }
      out.push({ use, result, from, pieces, path, to, captures, joins, shortcut: SHORTCUTS.has(to) });
    }
  });
  return out;
}

/** Moves the current team can make now (empty outside the move phase) */
export function legalMoves(s: YutnoriState): Move[] {
  return s.phase === 'move' ? movesFor(s, s.current, s.pending) : [];
}

function endTurn(s: YutnoriState, ev: YutnoriEvent[]) {
  s.turns[s.current]++;
  s.current = (s.current + 1) % s.teamCount;
  s.pending = [];
  s.throwsLeft = 1;
  s.phase = 'throw';
  ev.push({ type: 'turn', team: s.current });
}

/** Throwing is over: drop results no piece can use (백도 with no piece on the board), end the turn when empty */
function settle(s: YutnoriState, ev: YutnoriEvent[]) {
  if (!s.pending.length) {
    endTurn(s, ev);
    return;
  }
  s.phase = 'move';
  if (legalMoves(s).length) return;
  const dropped = s.pending;
  for (const r of dropped) {
    s.log.push({ team: s.current, turn: s.turns[s.current], result: r, kind: 'discard', count: 0 });
  }
  ev.push({ type: 'discard', team: s.current, results: dropped });
  endTurn(s, ev);
}

/** Results a hand throw may report in this game (도·개·걸·윷·모·백도, then 낙 when on) */
export function throwChoices(s: YutnoriState): ThrowResult[] {
  return s.nak ? [...HAND_RESULTS, 'nak'] : [...HAND_RESULTS];
}

/**
 * Record one throw: a hand throw typed in (no faces) or a rolled one (`throwYut`). 윷·모 owe another throw;
 * 낙 uses the throw up and adds nothing. A result outside `throwChoices` (낙 with 낙 off) is ignored.
 */
export function applyThrow(state: YutnoriState, result: ThrowResult, sticks: boolean[] = []): Step {
  if (state.phase !== 'throw') return { state, events: [] };
  if (result === 'nak' && !state.nak) return { state, events: [] };
  const s = clone(state);
  const ev: YutnoriEvent[] = [];
  if (result === 'nak') {
    s.sticks = sticks;
    s.throwCount++;
    s.throwsLeft--;
    ev.push({ type: 'nak', team: s.current, sticks });
    s.log.push({ team: s.current, turn: s.turns[s.current], result, kind: 'nak', count: 0 });
    if (s.throwsLeft <= 0) settle(s, ev);
    return { state: s, events: ev };
  }
  const bonus = result === 'yut' || result === 'mo';
  s.pending.push(result);
  s.sticks = sticks;
  s.throwCount++;
  s.throwsLeft += bonus ? 0 : -1;
  ev.push({ type: 'throw', team: s.current, result, sticks, bonus });
  if (bonus) s.log.push({ team: s.current, turn: s.turns[s.current], result, kind: 'bonus', count: 0 });
  if (s.throwsLeft <= 0) settle(s, ev);
  return { state: s, events: ev };
}

/** Roll the sticks with `rng` (and 낙 at `NAK_RATE` when on), then `applyThrow`. 낙 off draws as before. */
export function rollThrow(state: YutnoriState, rng: Rng): { result: ThrowResult; sticks: boolean[] } {
  const { sticks, result } = throwSticks(rng);
  return { result: state.nak && rng() < NAK_RATE ? 'nak' : result, sticks };
}

export function throwYut(state: YutnoriState, rng: Rng): Step {
  if (state.phase !== 'throw') return { state, events: [] };
  const { result, sticks } = rollThrow(state, rng);
  return applyThrow(state, result, sticks);
}

/** Apply one of `legalMoves(state)` */
export function applyMove(state: YutnoriState, move: Move): Step {
  if (state.phase !== 'move') return { state, events: [] };
  const s = clone(state);
  const ev: YutnoriEvent[] = [];
  const team = s.current;
  const turn = s.turns[team];
  const result = s.pending[move.use];
  s.pending.splice(move.use, 1);
  const before = s.pieces.map((p) => p.pos);

  // walk the stack; every piece keeps the leader's trail
  const lead = s.pieces[move.pieces[0]];
  let trail = [...lead.trail];
  if (RESULT_STEPS[result] < 0) {
    trail.pop();
    if (!trail.length) trail.push(move.to);
  } else {
    for (const st of move.path) if (st !== FINISHED) trail.push(st);
  }
  if (move.to === FINISHED) trail = [];
  for (const i of [...move.pieces, ...move.joins]) {
    s.pieces[i].pos = move.to;
    s.pieces[i].trail = [...trail];
  }
  ev.push({ type: 'move', team, move });

  if (move.to === FINISHED) {
    const home = homeCount(s, team);
    s.log.push({ team, turn, result, kind: 'arrive', count: move.pieces.length, home });
    ev.push({ type: 'arrive', team, count: move.pieces.length, home });
    if (home === s.perTeam) {
      s.phase = 'done';
      s.winner = team;
      s.pending = [];
      s.throwsLeft = 0;
      ev.push({ type: 'finish', winner: team });
      return { state: s, events: ev };
    }
  } else if (move.captures.length) {
    const victim = s.pieces[move.captures[0]].team;
    const leaderBefore = leader((t) => progressAt(before, t, s.perTeam), s.teamCount);
    const lost = START_DISTANCE - distanceToFinish(move.to);
    const nearFinish = distanceToFinish(move.to) <= NEAR_FINISH;
    for (const i of move.captures) {
      s.pieces[i].pos = HOME;
      s.pieces[i].trail = [];
    }
    // 역전: the caught team led, the catcher leads now, and the caught stack had come a long way
    const reversal =
      leaderBefore === victim && lost >= REVERSAL_STEPS && leader((t) => progress(s, t), s.teamCount) === team;
    s.throwsLeft++;
    s.log.push({
      team,
      turn,
      result,
      kind: 'capture',
      count: move.captures.length,
      victim,
      reversal,
      nearFinish,
      station: move.to,
    });
    ev.push({
      type: 'capture',
      team,
      result,
      victim,
      station: move.to,
      count: move.captures.length,
      reversal,
      nearFinish,
    });
  } else if (move.joins.length) {
    const count = move.pieces.length + move.joins.length;
    s.log.push({ team, turn, result, kind: 'stack', count });
    ev.push({ type: 'stack', team, station: move.to, count });
  } else {
    const kind: LogKind =
      RESULT_STEPS[result] < 0 ? 'back' : move.shortcut ? 'shortcut' : move.from === HOME ? 'new' : 'move';
    s.log.push({ team, turn, result, kind, count: move.pieces.length, station: move.to });
  }

  if (s.throwsLeft > 0) {
    s.phase = 'throw';
    ev.push({ type: 'again', team });
  } else {
    settle(s, ev);
  }
  return { state: s, events: ev };
}

/** Team strictly ahead of every other, or -1 on a tie */
function leader(score: (team: number) => number, teams: number): number {
  let best = -1;
  let top = -Infinity;
  let tie = false;
  for (let t = 0; t < teams; t++) {
    const v = score(t);
    if (v > top) {
      top = v;
      best = t;
      tie = false;
    } else if (v === top) tie = true;
  }
  return tie ? -1 : best;
}

function progressAt(positions: number[], team: number, perTeam: number): number {
  let left = 0;
  for (let i = team * perTeam; i < (team + 1) * perTeam; i++) left += distanceToFinish(positions[i]);
  return perTeam * START_DISTANCE - left;
}

export function isOver(s: YutnoriState): boolean {
  return s.phase === 'done';
}

export interface Standing {
  team: number;
  rank: number;
  home: number;
  left: number;
}

/** Winner first, then pieces home (more first), then steps to go (fewer first); equal teams share a rank */
export function standings(s: YutnoriState): Standing[] {
  const rows = Array.from({ length: s.teamCount }, (_, team) => ({
    team,
    rank: 0,
    home: homeCount(s, team),
    left: stepsLeft(s, team),
  }));
  const key = (r: Standing) => [r.team === s.winner ? 0 : 1, -r.home, r.left];
  const cmp = (a: Standing, b: Standing) => {
    const ka = key(a);
    const kb = key(b);
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i];
    return 0;
  };
  rows.sort((a, b) => cmp(a, b) || a.team - b.team);
  rows.forEach((r, i) => {
    r.rank = i > 0 && cmp(rows[i - 1], r) === 0 ? rows[i - 1].rank : i + 1;
  });
  return rows;
}

export interface Threat {
  team: number;
  station: number;
  count: number;
  /** Steps to the finish */
  dist: number;
  /** Arriving would win the game */
  wins: boolean;
}

/** Opponent stacks 도착 직전 (stacks within a 모, lone pieces within 3 steps), most dangerous first */
export function threats(s: YutnoriState, forTeam: number = s.current): Threat[] {
  const byStation = new Map<number, Threat>();
  for (const p of s.pieces) {
    if (p.team === forTeam || !onBoard(p.pos)) continue;
    const dist = distanceToFinish(p.pos);
    if (dist > NEAR_FINISH) continue;
    const t = byStation.get(p.pos);
    if (t) t.count++;
    else byStation.set(p.pos, { team: p.team, station: p.pos, count: 1, dist, wins: false });
  }
  // a lone piece only counts in the last three steps unless it is the team's last
  const out = [...byStation.values()].filter((t) => {
    t.wins = homeCount(s, t.team) + t.count === s.perTeam;
    return t.count > 1 || t.wins || t.dist <= 3;
  });
  return out.sort((a, b) => Number(b.wins) - Number(a.wins) || b.count - a.count || a.dist - b.dist);
}

const FORWARD: YutResult[] = ['do', 'gae', 'geol', 'yut', 'mo'];

/** Smallest single throw that lets `team` land on `station` (catch what stands there), with the steps it walks */
export function catchingThrow(
  s: YutnoriState,
  team: number,
  station: number,
): { result: YutResult; steps: number; from: number } | null {
  for (const r of [...FORWARD, 'backdo' as const]) {
    const m = movesFor(s, team, [r]).find((mv) => mv.to === station);
    if (m) return { result: r, steps: m.path.length, from: m.from };
  }
  return null;
}

/** Highlight lines for the result card; `nameOf` names the thrower of a team's n-th turn */
export function highlights(s: YutnoriState, nameOf: (team: number, turn: number) => string): string[] {
  const out: string[] = [];
  const best = (kind: (e: LogEntry) => boolean, weight: (e: LogEntry) => number) => {
    const by = new Map<string, number>();
    for (const e of s.log)
      if (kind(e)) by.set(nameOf(e.team, e.turn), (by.get(nameOf(e.team, e.turn)) ?? 0) + weight(e));
    let top: [string, number] | null = null;
    for (const entry of by) if (!top || entry[1] > top[1]) top = entry;
    return top;
  };
  const caught = best(
    (e) => e.kind === 'capture',
    () => 1,
  );
  if (caught) out.push(`잡기 최다 · ${caught[0]} ${caught[1]}번`);
  const yutMo = best(
    (e) => e.kind === 'bonus',
    () => 1,
  );
  if (yutMo) out.push(`윷·모 최다 · ${yutMo[0]} ${yutMo[1]}번`);
  const nak = best(
    (e) => e.kind === 'nak',
    () => 1,
  );
  if (nak) out.push(`낙 최다 · ${nak[0]} ${nak[1]}번`);
  // the best moment: a reversal, else the biggest stack caught near the finish (the result card titles these 명장면)
  const scene = [...s.log]
    .reverse()
    .filter((e) => e.kind === 'capture' && (e.reversal || e.nearFinish || e.count > 1))
    .sort((a, b) => Number(b.reversal) - Number(a.reversal) || b.count - a.count)[0];
  if (scene) {
    const what = `${scene.nearFinish ? '도착 직전 ' : ''}${scene.count > 1 ? `${scene.count}동` : '말'}`;
    out.push(`${scene.reversal ? '역전 잡기' : '결정적 잡기'} · ${nameOf(scene.team, scene.turn)} ${what}`);
  }
  return out;
}
