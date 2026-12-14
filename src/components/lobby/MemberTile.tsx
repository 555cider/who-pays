import React from 'react';
import { Check, Flame, Pencil } from 'lucide-react';
import { Participant } from '../../types';
import { colorOf } from '../../data/roster';
import { MemberCharacter } from '../character/MemberCharacter';

interface MemberTileProps {
  member: Participant;
  onToggle: () => void;
  onEdit: () => void;
  /** Times stuck with the bet today; undefined = no record today (no line at all) */
  wins?: number;
  /** Rounds in a row this member got stuck with, shown from 2 */
  streak?: number;
}

/** A member in the lobby grid: tap to play or sit out, pencil to edit */
export const MemberTile: React.FC<MemberTileProps> = ({ member, onToggle, onEdit, wins, streak = 0 }) => {
  const on = member.selected;
  const c = colorOf(member);
  return (
    <div className="relative">
      <button
        type="button"
        role="checkbox"
        aria-checked={on}
        onClick={onToggle}
        className={`w-full flex flex-col items-center pt-3 pb-2.5 px-1 rounded-2xl border-2 transition-all cursor-pointer select-none focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300 ${
          on ? 'shadow-sm' : 'bg-white border-slate-200 hover:border-slate-300'
        }`}
        style={on ? { backgroundColor: c.soft, borderColor: c.solid } : undefined}
      >
        <span
          aria-hidden
          className={`absolute top-1.5 right-1.5 w-5 h-5 rounded-full flex items-center justify-center ${
            on ? 'text-white' : 'border-2 border-slate-300 text-transparent'
          }`}
          style={on ? { backgroundColor: c.solid } : undefined}
        >
          <Check className="w-3 h-3 stroke-[3]" />
        </span>
        <span
          className={`w-12 h-12 sm:w-14 sm:h-14 flex items-center justify-center transition ${on ? '' : 'opacity-45 grayscale'}`}
        >
          <MemberCharacter participant={member} size="md" isRunning={on} showDust={false} />
        </span>
        <span
          className={`mt-1 w-full px-1 text-[13px] sm:text-sm font-extrabold truncate ${on ? '' : 'text-slate-500'}`}
          style={on ? { color: c.ink } : undefined}
        >
          {member.name}
        </span>
        {/* 0 keeps its height hidden, so every tile in the row lines up */}
        {wins !== undefined && (
          <span className={`mt-0.5 text-xs font-extrabold text-slate-600 tabular-nums ${wins ? '' : 'invisible'}`}>
            <b className="text-sm font-black text-slate-900">{wins}</b>번 당첨
          </span>
        )}
      </button>
      {streak >= 2 && (
        <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 z-[2] flex items-center gap-0.5 pl-1.5 pr-2 py-px rounded-full bg-white border-2 border-rose-400 text-rose-600 text-[11px] font-black whitespace-nowrap pointer-events-none">
          <Flame className="w-3 h-3" aria-hidden />
          {streak}연속
        </span>
      )}
      <button
        type="button"
        onClick={onEdit}
        aria-label={`${member.name} 수정`}
        title="수정"
        className="absolute top-0.5 left-0.5 w-7 h-7 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-800 hover:bg-white/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 cursor-pointer"
      >
        <Pencil className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
