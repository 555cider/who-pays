import React, { useRef } from 'react';
import { Check } from 'lucide-react';
import { GameId } from '../../types';
import { GAMES, GAME_KIND_LABEL, GameKind } from '../../games/registry';

const GAME_KINDS: GameKind[] = ['luck', 'quiz'];

// Radio group of game cards: one tab stop, arrow keys move the selection (WAI-ARIA radio pattern)
export const GamePicker: React.FC<{ value: GameId; onChange: (id: GameId) => void; labelledBy: string }> = ({
  value,
  onChange,
  labelledBy,
}) => {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const handleKeyDown = (e: React.KeyboardEvent, index: number) => {
    const step =
      e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    let next = -1;
    if (step) next = (index + step + GAMES.length) % GAMES.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = GAMES.length - 1;
    if (next < 0) return;
    e.preventDefault();
    onChange(GAMES[next].id);
    refs.current[next]?.focus();
  };

  const kinds = GAME_KINDS.filter((k) => GAMES.some((g) => g.kind === k));

  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className="flex flex-col gap-3 sm:gap-4">
      {kinds.map((kind) => (
        <div key={kind} role="group" aria-label={GAME_KIND_LABEL[kind]} className="flex flex-col gap-2">
          {kinds.length > 1 && <p className="text-xs font-bold text-slate-500">{GAME_KIND_LABEL[kind]}</p>}
          <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 sm:gap-3">
            {GAMES.map((g, i) => {
              if (g.kind !== kind) return null;
              const checked = g.id === value;
              return (
                <button
                  key={g.id}
                  ref={(el) => {
                    refs.current[i] = el;
                  }}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  tabIndex={checked ? 0 : -1}
                  onClick={() => onChange(g.id)}
                  onKeyDown={(e) => handleKeyDown(e, i)}
                  className={`relative flex flex-col sm:flex-row items-start sm:items-center text-left gap-1 sm:gap-3 p-3 sm:p-4 sm:pr-9 rounded-2xl border-2 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300 ${
                    checked
                      ? 'border-amber-500 bg-gradient-to-br from-amber-100 via-white to-orange-50 shadow-md'
                      : 'border-slate-200 bg-white/80 hover:border-amber-300 hover:bg-white'
                  }`}
                >
                  <span
                    aria-hidden
                    className={`absolute top-2.5 right-2.5 w-5 h-5 rounded-full flex items-center justify-center transition-colors ${
                      checked ? 'bg-amber-500 text-white' : 'border-2 border-slate-300 text-transparent'
                    }`}
                  >
                    <Check className="w-3 h-3 stroke-[3]" />
                  </span>
                  <span aria-hidden className="text-3xl sm:text-4xl leading-none shrink-0">
                    {g.emoji}
                  </span>
                  <span className="flex flex-col gap-1 min-w-0">
                    <span
                      className={`mt-1 sm:mt-0 text-sm sm:text-base font-black ${checked ? 'text-slate-900' : 'text-slate-700'}`}
                    >
                      {g.name}
                    </span>
                    <span className="text-[11px] sm:text-xs leading-snug text-slate-500">{g.tagline}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
};
