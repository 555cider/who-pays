import React, { useState } from 'react';
import { MonitorUp } from 'lucide-react';
import { hostLinkSupported, openHostWindow, useHostWindowOpen } from './hostLink';

/**
 * Opens the 진행자 창. `setup`: explanation card on a quiz setup screen; `bar`: small button in the play screen.
 * Hidden on phone widths — the MC needs a laptop with the TV as a second screen.
 */
export const HostWindowButton: React.FC<{ variant: 'setup' | 'bar' }> = ({ variant }) => {
  const open = useHostWindowOpen();
  const [blocked, setBlocked] = useState(false);
  if (!hostLinkSupported) return null;

  const onClick = () => setBlocked(!openHostWindow());

  if (variant === 'bar') {
    return (
      <button
        type="button"
        onClick={onClick}
        title={
          blocked
            ? '팝업이 막혔습니다. 주소창 오른쪽에서 이 사이트의 팝업을 허용한 뒤 다시 눌러 주세요.'
            : open
              ? '진행자 창으로 이동'
              : '진행자 창은 이 창과 같은 화면에 열립니다. 노트북 화면으로 옮긴 뒤 정답 보기를 누르세요.'
        }
        className={`hidden md:flex items-center gap-1.5 min-h-9 px-3 rounded-lg border text-xs font-bold cursor-pointer ${
          open
            ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
            : blocked
              ? 'bg-rose-50 text-rose-700 border-rose-300 hover:bg-rose-100'
              : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50'
        }`}
      >
        <MonitorUp className="w-4 h-4" aria-hidden />
        {open ? '진행자 창 열림' : blocked ? '팝업 차단됨' : '진행자 창'}
        {open && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" aria-hidden />}
      </button>
    );
  }

  return (
    <div className="hidden sm:flex items-center gap-3 rounded-xl bg-stone-900 text-white px-4 py-3">
      <MonitorUp className="w-6 h-6 text-amber-400 shrink-0" aria-hidden />
      <div className="flex-1 min-w-0">
        <p className="font-black text-sm">정답은 공개 전까지 TV에 나오지 않습니다</p>
        <p className="text-xs text-stone-300 break-keep">
          {blocked
            ? '팝업이 막혔습니다. 주소창 오른쪽에서 이 사이트의 팝업을 허용한 뒤 다시 눌러 주세요.'
            : open
              ? '진행자 창이 열려 있습니다. 노트북 화면에 두고, 이 창은 TV로 옮기세요.'
              : 'TV를 확장 화면으로 연결하고, 진행자 창을 노트북 화면으로 옮겨 두면 정답을 미리 보며 진행합니다.'}
        </p>
      </div>
      <button
        type="button"
        onClick={onClick}
        className={`shrink-0 flex items-center gap-1.5 min-h-10 px-4 rounded-lg text-sm font-black cursor-pointer ${
          open ? 'bg-emerald-500 text-stone-950 hover:bg-emerald-400' : 'bg-amber-400 text-stone-900 hover:bg-amber-300'
        }`}
      >
        {open ? '진행자 창 열림' : '진행자 창'}
      </button>
    </div>
  );
};
