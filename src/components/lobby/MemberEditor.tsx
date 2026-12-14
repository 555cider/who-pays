import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, Trash2, X } from 'lucide-react';
import { Participant } from '../../types';
import {
  ACCESSORIES,
  AccessoryId,
  CATCHPHRASE_MAX,
  CHARACTERS,
  CharacterId,
  MEMBER_COLORS,
  MEMBER_COLOR_IDS,
  MemberColor,
  NAME_MAX,
  defaultMemberName,
} from '../../data/roster';
import { CharacterSprite } from '../character/MemberCharacter';
import { isTv } from '../../utils/tv';
import { leaveFieldVertically } from '../../utils/fieldExit';
import { useBackLayer } from '../../hooks/useBackLayer';

interface MemberEditorProps {
  /** Member being edited; for a new member, a draft with a fresh id. */
  member: Participant;
  isNew: boolean;
  /** Other members' names, to flag duplicates. */
  otherNames: string[];
  onSave: (member: Participant) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

export const MemberEditor: React.FC<MemberEditorProps> = ({ member, isNew, otherNames, onSave, onDelete, onClose }) => {
  const [name, setName] = useState(member.name);
  const [character, setCharacter] = useState<CharacterId>(member.character);
  const [color, setColor] = useState<MemberColor>(member.color);
  const [accessory, setAccessory] = useState<AccessoryId>(member.accessory ?? 'none');
  const [catchphrase, setCatchphrase] = useState(member.catchphrase ?? '');
  const [showNameError, setShowNameError] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const titleId = useId();
  const nameId = useId();
  const phraseId = useId();
  const pressedBackdrop = useRef(false);
  const charactersRef = useRef<HTMLDivElement>(null);
  // A new member starts in the name field. On TV (no typing wanted, an unnamed member takes the character's name) it
  // starts on 추가, so adding one more is OK twice. Editing starts on the chosen character, which arrows work from.
  const focusName = isNew && !isTv;
  const submitRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focusName) return;
    if (isNew) submitRef.current?.focus();
    else charactersRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  }, [focusName, isNew]);
  // Back (browser, phone, TV remote) closes the editor without saving, like Esc
  useBackLayer(true, onClose);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Esc during Hangul composition cancels the syllable, not the dialog
      if (e.key === 'Escape' && !e.isComposing) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // A new member left unnamed takes the character's name (shown as the placeholder), so members can be added
  // one after another without typing, and typing needs nothing deleted first
  const fallbackName = isNew ? defaultMemberName(character, otherNames) : '';
  const trimmed = name.trim() || fallbackName;
  const duplicate = trimmed !== '' && otherNames.includes(trimmed);
  const c = MEMBER_COLORS[color];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmed) {
      setShowNameError(true);
      return;
    }
    onSave({ ...member, name: trimmed, character, color, accessory, catchphrase: catchphrase.trim() || undefined });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/50 backdrop-blur-xs"
      // Close only when the press also started on the backdrop (a text selection dragged out of the form must not discard edits)
      onMouseDown={(e) => {
        pressedBackdrop.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (pressedBackdrop.current && e.target === e.currentTarget) onClose();
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onSubmit={handleSubmit}
        className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h3 id={titleId} className="font-extrabold text-slate-900 text-base">
            {isNew ? '멤버 추가' : '멤버 수정'}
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

        <div className="overflow-y-auto px-5 py-4 space-y-5">
          {/* Live preview */}
          <div
            className="relative flex items-center gap-4 rounded-2xl px-4 py-3 border-2"
            style={{ backgroundColor: c.soft, borderColor: c.solid }}
          >
            <div className="w-20 h-20 shrink-0">
              {/* With a catchphrase, preview the happy 1st-place face it usually comes with */}
              <CharacterSprite
                character={character}
                color={color}
                accessory={accessory}
                mood={catchphrase.trim() ? 'happy' : 'normal'}
                isRunning
              />
            </div>
            <div className="min-w-0">
              <div className="text-xl font-black truncate" style={{ color: c.ink }}>
                {trimmed || '이름'}
              </div>
              {catchphrase.trim() ? (
                <div
                  className="mt-1 inline-block bg-white border-2 rounded-full px-2.5 py-0.5 text-xs font-black"
                  style={{ borderColor: c.solid, color: c.ink }}
                >
                  {catchphrase.trim()}
                </div>
              ) : (
                <div className="mt-1 text-xs text-slate-500">
                  {CHARACTERS.find((x) => x.id === character)?.name} · {c.name}
                </div>
              )}
            </div>
          </div>

          {/* Name */}
          <div>
            <label htmlFor={nameId} className="block text-xs font-bold text-slate-700 mb-1.5">
              이름
            </label>
            <input
              id={nameId}
              type="text"
              onKeyDown={leaveFieldVertically}
              value={name}
              maxLength={NAME_MAX}
              autoFocus={focusName}
              placeholder={fallbackName || '예: 김인턴'}
              aria-invalid={showNameError && !trimmed}
              onChange={(e) => {
                setName(e.target.value);
                setShowNameError(false);
              }}
              className={`w-full text-sm font-semibold px-3 py-2.5 border rounded-xl bg-white focus:outline-none focus:ring-2 ${
                showNameError && !trimmed
                  ? 'border-rose-400 focus:ring-rose-300'
                  : 'border-slate-300 focus:ring-amber-300'
              }`}
            />
            {showNameError && !trimmed ? (
              <p className="mt-1 text-xs font-semibold text-rose-600">이름을 입력하세요.</p>
            ) : duplicate ? (
              <p className="mt-1 text-xs text-amber-700">같은 이름의 멤버가 있습니다. 결과에서 헷갈릴 수 있습니다.</p>
            ) : null}
          </div>

          {/* Character */}
          <fieldset>
            <legend className="block text-xs font-bold text-slate-700 mb-1.5">캐릭터</legend>
            <div
              ref={charactersRef}
              role="radiogroup"
              aria-label="캐릭터"
              className="grid grid-cols-6 sm:grid-cols-8 gap-1.5"
            >
              {CHARACTERS.map((ch) => {
                const on = ch.id === character;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={ch.name}
                    title={ch.name}
                    onClick={() => setCharacter(ch.id)}
                    className={`relative aspect-square rounded-xl border-2 p-1 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                      on ? 'bg-white shadow-sm' : 'border-transparent bg-slate-50 hover:bg-slate-100'
                    }`}
                    style={on ? { borderColor: c.solid } : undefined}
                  >
                    <CharacterSprite character={ch.id} color={color} accessory={accessory} />
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Color */}
          <fieldset>
            <legend className="block text-xs font-bold text-slate-700 mb-1.5">색</legend>
            <div
              role="radiogroup"
              aria-label="색"
              className="grid gap-1.5 sm:gap-2 justify-items-center"
              style={{ gridTemplateColumns: `repeat(${MEMBER_COLOR_IDS.length}, minmax(0, 1fr))` }}
            >
              {MEMBER_COLOR_IDS.map((id) => {
                const on = id === color;
                const col = MEMBER_COLORS[id];
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={col.name}
                    title={col.name}
                    onClick={() => setColor(id)}
                    className={`w-full max-w-9 aspect-square rounded-full flex items-center justify-center transition-transform cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-amber-400 ${
                      on ? 'scale-110 ring-2 ring-offset-2' : 'hover:scale-105'
                    }`}
                    style={{ backgroundColor: col.solid, ...(on ? { ['--tw-ring-color' as string]: col.solid } : {}) }}
                  >
                    {on && <Check className="w-4 h-4 text-white stroke-[3]" />}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Accessory */}
          <fieldset>
            <legend className="block text-xs font-bold text-slate-700 mb-1.5">소품</legend>
            <div role="radiogroup" aria-label="소품" className="grid grid-cols-5 gap-1.5">
              {ACCESSORIES.map((acc) => {
                const on = acc.id === accessory;
                return (
                  <button
                    key={acc.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setAccessory(acc.id)}
                    className={`flex flex-col items-center gap-0.5 rounded-xl border-2 pt-1 pb-1.5 px-0.5 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                      on ? 'bg-white shadow-sm' : 'border-transparent bg-slate-50 hover:bg-slate-100'
                    }`}
                    style={on ? { borderColor: c.solid } : undefined}
                  >
                    <span className="w-11 h-11">
                      <CharacterSprite character={character} color={color} accessory={acc.id} />
                    </span>
                    <span className={`text-[10px] leading-tight font-bold ${on ? 'text-slate-900' : 'text-slate-500'}`}>
                      {acc.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Catchphrase */}
          <div>
            <label htmlFor={phraseId} className="block text-xs font-bold text-slate-700 mb-1.5">
              1등 한마디 <span className="font-medium text-slate-400">(선택)</span>
            </label>
            <input
              id={phraseId}
              type="text"
              onKeyDown={leaveFieldVertically}
              value={catchphrase}
              maxLength={CATCHPHRASE_MAX}
              placeholder="예: 이게 실력이지"
              onChange={(e) => setCatchphrase(e.target.value)}
              className="w-full text-sm font-semibold px-3 py-2.5 border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-amber-300"
            />
            <p className="mt-1 text-xs text-slate-500">1등을 하면 캐릭터 옆에 말풍선으로 나옵니다.</p>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-slate-100 bg-slate-50 flex items-center gap-2">
          {!isNew && (
            <button
              type="button"
              onClick={() => (confirmDelete ? onDelete(member.id) : setConfirmDelete(true))}
              onBlur={() => setConfirmDelete(false)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                confirmDelete ? 'bg-rose-600 text-white' : 'text-rose-600 hover:bg-rose-50'
              }`}
            >
              <Trash2 className="w-4 h-4" />
              <span>{confirmDelete ? '한 번 더 누르면 삭제' : '삭제'}</span>
            </button>
          )}
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200 rounded-xl cursor-pointer"
            >
              취소
            </button>
            <button
              ref={submitRef}
              type="submit"
              className="px-5 py-2 text-xs font-extrabold bg-slate-900 hover:bg-slate-800 text-white rounded-xl shadow-xs cursor-pointer"
            >
              {isNew ? '추가' : '저장'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
