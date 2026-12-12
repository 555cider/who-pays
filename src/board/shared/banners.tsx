import React, { useCallback, useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import { Siren, Sparkles } from 'lucide-react';
import { MEMBER_COLORS } from '../../data/roster';
import { celebrate } from '../../games/shared/hooks';
import { sound } from '../../utils/sound';
import type { Team } from '../types';
import { teamColors } from './teamColor';
import { useLater } from './useLater';

/** How long 위기! stays on the board */
export const CRISIS_MS = 2200;

/** Dark caption across the board's top edge: 위기!, 시간 초과 */
export const BoardCaption: React.FC<{ icon: React.ReactNode; title: string; text: string }> = ({
  icon,
  title,
  text,
}) => (
  <div className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 z-20 animate-pop-in pointer-events-none">
    <div className="flex items-center gap-3 px-5 py-2.5 rounded-2xl bg-slate-900 border-2 border-amber-400 shadow-xl whitespace-nowrap">
      {icon}
      <div className="leading-tight">
        <div className="text-2xl font-black text-amber-300">{title}</div>
        <div className="text-xs sm:text-sm font-bold text-amber-100">{text}</div>
      </div>
    </div>
  </div>
);

/**
 * 위기! when the side to move faces a win next move. `at` keys the moment (the move count); it shows with the alarm
 * for a while each time `at` changes to a number, and hides at null. Goes in BoardFrame's `alert`, over the turn card,
 * so the board stays in view.
 */
export const CrisisBanner: React.FC<{ at: number | null; text: string }> = ({ at, text }) => {
  const [shown, setShown] = useState<number | null>(null);
  useEffect(() => {
    if (at === null) return;
    setShown(at);
    sound.playDangerSwap();
    const id = setTimeout(() => setShown(null), CRISIS_MS);
    return () => clearTimeout(id);
  }, [at]);
  if (at === null || shown !== at) return null;
  return (
    <div
      role="alert"
      className="animate-pop-in h-full flex items-center gap-3 px-4 rounded-2xl bg-slate-900 border-4 border-amber-400 shadow-xl"
    >
      <Siren className="w-10 h-10 shrink-0 text-red-400" aria-hidden />
      <div className="min-w-0 leading-tight">
        <div className="text-4xl font-black text-amber-300">위기!</div>
        <div className="text-base font-bold text-amber-100 break-keep">{text}</div>
      </div>
    </div>
  );
};

/**
 * Win and draw moments: 1 the rest dims and the line glows, 2 the line is drawn, 3 the banner with the fanfare and
 * confetti (one `celebrate()`). A draw goes straight to 3. Confetti stops on unmount and on `stop()` (결과 보기).
 */
export function useWinSequence() {
  const later = useLater();
  const [stage, setStage] = useState(0);
  const stop = useCallback(() => {
    try {
      confetti.reset();
    } catch {
      // No confetti canvas
    }
  }, []);
  useEffect(() => stop, [stop]);

  const win = useCallback(
    (team: Team) => {
      setStage(1);
      sound.playReveal();
      later(() => setStage(2), 450);
      later(() => {
        setStage(3);
        if (!team.members.length) return;
        celebrate({
          particles: 110,
          spread: 90,
          originY: 0.5,
          colors: [MEMBER_COLORS[team.color].solid, '#ffffff', '#facc15'],
        });
      }, 1000);
    },
    [later],
  );
  const draw = useCallback(() => {
    setStage(3);
    sound.playFinishLine(false);
  }, []);

  return { stage, win, draw, stop };
}

/**
 * The end banner over the board once the sequence reaches 3: team color for a win, dark for a draw.
 * `place` keeps it off the winning line: the top edge for a small board, inside at the top or bottom for a big one.
 */
export const WinBanner: React.FC<{
  stage: number;
  /** null = draw */
  winner: Team | null;
  title: string;
  text: string;
  place?: 'edge' | 'top' | 'bottom';
}> = ({ stage, winner, title, text, place = 'edge' }) => {
  if (stage < 3) return null;
  const c = winner ? teamColors(winner.color) : null;
  const pos =
    place === 'edge'
      ? 'left-1/2 top-0 -translate-x-1/2 -translate-y-1/2'
      : `inset-x-0 ${place === 'top' ? 'top-[8%]' : 'bottom-[8%]'} flex justify-center px-3`;
  return (
    <div className={`absolute ${pos} z-20 pointer-events-none`}>
      <div
        className="animate-pop-in flex items-center gap-3 px-5 py-2.5 rounded-2xl border-4 shadow-xl whitespace-nowrap text-white"
        style={c ? { background: c.fill, borderColor: c.solid } : { background: '#0f172a', borderColor: '#475569' }}
      >
        <Sparkles className="w-7 h-7 shrink-0" aria-hidden />
        <div className="leading-tight">
          <div className="text-2xl sm:text-3xl font-black">{title}</div>
          <div className="text-xs sm:text-sm font-bold opacity-90">{text}</div>
        </div>
      </div>
    </div>
  );
};
