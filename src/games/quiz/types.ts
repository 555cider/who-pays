/**
 * Shared contract for MC-run quiz games (초성 퀴즈, 인물 퀴즈, later ones).
 *
 * One shared screen, answers are shouted out loud, and the MC taps who got it.
 * The engine (./engine.ts) is pure TS like every other engine (README 「엔진 규칙」):
 * time only through update(dt), all randomness through an injected rng, MC actions are methods.
 */

/** What the screen shows for one question. The answer itself is never part of the prompt. */
export type QuizPrompt =
  | {
      kind: 'chosung';
      category: string;
      /** text shown when a letter is revealed comes from the answer */ hint?: string;
    }
  | { kind: 'photo'; photoId: string };

export interface QuizQuestion {
  id: string;
  prompt: QuizPrompt;
  /** Canonical answer shown on reveal */
  answer: string;
}

/**
 * Hint stages: a question starts at stage 0 and moves up as time passes
 * (초성: more letters revealed; 인물: less mosaic). Points for a correct answer
 * depend on the stage it was given at.
 */
export interface QuizTiming {
  /** Seconds spent on each stage before moving to the next */
  stageSeconds: number[];
  /** Points for a correct answer at stage i (same length as stageSeconds) */
  stagePoints: number[];
  /** Seconds the answer stays on screen after it is revealed */
  revealSeconds: number;
  /** Card before each question (number · category); default 1.2 */
  interludeSeconds?: number;
}

/**
 * judge: the answer is on screen and the MC picks who shouted it first (or nobody). Used when the MC has no
 * 진행자 창 and so learns the answer together with everyone else; time stands still until the pick.
 */
export type QuizPhase = 'interlude' | 'question' | 'judge' | 'reveal' | 'tiebreak-intro' | 'done';

/** How the answer got on screen for judging: the MC showed it, or time ran out */
export type QuizJudgeReason = 'shown' | 'timeout';

/** Why the answer is on screen */
export type QuizRevealBy = 'correct' | 'timeout' | 'skip' | 'all-wrong' | 'nobody';

export interface QuizReveal {
  by: QuizRevealBy;
  /** Who answered (by === 'correct') */
  playerId?: string;
  /** Points given (multiplier included); 0 in a tiebreak question (tiebreak wins do not change the score) */
  points: number;
  stage: number;
  tiebreak: boolean;
  /** Picked after judging: stays until 다음 문제, and 취소 goes back to judging */
  judged: boolean;
}

/** How a player's final rank was settled */
export type QuizRankBy = 'score' | 'tiebreak-win' | 'tiebreak-last' | 'draw';

export type QuizEvent =
  /** Card before a question: 1-based number (tiebreak: 연장 number), final = 점수 배수 문제 */
  | {
      type: 'interlude';
      number: number;
      total: number;
      tiebreak: boolean;
      final: boolean;
      multiplier: number;
      question: QuizQuestion;
    }
  | {
      type: 'question';
      index: number;
      total: number;
      tiebreak: boolean;
      question: QuizQuestion;
      eligible: string[];
      multiplier: number;
    }
  | { type: 'stage'; stage: number }
  | { type: 'correct'; playerId: string; points: number; stage: number; tiebreak: boolean }
  | { type: 'wrong'; playerId: string }
  | { type: 'unlock'; playerId: string }
  /** Time ran out; with judgeOnTimeout the answer is then judged instead of revealed */
  | { type: 'timeout' }
  /** The MC showed the answer for judging */
  | { type: 'shown' }
  /** Judged: nobody got it */
  | { type: 'nobody'; timeout: boolean }
  | { type: 'skip'; allWrong: boolean }
  | { type: 'undo'; reveal: QuizReveal }
  | { type: 'tiebreak'; players: string[]; forRanks: [number, number] }
  | { type: 'rank'; playerId: string; rank: number; by: QuizRankBy }
  | { type: 'finish' };

/** Result of an MC action; the matching events come out of the next update() */
export type QuizActionResult = 'ok' | 'not-eligible' | 'locked-out' | 'wrong-phase' | 'nothing-to-undo';
