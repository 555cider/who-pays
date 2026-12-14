import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { arrowTarget, isArrowKey } from '../../utils/arrowNav';

export interface Segment<T extends string> {
  id: T;
  label: string;
  title?: string;
  Icon?: LucideIcon;
  /** Shown but not picked (aria-disabled, `title` says why); arrows pass over it */
  disabled?: boolean;
}

/**
 * One-of-few switch (lobby mode, bet set). Left·right pick the neighbor right away and stop at the ends (the TV's
 * spatial navigation would otherwise jump to whatever lies that way, such as a chip in the row below); up·down are
 * left to the page. `itemClass` sets the segment width from the sm breakpoint; below it the segments share the width.
 */
export function SegmentSwitch<T extends string>({
  segments,
  value,
  onChange,
  label,
  itemClass = 'sm:w-40',
}: {
  segments: readonly Segment<T>[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  itemClass?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      // Arriving by keys from outside (TV up·down) lands on the chosen segment, not on whichever is nearest
      onFocus={(e) => {
        const t = e.target as HTMLElement;
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        if (t.getAttribute('aria-checked') === 'true' || !t.matches(':focus-visible')) return;
        e.currentTarget.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
      }}
      className="flex sm:inline-flex w-full sm:w-auto p-1 gap-1 bg-slate-100 border border-slate-200 rounded-xl"
    >
      {segments.map(({ id, label: text, title, Icon, disabled }) => {
        const on = id === value;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={on}
            aria-disabled={disabled || undefined}
            title={title}
            onClick={() => !disabled && onChange(id)}
            onKeyDown={(e: React.KeyboardEvent<HTMLButtonElement>) => {
              if (!isArrowKey(e.key)) return;
              const buttons = [
                ...(e.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[data-segment]') ?? []),
              ].filter((b) => b === e.currentTarget || !b.hasAttribute('aria-disabled'));
              const at = arrowTarget(
                buttons.map((b) => b.getBoundingClientRect()),
                buttons.indexOf(e.currentTarget),
                e.key,
              );
              const next = buttons[at];
              const sideways = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
              if (!next) {
                if (sideways) e.preventDefault();
                return;
              }
              e.preventDefault();
              onChange(next.dataset.segment as T);
              next.focus();
            }}
            data-segment={id}
            tabIndex={on ? 0 : -1}
            className={`flex-1 sm:flex-none ${itemClass} flex items-center justify-center gap-1.5 py-2 rounded-lg text-sm font-extrabold transition-colors cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 ${
              on
                ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200'
                : disabled
                  ? 'text-slate-300 cursor-not-allowed active:scale-100'
                  : 'text-slate-500 hover:text-slate-800 hover:bg-white/60'
            }`}
          >
            {Icon && <Icon className="w-4 h-4" aria-hidden />}
            <span>{text}</span>
          </button>
        );
      })}
    </div>
  );
}
