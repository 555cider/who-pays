import React from 'react';
import { Dices, HandCoins } from 'lucide-react';
import type { LobbyMode } from '../../board/useBoardSetup';

const MODES: { id: LobbyMode; label: string; title: string; Icon: typeof Dices }[] = [
  { id: 'bet', label: '내기 게임', title: '미니 게임 한 판으로 쏠 사람 결정', Icon: HandCoins },
  { id: 'board', label: '보드게임', title: '기기 한 대를 돌려 가며 하는 보드게임', Icon: Dices },
];

/** Top of the lobby: bet mini games or board games. The rest of the lobby follows the choice. */
export const ModeSwitch: React.FC<{ value: LobbyMode; onChange: (mode: LobbyMode) => void }> = ({
  value,
  onChange,
}) => (
  <div
    role="radiogroup"
    aria-label="놀이 종류"
    className="flex sm:inline-flex w-full sm:w-auto p-1 gap-1 bg-slate-100 border border-slate-200 rounded-xl"
  >
    {MODES.map(({ id, label, title, Icon }) => {
      const on = id === value;
      return (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={on}
          title={title}
          onClick={() => onChange(id)}
          onKeyDown={(e) => {
            if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
            e.preventDefault();
            const other = MODES.find((m) => m.id !== id)!;
            onChange(other.id);
            (e.currentTarget.parentElement?.querySelector(`[data-mode="${other.id}"]`) as HTMLElement | null)?.focus();
          }}
          data-mode={id}
          tabIndex={on ? 0 : -1}
          className={`flex-1 sm:flex-none sm:w-40 flex items-center justify-center gap-1.5 py-2 rounded-lg text-sm font-extrabold transition-colors cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 ${
            on
              ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200'
              : 'text-slate-500 hover:text-slate-800 hover:bg-white/60'
          }`}
        >
          <Icon className="w-4 h-4" aria-hidden />
          <span>{label}</span>
        </button>
      );
    })}
  </div>
);
