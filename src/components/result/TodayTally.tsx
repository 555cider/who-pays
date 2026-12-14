import React from 'react';
import { ChartColumn, Flame, User, UserMinus } from 'lucide-react';
import type { Participant } from '../../types';
import { MemberCharacter } from '../character/MemberCharacter';
import { recordRows, streakOf, type TodayRecord } from '../../data/todayRecord';

interface TodayTallyProps {
  record: TodayRecord;
  /** Whole roster, for the row order and characters */
  members: readonly Participant[];
  /** Ids of this game's players */
  playing: ReadonlySet<string>;
  /** Who got stuck this round (everyone of the record's last round) */
  nowIds: ReadonlySet<string>;
  className?: string;
}

/**
 * 오늘 당첨 횟수 beside a result: one row per member in roster order, one chip per thing they got stuck with today.
 * Each of this round's losers gets a rose outline, a rose-edged newest chip and +1; two or more rounds in a row add
 * 🔥 N연속. A member on the roster with a record who sat this round out (unpicked, 빼고 재경기) is greyed with 빠짐.
 */
export const TodayTally: React.FC<TodayTallyProps> = ({ record, members, playing, nowIds, className = '' }) => {
  const rows = recordRows(record, members, playing);
  const byId = new Map(members.map((m) => [m.id, m]));
  // One name column for every row, as wide as the longest name needs
  const nameCol = `${Math.min(7.25, Math.max(4.5, ...rows.map((r) => r.name.length * 0.9)))}rem`;
  return (
    <section
      aria-label="오늘 당첨 횟수"
      className={`bg-white border border-slate-200 rounded-3xl px-3 sm:px-4 pt-4 pb-3 shadow-sm ${className}`}
    >
      <div className="flex items-center gap-1.5 px-1 pb-3 border-b border-slate-100">
        <ChartColumn className="w-4 h-4 text-slate-500" aria-hidden />
        <h3 className="text-[15px] font-extrabold text-slate-900">오늘 당첨 횟수</h3>
        <span className="ml-auto text-[13px] font-extrabold text-slate-500 tabular-nums">
          {record.rounds.length}판째
        </span>
      </div>
      <ul className="mt-2.5 flex flex-col gap-1">
        {rows.map((row) => {
          const member = byId.get(row.memberId);
          const now = nowIds.has(row.memberId);
          const streak = streakOf(record, row.memberId);
          const n = row.rounds.length;
          // Sat out: on the roster but not in this game (a member deleted since keeps their row, without the mark)
          const out = !!member && !playing.has(row.memberId);
          return (
            <li
              key={row.memberId}
              style={{ gridTemplateColumns: `36px minmax(0,${nameCol}) 1fr auto` }}
              className={`grid items-center gap-1.5 min-h-[52px] px-2 py-1.5 rounded-2xl border-2 ${
                now ? 'border-rose-400' : 'border-transparent'
              }`}
            >
              <span className={`w-9 h-9 flex items-center justify-center ${out ? 'opacity-45 grayscale' : ''}`}>
                {member ? (
                  <MemberCharacter participant={member} size="sm" mood={now ? 'sweat' : 'normal'} showDust={false} />
                ) : (
                  <User className="w-5 h-5 text-slate-400" aria-hidden />
                )}
              </span>
              <span className="flex flex-col min-w-0">
                <b className={`text-sm font-black truncate ${out ? 'text-slate-400' : 'text-slate-900'}`}>{row.name}</b>
                {out && (
                  <span className="flex items-center gap-0.5 text-[11px] font-black text-slate-500">
                    <UserMinus className="w-3 h-3" aria-hidden />
                    빠짐
                  </span>
                )}
                {streak > 0 && (
                  <span className="flex items-center gap-0.5 text-[11px] font-black text-rose-600">
                    <Flame className="w-3 h-3" aria-hidden />
                    {streak}연속
                  </span>
                )}
              </span>
              <span className="flex flex-wrap gap-1">
                {row.rounds.map((r, i) => (
                  <span
                    key={r.at}
                    title={r.item.name}
                    className={`w-6 h-6 rounded-[7px] bg-white flex items-center justify-center text-[13px] leading-none ${
                      now && i === n - 1 ? 'border-2 border-rose-500' : 'border border-slate-200'
                    }`}
                  >
                    {r.item.emoji}
                  </span>
                ))}
              </span>
              <span className="text-right tabular-nums whitespace-nowrap">
                {now && (
                  <span className="inline-block mr-1 px-1.5 py-px rounded-full bg-rose-500 text-white text-[11px] font-black align-[4px]">
                    +1
                  </span>
                )}
                <b className={`text-xl font-black ${n ? 'text-slate-900' : 'text-slate-300'}`}>{n}</b>
                <span className="ml-px text-xs font-extrabold text-slate-500">번</span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
};
