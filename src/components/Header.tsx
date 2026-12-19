import React from 'react';
import { Music, Volume2, VolumeX, HelpCircle, Share2, House, Maximize, Minimize } from 'lucide-react';
import { APP_NAME, APP_TAGLINE } from '../brand';
import { useFullscreen } from '../hooks/useScreen';
import { isTv } from '../utils/tv';
import { useMusicOn } from '../hooks/useMuted';

interface HeaderProps {
  onOpenRules: () => void;
  onOpenShare: () => void;
  isMuted: boolean;
  onToggleSound: () => void;
  /** Back to the lobby; absent on the lobby itself. */
  onHome?: () => void;
  /** Board games show 「보드게임」 under the app name instead of the bet tagline */
  mode: 'bet' | 'board';
  /** 팀원 공유; hidden during a board game */
  showShare: boolean;
}

/** 44 px touch targets on phones, the compact 36 px row from `sm` up */
const BTN =
  'flex items-center justify-center gap-1.5 min-w-11 h-11 sm:min-w-0 sm:h-9 px-2 sm:px-3 text-xs font-semibold rounded-lg border transition-colors cursor-pointer';
const PLAIN = `${BTN} text-slate-700 bg-amber-50 hover:bg-amber-100 border-amber-200`;

/**
 * A clicked or tapped header button gives its focus back, so a later Space goes to the game (Space throws the yut)
 * instead of pressing the button again. Keyboard presses (`detail` 0) keep the focus where the user put it.
 */
const press = (action: () => void) => (e: React.MouseEvent<HTMLElement>) => {
  if (e.detail > 0) e.currentTarget.blur();
  action();
};

export const Header: React.FC<HeaderProps> = ({
  onOpenRules,
  onOpenShare,
  isMuted,
  onToggleSound,
  onHome,
  mode,
  showShare,
}) => {
  const fullscreen = useFullscreen();
  // Music has its own setting (saved by the sound engine); muting silences it too
  const [musicOn, toggleMusic] = useMusicOn();
  return (
    <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-amber-200/60 shadow-xs">
      {/* 72rem (max-w-6xl); in a board game the game frame's width (`--frame-w`, set by the frame) plus this padding */}
      <div className="max-w-[calc(var(--frame-w,69rem)+3rem)] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4">
        {/* Brand Zone (a home link outside the lobby) */}
        <BrandZone onHome={onHome}>
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center text-xl shadow-xs">
            🎲
          </div>
          {/* Outside the lobby a phone has up to six 44 px buttons: the logo alone stays (still the home link) */}
          <div className={onHome ? 'sr-only sm:not-sr-only' : undefined}>
            <h1 className="text-base sm:text-lg font-black tracking-tight text-slate-900 leading-tight">{APP_NAME}</h1>
            <p className="text-xs text-amber-700 font-medium">{mode === 'board' ? '보드게임' : APP_TAGLINE}</p>
          </div>
        </BrandZone>

        {/* Actions Zone */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          {onHome && (
            <button type="button" onClick={press(onHome)} className={PLAIN} title="홈" aria-label="홈">
              <House className="w-4 h-4 text-amber-600" aria-hidden />
              <span className="hidden sm:inline">홈</span>
            </button>
          )}

          {/* The TV app can't hand a link to anyone */}
          {showShare && !isTv && (
            <button
              type="button"
              onClick={press(onOpenShare)}
              className={PLAIN}
              title="팀원 공유"
              aria-label="팀원 공유"
            >
              <Share2 className="w-4 h-4 text-amber-600" aria-hidden />
              <span className="hidden sm:inline">팀원 공유</span>
            </button>
          )}

          <button
            type="button"
            onClick={press(onOpenRules)}
            className={PLAIN}
            title="게임 안내 & 규칙"
            aria-label="게임 방법"
          >
            <HelpCircle className="w-4 h-4 text-amber-600" aria-hidden />
            <span className="hidden sm:inline">게임 방법</span>
          </button>

          <button
            type="button"
            onClick={press(onToggleSound)}
            className={`${BTN} ${
              isMuted
                ? 'bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200'
                : 'bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200'
            }`}
            title="음소거"
            aria-label="음소거"
            aria-pressed={isMuted}
          >
            {isMuted ? (
              <>
                <VolumeX className="w-4 h-4 text-slate-500" aria-hidden />
                <span className="hidden sm:inline">음소거됨</span>
              </>
            ) : (
              <>
                <Volume2 className="w-4 h-4 text-amber-700" aria-hidden />
                <span className="hidden sm:inline">소리 켬</span>
              </>
            )}
          </button>

          {/* 켬·끔 are the same width, so the button keeps its width on a toggle; never wraps (the TV's text is larger) */}
          <button
            type="button"
            onClick={press(toggleMusic)}
            disabled={isMuted}
            className={`${BTN} whitespace-nowrap disabled:opacity-50 disabled:cursor-default ${
              musicOn && !isMuted
                ? 'bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200'
                : 'bg-slate-100 text-slate-500 border-slate-200 enabled:hover:bg-slate-200'
            }`}
            title={isMuted ? '음소거 중에는 배경음악도 나오지 않음' : '내기 게임 배경음악'}
            aria-label="배경음악"
            aria-pressed={musicOn && !isMuted}
          >
            <Music className={`w-4 h-4 ${musicOn && !isMuted ? 'text-amber-700' : 'text-slate-500'}`} aria-hidden />
            <span className="hidden sm:inline">{musicOn ? '음악 켬' : '음악 끔'}</span>
          </button>

          {/* The TV shell is full screen already */}
          {fullscreen.supported && !isTv && (
            <button
              type="button"
              onClick={press(fullscreen.toggle)}
              className={PLAIN}
              title={fullscreen.isFull ? '전체 화면 종료' : '전체 화면'}
              aria-label="전체 화면"
              aria-pressed={fullscreen.isFull}
            >
              {fullscreen.isFull ? (
                <Minimize className="w-4 h-4 text-amber-600" aria-hidden />
              ) : (
                <Maximize className="w-4 h-4 text-amber-600" aria-hidden />
              )}
              <span className="hidden sm:inline">전체 화면</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};

const BrandZone: React.FC<{ onHome?: () => void; children: React.ReactNode }> = ({ onHome, children }) =>
  onHome ? (
    // A link, not a button: the brand holds the page's h1, which a button can't contain
    <a
      href={location.pathname}
      onClick={(e) => {
        e.preventDefault();
        press(onHome)(e);
      }}
      title="홈"
      className="flex items-center gap-2.5 shrink-0 rounded-xl hover:opacity-80 transition-opacity focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300"
    >
      {children}
    </a>
  ) : (
    <div className="flex items-center gap-2.5 shrink-0">{children}</div>
  );
