import React, { useEffect, useRef } from 'react';
import { CircleAlert } from 'lucide-react';

/**
 * Asked when the browser's / phone's back button is pressed in a board game. Keys stop here while it is open, so the
 * game under it (Space throws the yut) doesn't react; Esc keeps playing.
 */
export const LeaveGameDialog: React.FC<{ onStay: () => void; onLeave: () => void }> = ({ onStay, onLeave }) => {
  const stayRef = useRef<HTMLButtonElement>(null);
  const leaveRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    stayRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        onStay();
      } else if (e.key === 'Tab') {
        // Focus stays on the two buttons
        e.preventDefault();
        (document.activeElement === stayRef.current ? leaveRef : stayRef).current?.focus();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      before?.focus?.();
    };
  }, [onStay]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
      onClick={onStay}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="leave-game-title"
        aria-describedby="leave-game-text"
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-3xl shadow-2xl max-w-sm w-full p-5 sm:p-6"
      >
        <h3 id="leave-game-title" className="flex items-center gap-2 text-lg font-black text-slate-900">
          <CircleAlert className="w-5 h-5 text-rose-600 shrink-0" aria-hidden />
          경기를 그만둘까요?
        </h3>
        <p id="leave-game-text" className="mt-2 pl-7 text-sm text-slate-600 break-keep">
          지금 판은 저장되지 않고 로비로 돌아갑니다.
        </p>
        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <button
            ref={leaveRef}
            type="button"
            onClick={onLeave}
            title="이 판을 그만두고 로비로 돌아감"
            className="py-3 rounded-xl border-2 border-rose-600 bg-white hover:bg-rose-50 text-rose-700 text-base font-black cursor-pointer active:scale-95 transition-all focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-rose-200"
          >
            중단
          </button>
          <button
            ref={stayRef}
            type="button"
            onClick={onStay}
            title="하던 판으로 돌아감"
            className="py-3 rounded-xl border-2 border-slate-900 bg-slate-900 hover:bg-slate-700 text-white text-base font-black cursor-pointer active:scale-95 transition-all focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-slate-300"
          >
            계속
          </button>
        </div>
      </div>
    </div>
  );
};
