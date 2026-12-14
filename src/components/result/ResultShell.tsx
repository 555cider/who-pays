import React, { useEffect, useRef, useState } from 'react';
import html2canvas from 'html2canvas-pro';
import { Check, Copy, Download, Image as ImageIcon, RotateCcw, Settings2, Shuffle, X } from 'lucide-react';
import { APP_NAME } from '../../brand';
import { useBackLayer } from '../../hooks/useBackLayer';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { isTv } from '../../utils/tv';
import type { BetGroup } from '../../utils/bet';

/** 재경기 and 다른 게임 ignore key presses this long after 재경기 takes the focus */
const REPLAY_KEY_GUARD_MS = 800;

const OUTLINE_BUTTON =
  'flex items-center justify-center gap-2 px-2 sm:px-4 py-3 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 rounded-xl font-bold text-sm whitespace-nowrap active:scale-95 transition-all cursor-pointer';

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
  /** 다른 게임 between 설정 변경 and 재경기: another game with the same players and bet */
  onOtherGame?: () => void;
  otherTitle?: string;
  /** No other game fits: 다른 게임 stays in its place (the bar does not shift), disabled with this as its tooltip */
  otherDisabledTitle?: string;
  /** Panel beside the card on wide screens (lg and the TV), left out of the shared image */
  aside?: React.ReactNode;
  /** Overlays on top (the bet reveal) */
  children?: React.ReactNode;
  /** An overlay in `children` holds the keys (재경기 takes focus once it is gone) and hides the action bar under it */
  overlayOpen?: boolean;
  /** 「QR 공유」 for the share row; the TV shows the row with this button alone */
  qrShare?: React.ReactNode;
  /** A result opened from a link (ReceivedResult): no share row or replay bar, these around the card instead */
  received?: ReceivedParts;
}

export interface ReceivedParts {
  /** When the game ended (the card's date) */
  at: number;
  /** The ranks that paid, as carried by the link */
  group: BetGroup;
  /** Above the card */
  banner: React.ReactNode;
  /** Under the card */
  after: React.ReactNode;
  /** In place of the replay bar; `card` is the element the image is made from */
  bar: (card: React.RefObject<HTMLDivElement | null>) => React.ReactNode;
}

/**
 * Frame of every result screen: the card that becomes the shared image, image and text sharing, and the sticky
 * 설정 변경 / (다른 게임) / 재경기 bar. The TV app leaves sharing out (no clipboard, files or share sheet there);
 * 재경기 takes the focus, so the remote's next press plays again.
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
  onOtherGame,
  otherTitle,
  otherDisabledTitle,
  aside,
  children,
  overlayOpen = false,
  qrShare,
  received,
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
  const playAgainRef = useRef<HTMLButtonElement>(null);
  const imageBoxRef = useRef<HTMLDivElement>(null);
  const imageOpen = isImageModalOpen && !!capturedImageUrl;
  useBackLayer(imageOpen, () => setIsImageModalOpen(false));
  useDialogFocus(imageBoxRef, imageOpen);
  // 재경기 gets the focus once the reveal is gone, but takes no key press for a moment: the press (or a held key)
  // that skipped the reveal or opened this screen must not start the next round before anyone has seen who pays
  const focusedAt = useRef(0);
  useEffect(() => {
    if (overlayOpen) return;
    focusedAt.current = performance.now();
    playAgainRef.current?.focus({ preventScroll: true });
  }, [overlayOpen]);
  const guarded = (action: () => void) => (e: React.MouseEvent) => {
    // detail 0: a key press (Enter·remote OK), not a pointer
    if (e.detail === 0 && performance.now() - focusedAt.current < REPLAY_KEY_GUARD_MS) return;
    action();
  };
  const noHeldEnter = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && e.repeat) e.preventDefault();
  };
  // TV keys in the bar. Left·right stay among its buttons (the page-wide arrows prefer page content, and the ranking
  // box beside would take them). Up goes to the card's own button (`data-result-up`: 빼고 재경기), scrolled clear of
  // the bar and the header (the page may have been scrolled down through the ranking); without one, to the ranking
  // box (focusable there), scrolled in. From either the arrows go on through the page as with any text taller than
  // the screen.
  const rankingRef = useRef<HTMLDivElement>(null);
  const headerBottom = () => (document.querySelector('header')?.getBoundingClientRect().bottom ?? 0) + 12;
  const barKeys = (e: React.KeyboardEvent<HTMLElement>) => {
    if (!isTv || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const buttons = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
      buttons[buttons.indexOf(e.target as HTMLButtonElement) + (e.key === 'ArrowLeft' ? -1 : 1)]?.focus();
      return;
    }
    if (e.key !== 'ArrowUp') return;
    const up = captureRef.current?.querySelector<HTMLElement>('[data-result-up]');
    if (up) {
      e.preventDefault();
      up.focus({ preventScroll: true });
      const barTop = e.currentTarget.getBoundingClientRect().top - 12;
      const r = up.getBoundingClientRect();
      const top = headerBottom();
      if (r.top < top) scrollBy(0, r.top - top);
      else if (r.bottom > barTop) scrollBy(0, r.bottom - barTop);
      return;
    }
    const box = rankingRef.current;
    if (!box) return;
    e.preventDefault();
    box.focus({ preventScroll: true });
    scrollBy(0, box.getBoundingClientRect().top - headerBottom());
  };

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
    <div
      className={`max-w-3xl w-full mx-auto px-4 sm:px-6 pt-5 sm:pt-7 pb-32 ${
        aside ? 'lg:max-w-6xl lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-6 lg:items-start' : ''
      }`}
    >
      {received?.banner}
      <div ref={captureRef} className="p-4 sm:p-6 bg-amber-50 rounded-3xl border border-amber-200 flex flex-col gap-5">
        <p className="text-center text-xs sm:text-sm font-bold text-amber-900">{headline}</p>

        {hero}
        {afterHero}

        {/* Share actions: inside the card for layout, left out of the captured image */}
        <div
          data-html2canvas-ignore
          className={received || (isTv && !qrShare) ? 'hidden' : 'flex flex-col items-center gap-1.5'}
        >
          <div
            // Three buttons on a phone: labels only, so none wraps to two lines
            className={
              isTv
                ? 'flex'
                : `grid gap-2 w-full ${qrShare ? 'grid-cols-3 max-w-md max-sm:[&_svg]:hidden' : 'grid-cols-2 max-w-sm'}`
            }
          >
            <button
              onClick={handleGenerateImage}
              disabled={isCapturing}
              title="결과 이미지 생성"
              className={`${isTv ? 'hidden' : 'flex'} items-center justify-center gap-1.5 px-3 py-2.5 bg-white hover:bg-slate-50 disabled:opacity-60 border border-slate-300 text-slate-800 rounded-xl font-bold text-sm transition-colors cursor-pointer`}
            >
              <ImageIcon className="w-4 h-4 text-slate-500" aria-hidden />
              <span>{isCapturing ? '이미지 만드는 중' : '이미지 공유'}</span>
            </button>
            <button
              onClick={handleCopyResults}
              disabled={!text}
              title={text ? '결과 텍스트 복사' : '복사할 결과 없음'}
              className={`${isTv ? 'hidden' : 'flex'} items-center justify-center gap-1.5 px-3 py-2.5 bg-white hover:bg-slate-50 disabled:opacity-60 disabled:cursor-not-allowed border border-slate-300 text-slate-800 rounded-xl font-bold text-sm transition-colors cursor-pointer`}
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
            {qrShare}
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

        <div
          ref={rankingRef}
          tabIndex={isTv ? 0 : undefined}
          aria-label={isTv ? rankingTitle : undefined}
          className="bg-white rounded-2xl border border-amber-200/80 overflow-hidden"
        >
          <h3 className="px-4 sm:px-5 py-3 border-b border-amber-100 text-sm font-extrabold text-slate-900">
            {rankingTitle}
          </h3>
          <ol className="divide-y divide-slate-100">{ranking}</ol>
        </div>
        {afterRanking}

        <p className="text-center text-[11px] font-semibold text-amber-800/70">
          {APP_NAME} · {dateLabel.format(received ? new Date(received.at) : new Date())}
        </p>
      </div>

      {/* data-result-aside: the TV layout (index.css) moves its sticky top under the header inside the safe area */}
      {aside && (
        <aside data-result-aside className="hidden lg:block lg:sticky lg:top-[84px]">
          {aside}
        </aside>
      )}

      {/* Sticky next-game actions */}
      <div
        data-result-bar
        onKeyDown={barKeys}
        // See-through under the reveal (it showed through the dimmed overlay as a dark patch); opacity, not visibility:
        // a just-unhidden button can't take the focus in the TV WebView, and 재경기 takes it as the reveal closes
        className={`fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 px-4 py-3 shadow-lg ${overlayOpen ? 'opacity-0 pointer-events-none' : ''} ${received ? 'hidden' : ''}`}
      >
        <div
          className={`mx-auto grid gap-2 sm:gap-2.5 ${
            onOtherGame ? 'max-w-[672px] grid-cols-[1fr_1fr_1.5fr]' : 'max-w-xl grid-cols-[2fr_3fr]'
          }`}
        >
          <button onClick={onChangeSettings} title={changeTitle} className={OUTLINE_BUTTON}>
            <Settings2 className={`w-4 h-4 text-slate-500 ${onOtherGame ? 'hidden sm:block' : ''}`} aria-hidden />
            <span>설정 변경</span>
          </button>
          {onOtherGame && (
            <button
              onClick={guarded(onOtherGame)}
              onKeyDown={noHeldEnter}
              disabled={!!otherDisabledTitle}
              title={otherDisabledTitle ?? otherTitle}
              className={`${OUTLINE_BUTTON} disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white disabled:active:scale-100`}
            >
              <Shuffle className="hidden sm:block w-4 h-4 text-slate-500" aria-hidden />
              <span>다른 게임</span>
            </button>
          )}
          <button
            ref={playAgainRef}
            onClick={guarded(onPlayAgain)}
            onKeyDown={noHeldEnter}
            title={playAgainTitle}
            className="flex items-center justify-center gap-2 px-3 sm:px-4 py-3 bg-gradient-to-r from-amber-700 to-orange-700 hover:from-amber-800 hover:to-orange-800 text-white rounded-xl font-black text-sm sm:text-base whitespace-nowrap shadow-md active:scale-95 transition-all cursor-pointer"
          >
            <RotateCcw className={`w-4 h-4 ${onOtherGame ? 'hidden sm:block' : ''}`} aria-hidden />
            <span>{playAgainLabel}</span>
          </button>
        </div>
      </div>

      {received?.after}
      {received?.bar(captureRef)}
      {children}

      {/* Result image preview */}
      {isImageModalOpen && capturedImageUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          onClick={() => setIsImageModalOpen(false)}
        >
          <div
            ref={imageBoxRef}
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
