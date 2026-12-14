import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { correction, generate } from 'lean-qr';
import { toSvgPath } from 'lean-qr/extras/svg';
import { Camera, QrCode } from 'lucide-react';
import { BetSettings, GameId, GameResult } from '../../types';
import { getGame } from '../../games/registry';
import { betGroup } from '../../utils/bet';
import { groupWord } from '../../data/betItems';
import { resultLink } from '../../data/resultLink';
import { useBackLayer } from '../../hooks/useBackLayer';
import { useDialogFocus } from '../../hooks/useDialogFocus';

/** QR box side (CSS px): 3 m from a 55-inch TV a phone camera still reads 13-version codes at this size */
const QR_BOX = 540;
const QUIET = 4;

/** Same look as the share row's other buttons (ResultShell) */
export const SHARE_BUTTON =
  'flex items-center justify-center gap-1.5 px-3 py-2.5 bg-white hover:bg-slate-50 disabled:opacity-60 border border-slate-300 text-slate-800 rounded-xl font-bold text-sm whitespace-nowrap transition-colors cursor-pointer';

interface QrShareProps {
  gameId: GameId;
  results: GameResult[];
  betSettings: BetSettings;
}

/**
 * 「QR 공유」 in the result card's share row: a dialog with a QR code of the result link, for a phone to open the result
 * on the published app (the TV app can't hand files or links on). The link is made when the dialog opens, with the
 * time of that moment, and kept while it stays open.
 */
/** `onOpen`: the result stops its confetti, which would fall over the code */
export const QrShareButton: React.FC<QrShareProps & { onOpen?: () => void }> = ({ onOpen, ...props }) => {
  const [openedAt, setOpenedAt] = useState<number | null>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          onOpen?.();
          setOpenedAt(Date.now());
        }}
        title="결과를 폰에서 여는 QR 코드"
        className={SHARE_BUTTON}
      >
        <QrCode className="w-4 h-4 text-slate-500" aria-hidden />
        <span>QR 공유</span>
      </button>
      {openedAt !== null && <QrDialog {...props} at={openedAt} onClose={() => setOpenedAt(null)} />}
    </>
  );
};

const QrDialog: React.FC<QrShareProps & { at: number; onClose: () => void }> = ({
  gameId,
  results,
  betSettings,
  at,
  onClose,
}) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useBackLayer(true, onClose);
  useDialogFocus(boxRef, true, closeRef);

  const qr = useMemo(() => {
    const code = generate(resultLink(gameId, results, betSettings, at), {
      minCorrectionLevel: correction.M,
      maxCorrectionLevel: correction.M,
    });
    const total = code.size + 2 * QUIET;
    // Whole device pixels per module, so every module is drawn the same size
    const dpr = window.devicePixelRatio || 1;
    const side = (Math.floor((QR_BOX * dpr) / total) * total) / dpr;
    return { path: toSvgPath(code), total, side };
  }, [gameId, results, betSettings, at]);

  const game = getGame(gameId);
  const total = results.length;
  const group = betGroup(gameId, betSettings, total);

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <div
        ref={boxRef}
        role="dialog"
        aria-modal="true"
        aria-label="QR 공유"
        className="w-full max-w-[1060px] max-h-full overflow-y-auto flex flex-col md:flex-row gap-6 md:gap-10 p-5 md:p-8 bg-white rounded-[28px] shadow-2xl"
      >
        <div
          className="shrink-0 mx-auto aspect-square w-full flex items-center justify-center bg-white border border-slate-200 rounded-[20px]"
          style={{ maxWidth: QR_BOX }}
        >
          <svg
            viewBox={`${-QUIET} ${-QUIET} ${qr.total} ${qr.total}`}
            width={qr.side}
            height={qr.side}
            shapeRendering="crispEdges"
            role="img"
            aria-label="결과 링크 QR 코드"
            className="block max-w-full h-auto"
          >
            <rect x={-QUIET} y={-QUIET} width={qr.total} height={qr.total} fill="#fff" />
            <path d={qr.path} fill="#000" />
          </svg>
        </div>

        <div className="flex-1 min-w-0 flex flex-col pt-1 break-keep">
          <div className="flex items-center gap-2.5">
            <QrCode className="w-[26px] h-[26px] text-slate-900" aria-hidden />
            <h2 className="text-2xl md:text-[28px] font-black text-slate-900">QR 공유</h2>
          </div>
          <p className="mt-1.5 text-base font-bold text-slate-600">
            {game.name} · {total}명 · {groupWord(group.start, group.count, total)} 당첨
          </p>

          <div className="mt-5 border border-slate-200 rounded-[18px] overflow-hidden">
            <div className="flex items-center gap-2 px-[18px] py-3 bg-slate-50 border-b border-slate-200">
              <Camera className="w-[18px] h-[18px] text-slate-500" aria-hidden />
              <b className="text-base font-extrabold text-slate-900">폰에서 여는 법</b>
            </div>
            <ol className="px-[18px] py-4 flex flex-col gap-4">
              <Step n={1} title="폰 카메라를 QR 코드에 비춥니다" after="뜨는 링크를 누르면 결과 카드가 열립니다" />
              <Step n={2} title="이미지 저장이나 공유를 누릅니다" after="카카오톡이나 사진첩으로 보낼 수 있습니다" />
            </ol>
          </div>

          <p className="mt-[18px] text-[15px] font-extrabold text-slate-700">알아 둘 점</p>
          <ul className="mt-1.5 pl-5 list-disc text-[15px] font-semibold text-slate-500 flex flex-col gap-1">
            <li>폰에 인터넷 연결이 필요합니다</li>
            <li>이름과 순위는 링크에만 담기고 서버에 저장되지 않습니다</li>
          </ul>

          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            // A held OK (the press that opened this) must not close it again at once
            onKeyDown={(e) => {
              if (e.key === 'Enter' && e.repeat) e.preventDefault();
            }}
            className="mt-6 md:mt-auto h-[52px] shrink-0 rounded-[14px] border border-slate-300 bg-white hover:bg-slate-50 text-[17px] font-extrabold text-slate-800 active:scale-95 transition-all cursor-pointer"
          >
            닫기
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

const Step: React.FC<{ n: number; title: string; after: string }> = ({ n, title, after }) => (
  <li className="flex gap-3">
    <span className="shrink-0 w-7 h-7 rounded-full bg-slate-900 text-white text-[15px] font-black flex items-center justify-center">
      {n}
    </span>
    <div>
      <p className="text-base md:text-lg font-extrabold text-slate-900">{title}</p>
      <p className="mt-0.5 text-sm md:text-[15px] font-semibold text-slate-500">↳ {after}</p>
    </div>
  </li>
);
