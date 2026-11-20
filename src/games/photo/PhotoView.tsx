import React, { useEffect, useMemo, useState } from 'react';
import { EyeOff, Flame, Images, Megaphone, Play, Settings2, Swords, TrendingDown } from 'lucide-react';
import { GameViewProps } from '../../types';
import { GameShell } from '../shared/GameShell';
import { useGameLoop, useLatest } from '../shared/hooks';
import { HostWindowButton } from '../quiz/HostWindowButton';
import { QuizPlay, QuizPromptContext } from '../quiz/QuizPlay';
import { QuizQuestion, QuizTiming } from '../quiz/types';
import { rand, randRange, shuffle } from '../../utils/random';
import { PhotoPackEditor } from './PhotoPackEditor';
import { PixelReveal } from './PixelReveal';
import { listPhotos, PhotoItem } from './store';
import { meta } from './meta';
import { readString, STORAGE_KEYS, writeString } from '../../data/storage';

const PHOTO_TIMING: QuizTiming = {
  stageSeconds: [7, 7, 7],
  stagePoints: [3, 2, 1],
  revealSeconds: 3.5,
  interludeSeconds: 1.2,
};

const MIN_PHOTOS = 3;
const COUNT_OPTIONS = [5, 10, 15];
/** The photo never gets fully clear before the reveal */
const MAX_LEVEL_BEFORE_REVEAL = 0.92;

function loadCount(): number {
  const v = Number(readString(STORAGE_KEYS.photoCount));
  return COUNT_OPTIONS.includes(v) ? v : 10;
}

interface Pack {
  questions: QuizQuestion[];
  count: number;
  blobs: Map<string, Blob>;
  focus: Map<string, { x: number; y: number }>;
}

function buildPack(photos: PhotoItem[], count: number): Pack {
  const order = shuffle(photos, rand);
  const blobs = new Map<string, Blob>();
  const focus = new Map<string, { x: number; y: number }>();
  const questions = order.map((p) => {
    blobs.set(p.id, p.blob);
    // Faces usually sit in the upper middle of a portrait
    focus.set(p.id, { x: randRange(0.3, 0.7), y: randRange(0.22, 0.6) });
    return { id: p.id, prompt: { kind: 'photo' as const, photoId: p.id }, answer: p.answer };
  });
  return { questions, count: Math.min(count, questions.length), blobs, focus };
}

const PhotoPrompt: React.FC<QuizPromptContext & { blob?: Blob; focus?: { x: number; y: number } }> = ({
  blob,
  focus,
  showAnswer,
  progressRef,
}) => {
  const [level, setLevel] = useState(0);
  useGameLoop(() => setLevel(Math.min(MAX_LEVEL_BEFORE_REVEAL, progressRef.current)), !showAnswer);

  if (!blob) return null;
  return (
    <div className="mx-auto w-full h-[240px] sm:h-[320px] rounded-2xl overflow-hidden bg-stone-900">
      <PixelReveal
        blob={blob}
        level={level}
        focus={focus}
        revealed={showAnswer}
        className="w-full h-full"
        alt="누구일까요"
      />
    </div>
  );
};

const Setup: React.FC<{ onStart: (pack: Pack) => void; onCancel: () => void }> = ({ onStart, onCancel }) => {
  const [photos, setPhotos] = useState<PhotoItem[] | null>(null);
  const [manage, setManage] = useState(false);
  const [count, setCount] = useState(loadCount);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    listPhotos()
      .then((ps) => {
        if (!alive) return;
        setPhotos(ps);
        // An under-filled pack opens the editor and keeps it open while uploading past the minimum
        if (ps.length < MIN_PHOTOS) setManage(true);
      })
      .catch(() => {
        if (!alive) return;
        setPhotos([]);
        setManage(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const total = photos?.length ?? 0;
  const ready = total >= MIN_PHOTOS;
  const showEditor = photos !== null && (manage || !ready);
  const mainCount = Math.min(count, total);
  const pool = total - mainCount;

  const pickCount = (n: number) => {
    setCount(n);
    writeString(STORAGE_KEYS.photoCount, String(n));
  };

  return (
    <GameShell game={meta} count={-1} goText="" onCancel={onCancel}>
      <div className="flex flex-col gap-3 sm:gap-4">
        <section className="rounded-[1.75rem] border-2 border-amber-300/80 bg-amber-100/60 p-3 sm:p-5 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-10 h-10 rounded-xl bg-amber-300 flex items-center justify-center">
                <Images className="w-5 h-5 text-amber-900" aria-hidden />
              </span>
              <div>
                <h2 className="text-lg sm:text-xl font-black text-stone-900">
                  {photos === null ? '사진 확인 중' : showEditor ? '사진 관리' : `사진 ${total}장 준비`}
                </h2>
                <p className="text-xs sm:text-sm font-bold text-stone-600">
                  {photos === null
                    ? '이 브라우저에 저장된 사진을 불러오는 중입니다'
                    : !ready
                      ? `최소 ${MIN_PHOTOS}장이 있어야 시작할 수 있습니다`
                      : showEditor
                        ? '사진과 정답이 화면에 보입니다. 시작 전에 목록을 접어 주세요'
                        : '정답이 화면에 보이지 않도록 사진 목록을 접어 두었습니다'}
                </p>
              </div>
            </div>
            {ready && (
              <button
                type="button"
                aria-expanded={manage}
                onClick={() => setManage((v) => !v)}
                disabled={busy}
                className="flex items-center gap-1.5 min-h-10 px-3 rounded-lg bg-white border border-amber-300 text-sm font-bold text-amber-900 hover:bg-amber-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {manage ? <EyeOff className="w-4 h-4" aria-hidden /> : <Settings2 className="w-4 h-4" aria-hidden />}
                {manage ? '목록 접기' : '사진 관리'}
              </button>
            )}
          </div>

          {showEditor && <PhotoPackEditor minPhotos={MIN_PHOTOS} onChange={setPhotos} onBusyChange={setBusy} />}

          {ready && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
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
              <span className="text-sm font-bold text-stone-600">
                {total < count
                  ? `사진이 ${total}장이라 ${mainCount}문제로 진행합니다`
                  : pool > 0
                    ? `남는 ${pool}장은 연장 문제로 씁니다`
                    : '남는 사진이 없어 동점이면 추첨합니다'}
              </span>
            </div>
          )}
        </section>

        <section className="rounded-2xl bg-white/95 border border-amber-200 p-3 sm:p-4">
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 text-sm font-bold text-stone-700">
            <li className="flex items-start gap-2">
              <Megaphone className="w-5 h-5 shrink-0 text-amber-600" aria-hidden />
              <span className="break-keep">아는 사람이 외치고, 진행자가 그 사람 이름을 누릅니다</span>
            </li>
            <li className="flex items-start gap-2">
              <TrendingDown className="w-5 h-5 shrink-0 text-amber-600" aria-hidden />
              <span className="break-keep">확대된 모자이크가 걷힐수록 3점, 2점, 1점</span>
            </li>
            <li className="flex items-start gap-2">
              <Flame className="w-5 h-5 shrink-0 text-rose-600" aria-hidden />
              <span className="break-keep">마지막 문제는 점수 2배</span>
            </li>
            <li className="flex items-start gap-2">
              <Swords className="w-5 h-5 shrink-0 text-stone-700" aria-hidden />
              <span className="break-keep">
                {pool > 0 || !ready ? '당첨 등수가 동점이면 연장 문제' : '당첨 등수가 동점이면 추첨'}
              </span>
            </li>
          </ul>
        </section>

        {ready && <HostWindowButton variant="setup" />}

        <button
          type="button"
          onClick={() => photos && onStart(buildPack(photos, count))}
          disabled={!ready || busy}
          className="self-stretch sm:self-center flex items-center justify-center gap-2 min-h-14 px-10 rounded-2xl bg-amber-400 text-stone-900 text-lg font-black shadow-md hover:bg-amber-300 active:bg-amber-500 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <Play className="w-5 h-5 fill-current" aria-hidden />
          퀴즈 시작
        </button>
      </div>
    </GameShell>
  );
};

export const PhotoView: React.FC<GameViewProps> = (props) => {
  const [pack, setPack] = useState<Pack | null>(null);
  const packRef = useLatest(pack);
  const renderPrompt = useMemo(
    () => (ctx: QuizPromptContext) => {
      const id = ctx.question.prompt.kind === 'photo' ? ctx.question.prompt.photoId : '';
      return <PhotoPrompt {...ctx} blob={packRef.current?.blobs.get(id)} focus={packRef.current?.focus.get(id)} />;
    },
    [],
  );
  if (!pack) return <Setup onCancel={props.onCancel} onStart={setPack} />;
  return (
    <QuizPlay
      {...props}
      game={meta}
      goText="누군지 알면 바로 외치기!"
      questions={pack.questions}
      questionCount={pack.count}
      timing={PHOTO_TIMING}
      questionLabel={() => '누구일까요?'}
      renderPrompt={renderPrompt}
    />
  );
};
