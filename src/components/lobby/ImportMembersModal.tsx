import React, { useEffect, useId, useRef } from 'react';
import { Users, X } from 'lucide-react';
import { Participant } from '../../types';
import { discStyle } from '../../data/roster';
import { CharacterSprite } from '../character/MemberCharacter';
import { useBackLayer } from '../../hooks/useBackLayer';
import { useDialogFocus } from '../../hooks/useDialogFocus';

interface ImportMembersModalProps {
  /** Members carried by the opened link. */
  members: Participant[];
  /** This browser's list, to tell new members from ones that will be updated. */
  current: Participant[];
  /** Accepting picks exactly these members for the next game */
  pick?: boolean;
  onAccept: () => void;
  onClose: () => void;
}

/** Asks before adding the members a shared link carries to this browser's list. */
export const ImportMembersModal: React.FC<ImportMembersModalProps> = ({
  members,
  current,
  pick,
  onAccept,
  onClose,
}) => {
  const titleId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  useBackLayer(true, onClose);
  useDialogFocus(boxRef);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Same matching as mergeMembers: by id, then by name
  const isUpdate = (m: Participant) => current.some((p) => p.id === m.id || p.name.trim() === m.name.trim());
  const updates = members.filter(isUpdate).length;
  const added = members.length - updates;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/50 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={boxRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h3 id={titleId} className="font-extrabold text-slate-900 text-base flex items-center gap-2">
            <Users className="w-5 h-5 text-amber-600" aria-hidden />
            멤버 {members.length}명 불러오기
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="p-1.5 rounded-full hover:bg-slate-100 text-slate-500 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-4 space-y-4">
          <p className="text-sm text-slate-600">
            받은 링크에 담긴 멤버입니다. 이 브라우저의 멤버 목록에 더합니다.
            {current.length > 0 && (
              <>
                {' '}
                새로 {added}명{updates > 0 && <>, 이름이 같은 {updates}명은 받은 내용으로 바뀝니다</>}.
              </>
            )}
            {pick && <> 다음 게임 참가는 이 {members.length}명만으로 바뀝니다.</>}
          </p>
          <ul className="grid grid-cols-4 sm:grid-cols-5 gap-2">
            {members.map((m) => (
              <li key={m.id} className="flex flex-col items-center gap-1 min-w-0">
                <div
                  className="w-12 h-12 rounded-full border-2 flex items-end justify-center overflow-hidden"
                  style={discStyle(m)}
                >
                  <CharacterSprite
                    character={m.character}
                    color={m.color}
                    accessory={m.accessory}
                    className="w-11 h-11"
                  />
                </div>
                <span className="w-full truncate text-center text-xs font-bold text-slate-800">{m.name}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-bold text-slate-700 hover:bg-slate-200 transition-colors cursor-pointer"
          >
            취소
          </button>
          <button
            type="button"
            onClick={onAccept}
            autoFocus
            className="px-5 py-2 rounded-xl text-sm font-extrabold text-white bg-slate-900 hover:bg-slate-800 transition-colors cursor-pointer"
          >
            불러오기
          </button>
        </div>
      </div>
    </div>
  );
};
