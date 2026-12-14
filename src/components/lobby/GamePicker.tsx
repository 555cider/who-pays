import React, { useRef } from 'react';
import { Check, Users } from 'lucide-react';
import { GameId } from '../../types';
import { GAME_KIND_LABEL, GameKind, LOBBY_GAMES } from '../../games/registry';
import { BOARD_GAMES, BoardGameId, BoardMeta } from '../../board/registry';
import { arrowTarget, isArrowKey } from '../../utils/arrowNav';
import { isTv } from '../../utils/tv';
import { GAME_ART } from './gameArt';

const GAME_KINDS: GameKind[] = ['luck', 'quiz'];

interface Card<Id extends string> {
  id: Id;
  emoji: string;
  name: string;
  tagline: string;
  /** Picture of the game, in place of the emoji */
  art?: string;
  /** Line under the tagline (team counts of a board game) */
  extra?: React.ReactNode;
  /** Can't be picked with the current setup: drawn faded (still focusable) with this tag */
  unfitTag?: string;
}

/**
 * Radio group of game cards: one tab stop, arrow keys move the selection (WAI-ARIA radio pattern) without wrapping.
 * TV: spatial navigation only reaches tab stops and passes through the grid on the way to the bet below, so every
 * card is a tab stop and arrows move the focus only; Enter picks the card.
 */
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

  // Arrows follow the cards as laid out; at an edge the key is left alone so the TV's spatial navigation leaves the grid
  const handleKeyDown = (e: React.KeyboardEvent, index: number) => {
    let next = -1;
    if (isArrowKey(e.key)) {
      const boxes = all.map((_, i) => refs.current[i]?.getBoundingClientRect() ?? new DOMRect());
      next = arrowTarget(boxes, index, e.key);
    } else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = all.length - 1;
    if (next < 0) return;
    e.preventDefault();
    if (!isTv && !all[next].unfitTag) onChange(all[next].id);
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
                  aria-disabled={g.unfitTag ? true : undefined}
                  tabIndex={checked || isTv ? 0 : -1}
                  title={g.unfitTag ? `${g.name} · ${g.unfitTag}` : g.name}
                  onClick={() => !g.unfitTag && onChange(g.id)}
                  onKeyDown={(e) => handleKeyDown(e, i)}
                  className={`relative flex flex-col sm:flex-row text-left rounded-2xl border-2 transition-all ${
                    g.art ? 'sm:min-h-26' : 'items-start sm:items-center gap-1 sm:gap-3 p-3 sm:p-4 sm:pr-9'
                  } cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300 ${
                    checked
                      ? 'border-amber-500 bg-gradient-to-br from-amber-100 via-white to-orange-50 shadow-md'
                      : g.unfitTag
                        ? 'border-slate-200 bg-white/80 cursor-not-allowed'
                        : 'border-slate-200 bg-white/80 hover:border-amber-300 hover:bg-white'
                  }`}
                >
                  {/* On the bottom edge, so the tag adds no height (the grid above the bet would move) */}
                  {g.unfitTag && (
                    <span className="absolute -bottom-2 right-3 px-1.5 py-px rounded-md bg-white border border-slate-300 text-[11px] leading-4 font-bold text-slate-600 whitespace-nowrap">
                      {g.unfitTag}
                    </span>
                  )}
                  {g.art ? (
                    <img
                      src={g.art}
                      alt=""
                      draggable={false}
                      className={`shrink-0 w-full aspect-[8/5] sm:w-[40%] sm:aspect-auto sm:h-auto object-cover rounded-t-[14px] sm:rounded-tr-none sm:rounded-l-[14px] ${
                        g.unfitTag ? 'opacity-50 grayscale' : ''
                      }`}
                    />
                  ) : (
                    <span
                      aria-hidden
                      className={`text-3xl sm:text-4xl leading-none shrink-0 ${g.unfitTag ? 'opacity-50' : ''}`}
                    >
                      {g.emoji}
                    </span>
                  )}
                  <span
                    aria-hidden
                    className={`absolute top-2.5 right-2.5 w-5 h-5 rounded-full flex items-center justify-center transition-colors ${
                      checked
                        ? 'bg-amber-500 text-white'
                        : `border-2 text-transparent ${g.art ? 'border-white bg-slate-900/40 sm:border-slate-300 sm:bg-transparent' : 'border-slate-300'}`
                    }`}
                  >
                    <Check className="w-3 h-3 stroke-[3]" />
                  </span>
                  <span
                    className={`flex flex-col gap-1 min-w-0 ${g.art ? 'justify-center p-2.5 sm:pl-3.5 sm:pr-8' : ''} ${g.unfitTag ? 'opacity-50' : ''}`}
                  >
                    <span
                      className={`${g.art ? '' : 'mt-1 sm:mt-0'} text-sm sm:text-base font-black ${checked ? 'text-slate-900' : 'text-slate-700'}`}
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

/** Mini games deciding who pays, grouped by kind; with 2~3 winners asked for, games that draw one are faded */
export const GamePicker: React.FC<{
  value: GameId;
  onChange: (id: GameId) => void;
  labelledBy: string;
  /** 당첨 인원 as it fits the players now */
  winners: number;
}> = ({ winners, ...props }) => {
  const kinds = GAME_KINDS.filter((k) => LOBBY_GAMES.some((g) => g.kind === k));
  const groups = kinds.map((kind) => ({
    label: kinds.length > 1 ? GAME_KIND_LABEL[kind] : undefined,
    cards: LOBBY_GAMES.filter((g) => g.kind === kind).map((g) => ({
      ...g,
      art: GAME_ART[g.id],
      unfitTag: winners > 1 && !g.multiWinners ? '당첨 1명 게임' : undefined,
    })),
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
