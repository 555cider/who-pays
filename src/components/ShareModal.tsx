import React, { useEffect, useId, useRef, useState } from 'react';
import { X, Copy, Check, Share2, Users, Info } from 'lucide-react';
import { Participant } from '../types';
import { membersLink } from '../data/rosterLink';
import { APP_NAME } from '../brand';
import { useBackLayer } from '../hooks/useBackLayer';
import { useDialogFocus } from '../hooks/useDialogFocus';

interface ShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** This browser's members, which the link can carry. */
  members: Participant[];
}

/** An address only this PC (or the same Wi-Fi) can open: the link is no use to someone elsewhere. */
function isLocalAddress(host: string): boolean {
  return (
    host === 'localhost' ||
    /^127\./.test(host) ||
    /^(10|192\.168)\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  );
}

/** Why this page's address won't work for a teammate elsewhere, or null when it will. */
function localAddressNote(): string | null {
  if (location.protocol === 'file:')
    return '지금은 PC의 파일을 직접 연 주소라 이 PC에서만 열립니다. 팀원에게는 사이트를 배포한 주소로 보내세요.';
  if (isLocalAddress(location.hostname))
    return '지금 주소는 이 PC나 같은 와이파이에서만 열립니다. 밖에 있는 팀원에게는 사이트를 배포한 주소로 보내세요.';
  return null;
}

export const ShareModal: React.FC<ShareModalProps> = ({ isOpen, onClose, members }) => {
  const titleId = useId();
  const localNote = localAddressNote();
  const [withMembers, setWithMembers] = useState(true);
  const [copy, setCopy] = useState<'idle' | 'done' | 'failed'>('idle');
  const boxRef = useRef<HTMLDivElement>(null);
  useBackLayer(isOpen, onClose);
  useDialogFocus(boxRef, isOpen);

  useEffect(() => {
    if (!isOpen) return;
    setCopy('idle');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const canCarry = members.length > 0;
  const link = membersLink(canCarry && withMembers ? members : []);
  const canShare = typeof navigator.share === 'function';

  const handleCopy = () => {
    navigator.clipboard.writeText(link).then(
      () => {
        setCopy('done');
        setTimeout(() => setCopy('idle'), 2000);
      },
      () => setCopy('failed'),
    );
  };

  const handleShare = () => {
    navigator.share({ title: APP_NAME, url: link }).catch(() => {
      // Closing the share sheet rejects too; nothing to report
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/50 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={boxRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h3 id={titleId} className="font-extrabold text-slate-900 text-base flex items-center gap-2">
            <Share2 className="w-5 h-5 text-amber-600" aria-hidden />
            팀원 공유
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="p-1.5 rounded-full hover:bg-slate-100 text-slate-500 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-4 space-y-4 text-sm text-slate-700">
          <p>이 링크를 메신저로 보내면 팀원이 폰이나 PC에서 바로 엽니다.</p>

          <label
            className={`flex items-start gap-3 p-3 rounded-2xl border-2 transition-colors ${
              canCarry
                ? 'cursor-pointer border-amber-200 bg-amber-50/60 hover:border-amber-300'
                : 'border-slate-200 bg-slate-50 opacity-70'
            }`}
          >
            <input
              type="checkbox"
              checked={canCarry && withMembers}
              disabled={!canCarry}
              onChange={(e) => {
                setWithMembers(e.target.checked);
                setCopy('idle');
              }}
              className="mt-0.5 w-5 h-5 accent-amber-500 shrink-0"
            />
            <span className="min-w-0">
              <span className="flex items-center gap-1.5 font-extrabold text-slate-900">
                <Users className="w-4 h-4 text-amber-600" aria-hidden />
                멤버 목록 포함{canCarry && ` (${members.length}명)`}
              </span>
              <span className="block mt-0.5 text-xs text-slate-600">
                {canCarry
                  ? '받은 사람이 링크를 열면 이 멤버들을 불러올지 묻습니다. 멤버 정보는 링크 안에만 담기고 사이트에는 저장되지 않습니다.'
                  : '로비에서 멤버를 추가하면 링크에 함께 담을 수 있습니다.'}
              </span>
            </span>
          </label>

          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              aria-label="공유 링크"
              value={link}
              onFocus={(e) => e.currentTarget.select()}
              className="w-full min-w-0 text-xs font-mono px-3 py-2.5 bg-white rounded-xl border border-slate-300 text-slate-700"
            />
            <button
              type="button"
              onClick={handleCopy}
              className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-xs rounded-xl flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              {copy === 'done' ? <Check className="w-4 h-4" aria-hidden /> : <Copy className="w-4 h-4" aria-hidden />}
              <span>{copy === 'done' ? '복사됨' : '링크 복사'}</span>
            </button>
          </div>
          {copy === 'failed' && (
            <p role="alert" className="text-xs font-bold text-rose-600">
              복사하지 못했습니다. 링크 칸을 눌러 전체 선택한 뒤 직접 복사하세요.
            </p>
          )}

          {canShare && (
            <button
              type="button"
              onClick={handleShare}
              className="w-full py-2.5 rounded-xl border-2 border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Share2 className="w-4 h-4" aria-hidden />
              <span>메신저로 공유</span>
            </button>
          )}

          {localNote && (
            <p className="flex items-start gap-2 text-xs text-slate-500">
              <Info className="w-4 h-4 shrink-0 mt-px" aria-hidden />
              <span>{localNote}</span>
            </p>
          )}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl text-sm font-bold text-slate-700 hover:bg-slate-200 transition-colors cursor-pointer"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
};
