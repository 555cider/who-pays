import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { isTyping } from '../../utils/dom';
import { isGamePaused } from '../../utils/pause';
import confetti from 'canvas-confetti';
import { ChevronRight, Eye, Flame, Keyboard, SkipForward, Undo2, X } from 'lucide-react';
import { GameViewProps, GameResult } from '../../types';
import { rankWord } from '../../data/betItems';
import { prefersReducedMotion } from '../../utils/motion';
import { GameMeta } from '../meta';
import type { GameId } from '../registry';
import { DangerPill, GameShell, useCountdown, useTimers } from '../shared/GameShell';
import { celebrate, useGameLoop, useGamePaused, useLatest, usePlayers } from '../shared/hooks';
import { QuizGame } from './engine';
import { HostAction, HostState, useHostLinkMain, useHostWindowOpen } from './hostLink';
import { HostWindowButton } from './HostWindowButton';
import {
  QuizFinalCard,
  QuizInterludeCard,
  QuizJudgeBanner,
  QuizRevealBanner,
  QuizStageBar,
  QuizTiebreakCard,
} from './QuizCards';
import { QuizChip, QuizChipFx, QuizScoreboard } from './QuizScoreboard';
import { QuizBurst, QuizSign } from './QuizSign';
import { quizSfx } from './sfx';
import { QuizEvent, QuizJudgeReason, QuizPhase, QuizQuestion, QuizReveal, QuizTiming } from './types';
import { emojiOf } from '../../data/roster';
import { isTv } from '../../utils/tv';

/** What a game draws in the middle of the screen for one question */
export interface QuizPromptContext {
  question: QuizQuestion;
  stage: number;
  stageCount: number;
  /** Reveal: show the full answer */
  showAnswer: boolean;
  /** Elapsed share of this question's total hint time (0..1), updated every frame; read it in your own animation loop */
  progressRef: React.MutableRefObject<number>;
}

export interface QuizPlayProps extends GameViewProps {
  /** The game's meta: its name and emoji head the HUD and the 진행자 창 */
  game: Pick<GameMeta<GameId>, 'id' | 'name' | 'emoji'>;
  goText: string;
  questions: QuizQuestion[];
  timing: QuizTiming;
  questionCount: number;
  finalMultiplier?: number;
  /** `photo`: the prompt takes the sign's whole height, the clock and the answer (which the prompt lacks) beside it */
  layout?: 'tiles' | 'photo';
  /** Short label for a question (초성: its category), on the plate over the sign */
  questionLabel?: (q: QuizQuestion) => string | undefined;
  renderPrompt: (ctx: QuizPromptContext) => React.ReactNode;
}

/** Last seconds of the final stage that tick and pulse */
const URGENT_SECONDS = 3;
/** Final standings card before onFinish (ms) */
const FINAL_CARD_MS = 1700;
/**
 * On-screen MC controls ignore a press this soon after the last one unless an arrow key came between
 * (a remote double press must not 정답 공개 and 아무도 못 맞힘 at once)
 */
const REARM_MS = 450;
/**
 * A question just opened takes no 정답 공개 / 패스 press until its prompt is all on screen: a press meant to skip the
 * card before it (late by a moment) must not give away an answer nobody has seen.
 */
const OPEN_GRACE_MS = 800;

interface Snap {
  phase: QuizPhase;
  question: QuizQuestion | null;
  number: number;
  total: number;
  tiebreak: boolean;
  final: boolean;
  multiplier: number;
  stage: number;
  points: number[];
  scores: Record<string, number>;
  eligible: string[];
  locked: string[];
  reveal: QuizReveal | null;
  judge: QuizJudgeReason | null;
  canUndo: boolean;
  tbPlayers: string[];
  tbRanks: [number, number];
  results: GameResult[];
}

function read(g: QuizGame): Snap {
  const tb = g.tiebreakGroup;
  return {
    phase: g.phase,
    question: g.currentQuestion,
    number: g.questionNumber,
    total: g.questionTotal,
    tiebreak: g.isTiebreak,
    final: g.isFinalQuestion,
    multiplier: g.multiplier,
    stage: g.stage,
    points: Array.from({ length: g.stageCount }, (_, i) => g.pointsAt(i)),
    scores: g.scores,
    eligible: g.eligible,
    locked: g.lockedOut,
    reveal: g.reveal,
    judge: g.judgeReason,
    canUndo: g.canUndo,
    tbPlayers: tb?.players ?? [],
    tbRanks: tb?.forRanks ?? [0, 0],
    results: g.phase === 'done' ? g.results() : [],
  };
}

/**
 * Shared play screen for MC-run quizzes: interlude cards, hint-stage bar, prompt slot,
 * reveal, scoreboard with 정답/오답, MC controls and keyboard shortcuts, tiebreak and the
 * final standings card. A game supplies the questions and draws its prompt.
 *
 * With a 진행자 창 the MC knows the answer and taps who got it during the question. Without one
 * (TV with a remote, or a single browser window) the MC learns the answer with everyone:
 * 정답 공개 stops the clock, then the MC picks who shouted it first on the scoreboard or
 * 아무도 못 맞힘, and 다음 문제 moves on. Every step is one focusable button, so arrows and
 * Enter run the whole quiz.
 */
export const QuizPlay: React.FC<QuizPlayProps> = ({
  participants,
  targetRank,
  onFinish,
  onCancel,
  game: meta,
  goText,
  questions,
  timing,
  questionCount,
  finalMultiplier,
  layout = 'tiles',
  questionLabel,
  renderPrompt,
}) => {
  const { count, started } = useCountdown();
  const later = useTimers();
  const startedRef = useLatest(started);
  const onFinishRef = useLatest(onFinish);

  const n = participants.length;
  const gameRef = useRef<QuizGame | null>(null);
  if (!gameRef.current) {
    gameRef.current = new QuizGame(participants, questions, timing, { questionCount, targetRank, finalMultiplier });
  }
  const game = gameRef.current;
  const target = game.targetRank;
  const targetWord = rankWord(target, n);

  const [snap, setSnap] = useState<Snap>(() => read(game));
  const [secsLeft, setSecsLeft] = useState(0);
  const [urgent, setUrgent] = useState(false);
  const [fx, setFx] = useState<QuizChipFx | null>(null);
  const [live, setLive] = useState('');
  const [help, setHelp] = useState(false);
  const fillRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef(0);
  const pauseRef = useRef<HTMLDivElement>(null);
  const fxKey = useRef(0);
  const reduce = useMemo(prefersReducedMotion, []);

  const { byId, nameOf } = usePlayers(participants);

  // No 진행자 창: nobody knows the answer ahead, so it is shown first and judged after
  const hostOpen = useHostWindowOpen();
  const judgeFlow = isTv || !hostOpen;
  useEffect(() => {
    game.judgeOnTimeout = judgeFlow;
  }, [game, judgeFlow]);

  // Loop state kept across frames: the game has finished, last second shown, urgent ticking on
  const finishedRef = useRef(false);
  /** When the question on screen opened (OPEN_GRACE_MS) */
  const openedAt = useRef(0);
  const lastSecRef = useRef(-1);
  const lastUrgentRef = useRef(false);
  const totalSeconds = timing.stageSeconds.reduce((a, b) => a + b, 0) || 1;

  // Leaving the screen (경기 중단, finish) cuts the tails of delayed notes
  useEffect(() => () => quizSfx.cancel(), []);

  const handle = (e: QuizEvent) => {
    const g = game;
    switch (e.type) {
      case 'interlude':
        quizSfx.card(e.final);
        setLive(
          e.tiebreak ? `연장 ${e.number}` : e.final ? `마지막 문제, 점수 ${e.multiplier}배` : `${e.number}번째 문제`,
        );
        break;
      case 'question':
        lastSecRef.current = -1;
        progressRef.current = 0;
        openedAt.current = performance.now();
        break;
      case 'stage':
        quizSfx.stage();
        setLive(`${g.stagePoints}점 단계`);
        break;
      case 'correct':
        quizSfx.correct();
        fxKey.current++;
        setFx({ kind: 'correct', id: e.playerId, points: e.points, key: fxKey.current });
        setLive(`${nameOf(e.playerId)} 정답${e.tiebreak ? ', 연장 승' : `, ${e.points}점`}`);
        try {
          confetti({
            disableForReducedMotion: true,
            particleCount: 50,
            spread: 70,
            startVelocity: 32,
            origin: { y: 0.45 },
          });
        } catch {
          // ignore
        }
        break;
      case 'wrong':
        quizSfx.wrong();
        fxKey.current++;
        setFx({ kind: 'wrong', id: e.playerId, points: 0, key: fxKey.current });
        setLive(`${nameOf(e.playerId)} 오답`);
        break;
      case 'timeout':
        quizSfx.reveal();
        setLive(g.phase === 'judge' ? '시간 종료, 정답 공개. 먼저 맞힌 사람 선택' : '시간 종료, 정답 공개');
        break;
      case 'shown':
        quizSfx.reveal();
        setLive('정답 공개. 먼저 맞힌 사람 선택');
        break;
      case 'nobody':
        quizSfx.wrong();
        setLive(e.timeout ? '시간 종료, 아무도 못 맞힘' : '아무도 못 맞힘');
        break;
      case 'skip':
        if (!e.allWrong) quizSfx.reveal();
        setLive(e.allWrong ? '모두 오답, 정답 공개' : '패스, 정답 공개');
        break;
      case 'undo':
        quizSfx.undo();
        setLive(e.reveal.judged ? '취소, 맞힌 사람 다시 선택' : '취소, 같은 문제로 돌아감');
        break;
      case 'tiebreak':
        quizSfx.tiebreak();
        setLive(`연장전, ${e.players.map(nameOf).join(', ')}`);
        break;
      case 'finish':
        finishedRef.current = true;
        later(() => celebrate({ particles: 90, originY: 0.6, spread: 80 }), 150);
        later(() => onFinishRef.current(g.results()), FINAL_CARD_MS);
        break;
      default:
        break;
    }
  };

  // game and timing are fixed for the lifetime of this screen
  /** Runs the game's events and puts its state on screen */
  const step = (dt: number) => {
    const g = game;
    const evs = g.update(dt);
    for (const e of evs) handle(e);
    if (evs.length) setSnap(read(g));
  };

  useGameLoop(
    (dt) => {
      if (finishedRef.current) return;
      const g = game;
      step(dt);
      if (g.phase === 'question') {
        const rest = timing.stageSeconds.slice(g.stage + 1).reduce((a, b) => a + b, 0);
        const left = g.stageRemaining + rest;
        progressRef.current = 1 - left / totalSeconds;
        if (fillRef.current) fillRef.current.style.transform = `scaleX(${left / totalSeconds})`;
        const sec = Math.ceil(g.stageRemaining);
        const isUrgent = g.isLastStage && g.stageRemaining <= URGENT_SECONDS;
        if (sec !== lastSecRef.current) {
          lastSecRef.current = sec;
          setSecsLeft(sec);
          if (isUrgent && sec > 0) quizSfx.tick(sec === 1);
        }
        if (isUrgent !== lastUrgentRef.current) {
          lastUrgentRef.current = isUrgent;
          setUrgent(isUrgent);
        }
      } else {
        if (lastUrgentRef.current) {
          lastUrgentRef.current = false;
          setUrgent(false);
        }
        if (pauseRef.current) pauseRef.current.style.transform = `scaleX(${g.pauseProgress})`;
      }
    },
    started,
    0.1,
  );

  // ---- MC actions ----
  const act = (fn: (g: QuizGame) => unknown) => {
    if (!startedRef.current) return;
    fn(gameRef.current!);
    // On screen within this press, not at the next frame: a slow frame must not leave a stale control
    // (a chip already picked) under the next press
    if (!finishedRef.current) step(0);
  };
  const onCorrect = (id: string) => act((g) => g.award(id));
  const armedAt = useRef(0);
  /** False while a press of an on-screen MC control is too close to the previous one */
  const arm = () => {
    const now = performance.now();
    if (now < armedAt.current) return false;
    armedAt.current = now + REARM_MS;
    return true;
  };
  const onWrong = (id: string) => act((g) => g.wrong(id));
  const onUnlock = (id: string) => act((g) => g.unlock(id));
  const onSkip = () => act((g) => g.skip());
  const onNext = () => act((g) => g.next());
  const onShow = () => act((g) => g.showAnswer());

  // ---- focus (remote) ----
  // The main button is one element whose job follows the phase, so focus stays on it. When the
  // focused control goes away (a chip after its pick, 취소 after use) focus moves to the main button
  // instead of dropping to the page.
  const rootRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLButtonElement>(null);
  const lastFocus = useRef<HTMLElement | null>(null);
  /** Chip to focus once it can take the pick again (after 취소 of a judged pick) */
  const wantChip = useRef<string | null>(null);

  const onUndo = () => {
    const g = gameRef.current!;
    const r = g.reveal;
    if (r?.judged && r.playerId && rootRef.current?.contains(document.activeElement)) wantChip.current = r.playerId;
    act((gg) => gg.undo());
  };

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      // A held key must not run through several questions nobody saw; keys under a dialog (게임 방법) stay there
      if (ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey || isTyping(ev.target) || isGamePaused()) return;
      // Moving to another control between two presses means they were meant, not a double press
      if (ev.key.startsWith('Arrow')) armedAt.current = 0;
      const g = gameRef.current!;
      // Windows drops Shift on NumLock'd numpad keys (Shift+Numpad1 arrives as End without shiftKey),
      // so a numpad key that doesn't produce a digit is ignored instead of being read as 정답.
      const numpad = /^Numpad(\d)$/.exec(ev.code);
      const digit = /^Digit(\d)$/.exec(ev.code) ?? (numpad && /^\d$/.test(ev.key) ? numpad : null);
      if (numpad && !digit) return;
      if (digit) {
        const d = Number(digit[1]);
        const p = participants[d === 0 ? 9 : d - 1];
        if (!p) return;
        ev.preventDefault();
        act((gg) => (ev.shiftKey ? gg.wrong(p.id) : gg.award(p.id)));
        return;
      }
      const t = ev.target as HTMLElement | null;
      // A button reached with Tab keeps its own Space/Enter; one focused by a mouse click does not.
      const ownKey = t?.tagName === 'BUTTON' && t.matches(':focus-visible');
      if (ev.code === 'Space') {
        if (ownKey) return;
        ev.preventDefault();
        // Without a 진행자 창, Space is the main button: 정답 공개, then 아무도 못 맞힘, then 다음 문제
        if (judgeFlowRef.current) runMainRef.current();
        else if (g.phase === 'question') onSkip();
        else onNext();
      } else if (ev.key === 'Enter') {
        if (ownKey) return;
        ev.preventDefault();
        onNext();
      } else if (ev.key === 'Backspace') {
        ev.preventDefault();
        onUndo();
      } else if (ev.key === '?') {
        setHelp((h) => !h);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // participants are fixed for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- derived ----
  const scoreList = participants.map((p) => snap.scores[p.id] ?? 0);
  const anyScore = scoreList.some((s) => s > 0);
  const top = Math.max(0, ...scoreList);
  const done = snap.phase === 'done';
  const finalRank: Record<string, number> = {};
  for (const r of snap.results) finalRank[r.participant.id] = r.rank;

  const rankOf = (s: number) => 1 + scoreList.filter((x) => x > s).length;
  const tiedCount = (s: number) => scoreList.filter((x) => x === s).length;
  const dangerIds = new Set<string>();
  if (done) {
    for (const p of participants) if (finalRank[p.id] === target) dangerIds.add(p.id);
  } else if (snap.tbPlayers.length) {
    snap.tbPlayers.forEach((id) => dangerIds.add(id));
  } else if (anyScore && n > 1) {
    participants.forEach((p, i) => {
      const r = rankOf(scoreList[i]);
      if (r <= target && target < r + tiedCount(scoreList[i])) dangerIds.add(p.id);
    });
    if (dangerIds.size === n) dangerIds.clear();
  }

  const eligible = new Set(snap.eligible);
  const locked = new Set(snap.locked);
  const chips: QuizChip[] = participants.map((p, i) => ({
    participant: p,
    score: scoreList[i],
    rank: done ? (finalRank[p.id] ?? rankOf(scoreList[i])) : rankOf(scoreList[i]),
    leader: anyScore && scoreList[i] === top && (!done || finalRank[p.id] === 1),
    danger: n > 1 && dangerIds.has(p.id),
    alarm: snap.tiebreak || dangerIds.size <= n / 2,
    eligible: done || !snap.tiebreak || eligible.has(p.id),
    // A 오답 stays shown (and the chip out of the pick) while judging
    locked: (snap.phase === 'question' || snap.phase === 'judge') && locked.has(p.id),
  }));

  const q = snap.question;
  const label = q ? questionLabel?.(q) : undefined;
  const winner = snap.reveal?.playerId ? byId.get(snap.reveal.playerId) : undefined;
  const tbParticipants = snap.tbPlayers.flatMap((id) => byId.get(id) ?? []);
  const tbTitle = `연장전 · ${targetWord} 결정`;
  const tbSub =
    snap.tbRanks[0] === target
      ? `먼저 맞히는 사람이 ${target}등`
      : snap.tbRanks[1] === target
        ? `맞힌 사람부터 빠져나가고, 끝까지 남으면 ${targetWord}`
        : `맞히는 순서대로 ${snap.tbRanks[0]}등부터, ${target}등째로 맞힌 사람이 ${target}등`;

  const counter = snap.tiebreak
    ? snap.number > 0
      ? `연장 ${snap.number}`
      : '연장전'
    : snap.total
      ? `${Math.max(1, snap.number)} / ${snap.total}`
      : '';
  const dangerNames = participants.filter((p) => dangerIds.has(p.id)).map((p) => p.name);
  let danger: React.ReactNode = null;
  if (done && dangerNames.length) danger = <DangerPill locked label="당첨 확정:" name={dangerNames[0]} />;
  else if (dangerNames.length && started)
    danger = (
      <DangerPill
        locked={false}
        pulse={snap.tiebreak && !reduce}
        label={`${targetWord} 위기:`}
        name={dangerNames.length <= 2 ? dangerNames.join(', ') : `${dangerNames.length}명`}
      />
    );

  const judging = snap.phase === 'judge';
  const showPrompt = q && (snap.phase === 'question' || judging || snap.phase === 'reveal');
  const questionOpen = started && snap.phase === 'question';

  // The main button's job in this phase
  const main: { kind: string; label: string; icon: React.ReactNode; dark: boolean; on: boolean; run: () => void } =
    snap.phase === 'question'
      ? judgeFlow
        ? {
            kind: 'show',
            label: '정답 공개',
            icon: <Eye aria-hidden />,
            dark: true,
            on: questionOpen,
            run: onShow,
          }
        : {
            kind: 'skip',
            label: '패스',
            icon: <SkipForward aria-hidden />,
            dark: false,
            on: questionOpen,
            run: onSkip,
          }
      : snap.phase === 'interlude' || snap.phase === 'tiebreak-intro'
        ? // While a card is up the button says what it does (skip the card), never what comes after it
          {
            kind: 'start',
            label: snap.phase === 'tiebreak-intro' || snap.tiebreak ? '연장 시작' : '문제 시작',
            icon: null,
            dark: true,
            on: started,
            run: onNext,
          }
        : judging
          ? {
              kind: 'nobody',
              label: '아무도 못 맞힘',
              icon: <X aria-hidden />,
              dark: false,
              on: started,
              run: onSkip,
            }
          : { kind: 'next', label: '다음 문제', icon: null, dark: true, on: started && !done, run: onNext };
  const runMain = () => {
    if (!main.on) return;
    if ((main.kind === 'show' || main.kind === 'skip') && performance.now() < openedAt.current + OPEN_GRACE_MS) return;
    if (!arm()) return;
    main.run();
  };
  const runMainRef = useLatest(runMain);
  const judgeFlowRef = useLatest(judgeFlow);
  const onPick = (id: string) => {
    if (arm()) onCorrect(id);
  };
  const onUndoPress = () => {
    if (arm()) onUndo();
  };
  const undoShown = snap.phase === 'reveal' && snap.canUndo;

  // Focus handling is for the remote. With a 진행자 창 the MC is on a keyboard, and a focused main
  // button would turn Enter (다음 문제) into 패스 during a question.
  // First focus on the main button. A layout effect, so it lands before GameShell's own arrival focus (the HUD bar),
  // which keeps a focus the game already placed.
  useLayoutEffect(() => {
    if (judgeFlow && document.activeElement === document.body) mainRef.current?.focus();
    // only on arrival
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // A 진행자 창 found after arrival (it answers within a second) takes the keys back
  useEffect(() => {
    if (!judgeFlow && document.activeElement === mainRef.current) mainRef.current?.blur();
  }, [judgeFlow]);
  // After every change: hand focus on when its control went away
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || !judgeFlow) return;
    const want = wantChip.current;
    if (want) {
      const chip = root.querySelector<HTMLButtonElement>(`[data-chip="${CSS.escape(want)}"]`);
      if (chip && !chip.disabled) {
        wantChip.current = null;
        chip.focus();
        return;
      }
      if (snap.phase !== 'reveal') wantChip.current = null;
    }
    const last = lastFocus.current;
    if (!last) return;
    const a = document.activeElement;
    const gone =
      !last.isConnected ||
      (last as HTMLButtonElement).disabled ||
      last.closest('[aria-hidden="true"]') !== null ||
      getComputedStyle(last).visibility === 'hidden';
    if (gone && (a === document.body || a === last || a === null)) mainRef.current?.focus();
  });

  // ---- 진행자 창 ----
  const revealText = snap.reveal
    ? snap.reveal.by === 'correct'
      ? `${winner?.name ?? ''} 정답${snap.reveal.tiebreak ? ' · 연장 승' : ` · +${snap.reveal.points}점`}`
      : snap.reveal.by === 'timeout'
        ? '시간 종료'
        : snap.reveal.by === 'all-wrong'
          ? '모두 오답'
          : snap.reveal.by === 'nobody'
            ? '아무도 못 맞힘'
            : '패스'
    : undefined;
  const hostState: HostState = {
    title: meta.name,
    emoji: meta.emoji,
    phase: snap.phase,
    started,
    paused: useGamePaused(),
    counter,
    tiebreak: snap.tiebreak,
    final: snap.final,
    multiplier: snap.multiplier,
    label,
    answer: q?.answer,
    hint: q?.prompt.kind === 'chosung' ? q.prompt.hint : undefined,
    points: snap.points[snap.stage],
    secsLeft,
    canUndo: snap.canUndo,
    revealText,
    tiebreakText: snap.phase === 'tiebreak-intro' ? `${tbTitle}: ${tbSub}` : undefined,
    players: chips.map((c) => ({
      id: c.participant.id,
      name: c.participant.name,
      emoji: emojiOf(c.participant),
      score: c.score,
      rank: c.rank,
      danger: c.danger,
      eligible: c.eligible,
      locked: c.locked,
    })),
  };
  useHostLinkMain(hostState, (a: HostAction, id?: string) => {
    // As this window's own keys: nothing moves under a dialog
    if (isGamePaused()) return;
    if (a === 'space') {
      if (gameRef.current!.phase === 'question') onSkip();
      else onNext();
    } else if (a === 'skip') onSkip();
    else if (a === 'next') onNext();
    else if (a === 'undo') onUndo();
    else if (id) (a === 'award' ? onCorrect : a === 'wrong' ? onWrong : onUnlock)(id);
  });

  return (
    <GameShell
      game={meta}
      mood={
        done
          ? 'win'
          : urgent && (snap.final || snap.tiebreak)
            ? 'tense'
            : snap.final || snap.tiebreak
              ? 'final'
              : 'calm'
      }
      count={count}
      goText={goText}
      onCancel={onCancel}
      status={
        <>
          {counter && <span className="stage-chip">{counter}</span>}
          {snap.final && !done && (
            <span className="stage-chip" data-tone="final">
              <Flame className="w-[1em] h-[1em]" aria-hidden />
              점수 {snap.multiplier}배
            </span>
          )}
        </>
      }
      danger={danger}
    >
      {/* MC buttons do not take focus on click, so Enter / Space stay with the shortcuts */}
      <div
        ref={rootRef}
        className="quiz"
        onMouseDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) e.preventDefault();
        }}
        onFocus={(e) => {
          lastFocus.current = e.target as HTMLElement;
        }}
      >
        <QuizSign
          label="문제"
          tone={snap.final && !done ? 'final' : snap.tiebreak && !done ? 'tiebreak' : 'plain'}
          plate={started && !done ? label : undefined}
        >
          <div className="quiz-play-screen" data-layout={layout}>
            <div className="quiz-prompt">
              {showPrompt && (
                <React.Fragment key={q.id}>
                  {renderPrompt({
                    question: q,
                    stage: snap.stage,
                    stageCount: snap.points.length,
                    showAnswer: judging || snap.phase === 'reveal',
                    progressRef,
                  })}
                </React.Fragment>
              )}
            </div>
            {/* Fixed height: the clock, judging and reveal swap here without moving the prompt */}
            <div className="quiz-foot">
              {judging && snap.judge && q ? (
                <QuizJudgeBanner
                  key={`jg-${snap.tiebreak}-${snap.number}-${snap.judge}`}
                  reason={snap.judge}
                  answer={layout === 'photo' ? q.answer : undefined}
                  points={snap.points[snap.stage] ?? 0}
                  tiebreak={snap.tiebreak}
                />
              ) : snap.phase === 'reveal' && snap.reveal && q ? (
                <QuizRevealBanner
                  key={`rv-${snap.tiebreak}-${snap.number}-${snap.reveal.by}`}
                  reveal={snap.reveal}
                  answer={layout === 'photo' ? q.answer : undefined}
                  winner={winner}
                  progressRef={pauseRef}
                />
              ) : (
                <div className={snap.phase === 'question' ? '' : 'invisible'} aria-hidden={snap.phase !== 'question'}>
                  <QuizStageBar
                    seconds={timing.stageSeconds}
                    labels={snap.tiebreak ? snap.points.map(() => '') : snap.points.map((p) => `${p}점`)}
                    stage={snap.stage}
                    secsLeft={secsLeft}
                    urgent={urgent}
                    reduceMotion={reduce}
                    fillRef={fillRef}
                  />
                </div>
              )}
            </div>
          </div>
          {showPrompt && snap.phase === 'question' && snap.points[snap.stage] !== undefined && (
            <QuizBurst key={snap.stage}>{snap.tiebreak ? '연장' : `${snap.points[snap.stage]}점`}</QuizBurst>
          )}
          {started && snap.phase === 'interlude' && q && (
            <QuizInterludeCard
              key={`il-${snap.tiebreak}-${snap.number}`}
              number={snap.number}
              tiebreak={snap.tiebreak}
              final={snap.final}
              multiplier={snap.multiplier}
            />
          )}
          {snap.phase === 'tiebreak-intro' && <QuizTiebreakCard players={tbParticipants} title={tbTitle} sub={tbSub} />}
          {done && snap.results.length > 0 && <QuizFinalCard results={snap.results} targetRank={target} />}
        </QuizSign>

        {/* MC controls: the main button keeps its place and focus while its job changes */}
        <div className="quiz-desk">
          <button
            ref={mainRef}
            type="button"
            onClick={runMain}
            aria-disabled={!main.on}
            data-main={main.dark || undefined}
            data-wide
            className={`quiz-btn flex-1 sm:flex-none ${done ? 'opacity-0!' : ''}`}
          >
            {main.icon}
            {main.label}
            {main.kind === 'next' && <ChevronRight aria-hidden />}
          </button>
          <button
            type="button"
            onClick={onUndoPress}
            tabIndex={undoShown ? 0 : -1}
            aria-hidden={!undoShown}
            className={`quiz-btn flex-1 sm:flex-none ${undoShown ? '' : 'invisible'}`}
          >
            <Undo2 aria-hidden />
            취소
          </button>
          <p className="hidden sm:block flex-1 min-w-0 text-sm font-bold text-white/80 text-right break-keep">
            {judgeFlow
              ? snap.phase === 'question'
                ? '누가 외치면 정답 공개'
                : judging
                  ? '먼저 맞힌 사람을 점수판에서 선택, 없으면 아무도 못 맞힘'
                  : snap.phase === 'reveal'
                    ? snap.canUndo
                      ? '잘못 골랐으면 취소로 다시 선택'
                      : '잠시 뒤 다음 문제로 넘어갑니다'
                    : ''
              : snap.phase === 'question'
                ? '외친 사람 이름을 누르면 정답, 틀리면 아래 오답'
                : snap.phase === 'reveal'
                  ? snap.canUndo
                    ? '잘못 눌렀으면 취소로 같은 문제에 돌아갑니다'
                    : '잠시 뒤 다음 문제로 넘어갑니다'
                  : ''}
          </p>
          <HostWindowButton variant="bar" />
          {/* No keyboard on a TV remote */}
          <div className={`relative hidden ${isTv ? '' : 'md:block'}`}>
            <button
              type="button"
              onClick={() => setHelp((h) => !h)}
              aria-expanded={help}
              data-small
              className="quiz-btn"
            >
              <Keyboard aria-hidden />
              단축키
            </button>
            {help && (
              <div className="absolute right-0 bottom-full mb-2 z-30 w-80 rounded-xl bg-stone-950 border border-white/30 text-white p-3 shadow-xl text-xs">
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
                  {[
                    ['1 – 9, 0', '자리 순서대로 정답'],
                    ['Shift + 숫자', '오답'],
                    judgeFlow
                      ? ['Space', '정답 공개, 공개 중엔 아무도 못 맞힘·다음 문제']
                      : ['Space', '패스 (공개 중엔 다음 문제)'],
                    ['Enter', '다음 문제'],
                    ['Backspace', '취소'],
                  ].map(([k, v]) => (
                    <React.Fragment key={k}>
                      <dt className="font-black text-amber-300 whitespace-nowrap">{k}</dt>
                      <dd className="font-semibold">{v}</dd>
                    </React.Fragment>
                  ))}
                </dl>
              </div>
            )}
          </div>
        </div>

        <QuizScoreboard
          chips={chips}
          active={questionOpen && !judgeFlow}
          judging={started && judging}
          wrongButtons={!judgeFlow}
          cheerId={snap.reveal?.playerId}
          tiebreak={snap.tiebreak && !done}
          done={done}
          showRanks={anyScore}
          fx={fx}
          keyHints={!isTv}
          onCorrect={onPick}
          onWrong={onWrong}
          onUnlock={onUnlock}
        />
      </div>

      <p className="sr-only" aria-live="polite">
        {live}
      </p>
    </GameShell>
  );
};
