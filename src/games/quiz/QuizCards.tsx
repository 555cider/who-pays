import React, { useEffect, useRef } from 'react';
import { Flame, Swords, Timer, TriangleAlert } from 'lucide-react';
import { Participant, GameResult } from '../../types';
import { MemberCharacter } from '../../components/character/MemberCharacter';
import { popIn } from './motion';
import { QuizReveal } from './types';
import { emojiOf } from '../../data/roster';

/**
 * Hint-stage bar: the whole question time drains from the right. Segments are laid out with
 * the first stage on the right, so the edge of the fill always sits in the stage whose points
 * a correct answer gets now. The fill width is driven by the parent through `fillRef`.
 */
export const QuizStageBar: React.FC<{
  seconds: number[];
  /** Text inside each stage segment (e.g. 3점) */
  labels: string[];
  stage: number;
  secsLeft: number;
  urgent: boolean;
  reduceMotion: boolean;
  fillRef: React.Ref<HTMLDivElement>;
}> = ({ seconds, labels, stage, secsLeft, urgent, reduceMotion, fillRef }) => {
  const total = seconds.reduce((a, b) => a + b, 0) || 1;
  const order = seconds.map((s, i) => ({ s, i })).reverse();
  return (
    <div className="flex items-center gap-2 sm:gap-3">
      <div className="relative flex-1 h-9 sm:h-10 rounded-xl bg-stone-200/80 overflow-hidden" role="presentation">
        <div
          ref={fillRef}
          className={`absolute inset-y-0 left-0 ${urgent ? 'bg-rose-400' : 'bg-amber-300'}`}
          style={{ width: '100%' }}
        />
        <div className="absolute inset-0 flex">
          {order.map(({ s, i }) => (
            <div
              key={i}
              className="relative h-full flex items-center justify-center border-r-2 last:border-r-0 border-white/80"
              style={{ width: `${(s / total) * 100}%` }}
            >
              <span
                className={`text-xs sm:text-sm tabular-nums transition-all ${
                  i === stage
                    ? 'font-black text-stone-900 scale-110'
                    : i < stage
                      ? 'font-bold text-stone-400'
                      : 'font-bold text-stone-600'
                }`}
              >
                {labels[i]}
              </span>
            </div>
          ))}
        </div>
      </div>
      <div
        role="timer"
        aria-label={`이 단계 남은 시간 ${secsLeft}초`}
        className={`shrink-0 w-12 h-9 sm:w-14 sm:h-10 rounded-xl flex items-center justify-center gap-0.5 font-black tabular-nums text-lg sm:text-xl ${
          urgent
            ? `bg-rose-600 text-white ${reduceMotion ? '' : 'animate-pulse'}`
            : 'bg-white border border-amber-200 text-stone-800'
        }`}
      >
        <Timer className="w-3.5 h-3.5 sm:w-4 sm:h-4 opacity-70" aria-hidden />
        {secsLeft}
      </div>
    </div>
  );
};

/** Card before a question: "4번째 문제 · 음식", the final one announces the multiplier */
export const QuizInterludeCard: React.FC<{
  number: number;
  tiebreak: boolean;
  final: boolean;
  multiplier: number;
  label?: string;
}> = ({ number, tiebreak, final, multiplier, label }) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => popIn(ref.current), []);
  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center p-4">
      <div
        ref={ref}
        className={`flex flex-col items-center gap-2 sm:gap-3 px-6 py-5 sm:px-12 sm:py-8 rounded-3xl border-4 shadow-xl text-center ${
          final
            ? 'bg-rose-600 border-rose-200 text-white'
            : tiebreak
              ? 'bg-stone-900 border-amber-400 text-white'
              : 'bg-white border-amber-300 text-stone-900'
        }`}
      >
        {final && (
          <span className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-white text-rose-700 text-sm sm:text-base font-black">
            <Flame className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden />
            점수 {multiplier}배
          </span>
        )}
        <span className="text-4xl sm:text-6xl font-black leading-tight break-keep">
          {final ? '마지막 문제' : tiebreak ? `연장 ${number}` : `${number}번째 문제`}
        </span>
        {label && (
          <span
            className={`px-3 py-1 rounded-full text-base sm:text-xl font-bold ${
              final
                ? 'bg-rose-500 text-white'
                : tiebreak
                  ? 'bg-amber-400 text-stone-900'
                  : 'bg-amber-100 text-amber-900'
            }`}
          >
            {label}
          </span>
        )}
      </div>
    </div>
  );
};

/** 연장전 announcement with the tied players */
export const QuizTiebreakCard: React.FC<{ players: Participant[]; title: string; sub: string }> = ({
  players,
  title,
  sub,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => popIn(ref.current), []);
  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center p-3">
      <div
        ref={ref}
        className="w-full sm:w-auto flex flex-col items-center gap-2 sm:gap-3 px-4 py-5 sm:px-10 sm:py-7 rounded-3xl bg-stone-900 border-4 border-amber-400 text-white shadow-xl text-center"
      >
        <span className="flex items-center gap-2 text-3xl sm:text-5xl font-black break-keep">
          <Swords className="w-7 h-7 sm:w-10 sm:h-10 text-amber-400" aria-hidden />
          {title}
        </span>
        <ul className="flex flex-wrap justify-center gap-x-3 gap-y-2 py-1">
          {players.map((p) => (
            <li key={p.id} className="flex flex-col items-center gap-0.5 w-16 sm:w-20">
              <MemberCharacter participant={p} size="md" isRunning showDust={false} />
              <span className="w-full truncate text-xs sm:text-sm font-bold text-amber-100">{p.name}</span>
            </li>
          ))}
        </ul>
        <span className="text-sm sm:text-base font-bold text-amber-200 break-keep">{sub}</span>
      </div>
    </div>
  );
};

/** Under the prompt once the answer is out: who got it, or why nobody did */
export const QuizRevealBanner: React.FC<{
  reveal: QuizReveal;
  answer: string;
  winner?: Participant;
  progressRef: React.Ref<HTMLDivElement>;
}> = ({ reveal, answer, winner, progressRef }) => {
  const ref = useRef<HTMLDivElement>(null);
  const stampRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    popIn(ref.current);
    popIn(stampRef.current, 120);
  }, []);
  const correct = reveal.by === 'correct' && winner;
  const why = reveal.by === 'skip' ? '패스' : reveal.by === 'all-wrong' ? '모두 오답' : '시간 종료';
  return (
    <div
      ref={ref}
      className={`relative overflow-hidden flex items-center gap-3 sm:gap-4 rounded-2xl border-2 px-3 py-2 sm:px-5 sm:py-3 min-h-[76px] sm:min-h-[96px] ${
        correct ? 'bg-emerald-50 border-emerald-400' : 'bg-stone-50 border-stone-300'
      }`}
    >
      {correct ? (
        <div className="shrink-0">
          <MemberCharacter participant={winner} size="lg" isRunning mood="happy" showDust={false} />
        </div>
      ) : null}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span
            ref={stampRef}
            className={`inline-block px-2.5 py-0.5 rounded-lg text-xl sm:text-3xl font-black -rotate-3 ${
              correct ? 'bg-emerald-600 text-white' : 'bg-stone-700 text-white'
            }`}
          >
            {correct ? '정답!' : '정답 공개'}
          </span>
          <span
            className={`text-base sm:text-xl font-black break-keep ${correct ? 'text-emerald-800' : 'text-stone-600'}`}
          >
            {correct ? `${winner.name} ${reveal.tiebreak ? '연장 승' : `+${reveal.points}점`}` : why}
          </span>
        </div>
        <div className="mt-1 text-sm sm:text-lg font-bold text-stone-600 break-keep">
          정답 <span className="text-stone-900 font-black">{answer}</span>
        </div>
      </div>
      <div className="absolute left-0 bottom-0 h-1 w-full bg-black/5" aria-hidden>
        <div
          ref={progressRef}
          className={`h-full ${correct ? 'bg-emerald-400' : 'bg-stone-400'}`}
          style={{ width: '0%' }}
        />
      </div>
    </div>
  );
};

/** Short final standings before the app's result screen */
export const QuizFinalCard: React.FC<{ results: GameResult[]; targetRank: number }> = ({ results, targetRank }) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => popIn(ref.current), []);
  const two = results.length > 6;
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-3 overflow-y-auto">
      <div
        ref={ref}
        className={`my-auto w-full ${two ? 'max-w-2xl' : 'max-w-lg'} rounded-3xl bg-white border-4 border-amber-300 shadow-2xl p-4 sm:p-6`}
      >
        <h2 className="text-center text-2xl sm:text-3xl font-black text-stone-900">최종 순위</h2>
        <ol className={`mt-3 grid gap-1.5 ${two ? 'sm:grid-cols-2' : ''}`}>
          {results.map((r) => {
            const hot = r.rank === targetRank;
            return (
              <li
                key={r.participant.id}
                className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-sm ${
                  hot ? 'bg-rose-600 text-white ring-2 ring-rose-300' : r.rank === 1 ? 'bg-amber-100' : 'bg-stone-50'
                }`}
              >
                <span
                  className={`w-8 shrink-0 text-center font-black tabular-nums ${hot ? 'text-white' : 'text-stone-500'}`}
                >
                  {r.rank}등
                </span>
                <span aria-hidden>{emojiOf(r.participant)}</span>
                <span className="flex-1 min-w-0 truncate font-bold">{r.participant.name}</span>
                <span className={`shrink-0 text-xs font-bold ${hot ? 'text-rose-100' : 'text-stone-500'}`}>
                  {r.recordLabel}
                </span>
                {hot && (
                  <span className="shrink-0 flex items-center gap-0.5 px-1.5 py-px rounded-full bg-white text-rose-700 text-[11px] font-black">
                    <TriangleAlert className="w-3 h-3" aria-hidden />
                    당첨
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
};
