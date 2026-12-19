import React, { useEffect, useRef } from 'react';
import { CircleAlert } from 'lucide-react';
import { useBackLayer } from '../hooks/useBackLayer';
import { useDialogFocus } from '../hooks/useDialogFocus';

/**
 * Asked before a running game is left: the back button (browser, phone, TV remote), 홈, the logo, 경기 중단 in a quiz
 * (`utils/leave`). Opens on 계속 (the safe side); back again or Esc keeps playing. Left / right arrows move between the two buttons. Keys stop here while it is open, so
 * the game under it (Space throws the yut, Enter moves a quiz on) doesn't react; the focused button still gets its
 * Enter / Space press.
 */
export const LeaveGameDialog: React.FC<{ onStay: () => void; onLeave: () => void }> = ({ onStay, onLeave }) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const stayRef = useRef<HTMLButtonElement>(null);
  const leaveRef = useRef<HTMLButtonElement>(null);
  useBackLayer(true, onStay);
  useDialogFocus(boxRef, true, stayRef);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      const other = () => (document.activeElement === stayRef.current ? leaveRef : stayRef).current?.focus();
      if (e.key === 'Escape') {
        e.preventDefault();
        onStay();
      } else if (e.key === 'Tab') {
        e.preventDefault();
        other();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        leaveRef.current?.focus();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stayRef.current?.focus();
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        // Nothing above or below the two buttons
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onStay]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
      onClick={onStay}
    >
      <div
        ref={boxRef}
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
