import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Lightbulb } from 'lucide-react';
import { chosungCells, revealCount, revealOrder } from '../quiz/hangul';
import { flip, popIn } from '../quiz/motion';
import { quizSfx } from '../quiz/sfx';
import { QuizPromptContext } from '../quiz/QuizPlay';

/** Delay between tiles popping in (ms) */
const POP_STEP = 70;

/** Tile size by syllable count (phone / desktop) */
function tileClass(len: number): string {
  if (len <= 4) return 'w-[4.5rem] h-[4.5rem] text-5xl rounded-2xl sm:w-28 sm:h-28 sm:text-7xl sm:rounded-3xl';
  if (len <= 6) return 'w-12 h-12 text-[2rem] rounded-xl sm:w-24 sm:h-24 sm:text-6xl sm:rounded-3xl';
  if (len <= 9) return 'w-10 h-10 text-2xl rounded-xl sm:w-20 sm:h-20 sm:text-5xl sm:rounded-2xl';
  return 'w-8 h-8 text-xl rounded-lg sm:w-14 sm:h-14 sm:text-4xl sm:rounded-2xl';
}

const Tile: React.FC<{ text: string; revealed: boolean; order: number; size: string }> = ({
  text,
  revealed,
  order,
  size,
}) => {
  const ref = useRef<HTMLSpanElement>(null);
  const was = useRef(revealed);
  useLayoutEffect(() => {
    popIn(ref.current, order * POP_STEP);
  }, [order]);
  useLayoutEffect(() => {
    if (revealed && !was.current) flip(ref.current);
    was.current = revealed;
  }, [revealed]);
  return (
    <span
      ref={ref}
      className={`flex items-center justify-center font-black leading-none border-b-4 shadow-sm ${size} ${
        revealed ? 'bg-amber-400 border-amber-600 text-stone-900' : 'bg-white border-amber-300 text-stone-800'
      }`}
    >
      {text}
    </span>
  );
};

/** 초성 tiles grouped by word; revealed syllables replace their 초성 tile */
export const ChosungPrompt: React.FC<QuizPromptContext> = ({ question, stage, showAnswer }) => {
  const answer = question.answer;
  const order = useMemo(() => revealOrder(answer), [answer]);
  const shown = useMemo(() => {
    if (showAnswer) return new Set(order);
    return new Set(order.slice(0, revealCount(stage, order.length)));
  }, [order, stage, showAnswer]);
  const words = chosungCells(answer, shown);
  const len = words.reduce((a, w) => a + w.length, 0);
  const size = tileClass(len);
  const hint = question.prompt.kind === 'chosung' ? question.prompt.hint : undefined;
  const showHint = !!hint && (stage >= 2 || showAnswer);

  useEffect(() => {
    const ids = Array.from({ length: len }, (_, i) => setTimeout(() => quizSfx.pop(i), i * POP_STEP));
    return () => ids.forEach(clearTimeout);
    // once per question
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answer]);

  let k = 0;
  return (
    <div className="flex flex-col items-center gap-3 sm:gap-5">
      <div
        className="flex flex-wrap justify-center gap-x-4 gap-y-2 sm:gap-x-8 sm:gap-y-4"
        role="img"
        aria-label={showAnswer ? `정답 ${answer}` : `초성 ${words.map((w) => w.map((c) => c.text).join('')).join(' ')}`}
      >
        {words.map((w, wi) => (
          <div key={wi} className="flex gap-1 sm:gap-2" aria-hidden>
            {w.map((c) => {
              const i = k++;
              return <Tile key={i} text={c.text} revealed={c.revealed} order={i} size={size} />;
            })}
          </div>
        ))}
      </div>
      <div className={`min-h-8 sm:min-h-10 flex items-center ${showHint ? '' : 'invisible'}`}>
        {hint && (
          <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/90 border border-amber-300 text-sm sm:text-lg font-bold text-amber-900 break-keep">
            <Lightbulb className="w-4 h-4 sm:w-5 sm:h-5 shrink-0 text-amber-500" aria-hidden />
            {hint}
          </span>
        )}
      </div>
    </div>
  );
};
