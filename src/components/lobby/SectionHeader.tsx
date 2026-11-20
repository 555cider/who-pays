import React from 'react';

/** Numbered heading of a lobby step (1 멤버, 2 게임, 3 내기) */
export const SectionHeader: React.FC<{ step: number; id: string; title: string; aside?: React.ReactNode }> = ({
  step,
  id,
  title,
  aside,
}) => (
  <div className="flex items-center justify-between gap-3 mb-3 min-h-8">
    <div className="flex items-center gap-2">
      <span
        aria-hidden
        className="w-6 h-6 rounded-full bg-slate-900 text-white text-xs font-black flex items-center justify-center"
      >
        {step}
      </span>
      <h2 id={id} className="text-base font-extrabold text-slate-900">
        {title}
      </h2>
    </div>
    {aside}
  </div>
);
