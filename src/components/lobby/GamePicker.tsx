import React, { useRef } from 'react';
import { Check, Users } from 'lucide-react';
import { GameId } from '../../types';
import { GAMES, GAME_KIND_LABEL, GameKind } from '../../games/registry';
import { BOARD_GAMES, BoardGameId, BoardMeta } from '../../board/registry';

const GAME_KINDS: GameKind[] = ['luck', 'quiz'];

interface Card<Id extends string> {
  id: Id;
  emoji: string;
  name: string;
  tagline: string;
  /** Line under the tagline (team counts of a board game) */
  extra?: React.ReactNode;
}

// Radio group of game cards: one tab stop, arrow keys move the selection (WAI-ARIA radio pattern)
function CardPicker<Id extends string>({
  groups,
  value,
  onChange,
  labelledBy,
  cols = 'grid-cols-2 md:grid-cols-3',
}: {
  groups: { label?: string; cards: Card<Id>[] }[];
  value: Id;
  onChange: (id: Id) => void;
  labelledBy: string;
  /** Grid columns; a count that divides the cards evenly keeps the last one from sitting alone on its row */
  cols?: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const all = groups.flatMap((g) => g.cards);

  const handleKeyDown = (e: React.KeyboardEvent, index: number) => {
    const step =
      e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    let next = -1;
    if (step) next = (index + step + all.length) % all.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = all.length - 1;
    if (next < 0) return;
    e.preventDefault();
    onChange(all[next].id);
    refs.current[next]?.focus();
  };

  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className="flex flex-col gap-3 sm:gap-4">
      {groups.map((group, gi) => (
        <div key={group.label ?? gi} role="group" aria-label={group.label} className="flex flex-col gap-2">
          {group.label && <p className="text-xs font-bold text-slate-500">{group.label}</p>}
          <div className={`grid ${cols} gap-2.5 sm:gap-3`}>
            {group.cards.map((g) => {
              const i = all.indexOf(g);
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
                  title={g.name}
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
                    <span className="text-[11px] sm:text-xs leading-snug text-slate-500 break-keep">{g.tagline}</span>
                    {g.extra}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Mini games deciding who pays, grouped by kind */
export const GamePicker: React.FC<{ value: GameId; onChange: (id: GameId) => void; labelledBy: string }> = (props) => {
  const kinds = GAME_KINDS.filter((k) => GAMES.some((g) => g.kind === k));
  const groups = kinds.map((kind) => ({
    label: kinds.length > 1 ? GAME_KIND_LABEL[kind] : undefined,
    cards: GAMES.filter((g) => g.kind === kind) as Card<GameId>[],
  }));
  return <CardPicker groups={groups} {...props} />;
};

/** "2~4팀", "2·3·4·6팀", "2팀 · 혼자면 컴퓨터" */
export function teamCountsLabel(meta: BoardMeta): string {
  const n = meta.teamCounts;
  const run = n.every((v, i) => i === 0 || v === n[i - 1] + 1);
  const counts = n.length === 1 ? `${n[0]}팀` : run ? `${n[0]}~${n[n.length - 1]}팀` : `${n.join('·')}팀`;
  return meta.minPlayers < 2 ? `${counts} · 혼자면 컴퓨터` : counts;
}

export const BoardGamePicker: React.FC<{
  value: BoardGameId;
  onChange: (id: BoardGameId) => void;
  labelledBy: string;
}> = (props) => {
  const cards: Card<BoardGameId>[] = BOARD_GAMES.map((g) => ({
    ...g,
    extra: (
      <span className="mt-0.5 flex items-center gap-1 text-[11px] sm:text-xs font-bold text-slate-600">
        <Users className="w-3.5 h-3.5 text-slate-400" aria-hidden />
        {teamCountsLabel(g)}
      </span>
    ),
  }));
  // Four games: 2 by 2, or one row of 4 on wide screens
  return <CardPicker groups={[{ cards }]} cols="grid-cols-2 xl:grid-cols-4" {...props} />;
};
