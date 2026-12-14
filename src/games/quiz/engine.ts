import { Participant, GameResult } from '../../types';
import { rand, Rng, shuffle } from '../../utils/random';
import {
  QuizActionResult,
  QuizEvent,
  QuizJudgeReason,
  QuizPhase,
  QuizQuestion,
  QuizRankBy,
  QuizReveal,
  QuizTiming,
} from './types';

/**
 * MC-run quiz (초성 퀴즈, 인물 퀴즈). Answers are shouted out loud; the MC tells the engine
 * who got it (award), who answered wrong (wrong → locked out for this question), or passes.
 *
 * Flow: `questionCount` main questions. Each starts with a short card (interlude), then walks
 * through the hint stages of `timing` (points shrink with each stage), then a reveal. The last
 * main question is worth `finalMultiplier` × points. After the main round players are ranked
 * by score. Ties are broken by rng, except the tied group that contains `targetRank`: it gets
 * 연장 문제 open only to that group. Each correct tiebreak answer takes the best rank still
 * open in the group; this repeats until the targetRank holder is known, at most
 * MAX_TIEBREAKS questions (or until the pool runs out), after which rng settles the rest.
 * Tiebreak answers do not change the score; they only settle the order.
 *
 * Judging (MC without the answer ahead of time, e.g. TV with a remote): showAnswer() stops the
 * clock and puts the answer on screen; the MC then awards whoever shouted it first or calls
 * skip() for nobody. With `judgeOnTimeout` the time-out also goes to judging. A judged reveal
 * waits for next(), and undo() returns to judging.
 *
 * Questions beyond `questionCount` are the tiebreak pool.
 *
 * Pure TS, time-stepped (update(dt) → events), deterministic for a given rng.
 */

/** Most tiebreak questions in one game */
const MAX_TIEBREAKS = 5;
/** Card that announces the tiebreak before its first question (seconds) */
const TIEBREAK_INTRO = 2.6;
/** Default card before each question (seconds) */
const INTERLUDE = 1.2;

export interface QuizOptions {
  questionCount: number;
  targetRank: number;
  /** Points multiplier for the last main question (default 2; 1 = off) */
  finalMultiplier?: number;
}

export interface QuizPlayer {
  participant: Participant;
  seat: number;
  score: number;
  /** Correct answers in tiebreak questions (not part of the score) */
  tiebreakWins: number;
  rank?: number;
  rankBy?: QuizRankBy;
}

interface UndoState {
  stage: number;
  stageElapsed: number;
  lockedOut: string[];
  /** Undo returns to judging (the pick was made after the answer was shown) */
  judge: QuizJudgeReason | null;
}

export class QuizGame {
  public readonly players: QuizPlayer[];
  public phase: QuizPhase = 'interlude';
  public elapsed = 0;
  /** Time-out goes to judging instead of a timed reveal (MC has no 진행자 창); may change mid-game */
  public judgeOnTimeout = false;

  private readonly rng: Rng;
  private readonly timing: QuizTiming;
  private readonly target: number;
  private readonly finalMultiplier: number;
  private readonly main: QuizQuestion[];
  private readonly pool: QuizQuestion[];

  private question: QuizQuestion | null = null;
  /** 0-based index into main, or tiebreak number - 1 */
  private qIndex = -1;
  private tiebreak = false;
  private tbAsked = 0;
  private tbGroup: string[] = [];
  /** Best rank still open in the tiebreak group */
  private tbNextRank = 0;
  private tbRanks: [number, number] = [0, 0];

  private _stage = 0;
  private stageElapsed = 0;
  private phaseElapsed = 0;
  private locked = new Set<string>();
  private eligibleIds: string[] = [];
  private _reveal: QuizReveal | null = null;
  private _judge: QuizJudgeReason = 'shown';
  private undoState: UndoState | null = null;

  private pending: QuizEvent[] = [];
  private finishSent = false;

  constructor(
    players: Participant[],
    questions: QuizQuestion[],
    timing: QuizTiming,
    opts: QuizOptions,
    rng: Rng = rand,
  ) {
    this.rng = rng;
    this.timing = timing;
    if (!timing.stageSeconds.length || timing.stageSeconds.length !== timing.stagePoints.length) {
      throw new Error('QuizGame: stageSeconds and stagePoints must be non-empty and the same length');
    }
    this.players = players.map((participant, seat) => ({ participant, seat, score: 0, tiebreakWins: 0 }));
    const n = this.players.length;
    this.target = Math.min(Math.max(1, Math.round(opts.targetRank)), Math.max(1, n));
    this.finalMultiplier = Math.max(1, opts.finalMultiplier ?? 2);
    const count = Math.max(0, Math.min(Math.floor(opts.questionCount), questions.length));
    this.main = questions.slice(0, count);
    this.pool = questions.slice(count);

    if (n === 0) this.finish();
    else if (this.main.length === 0) this.resolveMain();
    else this.startInterlude(0, false);
  }

  // ---- getters ----

  get isFinished(): boolean {
    return this.phase === 'done';
  }

  /** The question on screen (also set during its interlude card and reveal) */
  get currentQuestion(): QuizQuestion | null {
    return this.question;
  }

  get isTiebreak(): boolean {
    return this.tiebreak;
  }

  /** 1-based number of the current question (main: 1..total, tiebreak: 1..MAX_TIEBREAKS) */
  get questionNumber(): number {
    return this.qIndex + 1;
  }

  /** Main round length */
  get questionTotal(): number {
    return this.main.length;
  }

  /** Points multiplier of the current question (finalMultiplier on the last main question) */
  get multiplier(): number {
    return this.isFinalQuestion ? this.finalMultiplier : 1;
  }

  /** The last main question, worth finalMultiplier × points (only when there are 2+ main questions) */
  get isFinalQuestion(): boolean {
    return !this.tiebreak && this.main.length >= 2 && this.qIndex === this.main.length - 1 && this.finalMultiplier > 1;
  }

  get stage(): number {
    return this._stage;
  }

  get stageCount(): number {
    return this.timing.stageSeconds.length;
  }

  /** Points a correct answer would get right now (multiplier included) */
  get stagePoints(): number {
    return this.pointsAt(this._stage);
  }

  /** Points for stage i of the current question (multiplier included) */
  pointsAt(stage: number): number {
    return (this.timing.stagePoints[stage] ?? 0) * this.multiplier;
  }

  /** Seconds left in the current stage (0 outside a question) */
  get stageRemaining(): number {
    if (this.phase !== 'question') return 0;
    return Math.max(0, (this.timing.stageSeconds[this._stage] ?? 0) - this.stageElapsed);
  }

  /** 0..1 progress through the current stage */
  get stageProgress(): number {
    if (this.phase !== 'question') return 1;
    const len = this.timing.stageSeconds[this._stage] ?? 0;
    return len > 0 ? Math.min(1, this.stageElapsed / len) : 1;
  }

  /** True during the last stage of a question */
  get isLastStage(): boolean {
    return this._stage === this.stageCount - 1;
  }

  /** 0..1 progress of the interlude, reveal or tiebreak-intro pause */
  get pauseProgress(): number {
    const len = this.pauseLength();
    return len > 0 ? Math.min(1, this.phaseElapsed / len) : 1;
  }

  /** Players who may answer the current question */
  get eligible(): string[] {
    return [...this.eligibleIds];
  }

  get lockedOut(): string[] {
    return [...this.locked];
  }

  /** Why the answer is shown (reveal phase only) */
  get reveal(): QuizReveal | null {
    return this.phase === 'reveal' ? this._reveal : null;
  }

  /** Why the answer is being judged (judge phase only) */
  get judgeReason(): QuizJudgeReason | null {
    return this.phase === 'judge' ? this._judge : null;
  }

  get canUndo(): boolean {
    return this.phase === 'reveal' && this.undoState !== null;
  }

  /** Tied players still playing the tiebreak, and the rank range they fight for */
  get tiebreakGroup(): { players: string[]; forRanks: [number, number] } | null {
    return this.tbGroup.length ? { players: [...this.tbGroup], forRanks: [...this.tbRanks] as [number, number] } : null;
  }

  get scores(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const p of this.players) out[p.participant.id] = p.score;
    return out;
  }

  get targetRank(): number {
    return this.target;
  }

  // ---- MC actions ----

  /**
   * playerId shouted the right answer: points for the current stage, then the reveal.
   * While judging, the stage is the one the clock stopped in.
   */
  award(playerId: string): QuizActionResult {
    if (this.phase !== 'question' && this.phase !== 'judge') return 'wrong-phase';
    if (!this.eligibleIds.includes(playerId)) return 'not-eligible';
    if (this.locked.has(playerId)) return 'locked-out';
    const judged = this.phase === 'judge';
    this.undoState = this.snapshot();
    const p = this.player(playerId);
    const points = this.tiebreak ? 0 : this.stagePoints;
    if (this.tiebreak) p.tiebreakWins++;
    else p.score += points;
    this.pending.push({ type: 'correct', playerId, points, stage: this._stage, tiebreak: this.tiebreak });
    this.toReveal({ by: 'correct', playerId, points, stage: this._stage, tiebreak: this.tiebreak, judged });
    return 'ok';
  }

  /** 정답 공개 for judging: stop the clock and show the answer; award() or skip() follows */
  showAnswer(): QuizActionResult {
    if (this.phase !== 'question') return 'wrong-phase';
    this.toJudge('shown');
    this.pending.push({ type: 'shown' });
    return 'ok';
  }

  /** playerId answered wrong: locked out for the rest of this question */
  wrong(playerId: string): QuizActionResult {
    if (this.phase !== 'question') return 'wrong-phase';
    if (!this.eligibleIds.includes(playerId)) return 'not-eligible';
    if (this.locked.has(playerId)) return 'locked-out';
    const before = this.snapshot();
    this.locked.add(playerId);
    this.pending.push({ type: 'wrong', playerId });
    if (this.eligibleIds.every((id) => this.locked.has(id))) {
      // Nobody left to answer: show the answer; 취소 brings this last 오답 back.
      this.undoState = before;
      this.pending.push({ type: 'skip', allWrong: true });
      this.toReveal({ by: 'all-wrong', points: 0, stage: this._stage, tiebreak: this.tiebreak, judged: false });
    }
    return 'ok';
  }

  /** Take back a 오답 given by mistake */
  unlock(playerId: string): QuizActionResult {
    if (this.phase !== 'question') return 'wrong-phase';
    if (!this.locked.has(playerId)) return 'not-eligible';
    this.locked.delete(playerId);
    this.pending.push({ type: 'unlock', playerId });
    return 'ok';
  }

  /** 패스: show the answer, nobody scores. While judging: 아무도 못 맞힘 */
  skip(): QuizActionResult {
    if (this.phase === 'judge') {
      const timeout = this._judge === 'timeout';
      this.undoState = this.snapshot();
      this.pending.push({ type: 'nobody', timeout });
      this.toReveal({
        by: timeout ? 'timeout' : 'nobody',
        points: 0,
        stage: this._stage,
        tiebreak: this.tiebreak,
        judged: true,
      });
      return 'ok';
    }
    if (this.phase !== 'question') return 'wrong-phase';
    this.undoState = this.snapshot();
    this.pending.push({ type: 'skip', allWrong: false });
    this.toReveal({ by: 'skip', points: 0, stage: this._stage, tiebreak: this.tiebreak, judged: false });
    return 'ok';
  }

  /** 다음 문제: leave the reveal, the interlude card or the tiebreak intro early (not judging: pick first) */
  next(): QuizActionResult {
    if (this.phase === 'reveal') this.advance(this.pending);
    else if (this.phase === 'interlude') this.openQuestion(this.pending);
    else if (this.phase === 'tiebreak-intro') this.startTiebreakQuestion(this.pending, false);
    else return 'wrong-phase';
    return 'ok';
  }

  /** 취소: undo the action that revealed the answer and go back to the same stage and time (or to judging) */
  undo(): QuizActionResult {
    if (this.phase !== 'reveal') return 'wrong-phase';
    const u = this.undoState;
    const r = this._reveal;
    if (!u || !r) return 'nothing-to-undo';
    if (r.by === 'correct' && r.playerId) {
      const p = this.player(r.playerId);
      if (r.tiebreak) p.tiebreakWins--;
      else p.score -= r.points;
    }
    this._stage = u.stage;
    this.stageElapsed = u.stageElapsed;
    this.locked = new Set(u.lockedOut);
    this.undoState = null;
    this._reveal = null;
    if (u.judge) this.toJudge(u.judge);
    else {
      this.phase = 'question';
      this.phaseElapsed = 0;
    }
    this.pending.push({ type: 'undo', reveal: r });
    return 'ok';
  }

  // ---- time ----

  update(dt: number): QuizEvent[] {
    const ev = this.pending;
    this.pending = [];
    if (this.phase === 'done') {
      if (!this.finishSent) {
        this.finishSent = true;
        ev.push({ type: 'finish' });
      }
      return ev;
    }
    this.elapsed += dt;

    if (this.phase === 'question') {
      this.stageElapsed += dt;
      // A long frame may cross several stages; points follow the stage the time is in.
      while (this.phase === 'question' && this.stageElapsed >= (this.timing.stageSeconds[this._stage] ?? 0)) {
        const over = this.stageElapsed - (this.timing.stageSeconds[this._stage] ?? 0);
        if (this._stage < this.stageCount - 1) {
          this._stage++;
          this.stageElapsed = over;
          ev.push({ type: 'stage', stage: this._stage });
        } else {
          ev.push({ type: 'timeout' });
          this.undoState = null;
          // A shout in the last second still counts: the MC judges it once the answer is out.
          if (this.judgeOnTimeout) {
            this.stageElapsed = this.timing.stageSeconds[this._stage] ?? 0;
            this.toJudge('timeout');
          } else
            this.toReveal({ by: 'timeout', points: 0, stage: this._stage, tiebreak: this.tiebreak, judged: false });
        }
      }
    } else {
      this.phaseElapsed += dt;
      if (this.phaseElapsed >= this.pauseLength()) {
        if (this.phase === 'reveal') this.advance(ev);
        else if (this.phase === 'interlude') this.openQuestion(ev);
        else if (this.phase === 'tiebreak-intro') this.startTiebreakQuestion(ev, false);
      }
    }

    // advance() may have finished the game during this step
    if ((this.phase as QuizPhase) === 'done' && !this.finishSent) {
      this.finishSent = true;
      ev.push({ type: 'finish' });
    }
    return ev;
  }

  results(): GameResult[] {
    return this.players
      .filter((p) => p.rank !== undefined)
      .sort((a, b) => a.rank! - b.rank!)
      .map((p) => ({
        rank: p.rank!,
        participant: p.participant,
        finishTime: this.elapsed,
        recordLabel: recordLabel(p),
      }));
  }

  // ---- internals ----

  private pauseLength(): number {
    // Judging and a judged reveal wait for the MC
    if (this.phase === 'judge') return Infinity;
    if (this.phase === 'reveal') return this._reveal?.judged ? Infinity : this.timing.revealSeconds;
    if (this.phase === 'interlude') return this.timing.interludeSeconds ?? INTERLUDE;
    if (this.phase === 'tiebreak-intro') return TIEBREAK_INTRO;
    return 0;
  }

  private player(id: string): QuizPlayer {
    return this.players.find((p) => p.participant.id === id)!;
  }

  private snapshot(): UndoState {
    return {
      stage: this._stage,
      stageElapsed: this.stageElapsed,
      lockedOut: [...this.locked],
      judge: this.phase === 'judge' ? this._judge : null,
    };
  }

  private toReveal(r: QuizReveal) {
    this._reveal = r;
    this.phase = 'reveal';
    this.phaseElapsed = 0;
  }

  private toJudge(reason: QuizJudgeReason) {
    this._judge = reason;
    this.phase = 'judge';
    this.phaseElapsed = 0;
  }

  /** Set up question `index` (main or tiebreak) behind its interlude card */
  private startInterlude(index: number, tiebreak: boolean, ev: QuizEvent[] = this.pending) {
    this.tiebreak = tiebreak;
    this.qIndex = index;
    this.question = tiebreak ? this.pool[this.tbAsked - 1] : this.main[index];
    this._stage = 0;
    this.stageElapsed = 0;
    this.phaseElapsed = 0;
    this.locked = new Set();
    this._reveal = null;
    this.undoState = null;
    this.eligibleIds = tiebreak ? [...this.tbGroup] : this.players.map((p) => p.participant.id);
    this.phase = 'interlude';
    ev.push({
      type: 'interlude',
      number: index + 1,
      total: tiebreak ? MAX_TIEBREAKS : this.main.length,
      tiebreak,
      final: this.isFinalQuestion,
      multiplier: this.multiplier,
      question: this.question,
    });
  }

  private openQuestion(ev: QuizEvent[]) {
    this.phase = 'question';
    this.phaseElapsed = 0;
    ev.push({
      type: 'question',
      index: this.qIndex,
      total: this.tiebreak ? MAX_TIEBREAKS : this.main.length,
      tiebreak: this.tiebreak,
      question: this.question!,
      eligible: [...this.eligibleIds],
      multiplier: this.multiplier,
    });
  }

  /** Leave a reveal: next main question, ranking, or the next step of the tiebreak */
  private advance(ev: QuizEvent[]) {
    const r = this._reveal;
    this.undoState = null;
    this._reveal = null;
    if (!this.tiebreak) {
      if (this.qIndex + 1 < this.main.length) this.startInterlude(this.qIndex + 1, false, ev);
      else this.resolveMain(ev);
      return;
    }
    if (r?.by === 'correct' && r.playerId) {
      this.setRank(r.playerId, this.tbNextRank++, 'tiebreak-win', ev);
      this.tbGroup = this.tbGroup.filter((id) => id !== r.playerId);
    }
    this.continueTiebreak(ev);
  }

  /** Rank by score; open a tiebreak for the tied group that holds targetRank */
  private resolveMain(ev: QuizEvent[] = this.pending) {
    const byScore = new Map<number, QuizPlayer[]>();
    for (const p of this.players) byScore.set(p.score, [...(byScore.get(p.score) ?? []), p]);
    const groups = [...byScore.entries()].sort((a, b) => b[0] - a[0]).map(([, g]) => g);
    let pos = 1;
    for (const g of groups) {
      if (g.length === 1) this.setRank(g[0].participant.id, pos, 'score', ev);
      else if (pos <= this.target && this.target < pos + g.length) {
        this.tbGroup = g.map((p) => p.participant.id);
        this.tbNextRank = pos;
        this.tbRanks = [pos, pos + g.length - 1];
      } else
        this.drawRanks(
          g.map((p) => p.participant.id),
          pos,
          ev,
        );
      pos += g.length;
    }
    if (this.tbGroup.length && this.pool.length > 0) {
      ev.push({ type: 'tiebreak', players: [...this.tbGroup], forRanks: [...this.tbRanks] as [number, number] });
      this.tiebreak = true;
      this.question = null;
      this.qIndex = -1;
      this.eligibleIds = [...this.tbGroup];
      this.locked = new Set();
      this.phase = 'tiebreak-intro';
      this.phaseElapsed = 0;
    } else if (this.tbGroup.length) this.continueTiebreak(ev);
    else this.finish();
  }

  private continueTiebreak(ev: QuizEvent[]) {
    const g = this.tbGroup;
    if (g.length === 1) {
      this.setRank(g[0], this.tbNextRank++, 'tiebreak-last', ev);
      this.tbGroup = [];
    } else if (
      g.length > 1 &&
      (this.tbNextRank > this.target || this.tbAsked >= MAX_TIEBREAKS || this.tbAsked >= this.pool.length)
    ) {
      this.drawRanks(g, this.tbNextRank, ev);
      this.tbGroup = [];
    }
    if (this.tbGroup.length) this.startTiebreakQuestion(ev, true);
    else this.finish();
  }

  /** Next tiebreak question; right after the 연장전 card it opens at once (no second card) */
  private startTiebreakQuestion(ev: QuizEvent[], withCard: boolean) {
    this.tbAsked++;
    this.startInterlude(this.tbAsked - 1, true, ev);
    if (!withCard) this.openQuestion(ev);
  }

  private drawRanks(ids: string[], from: number, ev: QuizEvent[]) {
    shuffle(ids, this.rng).forEach((id, i) => this.setRank(id, from + i, 'draw', ev));
  }

  private setRank(id: string, rank: number, by: QuizRankBy, ev: QuizEvent[]) {
    const p = this.player(id);
    p.rank = rank;
    p.rankBy = by;
    ev.push({ type: 'rank', playerId: id, rank, by });
  }

  private finish() {
    this.phase = 'done';
    this.question = null;
    this.eligibleIds = [];
    this.locked = new Set();
    this._reveal = null;
    this.undoState = null;
  }
}

function recordLabel(p: QuizPlayer): string {
  const base = `${p.score}점`;
  if (p.rankBy === 'tiebreak-win') return `${base} · 연장 승`;
  if (p.rankBy === 'tiebreak-last') return `${base} · 연장 패`;
  if (p.rankBy === 'draw') return `${base} · 추첨`;
  return base;
}
