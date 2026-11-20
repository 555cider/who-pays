import React from 'react';
import { Volume2, VolumeX, HelpCircle, Share2, House } from 'lucide-react';
import { APP_NAME, APP_TAGLINE } from '../brand';

interface HeaderProps {
  onOpenRules: () => void;
  onOpenShare: () => void;
  isMuted: boolean;
  onToggleSound: () => void;
  /** Back to the lobby; absent on the lobby itself. */
  onHome?: () => void;
}

export const Header: React.FC<HeaderProps> = ({ onOpenRules, onOpenShare, isMuted, onToggleSound, onHome }) => {
  return (
    <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-amber-200/60 shadow-xs">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4">
        {/* Brand Zone (a home link outside the lobby) */}
        <BrandZone onHome={onHome}>
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center text-xl shadow-xs">
            🎲
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-black tracking-tight text-slate-900 leading-tight">{APP_NAME}</h1>
            <p className="text-xs text-amber-700 font-medium">{APP_TAGLINE}</p>
          </div>
        </BrandZone>

        {/* Actions Zone */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {onHome && (
            <button
              type="button"
              onClick={onHome}
              className="flex items-center gap-1.5 px-2 sm:px-3 py-1.5 text-xs font-semibold text-slate-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors cursor-pointer"
              title="홈"
              aria-label="홈"
            >
              <House className="w-4 h-4 text-amber-600" aria-hidden />
              <span className="hidden sm:inline">홈</span>
            </button>
          )}

          <button
            onClick={onOpenShare}
            className="flex items-center gap-1.5 px-2 sm:px-3 py-1.5 text-xs font-semibold text-slate-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors cursor-pointer"
            title="팀원 공유"
          >
            <Share2 className="w-4 h-4 text-amber-600" />
            <span className="hidden sm:inline">팀원 공유</span>
          </button>

          <button
            onClick={onOpenRules}
            className="flex items-center gap-1.5 px-2 sm:px-3 py-1.5 text-xs font-semibold text-slate-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors cursor-pointer"
            title="게임 안내 & 규칙"
          >
            <HelpCircle className="w-4 h-4 text-amber-600" />
            <span className="hidden sm:inline">게임 방법</span>
          </button>

          <button
            onClick={onToggleSound}
            className={`flex items-center gap-1.5 px-2 sm:px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
              isMuted
                ? 'bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200'
                : 'bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200'
            }`}
            title="음소거"
            aria-pressed={isMuted}
          >
            {isMuted ? (
              <>
                <VolumeX className="w-4 h-4 text-slate-500" />
                <span className="hidden sm:inline">음소거됨</span>
              </>
            ) : (
              <>
                <Volume2 className="w-4 h-4 text-amber-700" />
                <span className="hidden sm:inline">소리 켬</span>
              </>
            )}
          </button>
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
        onHome();
      }}
      title="홈"
      className="flex items-center gap-2.5 shrink-0 rounded-xl hover:opacity-80 transition-opacity focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300"
    >
      {children}
    </a>
  ) : (
    <div className="flex items-center gap-2.5 shrink-0">{children}</div>
  );
