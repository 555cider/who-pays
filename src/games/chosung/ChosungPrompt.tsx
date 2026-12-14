import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Lightbulb } from 'lucide-react';
import { useTimers } from '../shared/GameShell';
import { useElementSize } from '../shared/hooks';
import { chosungCells, revealCount, revealOrder } from '../quiz/hangul';
import { flip, popIn } from '../quiz/motion';
import { quizSfx } from '../quiz/sfx';
import { QuizPromptContext } from '../quiz/QuizPlay';

/** Delay between tiles popping in (ms) */
const POP_STEP = 70;

/** Between tiles, words and lines, as a share of the tile */
const GAP = 0.08;
const WORD_GAP = 0.42;
const LINE_GAP = 0.14;

/**
 * The biggest tiles that fit a `w` × `h` area: the words (tile counts) on one to three lines, broken where the longest
 * line is shortest. Returns the tile size and how many words each line takes.
 */
function fitTiles(words: number[], w: number, h: number): { size: number; lines: number[] } {
  const widthOf = (ws: number[]) => ws.reduce((a, n) => a + n + (n - 1) * GAP, 0) + (ws.length - 1) * WORD_GAP;
  let best = { size: 0, lines: [words.length] };
  const tryLines = (lines: number[]) => {
    let at = 0;
    const widest = Math.max(...lines.map((k) => widthOf(words.slice(at, (at += k)))));
    const size = Math.min(w / widest, h / (lines.length + (lines.length - 1) * LINE_GAP));
    if (size > best.size) best = { size, lines };
  };
  const n = words.length;
  tryLines([n]);
  for (let i = 1; i < n; i++) {
    tryLines([i, n - i]);
    for (let j = 1; j < n - i; j++) tryLines([i, j, n - i - j]);
  }
  return best;
}

const Tile: React.FC<{ text: string; revealed: boolean; order: number; size: number }> = ({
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
      className="quiz-tile"
      data-open={revealed || undefined}
      style={{ width: size, height: size, fontSize: size * 0.72 }}
    >
      {text}
    </span>
  );
};

/** 초성 tiles grouped by word, as big as the sign allows; revealed syllables replace their 초성 tile */
export const ChosungPrompt: React.FC<QuizPromptContext> = ({ question, stage, showAnswer }) => {
  const answer = question.answer;
  const order = useMemo(() => revealOrder(answer), [answer]);
  const shown = useMemo(() => {
    if (showAnswer) return new Set(order);
    return new Set(order.slice(0, revealCount(stage, order.length)));
  }, [order, stage, showAnswer]);
  const words = chosungCells(answer, shown);
  const len = words.reduce((a, w) => a + w.length, 0);
  const later = useTimers();
  const areaRef = useRef<HTMLDivElement>(null);
  const area = useElementSize(areaRef);
  const { size, lines } = fitTiles(
    words.map((w) => w.length),
    area.w,
    area.h,
  );
  const hint = question.prompt.kind === 'chosung' ? question.prompt.hint : undefined;
  const showHint = !!hint && (stage >= 2 || showAnswer);

  useEffect(() => {
    for (let i = 0; i < len; i++) later(() => quizSfx.pop(i), i * POP_STEP);
    // once per question
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answer]);

  let k = 0;
  let at = 0;
  return (
    <div className="quiz-tiles">
      <div
        ref={areaRef}
        className="quiz-tiles-area"
        style={{ gap: size * LINE_GAP }}
        role="img"
        aria-label={showAnswer ? `정답 ${answer}` : `초성 ${words.map((w) => w.map((c) => c.text).join('')).join(' ')}`}
      >
        {lines.map((count, li) => (
          <div key={li} className="flex justify-center" style={{ gap: size * WORD_GAP }} aria-hidden>
            {words.slice(at, (at += count)).map((w, wi) => (
              <div key={wi} className="flex" style={{ gap: size * GAP }}>
                {w.map((c) => {
                  const i = k++;
                  return <Tile key={i} text={c.text} revealed={c.revealed} order={i} size={size} />;
                })}
              </div>
            ))}
          </div>
        ))}
      </div>
      {/* Its line is kept from the start, so the tiles do not shrink when it shows */}
      {hint && (
        <p className={`quiz-hint ${showHint ? '' : 'invisible'}`}>
          <Lightbulb aria-hidden />
          {hint}
        </p>
      )}
    </div>
  );
};
