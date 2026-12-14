import React, { useEffect, useRef, useState } from 'react';
import { ChartColumn, Trash2 } from 'lucide-react';

/** How long 기록 지우기 waits for the second press */
const CONFIRM_MS = 3000;
/** A second press this soon after the first is a double tap or a bounce, not a confirmation */
const SECOND_PRESS_MIN_MS = 400;
/** Both labels in one grid cell: the longer one sets the width */
const LABEL = 'col-start-1 row-start-1 flex items-center justify-center gap-1 whitespace-nowrap';

interface TodaySummaryProps {
  rounds: number;
  /** Called on the second press within 3 s */
  onClear: () => void;
}

/**
 * 「오늘 N판 · 기록 지우기」 beside the member heading. The first press turns the same button into 「한 번 더 누르면
 * 지움」 for 3 s; a second press in that time (but not within 0.4 s, nor a held Enter) clears. Both labels share one
 * width, so nothing beside it moves.
 */
export const TodaySummary: React.FC<TodaySummaryProps> = ({ rounds, onClear }) => {
  const [armed, setArmed] = useState(false);
  const armedAt = useRef(0);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), CONFIRM_MS);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <div className="flex items-center gap-2">
      <span className="flex items-center gap-1.5 text-xs font-extrabold text-slate-600 tabular-nums whitespace-nowrap">
        <ChartColumn className="w-3.5 h-3.5 text-slate-500" aria-hidden />
        오늘 {rounds}판
      </span>
      <button
        type="button"
        onClick={() => {
          if (!armed) {
            armedAt.current = performance.now();
            return setArmed(true);
          }
          if (performance.now() - armedAt.current < SECOND_PRESS_MIN_MS) return;
          setArmed(false);
          onClear();
        }}
        // A held remote OK repeats Enter, and every repeat is a click
        onKeyDown={(e) => {
          if (e.key === 'Enter' && e.repeat) e.preventDefault();
        }}
        title="오늘 당첨 기록 지우기"
        className={`px-3 py-1.5 text-xs font-bold rounded-lg border bg-white transition-colors cursor-pointer ${
          armed ? 'border-rose-400 text-rose-700' : 'border-slate-300 text-slate-700 hover:bg-slate-50'
        }`}
      >
        <span className="grid" aria-live="polite">
          <span className={`${LABEL} ${armed ? 'invisible' : ''}`}>
            <Trash2 className="w-3.5 h-3.5 text-slate-500" aria-hidden />
            기록 지우기
          </span>
          <span className={`${LABEL} ${armed ? '' : 'invisible'}`}>
            <Trash2 className="w-3.5 h-3.5 text-rose-500" aria-hidden />
            한 번 더 누르면 지움
          </span>
        </span>
      </button>
    </div>
  );
};
