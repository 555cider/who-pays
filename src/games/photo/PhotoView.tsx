import React, { useEffect, useMemo, useState } from 'react';
import { EyeOff, Images, Settings2 } from 'lucide-react';
import { GameViewProps, Participant } from '../../types';
import { GameShell } from '../shared/GameShell';
import { useLatest } from '../shared/hooks';
import { QuizPlay, QuizPromptContext } from '../quiz/QuizPlay';
import { QuizCountPicker, QuizSetupStage } from '../quiz/QuizSetup';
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
}) =>
  blob ? (
    <PixelReveal
      blob={blob}
      level={() => Math.min(MAX_LEVEL_BEFORE_REVEAL, progressRef.current)}
      focus={focus}
      revealed={showAnswer}
      className="quiz-photo"
      alt="누구일까요"
    />
  ) : null;

const Setup: React.FC<{
  participants: Participant[];
  onStart: (pack: Pack) => void;
  onCancel: () => void;
}> = ({ participants, onStart, onCancel }) => {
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
      <QuizSetupStage
        participants={participants}
        pointsRule="확대된 모자이크가 걷힐수록 3점, 2점, 1점"
        spare={pool > 0 || !ready}
        host={ready}
        startDisabled={!ready || busy}
        onStart={() => photos && onStart(buildPack(photos, count))}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Images className="w-8 h-8 text-amber-300" aria-hidden />
            <div>
              <h2 className="quiz-setup-title">
                {photos === null ? '사진 확인 중' : showEditor ? '사진 관리' : `사진 ${total}장 준비`}
              </h2>
              <p className="text-sm font-bold text-white/75 break-keep">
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
              data-small
              className="quiz-btn"
            >
              {manage ? <EyeOff aria-hidden /> : <Settings2 aria-hidden />}
              {manage ? '목록 접기' : '사진 관리'}
            </button>
          )}
        </div>

        {/* The editor is a light panel: its own inherited text is dark */}
        {showEditor && (
          <div className="rounded-3xl bg-amber-50 text-stone-900">
            <PhotoPackEditor minPhotos={MIN_PHOTOS} onChange={setPhotos} onBusyChange={setBusy} />
          </div>
        )}

        {ready && (
          <QuizCountPicker
            options={COUNT_OPTIONS}
            value={count}
            onPick={pickCount}
            note={
              total < count
                ? `사진이 ${total}장이라 ${mainCount}문제로 진행합니다`
                : pool > 0
                  ? `남는 ${pool}장은 연장 문제로 씁니다`
                  : '남는 사진이 없어 동점이면 추첨합니다'
            }
          />
        )}
      </QuizSetupStage>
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
  if (!pack) return <Setup participants={props.participants} onCancel={props.onCancel} onStart={setPack} />;
  return (
    <QuizPlay
      {...props}
      game={meta}
      goText="누군지 알면 바로 외치기!"
      questions={pack.questions}
      questionCount={pack.count}
      timing={PHOTO_TIMING}
      layout="photo"
      questionLabel={() => '누구일까요?'}
      renderPrompt={renderPrompt}
    />
  );
};
