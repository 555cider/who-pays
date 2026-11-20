import React, { useEffect, useMemo, useRef, useState } from 'react';
import { isTyping } from '../../utils/dom';
import confetti from 'canvas-confetti';
import { ChevronRight, Flame, Keyboard, SkipForward, Undo2 } from 'lucide-react';
import { GameViewProps, GameResult } from '../../types';
import { rankWord } from '../../data/betItems';
import { prefersReducedMotion } from '../../utils/motion';
import { GameMeta } from '../meta';
import { DangerPill, GameShell, useCountdown, useTimers } from '../shared/GameShell';
import { celebrate, useGameLoop, useLatest, usePlayers } from '../shared/hooks';
import { QuizGame } from './engine';
import { HostAction, HostState, useHostLinkMain } from './hostLink';
import { HostWindowButton } from './HostWindowButton';
import { QuizFinalCard, QuizInterludeCard, QuizRevealBanner, QuizStageBar, QuizTiebreakCard } from './QuizCards';
import { QuizChip, QuizChipFx, QuizScoreboard } from './QuizScoreboard';
import { quizSfx } from './sfx';
import { QuizEvent, QuizPhase, QuizQuestion, QuizReveal, QuizTiming } from './types';
import { emojiOf } from '../../data/roster';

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
  game: Pick<GameMeta, 'name' | 'emoji'>;
  goText: string;
  questions: QuizQuestion[];
  timing: QuizTiming;
  questionCount: number;
  finalMultiplier?: number;
  /** Short label for a question (초성: its category) shown on the card before it and above the prompt */
  questionLabel?: (q: QuizQuestion) => string | undefined;
  renderPrompt: (ctx: QuizPromptContext) => React.ReactNode;
}

/** Last seconds of the final stage that tick and pulse */
const URGENT_SECONDS = 3;
/** Final standings card before onFinish (ms) */
const FINAL_CARD_MS = 1700;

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

  // Loop state kept across frames: the game has finished, last second shown, urgent ticking on
  const finishedRef = useRef(false);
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
        setLive('시간 종료, 정답 공개');
        break;
      case 'skip':
        if (!e.allWrong) quizSfx.reveal();
        setLive(e.allWrong ? '모두 오답, 정답 공개' : '패스, 정답 공개');
        break;
      case 'undo':
        quizSfx.undo();
        setLive('취소, 같은 문제로 돌아감');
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
  useGameLoop(
    (dt) => {
      if (finishedRef.current) return;
      const g = game;
      const evs = g.update(dt);
      for (const e of evs) handle(e);
      if (evs.length) setSnap(read(g));
      if (g.phase === 'question') {
        const rest = timing.stageSeconds.slice(g.stage + 1).reduce((a, b) => a + b, 0);
        const left = g.stageRemaining + rest;
        progressRef.current = 1 - left / totalSeconds;
        if (fillRef.current) fillRef.current.style.width = `${(left / totalSeconds) * 100}%`;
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
        if (pauseRef.current) pauseRef.current.style.width = `${g.pauseProgress * 100}%`;
      }
    },
    started,
    0.1,
  );

  // ---- MC actions ----
  const act = (fn: (g: QuizGame) => unknown) => {
    if (!startedRef.current) return;
    fn(gameRef.current!);
  };
  const onCorrect = (id: string) => act((g) => g.award(id));
  const onWrong = (id: string) => act((g) => g.wrong(id));
  const onUnlock = (id: string) => act((g) => g.unlock(id));
  const onSkip = () => act((g) => g.skip());
  const onNext = () => act((g) => g.next());
  const onUndo = () => act((g) => g.undo());

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      // A held key must not run through several questions nobody saw
      if (ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey || isTyping(ev.target)) return;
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
        if (g.phase === 'question') onSkip();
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
    eligible: done || !snap.tiebreak || eligible.has(p.id),
    locked: snap.phase === 'question' && locked.has(p.id),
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

  const showPrompt = q && (snap.phase === 'question' || snap.phase === 'reveal');
  const questionOpen = started && snap.phase === 'question';

  // ---- 진행자 창 ----
  const revealText = snap.reveal
    ? snap.reveal.by === 'correct'
      ? `${winner?.name ?? ''} 정답${snap.reveal.tiebreak ? ' · 연장 승' : ` · +${snap.reveal.points}점`}`
      : snap.reveal.by === 'timeout'
        ? '시간 종료'
        : snap.reveal.by === 'all-wrong'
          ? '모두 오답'
          : '패스'
    : undefined;
  const hostState: HostState = {
    title: meta.name,
    emoji: meta.emoji,
    phase: snap.phase,
    started,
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
      count={count}
      goText={goText}
      onCancel={onCancel}
      status={
        <>
          {counter && (
            <span className={`text-sm font-black tabular-nums ${snap.tiebreak ? 'text-rose-700' : 'text-stone-800'}`}>
              {counter}
            </span>
          )}
          {snap.final && !done && (
            <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-600 text-white text-[11px] font-black whitespace-nowrap">
              <Flame className="w-3 h-3" aria-hidden />
              점수 {snap.multiplier}배
            </span>
          )}
        </>
      }
      danger={danger}
    >
      {/* MC buttons do not take focus on click, so Enter / Space stay with the shortcuts */}
      <div
        className="flex flex-col gap-2 sm:gap-3"
        onMouseDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) e.preventDefault();
        }}
      >
        {/* prompt card */}
        <section
          aria-label="문제"
          className={`relative rounded-[1.75rem] border-2 shadow-inner overflow-hidden p-3 sm:p-5 flex flex-col gap-3 ${
            snap.final
              ? 'border-rose-300 bg-rose-50/70'
              : snap.tiebreak
                ? 'border-stone-400 bg-stone-100'
                : 'border-amber-300/80 bg-amber-100/60'
          }`}
        >
          <div className="relative min-h-[200px] sm:min-h-[240px] flex flex-col items-center justify-center">
            {(label || (showPrompt && snap.points[snap.stage] !== undefined)) && showPrompt && (
              <div className="absolute top-0 inset-x-0 flex items-center justify-between gap-2">
                {label ? (
                  <span className="px-3 py-1 rounded-full bg-white border border-amber-300 text-amber-900 text-sm sm:text-base font-bold">
                    {label}
                  </span>
                ) : (
                  <span />
                )}
                {snap.phase === 'question' && (
                  <span
                    key={snap.stage}
                    className="px-3 py-1 rounded-full bg-stone-900 text-white text-sm sm:text-base font-black tabular-nums animate-pop-in"
                  >
                    {snap.tiebreak ? '연장 문제' : `지금 ${snap.points[snap.stage]}점`}
                  </span>
                )}
              </div>
            )}
            {showPrompt && (
              <div key={q.id} className="w-full pt-11 sm:pt-12 pb-1">
                {renderPrompt({
                  question: q,
                  stage: snap.stage,
                  stageCount: snap.points.length,
                  showAnswer: snap.phase === 'reveal',
                  progressRef,
                })}
              </div>
            )}
            {started && snap.phase === 'interlude' && q && (
              <QuizInterludeCard
                key={`il-${snap.tiebreak}-${snap.number}`}
                number={snap.number}
                tiebreak={snap.tiebreak}
                final={snap.final}
                multiplier={snap.multiplier}
                label={label}
              />
            )}
            {snap.phase === 'tiebreak-intro' && (
              <QuizTiebreakCard players={tbParticipants} title={tbTitle} sub={tbSub} />
            )}
          </div>

          {snap.phase === 'reveal' && snap.reveal && q ? (
            <QuizRevealBanner
              key={`rv-${snap.tiebreak}-${snap.number}-${snap.reveal.by}`}
              reveal={snap.reveal}
              answer={q.answer}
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
        </section>

        {/* MC controls */}
        <div className="flex flex-wrap items-center gap-2">
          {snap.phase === 'question' ? (
            <button
              type="button"
              onClick={onSkip}
              disabled={!questionOpen}
              className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 min-h-11 px-5 rounded-xl bg-white border-2 border-stone-300 text-stone-700 font-black hover:bg-stone-50 active:bg-stone-100 disabled:opacity-50 cursor-pointer"
            >
              <SkipForward className="w-4 h-4" aria-hidden />
              패스
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onNext}
                disabled={!started || done}
                className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 min-h-11 px-5 rounded-xl bg-stone-900 text-white font-black hover:bg-stone-800 active:bg-stone-700 disabled:opacity-40 cursor-pointer"
              >
                다음 문제
                <ChevronRight className="w-4 h-4" aria-hidden />
              </button>
              {snap.phase === 'reveal' && snap.canUndo && (
                <button
                  type="button"
                  onClick={onUndo}
                  className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 min-h-11 px-5 rounded-xl bg-white border-2 border-stone-300 text-stone-700 font-black hover:bg-stone-50 active:bg-stone-100 cursor-pointer"
                >
                  <Undo2 className="w-4 h-4" aria-hidden />
                  취소
                </button>
              )}
            </>
          )}
          <p className="hidden sm:block flex-1 text-xs font-bold text-stone-500 break-keep">
            {snap.phase === 'question'
              ? '외친 사람 이름을 누르면 정답, 틀리면 옆의 오답'
              : snap.phase === 'reveal'
                ? snap.canUndo
                  ? '잘못 눌렀으면 취소로 같은 문제에 돌아갑니다'
                  : '잠시 뒤 다음 문제로 넘어갑니다'
                : ''}
          </p>
          <HostWindowButton variant="bar" />
          <div className="relative hidden md:block">
            <button
              type="button"
              onClick={() => setHelp((h) => !h)}
              aria-expanded={help}
              className={`flex items-center gap-1.5 min-h-9 px-3 rounded-lg border text-xs font-bold cursor-pointer ${
                help
                  ? 'bg-stone-900 text-white border-stone-900'
                  : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50'
              }`}
            >
              <Keyboard className="w-4 h-4" aria-hidden />
              단축키
            </button>
            {help && (
              <div className="absolute right-0 bottom-full mb-2 z-30 w-64 rounded-xl bg-stone-900 text-white p-3 shadow-xl text-xs">
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
                  {[
                    ['1 – 9, 0', '자리 순서대로 정답'],
                    ['Shift + 숫자', '오답'],
                    ['Space', '패스 (공개 중엔 다음 문제)'],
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
          active={questionOpen}
          showRanks={anyScore}
          dangerLabel={done ? '당첨' : '위기'}
          fx={fx}
          keyHints
          onCorrect={onCorrect}
          onWrong={onWrong}
          onUnlock={onUnlock}
        />
      </div>

      {done && snap.results.length > 0 && <QuizFinalCard results={snap.results} targetRank={target} />}

      <p className="sr-only" aria-live="polite">
        {live}
      </p>
    </GameShell>
  );
};
