import React from 'react';
import './quiz.css';

/** The marquee sign over the stage: bulbs round the frame, a dark screen inside. Its tone follows the round. */
export const QuizSign: React.FC<{
  label?: string;
  tone?: 'plain' | 'final' | 'tiebreak';
  /** Hung over the top of the frame: what the question is about */
  plate?: React.ReactNode;
  children: React.ReactNode;
}> = ({ label, tone = 'plain', plate, children }) => (
  <section aria-label={label} className="quiz-sign" data-tone={tone}>
    <span className="quiz-bulbs" data-set="a" aria-hidden />
    <span className="quiz-bulbs" data-set="b" aria-hidden />
    {plate && <span className="quiz-plate">{plate}</span>}
    <div className="quiz-screen">{children}</div>
  </section>
);

const BURST = `M${Array.from({ length: 28 }, (_, i) => {
  const a = (i / 28) * Math.PI * 2;
  const r = i % 2 ? 39 : 48;
  return `${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`;
}).join('L')}Z`;

/** A star sticker on the sign's corner: the points a correct answer gets now */
export const QuizBurst: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="quiz-burst animate-pop-in">
    <svg viewBox="-50 -50 100 100" aria-hidden>
      <path d={BURST} fill="#e11d48" stroke="#fff3cf" strokeWidth="3" strokeLinejoin="round" />
    </svg>
    <span>{children}</span>
  </span>
);
