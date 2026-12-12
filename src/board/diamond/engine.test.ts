import { describe, expect, it } from 'vitest';
import { seeded, type Rng } from '../../utils/random';
import {
  applyMove,
  boardOf,
  type DiamondState,
  hasAnyMove,
  hasArrived,
  hexDistance,
  longestJump,
  makeBoard,
  type MoveRecord,
  movesFrom,
  newGame,
  OPPOSITE,
  occupancy,
  ranking,
  ROUND_LIMIT,
  SEATS_BY_COUNT,
  STALL_MOVES,
  targetOf,
  timeoutMove,
  undoMove,
} from './engine';

const cell = (st: DiamondState, q: number, r: number) => {
  const id = boardOf(st).id.get(`${q},${r}`);
  if (id === undefined) throw new Error(`no cell ${q},${r}`);
  return id;
};

/** Log lines for moves already made: `team` moved each of `pieces` once (start and end cells do not matter here) */
const movedLog = (team: number, pieces: number[]): MoveRecord[] =>
  pieces.map((piece, i) => ({ team, teamMove: i, piece, path: [0, 0], hops: 0 }));

/** Greedy bot: brings a piece closest to the tip of its target arm, with a random move now and then to break stalls */
function botMove(st: DiamondState, rng: Rng): [number, number] {
  const b = boardOf(st);
  const target = targetOf(st, st.turn);
  const center = b.id.get('0,0')!;
  const tip = b.armCells[target].reduce((a, c) => (hexDistance(b, c, center) > hexDistance(b, a, center) ? c : a));
  const occ = occupancy(st);
  const all: [number, number, number][] = [];
  for (const from of st.pos[st.turn]) {
    for (const m of movesFrom(st, from, occ).values()) {
      let v = hexDistance(b, from, tip) - hexDistance(b, m.to, tip) + rng() * 0.5;
      if (b.arm[from] === target && b.arm[m.to] !== target) v -= 5;
      all.push([from, m.to, v]);
    }
  }
  all.sort((x, y) => y[2] - x[2]);
  if (all[0][2] < 0 && rng() < 0.5) {
    const pick = all[Math.floor(rng() * all.length)];
    return [pick[0], pick[1]];
  }
  return [all[0][0], all[0][1]];
}

describe('diamond board', () => {
  it('has 73 cells for 6 pieces and 121 for 10, each arm holding the pieces', () => {
    for (const [pieces, cells] of [
      [6, 73],
      [10, 121],
    ]) {
      const b = makeBoard(pieces);
      expect(b.cells.length).toBe(cells);
      for (const arm of Object.values(b.armCells)) expect(arm.length).toBe(pieces);
    }
  });

  it('seats 2 face to face, 3 every other arm, 4 the diagonal pairs, 6 every arm', () => {
    expect(SEATS_BY_COUNT[2]).toEqual(['bottom', 'top']);
    expect(SEATS_BY_COUNT[3]).toEqual(['bottom', 'upperleft', 'upperright']);
    // Three: no team's target is another team's home
    for (const s of SEATS_BY_COUNT[3]) expect(SEATS_BY_COUNT[3]).not.toContain(OPPOSITE[s]);
    // Four: two pairs that swap homes
    for (const s of SEATS_BY_COUNT[4]) expect(SEATS_BY_COUNT[4]).toContain(OPPOSITE[s]);
    expect(SEATS_BY_COUNT[4]).not.toContain('top');
    expect(SEATS_BY_COUNT[6]).toHaveLength(6);
    const st = newGame(6, 10);
    st.pos.forEach((cells, t) => {
      expect(cells).toHaveLength(10);
      for (const c of cells) expect(boardOf(st).arm[c]).toBe(st.seats[t]);
    });
  });

  it('lets the given team move first', () => {
    expect(newGame(3, 6).turn).toBe(0);
    expect(newGame(3, 6, 2).turn).toBe(2);
  });
});

describe('diamond moves', () => {
  it('chains jumps and takes the fewest jumps to a cell', () => {
    // Bare board with a few pieces placed by hand on the center line
    const st: DiamondState = { ...newGame(2, 6), pos: [[], []] };
    const from = cell(st, 0, 3);
    st.pos[0] = [from];
    st.pos[1] = [cell(st, 0, 2), cell(st, 0, 0), cell(st, 1, -1)];
    const moves = movesFrom(st, from);
    // over (0,2) to (0,1), then over (0,0) to (0,-1)
    expect(moves.get(cell(st, 0, 1))).toMatchObject({ hops: 1 });
    expect(moves.get(cell(st, 0, -1))).toMatchObject({ hops: 2, path: [from, cell(st, 0, 1), cell(st, 0, -1)] });
    // from (0,-1) over (1,-1) to (2,-1)
    expect(moves.get(cell(st, 2, -1))?.hops).toBe(3);
    expect(longestJump(moves)?.to).toBe(cell(st, 2, -1));
    // single steps are 0 hops
    expect(moves.get(cell(st, 1, 2))?.hops).toBe(0);
  });

  it('never ends a jump chain on its own start, and only lands an even offset away from it', () => {
    // A triangle of pieces around (0,0): over (1,0) to (2,0), over (1,1) to (0,2), over (0,1) back to (0,0)
    const st: DiamondState = { ...newGame(2, 6), pos: [[], []] };
    const from = cell(st, 0, 0);
    st.pos[0] = [from];
    st.pos[1] = [cell(st, 1, 0), cell(st, 1, 1), cell(st, 0, 1)];
    const moves = movesFrom(st, from);
    expect(moves.get(cell(st, 2, 0))?.hops).toBe(1);
    expect(moves.get(cell(st, 0, 2))?.hops).toBe(1);
    expect(moves.has(from)).toBe(false);
    // The loop really closes: from (0,2) the jump over (0,1) lands on (0,0)
    const b = boardOf(st);
    const up = b.next[cell(st, 0, 2)].findIndex((c) => c === cell(st, 0, 1));
    expect(b.next[cell(st, 0, 1)][up]).toBe(from);
    // So a chain never stands next to its start, where it could jump over the moving piece itself
    for (const m of moves.values()) {
      if (!m.hops) continue;
      const dq = b.cells[m.to].q - b.cells[from].q;
      const dr = b.cells[m.to].r - b.cells[from].r;
      expect(Math.abs(dq % 2) + Math.abs(dr % 2)).toBe(0);
    }
  });

  it('plays a move, passes the turn and takes it back with 무르기', () => {
    const st = newGame(2, 6);
    const occ = occupancy(st);
    const from = st.pos[0].find((c) => movesFrom(st, c, occ).size > 0)!;
    const to = [...movesFrom(st, from, occ).keys()][0];
    const after = applyMove(st, from, to);
    expect(after.turn).toBe(1);
    expect(after.pos[0]).toContain(to);
    expect(after.log).toHaveLength(1);
    const back = undoMove(after);
    expect(back.turn).toBe(0);
    expect(back.pos).toEqual(st.pos);
    expect(back.teamMoves).toEqual([0, 0]);
    expect(back.log).toHaveLength(0);
    expect(() => applyMove(after, from, to)).toThrow();
  });

  it('counts a team that can only jump as able to move', () => {
    // Team 0's one piece at (0,0) walled in by team 1 on all six sides
    const st: DiamondState = { ...newGame(2, 6), pos: [[], []] };
    const b = boardOf(st);
    const center = cell(st, 0, 0);
    const ring = b.next[center];
    st.pos[0] = [center];
    st.pos[1] = [...ring];
    expect(hasAnyMove(st, 0)).toBe(true);
    expect(movesFrom(st, center).size).toBe(6);
    // Every cell behind the wall taken too: no step, no jump
    const outer = ring.map((c, d) => b.next[c][d]);
    const full: DiamondState = { ...st, pos: [[center], [...ring, ...outer]] };
    expect(hasAnyMove(full, 0)).toBe(false);
    expect(movesFrom(full, center).size).toBe(0);
  });
});

describe('diamond arrival', () => {
  // Two teams on 6 pieces: team 0 sits on all top cells but one, held by team 1's piece 0
  const st = newGame(2, 6);
  const b = boardOf(st);
  const blocked = b.armCells.top[0];
  const others = b.armCells.top.slice(1);
  const base: DiamondState = {
    ...st,
    pos: [
      [...others, cell(st, 0, 0)],
      [blocked, ...b.armCells.bottom.slice(1)],
    ],
  };
  // Team 1 moved its pieces 1..5; piece 0 never left the blocked cell
  const stalled = (team1Moves: number, extra: MoveRecord[] = []): DiamondState => ({
    ...base,
    teamMoves: [team1Moves, team1Moves],
    log: [...movedLog(1, [1, 2, 3, 4, 5]), ...extra],
  });

  it('does not count a back piece that has not left yet early in the game', () => {
    expect(hasArrived(stalled(STALL_MOVES - 1), 0)).toBe(false);
  });

  it('counts a piece that never moved once its owner has made the stall limit of moves', () => {
    expect(hasArrived(stalled(STALL_MOVES), 0)).toBe(true);
    expect(hasArrived(stalled(STALL_MOVES + 30), 0)).toBe(true);
  });

  it('does not count a piece that left home and came back', () => {
    expect(hasArrived(stalled(STALL_MOVES + 30, movedLog(1, [0])), 0)).toBe(false);
  });

  it('does not count an empty target cell or a third team piece', () => {
    const empty: DiamondState = { ...stalled(STALL_MOVES), pos: [base.pos[0], b.armCells.bottom.slice(0, 6)] };
    expect(hasArrived(empty, 0)).toBe(false);
    // Three teams: top is nobody's home, so whatever sits there has moved
    const three = newGame(3, 6);
    const tb = boardOf(three);
    const s3: DiamondState = {
      ...three,
      teamMoves: [40, 40, 40],
      pos: [
        [...tb.armCells.top.slice(1), cell(three, 0, 0)],
        [tb.armCells.top[0], ...three.pos[1].slice(1)],
        three.pos[2],
      ],
      log: movedLog(1, [0]),
    };
    expect(hasArrived(s3, 0)).toBe(false);
  });
});

describe('diamond round limit', () => {
  it(`ends with no winner after ${ROUND_LIMIT} rounds and ranks by distance left`, () => {
    let st = newGame(2, 6);
    const occ = occupancy(st);
    const from = st.pos[0].find((c) => movesFrom(st, c, occ).size > 0)!;
    const to = [...movesFrom(st, from, occ).keys()][0];
    // One move short of the limit
    st = { ...st, log: Array.from({ length: ROUND_LIMIT * 2 - 1 }, (_, i) => movedLog(i % 2, [0])[0]) };
    const last = applyMove(st, from, to);
    expect(last.end).toBe('rounds');
    expect(last.winner).toBeNull();
    expect(() => applyMove(last, to, from)).toThrow();
    // Team 0 moved one piece forward, so it leads
    expect(ranking(last).map((r) => [r.team, r.rank])).toEqual([
      [0, 1],
      [1, 2],
    ]);
    expect(undoMove(last).end).toBeNull();
    // One move fewer does not end it
    const early = applyMove({ ...st, log: st.log.slice(1) }, from, to);
    expect(early.end).toBeNull();
  });
});

/** Distance left to the target arm, computed from cube coordinates without the engine */
function distanceLeft(st: DiamondState, team: number): number {
  const b = boardOf(st);
  const target = OPPOSITE[st.seats[team]];
  const targetCells = b.cells.filter((_, i) => b.arm[i] === target);
  let sum = 0;
  for (const c of st.pos[team]) {
    if (b.arm[c] === target) continue;
    const { q, r } = b.cells[c];
    let best = Infinity;
    for (const t of targetCells) {
      const [a, z, s] = [q - t.q, r - t.r, -q - r + t.q + t.r];
      best = Math.min(best, (Math.abs(a) + Math.abs(z) + Math.abs(s)) / 2);
    }
    sum += best;
  }
  return sum;
}

describe('diamond bot games', () => {
  const GAMES = 20;
  for (const pieces of [6, 10]) {
    for (const teams of [2, 3, 4, 6]) {
      it(`${GAMES} games end by arrival, a winner piece left out only past a stalling piece: ${teams} teams, ${pieces} pieces`, () => {
        for (let g = 0; g < GAMES; g++) {
          const rng = seeded(pieces * 1000 + teams * 100 + g);
          let st = newGame(teams, pieces, g % teams);
          while (st.end === null) {
            const [from, to] = botMove(st, rng);
            st = applyMove(st, from, to);
          }
          expect(st.end).toBe('arrival');
          const w = st.winner!;
          // Every target cell holds a winner piece, or an opponent piece that is not in the log (never moved) whose
          // owner has made STALL_MOVES moves; the greedy bot keeps a back piece home that long in a few games
          const b = boardOf(st);
          const target = OPPOSITE[st.seats[w]];
          for (const c of b.cells.map((_, i) => i).filter((i) => b.arm[i] === target)) {
            if (st.pos[w].includes(c)) continue;
            const owner = st.pos.findIndex((p) => p.includes(c));
            expect(owner).toBeGreaterThanOrEqual(0);
            const piece = st.pos[owner].indexOf(c);
            expect(st.log.filter((r) => r.team === owner).length).toBeGreaterThanOrEqual(STALL_MOVES);
            expect(st.log.some((r) => r.team === owner && r.piece === piece)).toBe(false);
          }

          // Ranking against an independent order: winner, then less distance, then more pieces home
          const rows = st.seats.map((_, t) => ({
            t,
            left: t === w ? -1 : distanceLeft(st, t),
            home: st.pos[t].filter((c) => b.arm[c] === OPPOSITE[st.seats[t]]).length,
          }));
          const better = (x: (typeof rows)[number], y: (typeof rows)[number]) =>
            x.left < y.left || (x.left === y.left && x.home > y.home);
          const expected = rows.map((r) => 1 + rows.filter((o) => better(o, r)).length);
          const got = ranking(st);
          expect(got).toHaveLength(teams);
          for (const r of got) {
            expect(r.rank).toBe(expected[r.team]);
            expect(r.remaining).toBe(r.team === w ? 0 : distanceLeft(st, r.team));
          }
        }
      });
    }
  }
});

describe('diamond timeout move', () => {
  it('takes the jump chain that cuts the distance left the most', () => {
    // Team 0 (bottom, heading for the top) on (0,1) with team 1 pieces to hop over on (0,0) and (0,-2)
    const st: DiamondState = { ...newGame(2, 6), pos: [[], []] };
    st.pos[0] = [cell(st, -1, 4), cell(st, 0, 1)];
    st.pos[1] = [cell(st, 0, 0), cell(st, 0, -2)];
    expect(timeoutMove(st)).toEqual({ from: cell(st, 0, 1), to: cell(st, 0, -3) });
    const after = applyMove(st, cell(st, 0, 1), cell(st, 0, -3), { timeout: true });
    expect(distanceLeft(st, 0) - distanceLeft(after, 0)).toBe(4);
  });

  it('breaks a tie toward the piece farthest behind', () => {
    // Both pieces can only step one closer: the one still at home goes
    const st: DiamondState = { ...newGame(2, 6), pos: [[], []] };
    st.pos[0] = [cell(st, 0, 0), cell(st, -1, 4)];
    expect(timeoutMove(st)?.from).toBe(cell(st, -1, 4));
  });

  it('matches the best cut over every legal move in bot games, the same move every time', () => {
    for (const teams of [2, 3, 6]) {
      const rng = seeded(teams);
      let st = newGame(teams, 6);
      for (let i = 0; i < 120 && st.end === null; i++) {
        const pick = timeoutMove(st)!;
        expect(timeoutMove(st)).toEqual(pick);
        const occ = occupancy(st);
        let best = -Infinity;
        for (const from of st.pos[st.turn])
          for (const to of movesFrom(st, from, occ).keys())
            best = Math.max(best, distanceLeft(st, st.turn) - distanceLeft(applyMove(st, from, to), st.turn));
        const team = st.turn;
        const after = applyMove(st, pick.from, pick.to, { timeout: true });
        expect(distanceLeft(st, team) - distanceLeft(after, team)).toBe(best);
        const [from, to] = botMove(st, rng);
        st = applyMove(st, from, to);
      }
    }
  });

  it('marks the move in the log, gone again after 무르기, and has nothing to play once the game is over', () => {
    const st = newGame(2, 6);
    const pick = timeoutMove(st)!;
    const after = applyMove(st, pick.from, pick.to, { timeout: true });
    expect(after.log[0].timeout).toBe(true);
    expect(applyMove(st, pick.from, pick.to).log[0].timeout).toBeUndefined();
    expect(undoMove(after).log).toHaveLength(0);
    expect(timeoutMove({ ...after, end: 'rounds' })).toBeNull();
  });
});
