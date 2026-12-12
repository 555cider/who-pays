import React, { useEffect, useRef, useState } from 'react';
import html2canvas from 'html2canvas-pro';
import { Check, Copy, Download, Image as ImageIcon, RotateCcw, Settings2, X } from 'lucide-react';
import { APP_NAME } from '../../brand';

const dateLabel = new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'numeric', day: 'numeric' });

interface ResultShellProps {
  /** Top line of the card: game, head count */
  headline: React.ReactNode;
  /** Big card under the headline: who pays, who won */
  hero: React.ReactNode;
  /** Between the hero and the share buttons (today's record) */
  afterHero?: React.ReactNode;
  rankingTitle: string;
  /** `<li>` rows of the ranking */
  ranking: React.ReactNode;
  /** After the ranking (highlights) */
  afterRanking?: React.ReactNode;
  /** Plain-text result for the clipboard */
  copyText: () => string;
  /** File name part after `who-pays_` */
  fileTag: string;
  playAgainLabel: string;
  playAgainTitle: string;
  onPlayAgain: () => void;
  changeTitle: string;
  onChangeSettings: () => void;
  /** Overlays on top (the bet reveal) */
  children?: React.ReactNode;
}

/**
 * Frame of every result screen: the card that becomes the shared image, image and text sharing, and the sticky
 * 설정 변경 / 재경기 bar.
 */
export const ResultShell: React.FC<ResultShellProps> = ({
  headline,
  hero,
  afterHero,
  rankingTitle,
  ranking,
  afterRanking,
  copyText,
  fileTag,
  playAgainLabel,
  playAgainTitle,
  onPlayAgain,
  changeTitle,
  onChangeSettings,
  children,
}) => {
  const [copied, setCopied] = useState(false);
  const [copiedImage, setCopiedImage] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [captureFailed, setCaptureFailed] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [capturedImageUrl, setCapturedImageUrl] = useState<string | null>(null);
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [isImageModalOpen, setIsImageModalOpen] = useState(false);

  const captureRef = useRef<HTMLDivElement>(null);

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
    a.download = `who-pays_${fileTag}_${new Date().toLocaleDateString('sv-SE')}.png`;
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

  // Nothing to copy (no results): the button is off rather than copying an empty text and saying 복사됨
  const text = copyText();
  const handleCopyResults = () => {
    if (!text) return;
    setCopyFailed(false);
    // The clipboard API needs a secure context (https or localhost); a LAN http address rejects it
    (navigator.clipboard?.writeText(text) ?? Promise.reject(new Error('no clipboard')))
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => setCopyFailed(true));
  };

  return (
    <div className="max-w-3xl w-full mx-auto px-4 sm:px-6 pt-5 sm:pt-7 pb-32">
      <div ref={captureRef} className="p-4 sm:p-6 bg-amber-50 rounded-3xl border border-amber-200 flex flex-col gap-5">
        <p className="text-center text-xs sm:text-sm font-bold text-amber-900">{headline}</p>

        {hero}
        {afterHero}

        {/* Share actions: inside the card for layout, left out of the captured image */}
        <div data-html2canvas-ignore className="flex flex-col items-center gap-1.5">
          <div className="grid grid-cols-2 gap-2 w-full max-w-sm">
            <button
              onClick={handleGenerateImage}
              disabled={isCapturing}
              title="결과 이미지 생성"
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 bg-white hover:bg-slate-50 disabled:opacity-60 border border-slate-300 text-slate-800 rounded-xl font-bold text-sm transition-colors cursor-pointer"
            >
              <ImageIcon className="w-4 h-4 text-slate-500" aria-hidden />
              <span>{isCapturing ? '이미지 만드는 중' : '이미지 공유'}</span>
            </button>
            <button
              onClick={handleCopyResults}
              disabled={!text}
              title={text ? '결과 텍스트 복사' : '복사할 결과 없음'}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 bg-white hover:bg-slate-50 disabled:opacity-60 disabled:cursor-not-allowed border border-slate-300 text-slate-800 rounded-xl font-bold text-sm transition-colors cursor-pointer"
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

        <div className="bg-white rounded-2xl border border-amber-200/80 overflow-hidden">
          <h3 className="px-4 sm:px-5 py-3 border-b border-amber-100 text-sm font-extrabold text-slate-900">
            {rankingTitle}
          </h3>
          <ol className="divide-y divide-slate-100">{ranking}</ol>
        </div>
        {afterRanking}

        <p className="text-center text-[11px] font-semibold text-amber-800/70">
          {APP_NAME} · {dateLabel.format(new Date())}
        </p>
      </div>

      {/* Sticky next-game actions */}
      <div className="fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 px-4 py-3 shadow-lg">
        <div className="max-w-xl mx-auto grid grid-cols-[2fr_3fr] gap-2.5">
          <button
            onClick={onChangeSettings}
            title={changeTitle}
            className="flex items-center justify-center gap-2 px-4 py-3 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 rounded-xl font-bold text-sm active:scale-95 transition-all cursor-pointer"
          >
            <Settings2 className="w-4 h-4 text-slate-500" aria-hidden />
            <span>설정 변경</span>
          </button>
          <button
            onClick={onPlayAgain}
            title={playAgainTitle}
            className="flex items-center justify-center gap-2 px-4 py-3 bg-gradient-to-r from-amber-700 to-orange-700 hover:from-amber-800 hover:to-orange-800 text-white rounded-xl font-black text-sm sm:text-base shadow-md active:scale-95 transition-all cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" aria-hidden />
            <span>{playAgainLabel}</span>
          </button>
        </div>
      </div>

      {children}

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
                title="닫기"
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
                  title="이미지 복사"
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
                  title="PNG 저장"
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
