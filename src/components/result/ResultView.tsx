import React, { useEffect, useRef, useState } from 'react';
import { GameResult, BetSettings, GameId } from '../../types';
import { MemberCharacter } from '../character/MemberCharacter';
import { RevealOverlay } from './RevealOverlay';
import { sound } from '../../utils/sound';
import { gameTargetRank } from '../../utils/bet';
import { getGame, recordText } from '../../games/registry';
import { colorOf } from '../../data/roster';
import { rankWord, thanksLine } from '../../data/betItems';
import { APP_NAME } from '../../brand';
import confetti from 'canvas-confetti';
import html2canvas from 'html2canvas-pro';
import { RotateCcw, Settings2, Check, Image as ImageIcon, Download, Copy, X } from 'lucide-react';

interface ResultViewProps {
  gameId: GameId;
  results: GameResult[];
  betSettings: BetSettings;
  onPlayAgain: () => void;
  onChangeParticipants: () => void;
}

const MEDALS = ['🥇', '🥈', '🥉'];

const todayLabel = () => {
  const d = new Date();
  return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`;
};

export const ResultView: React.FC<ResultViewProps> = ({
  gameId,
  results,
  betSettings,
  onPlayAgain,
  onChangeParticipants,
}) => {
  const game = getGame(gameId);
  const [copied, setCopied] = useState<boolean>(false);
  const [copiedImage, setCopiedImage] = useState<boolean>(false);
  const [isCapturing, setIsCapturing] = useState<boolean>(false);
  const [captureFailed, setCaptureFailed] = useState<boolean>(false);
  const [copyFailed, setCopyFailed] = useState<boolean>(false);
  const [capturedImageUrl, setCapturedImageUrl] = useState<string | null>(null);
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [isImageModalOpen, setIsImageModalOpen] = useState<boolean>(false);
  const [isRevealed, setIsRevealed] = useState<boolean>(false);

  const captureRef = useRef<HTMLDivElement>(null);

  const total = results.length;
  const targetRank = gameTargetRank(gameId, betSettings.targetRank, total);
  const rankLabel = rankWord(targetRank, total);
  const target = results.find((r) => r.rank === targetRank) || results[results.length - 1];
  const item = betSettings.item;

  // Celebratory fanfare & confetti once the suspense reveal is over
  useEffect(() => {
    if (!isRevealed) return;
    sound.playVictoryFanfare();

    try {
      const animationEnd = Date.now() + 2500;
      const colors = ['#F59E0B', '#EF4444', '#10B981', '#3B82F6', '#EC4899'];
      const frame = () => {
        confetti({ disableForReducedMotion: true, particleCount: 5, angle: 60, spread: 60, origin: { x: 0 }, colors });
        confetti({ disableForReducedMotion: true, particleCount: 5, angle: 120, spread: 60, origin: { x: 1 }, colors });
        if (Date.now() < animationEnd) requestAnimationFrame(frame);
      };
      frame();
    } catch {
      // Silent catch
    }
  }, [isRevealed]);

  useEffect(() => {
    if (!isImageModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsImageModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isImageModalOpen]);

  // Capture the result card (without the share buttons) to a PNG
  const handleGenerateImage = async () => {
    if (!captureRef.current) return;
    setIsCapturing(true);
    setCaptureFailed(false);
    try {
      const canvas = await html2canvas(captureRef.current, {
        scale: 2,
        useCORS: true,
        backgroundColor: '#FFFBEB',
        logging: false,
      });
      setCapturedImageUrl(canvas.toDataURL('image/png'));
      // Wait for the blob before opening the modal so "copy image" works immediately
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      setCapturedBlob(blob);
      setIsImageModalOpen(true);
    } catch (err) {
      console.warn('Failed to capture result image:', err);
      setCaptureFailed(true);
    } finally {
      setIsCapturing(false);
    }
  };

  const handleDownloadImage = () => {
    if (!capturedImageUrl) return;
    const a = document.createElement('a');
    a.href = capturedImageUrl;
    // Local date (toISOString is UTC, a day behind in Korea before 9 a.m.)
    a.download = `who-pays_${game.id}_${new Date().toLocaleDateString('sv-SE')}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  // Copy the image for a direct paste into KakaoTalk / Slack (Ctrl+V)
  const handleCopyImageToClipboard = async () => {
    if (!capturedBlob) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': capturedBlob })]);
      setCopiedImage(true);
      setTimeout(() => setCopiedImage(false), 2000);
    } catch {
      // Clipboard images can be blocked; fall back to a download
      handleDownloadImage();
    }
  };

  const handleCopyResults = () => {
    if (!target) return;
    const lines = [
      `${game.emoji} ${game.name} — ${item.name} 내기 결과`,
      `${item.emoji} ${item.name} 쏘는 사람: ${target.participant.name} (${total}명 중 ${rankLabel})`,
      thanksLine(item),
      '',
      ...results.map((r) => {
        const head = r.rank <= 3 ? MEDALS[r.rank - 1] : `${r.rank}.`;
        const quote = r.rank === 1 && r.participant.catchphrase ? ` “${r.participant.catchphrase}”` : '';
        const mark = r.rank === targetRank ? ` 👈 ${item.name}` : '';
        return `${head} ${r.participant.name} · ${recordText(r)}${quote}${mark}`;
      }),
      '',
      `— ${APP_NAME}`,
    ];
    setCopyFailed(false);
    // The clipboard API needs a secure context (https or localhost); a LAN http address rejects it
    (navigator.clipboard?.writeText(lines.join('\n')) ?? Promise.reject(new Error('no clipboard')))
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => setCopyFailed(true));
  };

  const targetColor = target ? colorOf(target.participant) : null;

  return (
    <div className="max-w-3xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-7 pb-32">
      <div ref={captureRef} className="p-4 sm:p-6 bg-amber-50 rounded-3xl border border-amber-200 flex flex-col gap-5">
        <p className="text-center text-xs sm:text-sm font-bold text-amber-900">
          <span aria-hidden>{game.emoji}</span> {game.name} · {total}명 · {rankLabel} 당첨
        </p>

        {/* Hero: who pays */}
        {target && targetColor && (
          <div className="relative bg-gradient-to-b from-rose-100 via-white to-white border-2 border-rose-400 rounded-3xl px-5 pt-6 pb-5 text-center flex flex-col items-center shadow-md">
            <p className="text-sm sm:text-base font-black text-rose-600">
              <span aria-hidden>{item.emoji}</span> {item.name} 쏘는 사람
            </p>
            {/* The 1st-place catchphrase sits above the character here, where it can wrap instead of running off a phone screen */}
            {target.rank === 1 && target.participant.catchphrase && (
              <p
                className="mt-3 max-w-full bg-white border-2 rounded-2xl px-3 py-1 text-sm sm:text-base font-black break-keep shadow-sm"
                style={{ borderColor: targetColor.solid, color: targetColor.ink }}
              >
                “{target.participant.catchphrase}”
              </p>
            )}
            <div
              className={`${target.rank === 1 ? 'mt-6 sm:mt-8' : 'mt-3'} w-28 h-28 sm:w-36 sm:h-36 flex items-center justify-center`}
            >
              <div className="scale-[1.4] sm:scale-[1.8]">
                <MemberCharacter
                  participant={target.participant}
                  isWinner={target.rank === 1}
                  showCatchphrase={false}
                  mood="sweat"
                  size="lg"
                  showDust={false}
                />
              </div>
            </div>
            <h2
              className="mt-2 text-4xl sm:text-5xl font-black tracking-tight break-keep"
              style={{ color: targetColor.ink }}
            >
              {target.participant.name}
            </h2>
            <p className="mt-2 text-sm font-bold text-slate-600">
              {total}명 중 {rankLabel} · {recordText(target)}
            </p>
            <p className="mt-3 px-4 py-1.5 rounded-full bg-rose-500 text-white text-sm font-extrabold">
              {target.participant.name}님, {thanksLine(item)}
            </p>
          </div>
        )}

        {/* Share actions: inside the card for layout, left out of the captured image */}
        <div data-html2canvas-ignore className="flex flex-col items-center gap-1.5">
          <div className="grid grid-cols-2 gap-2 w-full max-w-sm">
            <button
              onClick={handleGenerateImage}
              disabled={isCapturing}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 bg-white hover:bg-slate-50 disabled:opacity-60 border border-slate-300 text-slate-800 rounded-xl font-bold text-sm transition-colors cursor-pointer"
            >
              <ImageIcon className="w-4 h-4 text-slate-500" aria-hidden />
              <span>{isCapturing ? '이미지 만드는 중' : '이미지 공유'}</span>
            </button>
            <button
              onClick={handleCopyResults}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 rounded-xl font-bold text-sm transition-colors cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600" aria-hidden />
                  <span className="text-emerald-700">복사됨</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-slate-500" aria-hidden />
                  <span>텍스트 복사</span>
                </>
              )}
            </button>
          </div>
          {captureFailed && (
            <p role="alert" className="text-xs font-semibold text-rose-600">
              이미지를 만들지 못했습니다. 텍스트 복사를 쓰거나 다시 시도하세요.
            </p>
          )}
          {copyFailed && (
            <p role="alert" className="text-xs font-semibold text-rose-600">
              이 주소에서는 브라우저가 복사를 막습니다. 이미지 공유의 PNG 저장을 쓰세요.
            </p>
          )}
        </div>

        {/* Full ranking */}
        <div className="bg-white rounded-2xl border border-amber-200/80 overflow-hidden">
          <h3 className="px-4 sm:px-5 py-3 border-b border-amber-100 text-sm font-extrabold text-slate-900">
            전체 순위
          </h3>
          <ol className="divide-y divide-slate-100">
            {results.map((r) => {
              const isTarget = r.rank === targetRank;
              const c = colorOf(r.participant);
              const quote = r.rank === 1 ? r.participant.catchphrase : undefined;
              return (
                <li
                  key={r.participant.id}
                  className={`flex items-center gap-3 px-3 sm:px-5 py-2.5 ${isTarget ? 'bg-rose-50' : ''}`}
                >
                  <span className="w-8 text-center shrink-0">
                    {r.rank <= 3 ? (
                      <span className="text-2xl" role="img" aria-label={`${r.rank}등`}>
                        {MEDALS[r.rank - 1]}
                      </span>
                    ) : (
                      <span className="text-sm font-black text-slate-500 tabular-nums">{r.rank}</span>
                    )}
                  </span>
                  <span className="w-10 h-10 shrink-0 flex items-center justify-center">
                    <MemberCharacter
                      participant={r.participant}
                      size="sm"
                      isWinner={r.rank === 1}
                      mood={isTarget ? 'sweat' : r.rank === 1 ? 'happy' : 'normal'}
                      showDust={false}
                    />
                  </span>
                  <span className="min-w-0 flex-1 flex items-center gap-1.5 flex-wrap">
                    <span className="text-sm sm:text-base font-black text-slate-900">{r.participant.name}</span>
                    {quote && (
                      <span
                        className="text-xs font-black px-2 py-0.5 rounded-full bg-white border-2"
                        style={{ borderColor: c.solid, color: c.ink }}
                      >
                        “{quote}”
                      </span>
                    )}
                    {isTarget && (
                      <span className="text-xs font-black px-2 py-0.5 rounded-full bg-rose-500 text-white whitespace-nowrap">
                        {item.emoji} {item.name}
                      </span>
                    )}
                  </span>
                  <span className="text-xs sm:text-sm font-bold text-slate-600 tabular-nums text-right shrink-0">
                    {recordText(r)}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>

        <p className="text-center text-[11px] font-semibold text-amber-800/70">
          {APP_NAME} · {todayLabel()}
        </p>
      </div>

      {/* Sticky next-game actions */}
      <div className="fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 px-4 py-3 shadow-lg">
        <div className="max-w-xl mx-auto grid grid-cols-[2fr_3fr] gap-2.5">
          <button
            onClick={onChangeParticipants}
            className="flex items-center justify-center gap-2 px-4 py-3 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 rounded-xl font-bold text-sm active:scale-95 transition-all cursor-pointer"
          >
            <Settings2 className="w-4 h-4 text-slate-500" aria-hidden />
            <span>설정 변경</span>
          </button>
          <button
            onClick={onPlayAgain}
            className="flex items-center justify-center gap-2 px-4 py-3 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white rounded-xl font-black text-sm sm:text-base shadow-md active:scale-95 transition-all cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" aria-hidden />
            <span>{game.playAgainLabel}</span>
          </button>
        </div>
      </div>

      {/* Suspense reveal of the bet target */}
      {!isRevealed && target && (
        <RevealOverlay
          results={results}
          target={target}
          headline={`${total}명 중 ${rankLabel}`}
          item={item}
          onDone={() => setIsRevealed(true)}
        />
      )}

      {/* Result image preview */}
      {isImageModalOpen && capturedImageUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          onClick={() => setIsImageModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="결과 이미지"
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden flex flex-col max-h-[92vh]"
          >
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-extrabold text-slate-900 text-base">결과 이미지</h3>
              <button
                onClick={() => setIsImageModalOpen(false)}
                aria-label="닫기"
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-500 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-3">
              <p className="text-xs text-slate-600">복사해서 카카오톡이나 슬랙에 붙여 넣거나 PNG로 저장하세요.</p>
              <div className="rounded-2xl border border-slate-200 overflow-hidden max-h-[52vh] overflow-y-auto bg-amber-50">
                <img src={capturedImageUrl} alt="경기 결과 이미지" className="w-full h-auto block" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleCopyImageToClipboard}
                  className="py-2.5 px-3 bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-sm rounded-xl flex items-center justify-center gap-1.5 active:scale-95 transition-all cursor-pointer"
                >
                  {copiedImage ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-300" aria-hidden />
                      <span>복사됨</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" aria-hidden />
                      <span>이미지 복사</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadImage}
                  className="py-2.5 px-3 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-extrabold text-sm rounded-xl flex items-center justify-center gap-1.5 active:scale-95 transition-all cursor-pointer"
                >
                  <Download className="w-4 h-4 text-slate-500" aria-hidden />
                  <span>PNG 저장</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
