import { describe, expect, it } from 'vitest';
import type { Participant } from '../../types';
import { seeded } from '../../utils/random';
import { QuizGame } from './engine';
import { QuizQuestion, QuizTiming } from './types';

const TIMING: QuizTiming = { stageSeconds: [10, 8, 8], stagePoints: [3, 2, 1], revealSeconds: 3, interludeSeconds: 1 };

function players(n: number): Participant[] {
  return Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` }) as Participant);
}

function questions(n: number): QuizQuestion[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `q${i}`,
    prompt: { kind: 'chosung', category: '음식' },
    answer: `답${i}`,
  }));
}

/** Game on its first question, past the interlude card */
function open(n = 3, count = 3) {
  const g = new QuizGame(players(n), questions(count + 2), TIMING, { questionCount: count, targetRank: n }, seeded(1));
  g.update(1.01);
  expect(g.phase).toBe('question');
  return g;
}

describe('QuizGame judging (MC without the answer)', () => {
  it('정답 공개 stops the clock; the pick scores the stage it stopped in', () => {
    const g = open();
    g.update(11); // stage 2점
    expect(g.showAnswer()).toBe('ok');
    expect(g.phase).toBe('judge');
    expect(g.judgeReason).toBe('shown');
    g.update(60);
    expect(g.phase).toBe('judge');
    expect(g.award('p1')).toBe('ok');
    expect(g.scores.p1).toBe(2);
    expect(g.reveal).toMatchObject({ by: 'correct', playerId: 'p1', points: 2, judged: true });
  });

  it('a judged reveal waits for 다음 문제', () => {
    const g = open();
    g.showAnswer();
    g.award('p0');
    g.update(30);
    expect(g.phase).toBe('reveal');
    expect(g.next()).toBe('ok');
    expect(g.phase).toBe('interlude');
    expect(g.questionNumber).toBe(2);
  });

  it('취소 after a pick goes back to judging with the points taken back', () => {
    const g = open();
    g.showAnswer();
    g.award('p2');
    expect(g.canUndo).toBe(true);
    expect(g.undo()).toBe('ok');
    expect(g.phase).toBe('judge');
    expect(g.scores.p2).toBe(0);
    expect(g.award('p0')).toBe('ok');
    expect(g.scores.p0).toBe(3);
  });

  it('아무도 못 맞힘 reveals with nobody, and 취소 returns to judging', () => {
    const g = open();
    g.showAnswer();
    expect(g.skip()).toBe('ok');
    expect(g.reveal).toMatchObject({ by: 'nobody', points: 0, judged: true });
    const evs = g.update(0.01);
    expect(evs).toContainEqual({ type: 'nobody', timeout: false });
    g.undo();
    expect(g.phase).toBe('judge');
  });

  it('time-out goes to judging when judgeOnTimeout is on, at the last stage', () => {
    const g = open();
    g.judgeOnTimeout = true;
    const evs = g.update(30);
    expect(evs.some((e) => e.type === 'timeout')).toBe(true);
    expect(g.phase).toBe('judge');
    expect(g.judgeReason).toBe('timeout');
    g.award('p0');
    expect(g.scores.p0).toBe(1);
    g.undo();
    g.skip();
    expect(g.reveal?.by).toBe('timeout');
  });

  it('nothing but award and skip moves on while judging', () => {
    const g = open();
    g.showAnswer();
    expect(g.next()).toBe('wrong-phase');
    expect(g.wrong('p0')).toBe('wrong-phase');
    expect(g.undo()).toBe('wrong-phase');
    expect(g.showAnswer()).toBe('wrong-phase');
  });

  it('the last question pays double when judged too', () => {
    const g = open(2, 2);
    g.showAnswer();
    g.award('p0');
    g.next();
    g.update(1.01);
    expect(g.isFinalQuestion).toBe(true);
    g.showAnswer();
    g.award('p1');
    expect(g.scores.p1).toBe(6);
  });
});

describe('QuizGame judging in a tiebreak', () => {
  it('the pick wins the tiebreak without changing the score', () => {
    const g = new QuizGame(players(2), questions(3), TIMING, { questionCount: 1, targetRank: 2 }, seeded(1));
    g.update(1.01);
    g.showAnswer();
    g.skip(); // nobody: 0 : 0, tied for 2등
    g.next();
    expect(g.phase).toBe('tiebreak-intro');
    g.next();
    expect(g.phase).toBe('question');
    expect(g.isTiebreak).toBe(true);
    g.showAnswer();
    expect(g.award('p1')).toBe('ok');
    expect(g.reveal).toMatchObject({ by: 'correct', playerId: 'p1', tiebreak: true, judged: true });
    g.next();
    g.update(0.01);
    expect(g.phase).toBe('done');
    expect(g.results().map((r) => [r.participant.id, r.rank, r.recordLabel])).toEqual([
      ['p1', 1, '0점 · 연장 승'],
      ['p0', 2, '0점 · 연장 패'],
    ]);
  });
});

describe('QuizGame with the 진행자 창 (unchanged)', () => {
  it('award during the question reveals and moves on by itself', () => {
    const g = open();
    g.award('p0');
    expect(g.reveal?.judged).toBe(false);
    g.update(3.01);
    expect(g.phase).toBe('interlude');
  });

  it('time-out reveals and moves on by itself', () => {
    const g = open();
    g.update(26.01);
    expect(g.reveal?.by).toBe('timeout');
    g.update(3.01);
    expect(g.phase).toBe('interlude');
  });

  it('취소 after an award returns to the same question', () => {
    const g = open();
    g.update(11);
    g.award('p1');
    g.undo();
    expect(g.phase).toBe('question');
    expect(g.stage).toBe(1);
    expect(g.scores.p1).toBe(0);
  });
});
