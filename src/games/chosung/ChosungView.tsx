import React, { useCallback, useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { GameViewProps, GameResult, Participant } from '../../types';
import { GameShell } from '../shared/GameShell';
import { QuizPlay } from '../quiz/QuizPlay';
import { QuizCountPicker, QuizSetupStage } from '../quiz/QuizSetup';
import { QuizQuestion, QuizTiming } from '../quiz/types';
import { CHOSUNG_BANK, CHOSUNG_CATEGORIES, ChosungCategory } from './bank';
import { ChosungPrompt } from './ChosungPrompt';
import { meta } from './meta';
import {
  countByCategory,
  loadCategories,
  loadCount,
  loadRecent,
  pickQuestions,
  rememberAnswers,
  saveCategories,
  saveCount,
} from './pickQuestions';

const CHOSUNG_TIMING: QuizTiming = {
  stageSeconds: [10, 8, 8],
  stagePoints: [3, 2, 1],
  revealSeconds: 3,
  interludeSeconds: 1.2,
};

const COUNT_OPTIONS = [5, 10, 15];
const DEFAULT_COUNT = 10;

/** Categories in display order; any category used in the bank but missing from the list goes last */
function allCategories(): ChosungCategory[] {
  const out = [...CHOSUNG_CATEGORIES];
  for (const e of CHOSUNG_BANK) if (!out.includes(e.category)) out.push(e.category);
  return out;
}

const Setup: React.FC<{
  participants: Participant[];
  onStart: (questions: QuizQuestion[], count: number) => void;
  onCancel: () => void;
}> = ({ participants, onStart, onCancel }) => {
  const cats = useMemo(allCategories, []);
  const counts = useMemo(() => countByCategory(CHOSUNG_BANK), []);
  const [picked, setPicked] = useState<ChosungCategory[]>(() => loadCategories(cats));
  const [count, setCount] = useState(() => loadCount(COUNT_OPTIONS, DEFAULT_COUNT));

  const available = picked.reduce((a, c) => a + (counts.get(c) ?? 0), 0);
  const allOn = cats.every((c) => picked.includes(c));
  const mainCount = Math.min(count, available);

  const toggle = (c: ChosungCategory) => {
    setPicked((cur) => {
      const next = cur.includes(c) ? cur.filter((x) => x !== c) : cats.filter((x) => x === c || cur.includes(x));
      if (!next.length) return cur;
      saveCategories(next);
      return next;
    });
  };
  const toggleAll = () => {
    // Off keeps one category: at least one is always required.
    const next = allOn ? [cats.find((c) => (counts.get(c) ?? 0) > 0) ?? cats[0]] : [...cats];
    saveCategories(next);
    setPicked(next);
  };
  const pickCount = (n: number) => {
    setCount(n);
    saveCount(n);
  };
  const start = () => {
    const qs = pickQuestions(CHOSUNG_BANK, picked, count, loadRecent());
    if (!qs.length) return;
    onStart(qs, count);
  };

  return (
    <GameShell game={meta} count={-1} goText="" onCancel={onCancel}>
      <QuizSetupStage
        participants={participants}
        pointsRule="글자가 드러날수록 3점, 2점, 1점"
        spare={available > mainCount}
        host
        focusStart
        startDisabled={available === 0}
        onStart={start}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="quiz-setup-title">분야</h2>
          <button type="button" onClick={toggleAll} data-small className="quiz-btn">
            {allOn ? '전체 해제' : '전체 선택'}
          </button>
        </div>
        <ul className="flex flex-wrap gap-2" aria-label="분야 선택">
          {cats.map((c) => {
            const on = picked.includes(c);
            return (
              <li key={c}>
                <button type="button" aria-pressed={on} onClick={() => toggle(c)} className="quiz-pill">
                  {on && <Check aria-hidden />}
                  {c}
                  <small>{counts.get(c) ?? 0}</small>
                </button>
              </li>
            );
          })}
        </ul>
        <QuizCountPicker
          options={COUNT_OPTIONS}
          value={count}
          onPick={pickCount}
          warn={!available}
          note={
            available === 0
              ? '선택한 분야에 문제가 없습니다'
              : available < count
                ? `문제가 ${available}개뿐이라 ${mainCount}문제로 진행합니다`
                : `선택한 분야 문제 ${available}개`
          }
        />
      </QuizSetupStage>
    </GameShell>
  );
};

export const ChosungView: React.FC<GameViewProps> = (props) => {
  const [game, setGame] = useState<{ questions: QuizQuestion[]; count: number } | null>(null);
  const { onFinish } = props;
  // Questions count as "recently used" only once a game is played to the end, not when it is cancelled
  const finish = useCallback(
    (results: GameResult[]) => {
      if (game)
        rememberAnswers(game.questions.slice(0, Math.min(game.count, game.questions.length)).map((q) => q.answer));
      onFinish(results);
    },
    [game, onFinish],
  );
  if (!game)
    return (
      <Setup
        participants={props.participants}
        onCancel={props.onCancel}
        onStart={(questions, count) => setGame({ questions, count })}
      />
    );
  return (
    <QuizPlay
      {...props}
      onFinish={finish}
      game={meta}
      goText="먼저 외치는 사람이 임자!"
      questions={game.questions}
      questionCount={game.count}
      timing={CHOSUNG_TIMING}
      questionLabel={(q) => (q.prompt.kind === 'chosung' ? q.prompt.category : undefined)}
      renderPrompt={(ctx) => <ChosungPrompt {...ctx} />}
    />
  );
};
