import React from 'react';
import { Music, Volume2, VolumeX } from 'lucide-react';
import { useMusicOn, useMuted } from '../hooks/useMuted';
import { isTv } from '../utils/tv';

const BASE =
  'w-28 shrink-0 flex items-center justify-center gap-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer';
const ON = 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50';
const OFF = 'bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200';

// A pointer press gives the focus back (Space goes to the game); keys keep it here
const press = (action: () => void) => (e: React.MouseEvent<HTMLButtonElement>) => {
  if (e.detail > 0) e.currentTarget.blur();
  action();
};

/**
 * Sound (and, with `music`, background music) on/off in a game's top bar, TV only: the TV hides the app header (and
 * its buttons) during a game. Same labels as the header's buttons; fixed widths so the bar does not move on a toggle.
 */
export const SoundButton: React.FC<{ className: string; music?: boolean }> = ({ className, music }) => {
  const [muted, toggle] = useMuted();
  const [musicOn, toggleMusic] = useMusicOn();
  if (!isTv) return null;
  return (
    <>
      <button
        type="button"
        onClick={press(toggle)}
        title="음소거"
        aria-label="음소거"
        aria-pressed={muted}
        className={`${BASE} ${muted ? OFF : ON} ${className}`}
      >
        {muted ? <VolumeX className="w-3.5 h-3.5" aria-hidden /> : <Volume2 className="w-3.5 h-3.5" aria-hidden />}
        <span>{muted ? '음소거됨' : '소리 켬'}</span>
      </button>
      {music && (
        <button
          type="button"
          onClick={press(toggleMusic)}
          disabled={muted}
          title={muted ? '음소거 중에는 배경음악도 나오지 않음' : '배경음악'}
          aria-label="배경음악"
          aria-pressed={musicOn && !muted}
          className={`${BASE} disabled:opacity-50 disabled:cursor-default ${musicOn && !muted ? ON : OFF} ${className}`}
        >
          <Music className="w-3.5 h-3.5" aria-hidden />
          <span>{musicOn ? '음악 켬' : '음악 끔'}</span>
        </button>
      )}
    </>
  );
};
