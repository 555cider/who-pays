import React from 'react';
import type { BoardViewProps } from './types';

/** Stand-in screen until a game's own view lands: lists the teams and ends with them in seat order. */
export const Placeholder: React.FC<BoardViewProps> = ({ teams, onFinish, onCancel }) => (
  <div className="max-w-xl mx-auto w-full p-6 flex flex-col gap-3">
    {teams.map((t) => (
      <div key={t.index} className="rounded-xl border border-slate-200 bg-white p-3">
        <b>{t.name}</b> {t.members.map((m) => m.name).join(', ')}
      </div>
    ))}
    <div className="flex gap-2">
      <button
        className="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold"
        onClick={() => onFinish({ standings: teams.map((team, i) => ({ rank: i + 1, team, record: '' })) })}
      >
        결과
      </button>
      <button className="px-4 py-2 rounded-xl border border-slate-300 font-bold" onClick={onCancel}>
        경기 중단
      </button>
    </div>
  </div>
);
