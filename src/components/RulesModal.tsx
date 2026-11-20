import React from 'react';
import { X, Users, Gamepad2, Target, HelpCircle } from 'lucide-react';
import { GAMES } from '../games/registry';

interface RulesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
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
              게임 방법 & 규칙 안내
            </h3>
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
                한마디를 정하고, 수정 창에서 삭제할 수 있습니다. 멤버 목록은 이 브라우저에 저장되고, 상단 「팀원 공유」
                링크에 담아 다른 사람에게 넘길 수 있습니다.
              </p>
            </div>
          </div>

          {/* Rule 2: games, from the registry */}
          <div className="flex items-start gap-3 p-3 bg-orange-50/70 rounded-2xl border border-orange-200">
            <div className="w-8 h-8 rounded-xl bg-orange-200 flex items-center justify-center shrink-0">
              <Gamepad2 className="w-4 h-4 text-orange-800" />
            </div>
            <div className="flex-1 min-w-0">
              <h4 className="font-bold text-slate-900 mb-1.5">2. 게임 선택 ({GAMES.length}종)</h4>
              <ul className="space-y-2">
                {GAMES.map((g) => (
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
                어떤 게임이든 1등부터 꼴등까지 전체 순위가 나옵니다. 쏠 것(아이스크림·커피·간식·치킨·점심이나 직접
                입력)과 쏘는 등수(기본 꼴등)를 정하면, 결과 화면에서 그 등수의 사람을 공개합니다. 1등 한마디를 정해 둔
                멤버가 1등을 하면 말풍선으로 나옵니다.
              </p>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-100 flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl transition-colors cursor-pointer"
          >
            확인
          </button>
        </div>
      </div>
    </div>
  );
};
