import React, { useEffect, useRef, useState } from 'react';
import { CharacterSprite } from '../../components/character/MemberCharacter';
import { MEMBER_COLORS } from '../../data/roster';
import type { Participant } from '../../types';
import type { Team } from '../types';

/** How long the hand-over card stays on the board */
export const SPLASH_MS = 1000;

/**
 * A turn handed to someone: `key` changes once per hand-over (the move count), `player` is who takes the device.
 * null while a move plays out, so the card waits for the board to settle.
 */
export interface TurnSplashInfo {
  key: string | number;
  team: Team;
  /** Missing = the computer: no card */
  player?: Participant;
  /** Line under the name; the team name by default */
  sub?: React.ReactNode;
}

/**
 * The big "민준 차례" card over the board for about a second whenever the device passes to another member. It never
 * takes input (pointer-events none) and goes away at the first press or key; the computer's turns and the same member
 * again (one player against the computer) get none.
 */
export function useTurnSplash(info: TurnSplashInfo | null | undefined) {
  const [shown, setShown] = useState<string | number | null>(null);
  const seenKey = useRef<string | number | null>(null);
  const lastPlayer = useRef<string | null>(null);
  const key = info?.player ? info.key : null;

  useEffect(() => {
    if (key === null || !info?.player || seenKey.current === key) return;
    seenKey.current = key;
    if (lastPlayer.current === info.player.id) return;
    lastPlayer.current = info.player.id;
    setShown(key);
    const t = setTimeout(() => setShown(null), SPLASH_MS);
    // A new hand-over (or a move starting) within the second ends this card too: it must not hold the next Enter
    return () => {
      clearTimeout(t);
      setShown(null);
    };
    // Once per hand-over: `info` is a new object every render
  }, [key]);

  // Any key dismisses it too (Space throws the sticks right away). Enter only dismisses: it is a remote's OK, pressed to
  // close the card, and must not also drop a stone in the column the last player left focused.
  useEffect(() => {
    if (shown === null) return;
    const hide = (e: KeyboardEvent) => {
      setShown(null);
      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', hide, true);
    return () => window.removeEventListener('keydown', hide, true);
  }, [shown]);

  return {
    visible: shown !== null && shown === key,
    dismiss: () => setShown(null),
  };
}

export const TurnSplash: React.FC<{ info: TurnSplashInfo }> = ({ info }) => {
  const { team, player, sub } = info;
  if (!player) return null;
  const c = MEMBER_COLORS[team.color];
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none" aria-hidden>
      <div className="animate-pop-in">
        <div
          className="flex flex-col items-center gap-1 px-6 md:px-10 pt-6 pb-4 md:pt-8 md:pb-5 rounded-3xl bg-white/95 border-4 shadow-2xl"
          style={{ borderColor: c.solid, transform: 'rotate(-2deg)' }}
        >
          <div className="-mt-14 md:-mt-16">
            <CharacterSprite
              character={player.character}
              color={player.color}
              accessory={player.accessory}
              mood="happy"
              className="w-20 h-20 md:w-28 md:h-28"
            />
          </div>
          <div className="text-[length:calc(var(--bu)*40)] md:text-[length:calc(var(--bu)*64)] font-black leading-none whitespace-nowrap text-slate-900">
            {player.name} <span style={{ color: c.ink }}>차례</span>
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-sm md:text-base font-bold text-slate-600">
            <span className="w-3 h-3 rounded-full" style={{ background: c.solid }} />
            {sub ?? team.name}
          </div>
        </div>
      </div>
    </div>
  );
};
