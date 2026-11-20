import React, { useEffect, useRef, useState } from 'react';
import { FastForward, Timer } from 'lucide-react';
import { sound } from '../../utils/sound';

/**
 * 3-2-1-GO countdown. Returns the number on screen (3..1, 0 = GO, -1 = done) and whether play has started.
 */
export function useCountdown(): { count: number; started: boolean } {
  const [count, setCount] = useState<number>(3);

  useEffect(() => {
    let c = 3;
    sound.playCountdownNumber(3);
    const timers: ReturnType<typeof setTimeout>[] = [];
    const interval = setInterval(() => {
      c--;
      if (c > 0) {
        setCount(c);
        sound.playCountdownNumber(c);
      } else {
        clearInterval(interval);
        setCount(0);
        sound.playGo();
        timers.push(setTimeout(() => setCount(-1), 500));
      }
    }, 800);
    return () => {
      clearInterval(interval);
      timers.forEach(clearTimeout);
    };
  }, []);

  return { count, started: count <= 0 };
}

/** Collects timeouts so a game can clear every pending step on unmount (e.g. "경기 중단"). */
export function useTimers() {
  const ref = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => {
    const timers = ref.current;
    return () => timers.forEach(clearTimeout);
  }, []);
  return (fn: () => void, ms: number) => {
    ref.current.push(setTimeout(fn, ms));
  };
}

interface GameShellProps {
  /** The game's meta (`<id>/meta.ts`): its name and emoji head the HUD and the GO overlay */
  game: { name: string; emoji: string };
  count: number;
  goText: string;
  /** Seconds since GO, shown as the HUD timer */
  elapsed?: number;
  /** Players still in play, shown as "남은 left / total명" */
  remaining?: { left: number; total: number; label?: string };
  /** Extra HUD items after the timer and the remaining count */
  status?: React.ReactNode;
  danger?: React.ReactNode;
  fast?: boolean;
  onToggleFast?: () => void;
  onCancel: () => void;
  children: React.ReactNode;
}

/** Common frame for the new games: HUD bar, countdown overlay and the play area. */
export const GameShell: React.FC<GameShellProps> = ({
  game,
  count,
  goText,
  elapsed,
  remaining,
  status,
  danger,
  fast,
  onToggleFast,
  onCancel,
  children,
}) => {
  const { name: title, emoji } = game;
  return (
    <div className="relative min-h-[calc(100vh-4rem-1px)] flex flex-col bg-amber-50/50 py-4 px-2 sm:px-6 select-none overflow-x-hidden">
      <div className="max-w-6xl mx-auto w-full mb-3 flex flex-wrap items-center justify-between gap-2 bg-white/95 backdrop-blur-md p-3 rounded-2xl border border-amber-200 shadow-xs">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 px-3 py-1 bg-amber-100 text-amber-900 rounded-xl text-xs font-bold">
            <span aria-hidden>{emoji}</span>
            <span>{title}</span>
          </div>
          {elapsed !== undefined && (
            <span className="flex items-center gap-1 font-mono text-sm font-extrabold text-slate-800 tabular-nums">
              <Timer className="w-4 h-4 text-slate-500" aria-hidden />
              {elapsed.toFixed(1)}s
            </span>
          )}
          {remaining && (
            <span className="text-xs font-semibold text-slate-500">
              {remaining.label ?? '남은 인원'} <span className="text-emerald-600 font-extrabold">{remaining.left}</span>{' '}
              / {remaining.total}명
            </span>
          )}
          {status}
        </div>
        {danger}
        <div className="flex items-center gap-1">
          {onToggleFast && (
            <button
              type="button"
              onClick={onToggleFast}
              aria-pressed={fast}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                fast
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <FastForward className="w-3.5 h-3.5" />
              <span>2배속</span>
            </button>
          )}
          <button
            type="button"
            onClick={onCancel}
            className="text-xs font-semibold text-slate-400 hover:text-slate-600 px-2 py-1 transition-colors cursor-pointer"
          >
            경기 중단
          </button>
        </div>
      </div>

      {count >= 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs pointer-events-none">
          <div className="text-center">
            <div
              key={count}
              className={`text-8xl sm:text-9xl font-black drop-shadow-[0_10px_20px_rgba(0,0,0,0.5)] animate-pop-in ${
                count > 0 ? 'text-amber-400' : 'text-emerald-400'
              }`}
            >
              {count > 0 ? count : `GO! ${emoji}`}
            </div>
            <p className="mt-4 text-xl sm:text-2xl font-black text-white drop-shadow-md">
              {count > 0 ? '준비하시고...' : goText}
            </p>
          </div>
        </div>
      )}

      <div className="max-w-6xl mx-auto w-full flex-1 flex flex-col">{children}</div>
    </div>
  );
};

/** Small pill for the bet danger/target state in the HUD */
export const DangerPill: React.FC<{
  locked: boolean;
  label: string;
  name: string;
  pulse?: boolean;
}> = ({ locked, label, name, pulse }) => (
  <div
    key={`${locked}-${name}`}
    className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border whitespace-nowrap ${
      locked ? 'bg-rose-600 text-white border-rose-700 animate-pop-in' : 'bg-rose-50 text-rose-800 border-rose-300'
    } ${pulse ? 'animate-pulse' : ''}`}
  >
    <span aria-hidden>💸</span>
    <span>{label}</span>
    <span className="font-black">{name}</span>
  </div>
);
