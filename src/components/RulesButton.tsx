import React, { createContext, useContext } from 'react';
import { HelpCircle } from 'lucide-react';
import { isTv } from '../utils/tv';

/** Opens this game's rules (and pauses it); given by the app to the game screens */
export const GameRulesContext = createContext<(() => void) | null>(null);

/**
 * 게임 방법 in a game's top bar, TV only: the TV hides the app header (and its 게임 방법) during a game. Width follows
 * the label, which never changes.
 */
export const RulesButton: React.FC<{ className: string }> = ({ className }) => {
  const open = useContext(GameRulesContext);
  if (!isTv || !open) return null;
  return (
    <button
      type="button"
      // A pointer press gives the focus back (Space goes to the game); keys keep it here, and it comes back on close
      onClick={(e) => {
        if (e.detail > 0) e.currentTarget.blur();
        open();
      }}
      title="이 게임의 규칙, 보는 동안 일시 정지"
      className={`shrink-0 flex items-center gap-1 rounded-lg text-xs font-bold border bg-white text-slate-600 border-slate-200 hover:bg-slate-50 whitespace-nowrap cursor-pointer ${className}`}
    >
      <HelpCircle className="w-3.5 h-3.5" aria-hidden />
      <span>게임 방법</span>
    </button>
  );
};
