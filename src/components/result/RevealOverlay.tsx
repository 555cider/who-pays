import React, { useEffect, useRef, useState } from 'react';
import { BetItem, GameResult } from '../../types';
import { MemberCharacter } from '../character/MemberCharacter';
import { sound } from '../../utils/sound';
import confetti from 'canvas-confetti';

interface RevealOverlayProps {
  results: GameResult[];
  target: GameResult;
  /** e.g. "10명 중 꼴등" */
  headline: string;
  item: BetItem;
  onDone: () => void;
}

// Roulette step delays (ms): fast at first, slowing down before landing on the target
const STEP_DELAYS = [70, 70, 75, 80, 85, 95, 105, 120, 140, 165, 195, 235, 285, 350, 430];
const HOLD_AFTER_REVEAL_MS = 1500;

/**
 * Full-screen suspense reveal of the bet target:
 * drumroll + name roulette that slows down and lands on the target, then an impact hit.
 */
export const RevealOverlay: React.FC<RevealOverlayProps> = ({ results, target, headline, item, onDone }) => {
  const [current, setCurrent] = useState<GameResult>(results[0] ?? target);
  const [landed, setLanded] = useState<boolean>(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    const timeouts: ReturnType<typeof setTimeout>[] = [];
    const totalMs = STEP_DELAYS.reduce((sum, d) => sum + d, 0);
    const stopDrumroll = sound.playDrumroll(totalMs / 1000);

    // Cycle through the other runners; the last step always lands on the target
    const others = results.filter((r) => r.participant.id !== target.participant.id);
    const pool = others.length > 0 ? others : [target];
    let elapsed = 0;
    STEP_DELAYS.forEach((delay, i) => {
      elapsed += delay;
      const isLast = i === STEP_DELAYS.length - 1;
      timeouts.push(
        setTimeout(() => {
          if (isLast) {
            setCurrent(target);
            setLanded(true);
            sound.playReveal();
            try {
              confetti({
                disableForReducedMotion: true,
                particleCount: 120,
                spread: 90,
                origin: { y: 0.55 },
                colors: ['#F43F5E', '#F59E0B', '#EC4899', '#FDE68A'],
              });
            } catch {
              // Ignore if confetti context blocked
            }
          } else {
            setCurrent(pool[i % pool.length]);
            sound.playTick();
          }
        }, elapsed),
      );
    });
    timeouts.push(setTimeout(() => onDoneRef.current(), elapsed + HOLD_AFTER_REVEAL_MS));

    return () => {
      timeouts.forEach(clearTimeout);
      stopDrumroll();
    };
  }, [results, target]);

  return (
    <div
      onClick={() => onDoneRef.current()}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm cursor-pointer select-none"
    >
      <div className={`text-center ${landed ? 'animate-shake' : ''}`}>
        <p className="text-sm sm:text-base font-extrabold text-amber-200">
          {headline} · {item.emoji} {item.name} 쏘는 사람은...
        </p>

        <div
          className={`mt-5 mx-auto w-64 sm:w-72 rounded-3xl border-4 p-6 flex flex-col items-center transition-colors ${
            landed ? 'bg-rose-50 border-rose-500 shadow-2xl shadow-rose-500/40' : 'bg-white/95 border-slate-300'
          }`}
        >
          <div className="w-24 h-24 flex items-center justify-center">
            <MemberCharacter
              participant={current.participant}
              size="lg"
              mood={landed ? 'shock' : 'normal'}
              showDust={false}
            />
          </div>
          <div
            key={landed ? 'landed' : current.participant.id}
            className={`mt-2 text-3xl font-black ${landed ? 'text-rose-600 animate-pop-in' : 'text-slate-800'}`}
          >
            {current.participant.name}
          </div>
        </div>

        <p
          className={`mt-5 text-2xl sm:text-3xl font-black text-white drop-shadow-md ${
            landed ? 'animate-pop-in' : 'invisible'
          }`}
        >
          💸 {item.name} 쏘세요!
        </p>
        <p className="mt-6 text-[11px] text-slate-400">화면을 누르면 건너뜁니다</p>
      </div>
    </div>
  );
};
