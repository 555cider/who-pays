import { describe, expect, it } from 'vitest';
import { seeded } from '../../utils/random';
import {
  FINISHED,
  HOME,
  NAK_RATE,
  START_DISTANCE,
  applyMove,
  applyThrow,
  catchingThrow,
  createGame,
  highlights,
  legalMoves,
  rollThrow,
  standings,
  teamPieces,
  threats,
  throwChoices,
  throwYut,
  type GameOptions,
  type Move,
  type ThrowResult,
  type YutResult,
  type YutnoriState,
} from './engine';
import type { Rng } from '../../utils/random';

/** Put pieces where a test wants them: [pieceIndex, station] */
function setup(teams: number, at: [number, number][], current = 0, opts: GameOptions = {}): YutnoriState {
  const s = createGame(teams, 0, opts);
  for (const [i, pos] of at) {
    s.pieces[i].pos = pos;
    s.pieces[i].trail = pos >= 0 ? [pos] : [];
  }
  s.current = current;
  return s;
}

/** Play a whole game with random moves; `throwOnce` makes each throw */
function playOut(s: YutnoriState, rng: Rng, throwOnce = (st: YutnoriState) => throwYut(st, rng).state) {
  let guard = 0;
  while (s.phase !== 'done' && guard++ < 20000) {
    if (s.phase === 'throw') s = throwOnce(s);
    else {
      const moves = legalMoves(s);
      if (!moves.length) throw new Error('move phase with no move');
      s = applyMove(s, moves[Math.floor(rng() * moves.length)]).state;
    }
  }
  return s;
}

function throwAll(s: YutnoriState, results: ThrowResult[]): YutnoriState {
  for (const r of results) s = applyThrow(s, r).state;
  return s;
}

function find(s: YutnoriState, from: number, result: YutResult): Move {
  const m = legalMoves(s).find((mv) => mv.from === from && mv.result === result);
  if (!m) throw new Error(`no ${result} move from ${from}`);
  return m;
}

describe('yutnori engine', () => {
  it('a new piece enters and the turn passes', () => {
    let s = throwAll(createGame(2), ['gae']);
    expect(s.phase).toBe('move');
    const step = applyMove(s, find(s, HOME, 'gae'));
    s = step.state;
    expect(s.pieces[0].pos).toBe(2);
    expect(s.current).toBe(1);
    expect(s.turns).toEqual([1, 0]);
    expect(step.events.some((e) => e.type === 'turn')).toBe(true);
  });

  it('윷 and 모 throw again and the results are spent afterwards in any order', () => {
    let s = throwAll(createGame(2), ['yut', 'mo', 'do']);
    expect(s.pending).toEqual(['yut', 'mo', 'do']);
    expect(s.phase).toBe('move');
    s = applyMove(s, find(s, HOME, 'do')).state;
    expect(s.phase).toBe('move');
    expect(s.pending).toEqual(['yut', 'mo']);
  });

  it('stacks own pieces (업기) and moves them together', () => {
    let s = setup(2, [[0, 3]]);
    s = throwAll(s, ['geol']);
    const m = find(s, HOME, 'geol');
    expect(m.joins).toEqual([0]);
    s = applyMove(s, m).state;
    expect([s.pieces[0].pos, s.pieces[1].pos]).toEqual([3, 3]);
    expect(s.log.at(-1)).toMatchObject({ kind: 'stack', count: 2 });
    s.current = 0;
    s.phase = 'throw';
    s.throwsLeft = 1;
    s = throwAll(s, ['gae']);
    s = applyMove(s, find(s, 3, 'gae')).state;
    expect([s.pieces[0].pos, s.pieces[1].pos]).toEqual([5, 5]);
  });

  it('a capture sends the stack home and earns another throw, results kept', () => {
    let s = setup(2, [
      [0, 2],
      [4, 5],
      [5, 5],
    ]);
    s = throwAll(s, ['yut', 'geol']);
    const m = find(s, 2, 'geol');
    expect(m.captures).toEqual([4, 5]);
    const step = applyMove(s, m);
    s = step.state;
    expect(s.pieces[4].pos).toBe(HOME);
    expect(s.pieces[5].pos).toBe(HOME);
    expect(s.phase).toBe('throw');
    expect(s.current).toBe(0);
    expect(s.pending).toEqual(['yut']);
    const cap = step.events.find((e) => e.type === 'capture');
    expect(cap).toMatchObject({ victim: 1, count: 2 });
  });

  it('a stack caught near the finish that flips the order is a reversal', () => {
    // blue stack of two on 18 (3 to go), red one piece on 16
    let s = setup(2, [
      [0, 16],
      [4, 18],
      [5, 18],
    ]);
    s = throwAll(s, ['gae']);
    const step = applyMove(s, find(s, 16, 'gae'));
    expect(step.events.find((e) => e.type === 'capture')).toMatchObject({ reversal: true, nearFinish: true, count: 2 });
  });

  it('stopping on 모·뒷모·방 takes the diagonal next', () => {
    let s = setup(2, [[0, 5]]);
    s = throwAll(s, ['geol']);
    expect(find(s, 5, 'geol').path).toEqual([20, 21, 22]);
    s = setup(2, [[0, 22]]);
    s = throwAll(s, ['gae']);
    expect(find(s, 22, 'gae').path).toEqual([27, 28]);
    // passing 방 on the 모 diagonal heads for 찌모
    s = setup(2, [[0, 21]]);
    s = throwAll(s, ['geol']);
    expect(find(s, 21, 'geol').path).toEqual([22, 23, 24]);
    // passing 모 without stopping stays on the edge
    s = setup(2, [[0, 3]]);
    s = throwAll(s, ['geol']);
    expect(find(s, 3, 'geol').path).toEqual([4, 5, 6]);
  });

  it('백도 with no piece on the board is dropped and the turn passes', () => {
    const s = throwAll(createGame(3), ['backdo']);
    expect(s.current).toBe(1);
    expect(s.log.at(-1)).toMatchObject({ kind: 'discard', team: 0 });
  });

  it('백도 waits until a forward result has put a piece on the board', () => {
    let s = throwAll(createGame(2), ['yut', 'backdo']);
    expect(legalMoves(s).every((m) => m.result === 'yut')).toBe(true);
    s = applyMove(s, find(s, HOME, 'yut')).state;
    expect(s.phase).toBe('move');
    s = applyMove(s, find(s, 4, 'backdo')).state;
    expect(s.pieces[0].pos).toBe(3);
  });

  it('백도 walks back along the way it came', () => {
    let s = createGame(2);
    s.pieces[0].pos = 24;
    s.pieces[0].trail = [5, 20, 21, 22, 23, 24];
    s = throwAll(s, ['backdo']);
    expect(find(s, 24, 'backdo').to).toBe(23);
    s = createGame(2);
    s.pieces[0].pos = 1;
    s.pieces[0].trail = [1];
    s = throwAll(s, ['backdo']);
    expect(find(s, 1, 'backdo').to).toBe(0);
  });

  it('a stack is caught whole', () => {
    let s = setup(2, [
      [4, 7],
      [5, 7],
      [6, 7],
      [0, 4],
    ]);
    s = throwAll(s, ['geol']);
    s = applyMove(s, find(s, 4, 'geol')).state;
    expect([4, 5, 6].map((i) => s.pieces[i].pos)).toEqual([HOME, HOME, HOME]);
  });

  it('the game ends when a team has all pieces home, others rank by home then steps left', () => {
    let s = setup(
      3,
      [
        [0, FINISHED],
        [1, FINISHED],
        [2, FINISHED],
        [3, 0],
        [4, FINISHED],
        [5, 10],
        [8, 3],
      ],
      0,
    );
    s = throwAll(s, ['do']);
    const step = applyMove(s, find(s, 0, 'do'));
    s = step.state;
    expect(s.phase).toBe('done');
    expect(s.winner).toBe(0);
    expect(step.events.at(-1)).toEqual({ type: 'finish', winner: 0 });
    const st = standings(s);
    expect(st.map((r) => [r.team, r.rank, r.home])).toEqual([
      [0, 1, 4],
      [1, 2, 1],
      [2, 3, 0],
    ]);
    expect(st[2].left).toBe(3 * START_DISTANCE + 18);
  });

  it('equal teams share a rank', () => {
    const s = setup(3, [
      [0, FINISHED],
      [1, FINISHED],
      [2, FINISHED],
      [3, FINISHED],
    ]);
    s.winner = 0;
    s.phase = 'done';
    expect(standings(s).map((r) => r.rank)).toEqual([1, 2, 2]);
  });

  it('finds the stack about to finish and the throw that catches it', () => {
    const s = setup(2, [
      [4, 17],
      [5, 17],
      [0, 14],
    ]);
    const [t] = threats(s, 0);
    expect(t).toMatchObject({ team: 1, station: 17, count: 2, dist: 4 });
    expect(catchingThrow(s, 0, 17)).toEqual({ result: 'geol', steps: 3, from: 14 });
  });

  it('highlights name the players with the most captures and 윷·모', () => {
    let s = setup(2, [
      [0, 2],
      [4, 5],
    ]);
    s = throwAll(s, ['yut', 'geol']);
    s = applyMove(s, find(s, 2, 'geol')).state;
    const lines = highlights(s, (team, turn) => `t${team}p${turn}`);
    expect(lines[0]).toBe('잡기 최다 · t0p0 1번');
    expect(lines[1]).toBe('윷·모 최다 · t0p0 1번');
  });

  it('the big capture line names the kind first, not 명장면 (the result card already titles it)', () => {
    let s = setup(2, [
      [0, 2],
      [4, 5],
      [5, 5],
    ]);
    s = throwAll(s, ['geol']);
    s = applyMove(s, find(s, 2, 'geol')).state;
    expect(highlights(s, (team, turn) => `t${team}p${turn}`)).toContain('결정적 잡기 · t0p0 2동');
  });

  it('the team given as first throws first', () => {
    const s = createGame(3, 2);
    expect(s.current).toBe(2);
    const t = throwAll(s, ['do']);
    expect(applyMove(t, legalMoves(t)[0]).state.current).toBe(0);
  });

  it('hundreds of seeded random games all finish with a winner', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const rng = seeded(seed);
      const teams = 2 + (seed % 3);
      const pieces = 2 + (Math.floor(seed / 3) % 3);
      const s = playOut(createGame(teams, 0, { pieces, nak: seed % 2 === 0 }), rng);
      expect(s.phase).toBe('done');
      expect(s.pieces).toHaveLength(teams * pieces);
      expect(s.pieces.filter((p) => p.team === s.winner && p.pos === FINISHED)).toHaveLength(pieces);
      const st = standings(s);
      expect(st[0]).toMatchObject({ team: s.winner, rank: 1, home: pieces });
      for (let i = 1; i < st.length; i++) {
        const [a, b] = [st[i - 1], st[i]];
        const ps = teamPieces(s, b.team);
        expect(b.home).toBe(ps.filter((p) => p.pos === FINISHED).length);
        expect(b.home).toBeLessThan(pieces);
        if (i > 1) expect(a.home > b.home || (a.home === b.home && a.left <= b.left)).toBe(true);
        expect(b.rank).toBe(i > 1 && a.home === b.home && a.left === b.left ? a.rank : i + 1);
      }
    }
  });
});

describe('pieces per team', () => {
  it('a game is built with the chosen number of pieces', () => {
    for (const pieces of [2, 3, 4]) {
      const s = createGame(3, 0, { pieces });
      expect(s.perTeam).toBe(pieces);
      expect(s.pieces).toHaveLength(3 * pieces);
      expect(teamPieces(s, 2).every((p) => p.team === 2)).toBe(true);
      expect(teamPieces(s, 2)).toHaveLength(pieces);
    }
    expect(createGame(2).perTeam).toBe(4);
  });

  it('with two pieces the game ends when both are home, and the other ranks by its two', () => {
    // team 0: pieces 0,1; team 1: pieces 2,3
    let s = setup(
      2,
      [
        [0, FINISHED],
        [1, 18],
        [2, 3],
      ],
      0,
      { pieces: 2 },
    );
    s = throwAll(s, ['mo']);
    s = throwAll(s, ['geol']);
    s = applyMove(s, find(s, 18, 'geol')).state;
    expect(s.phase).toBe('done');
    expect(s.winner).toBe(0);
    expect(standings(s)).toEqual([
      { team: 0, rank: 1, home: 2, left: 0 },
      { team: 1, rank: 2, home: 0, left: 18 + START_DISTANCE },
    ]);
  });

  it('three pieces: one home is not the end, the third is', () => {
    let s = setup(
      2,
      [
        [0, FINISHED],
        [1, 19],
        [2, 19],
      ],
      0,
      { pieces: 3 },
    );
    s = throwAll(s, ['gae']);
    s = applyMove(s, find(s, 19, 'gae')).state;
    expect(s.phase).toBe('done');
    expect(s.winner).toBe(0);
    s = setup(
      2,
      [
        [0, FINISHED],
        [1, 19],
      ],
      0,
      { pieces: 3 },
    );
    s = throwAll(s, ['gae']);
    s = applyMove(s, find(s, 19, 'gae')).state;
    expect(s.phase).toBe('throw');
    expect(s.winner).toBeNull();
  });

  it('a lone last piece near the finish wins the game, so it is a threat', () => {
    // team 1 (pieces 2,3) has one home and its last piece 5 steps out
    const s = setup(
      2,
      [
        [2, FINISHED],
        [3, 16],
      ],
      0,
      { pieces: 2 },
    );
    expect(threats(s, 0)).toEqual([{ team: 1, station: 16, count: 1, dist: 5, wins: true }]);
  });
});

describe('낙', () => {
  it('lands at about 5% of rolled throws when on and never when off', () => {
    const on = createGame(2, 0, { nak: true });
    const off = createGame(2);
    const rng = seeded(7);
    const n = 20000;
    let naks = 0;
    for (let i = 0; i < n; i++) if (rollThrow(on, rng).result === 'nak') naks++;
    expect(Math.abs(naks / n - NAK_RATE)).toBeLessThan(0.006);
    const r2 = seeded(7);
    for (let i = 0; i < 2000; i++) expect(rollThrow(off, r2).result).not.toBe('nak');
  });

  it('with 낙 off the rolled results are the plain stick odds (no extra draw)', () => {
    const a = seeded(3);
    const b = seeded(3);
    const s = createGame(2);
    for (let i = 0; i < 200; i++) {
      const { sticks, result } = rollThrow(s, a);
      const faces = [0, 1, 2, 3].map(() => b() < 0.5);
      expect(sticks).toEqual(faces);
      expect(result).not.toBe('nak');
    }
  });

  it('a 낙 uses the throw up: nothing added, no extra throw, earlier results kept', () => {
    let s = createGame(2, 0, { nak: true });
    s = throwAll(s, ['yut', 'nak']);
    expect(s.pending).toEqual(['yut']);
    expect(s.phase).toBe('move');
    expect(s.current).toBe(0);
    expect(s.log.at(-1)).toMatchObject({ kind: 'nak', result: 'nak', team: 0 });
    // 낙 on the only throw passes the turn
    const step = applyThrow(createGame(2, 0, { nak: true }), 'nak');
    expect(step.state.current).toBe(1);
    expect(step.state.throwCount).toBe(1);
    expect(step.events.map((e) => e.type)).toEqual(['nak', 'turn']);
  });

  it('a 낙 on the throw earned by a capture keeps the results still to spend', () => {
    let s = setup(
      2,
      [
        [0, 2],
        [4, 5],
      ],
      0,
      { nak: true },
    );
    s = throwAll(s, ['yut', 'geol']);
    s = applyMove(s, find(s, 2, 'geol')).state;
    expect(s.phase).toBe('throw');
    s = throwAll(s, ['nak']);
    expect(s.phase).toBe('move');
    expect(s.pending).toEqual(['yut']);
  });

  it('names the player with the most 낙 among the highlights, only when someone threw one', () => {
    let s = createGame(2, 0, { nak: true });
    expect(highlights(s, (team, turn) => `t${team}p${turn}`).some((l) => l.startsWith('낙'))).toBe(false);
    s = throwAll(s, ['nak']);
    s = throwAll(s, ['do']);
    s = applyMove(s, legalMoves(s)[0]).state;
    s = throwAll(s, ['nak']);
    expect(highlights(s, (team) => `t${team}`)).toContain('낙 최다 · t0 2번');
  });

  it('is refused when the game has 낙 off', () => {
    const s = createGame(2);
    expect(applyThrow(s, 'nak').state).toBe(s);
    expect(throwChoices(s)).toEqual(['do', 'gae', 'geol', 'yut', 'mo', 'backdo']);
    expect(throwChoices(createGame(2, 0, { nak: true })).at(-1)).toBe('nak');
  });
});

describe('hand throws', () => {
  it('a typed-in result moves the game exactly as the rolled throw with the same result', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const opts = { pieces: 2 + (seed % 3), nak: seed % 2 === 1 };
      const rolled = seeded(seed);
      const typed = seeded(seed);
      let a = createGame(2 + (seed % 3), 0, opts);
      let b = a;
      let guard = 0;
      while (a.phase !== 'done' && guard++ < 20000) {
        if (a.phase === 'throw') {
          const ea = throwYut(a, rolled);
          const { result } = rollThrow(b, typed);
          const eb = applyThrow(b, result);
          // a hand throw has no faces; everything else is the same transition
          expect({ ...eb.state, sticks: ea.state.sticks }).toEqual(ea.state);
          expect(eb.events.map((e) => e.type)).toEqual(ea.events.map((e) => e.type));
          a = ea.state;
          b = eb.state;
        } else {
          const moves = legalMoves(a);
          const pick = Math.floor(rolled() * moves.length);
          typed();
          a = applyMove(a, moves[pick]).state;
          b = applyMove(b, legalMoves(b)[pick]).state;
        }
      }
      expect(a.phase).toBe('done');
      expect(b.winner).toBe(a.winner);
    }
  });

  it('a hand 백도 with no piece on the board is dropped like a rolled one', () => {
    const s = applyThrow(createGame(2, 0, { pieces: 2 }), 'backdo').state;
    expect(s.current).toBe(1);
    expect(s.log.at(-1)).toMatchObject({ kind: 'discard' });
  });
});
