import React, { useCallback, useMemo, useState } from 'react';
import { Check, Flame, Megaphone, Play, Swords, TrendingDown } from 'lucide-react';
import { GameViewProps, GameResult } from '../../types';
import { GameShell } from '../shared/GameShell';
import { HostWindowButton } from '../quiz/HostWindowButton';
import { QuizPlay } from '../quiz/QuizPlay';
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
  onStart: (questions: QuizQuestion[], count: number) => void;
  onCancel: () => void;
}> = ({ onStart, onCancel }) => {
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
      <div className="flex flex-col gap-3 sm:gap-4">
        <section className="rounded-[1.75rem] border-2 border-amber-300/80 bg-amber-100/60 p-3 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg sm:text-xl font-black text-stone-900">분야</h2>
            <button
              type="button"
              onClick={toggleAll}
              className="min-h-10 px-3 rounded-lg bg-white border border-amber-300 text-xs sm:text-sm font-bold text-amber-900 hover:bg-amber-50 cursor-pointer"
            >
              {allOn ? '전체 해제' : '전체 선택'}
            </button>
          </div>
          <ul className="mt-3 flex flex-wrap gap-2" aria-label="분야 선택">
            {cats.map((c) => {
              const on = picked.includes(c);
              const k = counts.get(c) ?? 0;
              return (
                <li key={c}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(c)}
                    className={`flex items-center gap-1.5 min-h-11 px-3.5 rounded-full border-2 text-sm sm:text-base font-bold transition-colors cursor-pointer ${
                      on
                        ? 'bg-stone-900 border-stone-900 text-white'
                        : 'bg-white border-amber-200 text-stone-500 hover:border-amber-400'
                    }`}
                  >
                    {on && <Check className="w-4 h-4 text-amber-300" aria-hidden />}
                    {c}
                    <span className={`text-xs tabular-nums ${on ? 'text-stone-300' : 'text-stone-400'}`}>{k}</span>
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
            <h2 className="text-lg sm:text-xl font-black text-stone-900">문제 수</h2>
            <div role="group" aria-label="문제 수" className="flex rounded-xl bg-white border border-amber-300 p-1">
              {COUNT_OPTIONS.map((o) => (
                <button
                  key={o}
                  type="button"
                  aria-pressed={count === o}
                  onClick={() => pickCount(o)}
                  className={`min-w-14 min-h-10 px-3 rounded-lg text-sm font-black tabular-nums cursor-pointer ${
                    count === o ? 'bg-amber-400 text-stone-900' : 'text-stone-500 hover:bg-amber-50'
                  }`}
                >
                  {o}
                </button>
              ))}
            </div>
            <span className={`text-sm font-bold ${available ? 'text-stone-600' : 'text-rose-600'}`}>
              {available === 0
                ? '선택한 분야에 문제가 없습니다'
                : available < count
                  ? `문제가 ${available}개뿐이라 ${mainCount}문제로 진행합니다`
                  : `선택한 분야 문제 ${available}개`}
            </span>
          </div>
        </section>

        <section className="rounded-2xl bg-white/95 border border-amber-200 p-3 sm:p-4">
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 text-sm font-bold text-stone-700">
            <li className="flex items-start gap-2">
              <Megaphone className="w-5 h-5 shrink-0 text-amber-600" aria-hidden />
              <span className="break-keep">아는 사람이 외치고, 진행자가 그 사람 이름을 누릅니다</span>
            </li>
            <li className="flex items-start gap-2">
              <TrendingDown className="w-5 h-5 shrink-0 text-amber-600" aria-hidden />
              <span className="break-keep">글자가 드러날수록 3점, 2점, 1점</span>
            </li>
            <li className="flex items-start gap-2">
              <Flame className="w-5 h-5 shrink-0 text-rose-600" aria-hidden />
              <span className="break-keep">마지막 문제는 점수 2배</span>
            </li>
            <li className="flex items-start gap-2">
              <Swords className="w-5 h-5 shrink-0 text-stone-700" aria-hidden />
              <span className="break-keep">
                {available > mainCount ? '당첨 등수가 동점이면 연장 문제' : '당첨 등수가 동점이면 추첨'}
              </span>
            </li>
          </ul>
        </section>

        <HostWindowButton variant="setup" />

        <button
          type="button"
          onClick={start}
          disabled={available === 0}
          className="self-stretch sm:self-center flex items-center justify-center gap-2 min-h-14 px-10 rounded-2xl bg-amber-400 text-stone-900 text-lg font-black shadow-md hover:bg-amber-300 active:bg-amber-500 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <Play className="w-5 h-5 fill-current" aria-hidden />
          퀴즈 시작
        </button>
      </div>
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
  if (!game) return <Setup onCancel={props.onCancel} onStart={(questions, count) => setGame({ questions, count })} />;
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
