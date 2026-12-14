import React, { useEffect, useRef } from 'react';
import { Crown, Flame, Swords, Target } from 'lucide-react';
import { Participant, GameResult } from '../../types';
import { rankWord } from '../../data/betItems';
import { StageCard } from '../stage/Stage';
import { popIn } from './motion';
import { QuizJudgeReason, QuizReveal } from './types';

/**
 * Hint-stage bar: the whole question time drains from the right. Segments are laid out with
 * the first stage on the right, so the edge of the fill always sits in the stage whose points
 * a correct answer gets now. The fill (scaleX) is driven by the parent through `fillRef`.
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
    <div className="quiz-time" data-urgent={urgent || undefined}>
      <div className="quiz-time-bar" role="presentation">
        <div ref={fillRef} className="quiz-time-fill" />
        <div className="quiz-time-steps">
          {order.map(({ s, i }) => (
            <span
              key={i}
              data-at={i === stage ? 'now' : i < stage ? 'past' : 'next'}
              style={{ width: `${(s / total) * 100}%` }}
            >
              {labels[i]}
            </span>
          ))}
        </div>
      </div>
      <div
        role="timer"
        aria-label={`이 단계 남은 시간 ${secsLeft}초`}
        className={`quiz-time-secs ${urgent && !reduceMotion ? 'animate-pulse' : ''}`}
      >
        {secsLeft}
      </div>
    </div>
  );
};

/** Before a question: "4번째 문제" written on the sign; the final one is a card announcing the multiplier */
export const QuizInterludeCard: React.FC<{
  number: number;
  tiebreak: boolean;
  final: boolean;
  multiplier: number;
}> = ({ number, tiebreak, final, multiplier }) => {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => popIn(ref.current), []);
  if (final)
    return (
      <StageCard
        tone="pay"
        title={
          <>
            <Flame aria-hidden />
            마지막 문제
          </>
        }
      >
        점수 {multiplier}배
      </StageCard>
    );
  return (
    <div className="quiz-number">
      <span ref={ref}>{tiebreak ? `연장 ${number}` : `${number}번째 문제`}</span>
    </div>
  );
};

/** 연장전 announcement; the tied players come up on the deck, so a long list is only counted here */
export const QuizTiebreakCard: React.FC<{ players: Participant[]; title: string; sub: string }> = ({
  players,
  title,
  sub,
}) => (
  <StageCard
    title={
      <>
        <Swords aria-hidden />
        {title}
      </>
    }
    sub={sub}
  >
    {players.length <= 3 ? players.map((p) => p.name).join(' · ') : `${players.length}명 동점`}
  </StageCard>
);

/** Under the prompt once the answer is out: who got it, or why nobody did */
export const QuizRevealBanner: React.FC<{
  reveal: QuizReveal;
  /** Left out when the prompt itself spells it */
  answer?: string;
  winner?: Participant;
  progressRef: React.Ref<HTMLDivElement>;
}> = ({ reveal, answer, winner, progressRef }) => {
  const stampRef = useRef<HTMLSpanElement>(null);
  useEffect(() => popIn(stampRef.current), []);
  const correct = reveal.by === 'correct' && winner;
  const why =
    reveal.by === 'skip'
      ? '패스'
      : reveal.by === 'all-wrong'
        ? '모두 오답'
        : reveal.by === 'nobody'
          ? '아무도 못 맞힘'
          : '시간 종료';
  return (
    <div className="quiz-banner" data-tone={correct ? 'correct' : 'none'}>
      <span ref={stampRef} className="quiz-stamp">
        {correct ? '정답!' : '정답 공개'}
      </span>
      {correct ? (
        <span>
          {winner.name} <span className="quiz-banner-gain">{reveal.tiebreak ? '연장 승' : `+${reveal.points}점`}</span>
        </span>
      ) : (
        <span>{why}</span>
      )}
      {answer && <span className="quiz-answer">{answer}</span>}
      {/* A judged reveal waits for 다음 문제, so it has no countdown */}
      {!reveal.judged && (
        <div className="quiz-rest" aria-hidden>
          <div ref={progressRef} />
        </div>
      )}
    </div>
  );
};

/** Under the prompt while the MC picks who got it: the answer is out, nobody has scored yet */
export const QuizJudgeBanner: React.FC<{
  reason: QuizJudgeReason;
  /** Left out when the prompt itself spells it */
  answer?: string;
  /** Points the pick gets (0 in a tiebreak) */
  points: number;
  tiebreak: boolean;
}> = ({ reason, answer, points, tiebreak }) => {
  const stampRef = useRef<HTMLSpanElement>(null);
  useEffect(() => popIn(stampRef.current), []);
  return (
    <div className="quiz-banner" data-tone="judge">
      <span ref={stampRef} className="quiz-stamp">
        {reason === 'timeout' ? '시간 종료' : '정답 공개'}
      </span>
      <span>
        먼저 맞힌 사람은? <span className="quiz-banner-gain">{tiebreak ? '연장 승' : `+${points}점`}</span>
      </span>
      {answer && <span className="quiz-answer">{answer}</span>}
    </div>
  );
};

/** Who the bet fell on, before the app's result screen; every board on the deck shows its final rank */
export const QuizFinalCard: React.FC<{ results: GameResult[]; targetRank: number }> = ({ results, targetRank }) => {
  const payer = results.find((r) => r.rank === targetRank);
  if (!payer) return null;
  const first = targetRank === 1;
  return (
    <StageCard
      tone={first ? 'win' : 'pay'}
      title={
        <>
          {first ? <Crown aria-hidden /> : <Target aria-hidden />}
          {payer.participant.name}
        </>
      }
      sub={payer.recordLabel}
    >
      {rankWord(targetRank, results.length)} 당첨
    </StageCard>
  );
};
