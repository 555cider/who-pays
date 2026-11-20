import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Download,
  ImagePlus,
  Images,
  Info,
  Loader2,
  Lock,
  Package,
  Trash2,
  TriangleAlert,
  Upload,
  X,
} from 'lucide-react';
import { useLatest } from '../shared/hooks';
import { PackError, PackErrorReason, isPackFile, readPack, writePack } from '../../data/pack';
import {
  AddFailReason,
  MAX_PHOTOS,
  PhotoItem,
  PhotoSource,
  addPhotos,
  clearPhotos,
  listPhotos,
  removePhoto,
  updateAnswer,
} from './store';

interface PhotoPackEditorProps {
  onChange?(photos: PhotoItem[]): void;
  /** True while photos are being added */
  onBusyChange?(busy: boolean): void;
  /** Shows a hint while fewer photos than this are stored (default 3) */
  minPhotos?: number;
}

type FailReason = Exclude<AddFailReason, 'duplicate'> | `pack-${PackErrorReason}`;

const FAIL_TEXT: Record<FailReason, string> = {
  'not-image': '사진 파일이 아닙니다. JPG·PNG 같은 사진이나 내보낸 팩(.zip)만 올릴 수 있습니다.',
  decode: '열 수 없는 형식(HEIC 등)입니다. JPG·PNG로 바꿔 올려 주세요.',
  'too-many': `사진은 최대 ${MAX_PHOTOS}장까지 올릴 수 있습니다. 몇 장을 삭제한 뒤 다시 올려 주세요.`,
  quota: '브라우저 저장 공간이 부족합니다. 사진 몇 장을 삭제한 뒤 다시 올려 주세요.',
  'pack-not-pack': '이 앱에서 내보낸 팩 파일이 아니거나 손상된 파일입니다.',
  'pack-other-game': '다른 게임의 팩입니다. 인물 퀴즈에서 내보낸 팩을 올려 주세요.',
  'pack-newer-version': '더 새 버전의 앱에서 만든 팩입니다. 앱을 최신으로 연 뒤 다시 올려 주세요.',
  'pack-too-big': '팩이 너무 큽니다. 팩은 200MB, 사진 한 장은 20MB까지 올릴 수 있습니다.',
};
const FAIL_ORDER: FailReason[] = [
  'pack-not-pack',
  'pack-other-game',
  'pack-newer-version',
  'pack-too-big',
  'decode',
  'not-image',
  'too-many',
  'quota',
];

/** Picked files → images to add; packs are opened here, and the ones that fail are reported */
async function expandFiles(files: File[]): Promise<{ sources: PhotoSource[]; failed: Failure[] }> {
  const sources: PhotoSource[] = [];
  const failed: Failure[] = [];
  for (const file of files) {
    if (!isPackFile(file)) {
      sources.push({ name: file.name, blob: file });
      continue;
    }
    try {
      const entries = await readPack(file, 'photo');
      entries.forEach((e, i) =>
        sources.push({ name: `${file.name} #${i + 1} ${e.answer}`, blob: e.blob, answer: e.answer, fromPack: true }),
      );
    } catch (e) {
      failed.push({ name: file.name, reason: `pack-${e instanceof PackError ? e.reason : 'not-pack'}` });
    }
  }
  return { sources, failed };
}

type Failure = { name: string; reason: FailReason };

const packFileName = () => `who-pays_photo-pack_${new Date().toLocaleDateString('sv-SE')}.zip`;

type LoadState = 'loading' | 'ready' | 'error';

/** One photo: thumbnail, editable answer, delete */
const PhotoCard: React.FC<{
  photo: PhotoItem;
  index: number;
  url?: string;
  disabled: boolean;
  onRename(id: string, answer: string): void;
  onRemove(id: string): void;
}> = ({ photo, index, url, disabled, onRename, onRemove }) => {
  const inputId = useId();
  const [draft, setDraft] = useState(photo.answer);
  const editing = useRef(false);
  useEffect(() => {
    if (!editing.current) setDraft(photo.answer);
  }, [photo.answer]);

  const commit = () => {
    editing.current = false;
    const next = draft.replace(/\s+/g, ' ').trim();
    if (!next) {
      setDraft(photo.answer);
      return;
    }
    setDraft(next);
    if (next !== photo.answer) onRename(photo.id, next);
  };

  return (
    <li className="flex flex-col rounded-2xl border border-amber-200 bg-white overflow-hidden shadow-xs">
      <div className="relative aspect-square bg-stone-100">
        {url ? (
          <img
            src={url}
            alt={`${photo.answer} 사진`}
            className="absolute inset-0 w-full h-full object-cover"
            draggable={false}
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            <Loader2 className="w-5 h-5 text-stone-400 animate-spin" aria-hidden />
          </div>
        )}
        <span className="absolute top-1.5 left-1.5 min-w-6 h-6 px-1.5 rounded-full bg-black/55 text-white text-[11px] font-black tabular-nums flex items-center justify-center">
          {index + 1}
        </span>
        <button
          type="button"
          onClick={() => onRemove(photo.id)}
          disabled={disabled}
          aria-label={`${photo.answer} 사진 삭제`}
          title="삭제"
          className="absolute top-1 right-1 w-10 h-10 rounded-full bg-white/90 text-slate-600 shadow-sm flex items-center justify-center hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300"
        >
          <Trash2 className="w-4 h-4" aria-hidden />
        </button>
      </div>
      <div className="p-2">
        <label htmlFor={inputId} className="block text-[11px] font-extrabold text-amber-700 mb-0.5">
          정답
        </label>
        <input
          id={inputId}
          value={draft}
          maxLength={40}
          enterKeyHint="done"
          autoComplete="off"
          spellCheck={false}
          onFocus={() => (editing.current = true)}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.currentTarget.blur();
            } else if (e.key === 'Escape') {
              setDraft(photo.answer);
              editing.current = false;
              requestAnimationFrame(() => (e.target as HTMLInputElement).blur());
            }
          }}
          className="w-full h-10 px-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-bold text-slate-900 hover:border-amber-300 focus:bg-white focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-200 transition-colors"
        />
      </div>
    </li>
  );
};

/**
 * MC setup panel for the 인물 퀴즈 photo pack: add (drop or file picker), rename answers, delete.
 * Loads from the browser store on mount and reports every change through `onChange`.
 */
export const PhotoPackEditor: React.FC<PhotoPackEditorProps> = ({ onChange, onBusyChange, minPhotos = 3 }) => {
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [load, setLoad] = useState<LoadState>('loading');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [failed, setFailed] = useState<Failure[]>([]);
  /** Images skipped because the same photo is already stored (e.g. a pack loaded twice) */
  const [skipped, setSkipped] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [live, setLive] = useState('');

  const fileRef = useRef<HTMLInputElement>(null);
  const urlMap = useRef(new Map<string, string>());
  const dragDepth = useRef(0);
  const onChangeRef = useLatest(onChange);
  const busy = progress !== null || exporting;
  const onBusyRef = useLatest(onBusyChange);
  useEffect(() => {
    onBusyRef.current?.(busy);
  }, [busy]);
  useEffect(() => () => onBusyRef.current?.(false), []);
  const dupAnswers = useMemo(() => {
    const seen = new Map<string, number>();
    for (const p of photos) seen.set(p.answer, (seen.get(p.answer) ?? 0) + 1);
    return [...seen].filter(([, n]) => n > 1).map(([a]) => a);
  }, [photos]);

  // initial load
  useEffect(() => {
    let alive = true;
    listPhotos()
      .then((list) => {
        if (!alive) return;
        setPhotos(list);
        setLoad('ready');
      })
      .catch(() => alive && setLoad('error'));
    return () => {
      alive = false;
    };
  }, []);

  // report changes (after the first load)
  const loaded = load === 'ready';
  useEffect(() => {
    if (loaded) onChangeRef.current?.(photos);
  }, [photos, loaded]);

  // thumbnails: one object URL per photo, revoked when the photo goes away or on unmount
  useEffect(() => {
    const map = urlMap.current;
    const keep = new Set(photos.map((p) => p.id));
    let changed = false;
    for (const [id, url] of map) {
      if (!keep.has(id)) {
        URL.revokeObjectURL(url);
        map.delete(id);
        changed = true;
      }
    }
    for (const p of photos) {
      if (!map.has(p.id)) {
        map.set(p.id, URL.createObjectURL(p.blob));
        changed = true;
      }
    }
    if (changed) setUrls(Object.fromEntries(map));
  }, [photos]);
  useEffect(() => {
    const map = urlMap.current;
    return () => {
      for (const url of map.values()) URL.revokeObjectURL(url);
      map.clear();
    };
  }, []);

  const add = async (files: File[]) => {
    if (!files.length || busy || load !== 'ready') return;
    setFailed([]);
    setSkipped(0);
    setError('');
    setConfirmClear(false);
    setProgress({ done: 0, total: files.length });
    try {
      const opened = await expandFiles(files);
      setProgress({ done: 0, total: opened.sources.length });
      const res = await addPhotos(opened.sources, {
        onProgress: ({ done, total, added }) => {
          setProgress({ done, total });
          if (added) setPhotos((list) => [...list, added]);
        },
      });
      const dup = res.failed.filter((f) => f.reason === 'duplicate').length;
      const fails: Failure[] = [...opened.failed];
      for (const f of res.failed) if (f.reason !== 'duplicate') fails.push({ name: f.name, reason: f.reason });
      setFailed(fails);
      setSkipped(dup);
      setLive(
        [
          `사진 ${res.added.length}장 추가`,
          dup ? `이미 있는 사진 ${dup}장 제외` : '',
          fails.length ? `${fails.length}건 실패` : '',
        ]
          .filter(Boolean)
          .join(', '),
      );
    } catch {
      setError('사진을 저장하지 못했습니다. 페이지를 새로 고친 뒤 다시 올려 주세요.');
    } finally {
      setProgress(null);
    }
  };

  const rename = (id: string, answer: string) => {
    setPhotos((list) => list.map((p) => (p.id === id ? { ...p, answer } : p)));
    updateAnswer(id, answer).catch(() => setError('이름을 저장하지 못했습니다. 다시 수정해 주세요.'));
  };

  const remove = (id: string) => {
    const name = photos.find((p) => p.id === id)?.answer ?? '';
    setPhotos((list) => list.filter((p) => p.id !== id));
    setLive(`${name} 사진 삭제`);
    removePhoto(id).catch(() => {
      setError('사진을 삭제하지 못했습니다.');
      listPhotos().then(setPhotos, () => {});
    });
  };

  const clearAll = async () => {
    setConfirmClear(false);
    setFailed([]);
    try {
      await clearPhotos();
      setPhotos([]);
      setLive('사진 전체 삭제');
    } catch {
      setError('사진을 삭제하지 못했습니다.');
    }
  };

  const exportPack = async () => {
    if (busy || !photos.length) return;
    setExporting(true);
    setError('');
    try {
      const blob = await writePack(
        'photo',
        photos.map((p) => ({ answer: p.answer, blob: p.blob })),
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = packFileName();
      document.body.appendChild(a);
      a.click();
      a.remove();
      // let the download start before the URL goes away
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setLive(`사진 ${photos.length}장을 팩 파일로 내보냄`);
    } catch {
      setError('팩 파일을 만들지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setExporting(false);
    }
  };

  const openPicker = () => fileRef.current?.click();

  // ---- drag and drop over the whole panel ----
  const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes('Files');
  const onDragEnter = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth.current++;
    setDragging(true);
  };
  const onDragOver = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = busy ? 'none' : 'copy';
  };
  const onDragLeave = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (!dragDepth.current) setDragging(false);
  };
  const onDrop = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    add(Array.from(e.dataTransfer.files));
  };

  const failGroups = FAIL_ORDER.map((reason) => ({
    reason,
    names: failed.filter((f) => f.reason === reason).map((f) => f.name),
  })).filter((g) => g.names.length);

  const full = photos.length >= MAX_PHOTOS;
  const short = loaded && photos.length > 0 && photos.length < minPhotos;

  return (
    <section
      aria-labelledby="photo-pack-title"
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={`relative rounded-3xl border-2 bg-white/90 p-3 sm:p-5 transition-colors ${
        dragging ? 'border-amber-500 bg-amber-50' : 'border-amber-200'
      }`}
    >
      <input
        ref={fileRef}
        type="file"
        accept="image/*,.zip,application/zip"
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          add(files);
        }}
      />

      {/* header */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex items-center gap-2 min-w-0 mr-auto">
          <div className="w-9 h-9 rounded-xl bg-amber-200 flex items-center justify-center shrink-0">
            <Images className="w-5 h-5 text-amber-800" aria-hidden />
          </div>
          <div className="min-w-0">
            <h3 id="photo-pack-title" className="text-base font-extrabold text-slate-900 leading-tight">
              퀴즈 사진
            </h3>
            <p className="text-xs font-bold text-slate-500 tabular-nums">
              {loaded ? `사진 ${photos.length}장` : '불러오는 중'}
              {loaded && photos.length > 0 && <span className="text-slate-400"> / 최대 {MAX_PHOTOS}장</span>}
            </p>
          </div>
        </div>
        {loaded && photos.length > 0 && (
          <div className="flex w-full sm:w-auto items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              disabled={busy}
              className="flex-1 sm:flex-none justify-center whitespace-nowrap h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-600 hover:border-rose-300 hover:text-rose-600 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default flex items-center gap-1.5"
            >
              <Trash2 className="w-4 h-4" aria-hidden />
              전체 삭제
            </button>
            <button
              type="button"
              onClick={exportPack}
              disabled={busy}
              title="다른 PC로 옮기거나 팀원에게 건넬 팩 파일(.zip) 다운로드"
              className="flex-1 sm:flex-none justify-center whitespace-nowrap h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-600 hover:border-amber-300 hover:text-amber-700 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default flex items-center gap-1.5"
            >
              {exporting ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
              ) : (
                <Download className="w-4 h-4" aria-hidden />
              )}
              내보내기
            </button>
            <button
              type="button"
              onClick={openPicker}
              disabled={busy || full}
              className="flex-1 sm:flex-none justify-center whitespace-nowrap h-10 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-extrabold shadow-sm transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default flex items-center gap-1.5"
            >
              <ImagePlus className="w-4 h-4" aria-hidden />
              사진 추가
            </button>
          </div>
        )}
      </div>

      {/* confirm 전체 삭제 */}
      {confirmClear && (
        <div
          role="alertdialog"
          aria-labelledby="photo-clear-q"
          className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3 py-2.5"
        >
          <p id="photo-clear-q" className="flex-1 min-w-48 text-sm font-bold text-rose-800">
            사진 {photos.length}장을 모두 삭제할까요? 되돌릴 수 없습니다.
          </p>
          <div className="flex gap-2 ml-auto">
            <button
              type="button"
              autoFocus
              onClick={() => setConfirmClear(false)}
              className="h-10 px-4 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              취소
            </button>
            <button
              type="button"
              onClick={clearAll}
              className="h-10 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer"
            >
              전체 삭제
            </button>
          </div>
        </div>
      )}

      {/* progress */}
      {progress && (
        <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2.5" aria-hidden>
          <div className="flex items-center gap-2 text-sm font-bold text-amber-900">
            <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden />
            <span>사진 추가 중</span>
            <span className="ml-auto tabular-nums">
              {progress.done} / {progress.total}
            </span>
          </div>
          <div className="mt-2 h-1.5 rounded-full bg-amber-200/70 overflow-hidden" aria-hidden>
            <div
              className="h-full rounded-full bg-amber-500 transition-[width] duration-200"
              style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }}
            />
          </div>
        </div>
      )}

      {/* failures */}
      {(failGroups.length > 0 || error) && (
        <div className="mt-3 rounded-2xl border border-rose-200 bg-rose-50 pl-3 pr-1 py-2" role="alert">
          <div className="flex items-start gap-2">
            <TriangleAlert className="w-4 h-4 mt-0.5 shrink-0 text-rose-600" aria-hidden />
            <div className="flex-1 min-w-0 space-y-1.5 py-0.5">
              {error && <p className="text-sm font-bold text-rose-800">{error}</p>}
              {failGroups.map((g) => (
                <div key={g.reason}>
                  <p className="text-sm font-bold text-rose-800 break-keep">
                    {g.reason.startsWith('pack-') ? `파일 ${g.names.length}개` : `${g.names.length}장`} 실패 ·{' '}
                    {FAIL_TEXT[g.reason]}
                  </p>
                  <p className="text-xs text-rose-700/80 break-all">{g.names.join(', ')}</p>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setFailed([]);
                setError('');
              }}
              aria-label="오류 닫기"
              className="w-10 h-10 shrink-0 -my-1 rounded-full flex items-center justify-center text-rose-500 hover:bg-rose-100 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden />
            </button>
          </div>
        </div>
      )}

      {skipped > 0 && !progress && (
        <p className="mt-3 flex items-start gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs sm:text-sm font-bold text-amber-800 break-keep">
          <Info className="w-4 h-4 mt-px shrink-0" aria-hidden />
          이미 있는 사진 {skipped}장은 제외했습니다.
        </p>
      )}

      {short && (
        <p className="mt-3 flex items-start gap-1.5 text-xs font-bold text-amber-800 break-keep">
          <Info className="w-4 h-4 shrink-0" aria-hidden />
          게임에는 사진이 {minPhotos}장 이상 필요합니다. {minPhotos - photos.length}장 더 올려 주세요.
        </p>
      )}

      {/* body */}
      {load === 'loading' && (
        <div className="mt-3 py-10 flex items-center justify-center gap-2 text-sm font-bold text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
          사진 불러오는 중
        </div>
      )}
      {load === 'error' && (
        <div className="mt-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-800">
          이 브라우저에서는 사진을 저장할 수 없습니다. 시크릿 창이라면 일반 창에서 열어 주세요.
        </div>
      )}
      {loaded && photos.length === 0 && (
        <button
          type="button"
          onClick={openPicker}
          disabled={busy}
          className={`mt-3 w-full rounded-2xl border-2 border-dashed px-4 py-8 sm:py-10 flex flex-col items-center text-center transition-colors cursor-pointer disabled:cursor-default focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300 ${
            dragging ? 'border-amber-500 bg-amber-100/60' : 'border-amber-300 bg-amber-50/60 hover:bg-amber-50'
          }`}
        >
          <span className="w-14 h-14 rounded-2xl bg-amber-200 flex items-center justify-center">
            <ImagePlus className="w-7 h-7 text-amber-800" aria-hidden />
          </span>
          <span className="mt-3 text-base sm:text-lg font-black text-slate-900">맞힐 인물 사진을 올려 주세요</span>
          <span className="mt-1 text-xs sm:text-sm text-slate-600 break-keep">
            팀원 어릴 적 사진, 연예인 사진 등 · 여러 장, 내보낸 팩(.zip)도 한 번에 올릴 수 있습니다
          </span>
          <span className="mt-4 inline-flex items-center gap-1.5 h-11 px-5 rounded-xl bg-amber-500 text-white text-sm font-extrabold shadow-sm">
            <Upload className="w-4 h-4" aria-hidden />
            사진 추가
          </span>
          <span className="mt-2 text-[11px] text-slate-500 hidden sm:block">또는 이곳에 사진을 끌어다 놓습니다</span>
        </button>
      )}
      {loaded && photos.length > 0 && (
        <ul className="mt-3 grid grid-cols-2 min-[480px]:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-3">
          {photos.map((p, i) => (
            <PhotoCard
              key={p.id}
              photo={p}
              index={i}
              url={urls[p.id]}
              disabled={busy}
              onRename={rename}
              onRemove={remove}
            />
          ))}
          {!full && (
            <li>
              <button
                type="button"
                onClick={openPicker}
                disabled={busy}
                className="w-full h-full min-h-40 rounded-2xl border-2 border-dashed border-amber-300 bg-amber-50/50 hover:bg-amber-50 text-amber-800 flex flex-col items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300"
              >
                <ImagePlus className="w-6 h-6" aria-hidden />
                <span className="text-sm font-extrabold">사진 추가</span>
                <span className="text-[11px] text-amber-700/70 hidden sm:block">끌어다 놓아도 됩니다</span>
              </button>
            </li>
          )}
        </ul>
      )}

      {loaded && dupAnswers.length > 0 && (
        <p className="mt-3 flex items-start gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs sm:text-sm font-bold text-rose-700 break-keep">
          <Info className="w-4 h-4 mt-px shrink-0" aria-hidden />
          정답이 같은 사진이 있습니다: {dupAnswers.join(', ')}. 정답 칸에서 이름을 수정해 주세요.
        </p>
      )}

      {/* rules of the pack */}
      {loaded && (
        <ul className="mt-3 space-y-1 text-[11px] sm:text-xs text-slate-500 break-keep">
          <li className="flex items-start gap-1.5">
            <Info className="w-3.5 h-3.5 mt-px shrink-0" aria-hidden />
            파일 이름이 정답이 됩니다(예: 김철수_어릴때.jpg → 김철수 어릴때). 정답 칸에서 수정할 수 있습니다.
          </li>
          <li className="flex items-start gap-1.5">
            <Package className="w-3.5 h-3.5 mt-px shrink-0" aria-hidden />
            「내보내기」로 받은 팩 파일(.zip)을 다른 PC에서 「사진 추가」로 올리면 사진과 정답이 그대로 옮겨집니다.
          </li>
          <li className="flex items-start gap-1.5">
            <Lock className="w-3.5 h-3.5 mt-px shrink-0" aria-hidden />
            사진은 이 브라우저에만 저장되고 어디로도 전송되지 않습니다.
          </li>
        </ul>
      )}

      {dragging && (
        <div className="pointer-events-none absolute inset-0 rounded-3xl bg-amber-100/80 flex items-center justify-center">
          <div className="flex items-center gap-2 rounded-2xl bg-white px-4 py-3 text-sm font-extrabold text-amber-800 shadow-lg">
            <Upload className="w-5 h-5" aria-hidden />
            {busy ? '추가가 끝난 뒤 다시 놓아 주세요' : '놓으면 사진 추가'}
          </div>
        </div>
      )}

      <p className="sr-only" aria-live="polite">
        {live}
      </p>
    </section>
  );
};
