import React, { useEffect, useRef } from 'react';
import { X, Users, Gamepad2, Target, HelpCircle, Dices, Shuffle, Pause } from 'lucide-react';
import { LOBBY_GAMES } from '../games/registry';
import { BOARD_GAMES } from '../board/registry';
import { useBackLayer } from '../hooks/useBackLayer';
import { isTv } from '../utils/tv';
import { useDialogFocus } from '../hooks/useDialogFocus';

interface RulesModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Rules of the lobby mode in use: bet mini games or board games */
  mode: 'bet' | 'board';
  /**
   * Opened in a game: that game's rules only and what this round plays for (`line`), while the game is paused
   * (계속 resumes it)
   */
  current?: { emoji: string; name: string; howTo: string; line: string };
}

export const RulesModal: React.FC<RulesModalProps> = ({ isOpen, onClose, mode, current }) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const okRef = useRef<HTMLButtonElement>(null);
  useBackLayer(isOpen, onClose);
  useDialogFocus(boxRef, isOpen, okRef);
  // Esc closes it like the other dialogs
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        ref={boxRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="rules-title"
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-3xl border border-amber-200 shadow-2xl max-w-lg w-full overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-amber-100 flex items-center justify-between bg-amber-50/60">
          <div className="flex items-center gap-2">
            <HelpCircle className="w-5 h-5 text-amber-600" aria-hidden />
            <h3 id="rules-title" className="text-base font-extrabold text-slate-900">
              {current ? '게임 방법' : '게임 방법 & 규칙 안내'}
            </h3>
            {current && (
              <span className="ml-1 flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-bold whitespace-nowrap">
                <Pause className="w-3.5 h-3.5" aria-hidden />
                일시 정지
              </span>
            )}
          </div>
          <button
            onClick={onClose}
            aria-label="닫기"
            className="p-1.5 rounded-full hover:bg-slate-200 text-slate-500 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        {current ? (
          <div className="p-6 overflow-y-auto space-y-4 text-sm text-slate-600">
            <div className="flex items-start gap-3 p-3 bg-orange-50/70 rounded-2xl border border-orange-200">
              <div
                className="w-8 h-8 rounded-xl bg-orange-200 flex items-center justify-center shrink-0 text-lg"
                aria-hidden
              >
                {current.emoji}
              </div>
              <div className="flex-1 min-w-0">
                <h4 className="font-bold text-slate-900 mb-1">{current.name}</h4>
                <p className="text-xs text-slate-600 break-keep">{current.howTo}</p>
              </div>
            </div>
            <div className="flex items-center gap-3 px-3 py-2.5 rounded-2xl border border-slate-200 bg-white">
              <span className="text-xs font-bold text-slate-500 shrink-0">이번 판</span>
              <span className="text-sm font-extrabold text-slate-900 break-keep">{current.line}</span>
            </div>
            <p className="text-xs text-slate-500">다른 게임 설명은 로비의 「게임 방법」에 있습니다.</p>
          </div>
        ) : (
          <div className="p-6 overflow-y-auto space-y-4 text-sm text-slate-600">
            {/* Rule 1: participants */}
            <div className="flex items-start gap-3 p-3 bg-amber-50/70 rounded-2xl border border-amber-200">
              <div className="w-8 h-8 rounded-xl bg-amber-200 flex items-center justify-center shrink-0">
                <Users className="w-4 h-4 text-amber-800" />
              </div>
              <div>
                <h4 className="font-bold text-slate-900 mb-0.5">1. 참가 멤버</h4>
                <p className="text-xs text-slate-600">
                  그때그때 함께 있는 멤버를 눌러 참가시킵니다. 「멤버 추가」와 연필 단추로 이름·캐릭터(16종)·색·소품·1등
                  한마디를 정하고, 수정 창에서 삭제할 수 있습니다. 멤버 목록은 이 기기에 저장됩니다.
                  {!isTv && ' 상단 「팀원 공유」 링크에 담아 다른 사람에게 넘길 수 있습니다.'}
                </p>
              </div>
            </div>

            {mode === 'board' ? (
              <>
                {/* Rule 2: board games, from the registry */}
                <div className="flex items-start gap-3 p-3 bg-orange-50/70 rounded-2xl border border-orange-200">
                  <div className="w-8 h-8 rounded-xl bg-orange-200 flex items-center justify-center shrink-0">
                    <Dices className="w-4 h-4 text-orange-800" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="font-bold text-slate-900 mb-1.5">2. 보드게임 ({BOARD_GAMES.length}종)</h4>
                    <ul className="space-y-2">
                      {BOARD_GAMES.map((g) => (
                        <li key={g.id} className="text-xs text-slate-600">
                          <span className="font-extrabold text-slate-800">
                            <span aria-hidden>{g.emoji}</span> {g.name}
                          </span>
                          <span className="block mt-0.5">{g.howTo}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Rule 3: teams */}
                <div className="flex items-start gap-3 p-3 bg-emerald-50/70 rounded-2xl border border-emerald-200">
                  <div className="w-8 h-8 rounded-xl bg-emerald-200 flex items-center justify-center shrink-0">
                    <Shuffle className="w-4 h-4 text-emerald-800" />
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-900 mb-0.5">3. 팀·자리</h4>
                    <p className="text-xs text-slate-600">
                      팀 수를 고르면 고른 멤버를 팀에 고루 나눕니다. 이름을 끌거나 눌러 다른 팀으로 옮기고, 팀 안에서는
                      앞 사람부터 차례대로 둡니다. 「선」 표시가 붙은 첫 팀이 먼저 시작합니다. 기기 한 대를 돌려 가며
                      누르고, 결과 화면에는 내기 없이 순위와 승리 팀이 나옵니다. 「재경기」는 같은 팀으로 하고 오늘
                      전적이 쌓입니다.
                    </p>
                  </div>
                </div>
              </>
            ) : (
              <>
                {/* Rule 2: games, from the registry */}
                <div className="flex items-start gap-3 p-3 bg-orange-50/70 rounded-2xl border border-orange-200">
                  <div className="w-8 h-8 rounded-xl bg-orange-200 flex items-center justify-center shrink-0">
                    <Gamepad2 className="w-4 h-4 text-orange-800" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="font-bold text-slate-900 mb-1.5">2. 게임 선택 ({LOBBY_GAMES.length}종)</h4>
                    <ul className="space-y-2">
                      {LOBBY_GAMES.map((g) => (
                        <li key={g.id} className="text-xs text-slate-600">
                          <span className="font-extrabold text-slate-800">
                            <span aria-hidden>{g.emoji}</span> {g.name}
                          </span>
                          <span className="block mt-0.5">{g.howTo}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Rule 3: bet */}
                <div className="flex items-start gap-3 p-3 bg-emerald-50/70 rounded-2xl border border-emerald-200">
                  <div className="w-8 h-8 rounded-xl bg-emerald-200 flex items-center justify-center shrink-0">
                    <Target className="w-4 h-4 text-emerald-800" />
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-900 mb-0.5">3. 내기</h4>
                    <p className="text-xs text-slate-600">
                      어떤 게임이든 1등부터 꼴등까지 전체 순위가 나옵니다. 쏠 것이나 벌칙(음식·집·회사·모임 묶음에서
                      고르거나 직접 입력)과 당첨 등수(기본 꼴등)를 정하면, 결과 화면에서 그 등수의 사람을 공개합니다.
                      1등 한마디를 정해 둔 멤버가 1등을 하면 말풍선으로 나옵니다.
                    </p>
                  </div>
                </div>
              </>
            )}
            <p className="text-xs text-slate-500">
              {mode === 'board'
                ? '당첨자를 정하는 미니 게임은 로비 맨 위 「내기 게임」에 있습니다.'
                : '윷놀이·다이아몬드 게임 같은 보드게임은 로비 맨 위 「보드게임」에 있습니다.'}
            </p>
          </div>
        )}

        {/* Modal Footer */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-100 flex justify-end">
          <button
            ref={okRef}
            onClick={onClose}
            className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl transition-colors cursor-pointer"
          >
            {current ? '계속' : '확인'}
          </button>
        </div>
      </div>
    </div>
  );
};
