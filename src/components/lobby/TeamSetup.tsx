import { useBackLayer } from '../../hooks/useBackLayer';
import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Bot, Check, GripVertical, Info, Shuffle } from 'lucide-react';
import type { Participant } from '../../types';
import { MEMBER_COLORS } from '../../data/roster';
import { josa } from '../../utils/josa';
import type { BoardMeta } from '../../board/registry';
import type { BoardOptionValues, Team } from '../../board/types';
import { CharacterSprite } from '../character/MemberCharacter';
import { SectionHeader } from './SectionHeader';

interface TeamSetupProps {
  meta: BoardMeta;
  players: Participant[];
  teams: Team[];
  teamCount: number;
  onTeamCount: (n: number) => void;
  options: BoardOptionValues;
  onOption: (id: string, value: number) => void;
  /** To team `to`, before member `beforeId` or to the end */
  onMove: (memberId: string, to: number, beforeId?: string) => void;
  onReshuffle: () => void;
}

/** One player against the computer: a game that allows it, with one member selected */
export const isSolo = (meta: BoardMeta, players: number) => players === 1 && meta.minPlayers < 2;

/** Team count chips: a single-count game still shows 2~4 so it is clear why the others are off */
function countChips(meta: BoardMeta): number[] {
  return meta.teamCounts.length === 1 ? [2, 3, 4] : [...meta.teamCounts];
}

/** Step 3 of the lobby in board mode: team count, game options, and who plays in which team and order */
export const TeamSetup: React.FC<TeamSetupProps> = ({
  meta,
  players,
  teams,
  teamCount,
  onTeamCount,
  options,
  onOption,
  onMove,
  onReshuffle,
}) => {
  const headId = useId();
  const n = players.length;
  const solo = isSolo(meta, n);
  const playable = n >= 2 || solo;

  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<{ team: number; before?: string } | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const closeMenu = useCallback(() => setMenuFor(null), []);
  // A member moved from the menu keeps the focus (the menu item that had it is gone)
  const listRef = useRef<HTMLDivElement>(null);
  const refocus = useRef<string | null>(null);
  useEffect(() => {
    const id = refocus.current;
    if (!id) return;
    refocus.current = null;
    listRef.current?.querySelector<HTMLElement>(`[data-member-row="${id}"]`)?.focus();
  }, [teams, menuFor]);
  // Back (TV remote, phone) closes the open menu and leaves the focus on its member, instead of leaving the app
  useBackLayer(menuFor !== null, () => {
    refocus.current = menuFor;
    setMenuFor(null);
  });
  const moveFromMenu = (memberId: string, to: number, beforeId?: string) => {
    refocus.current = memberId;
    setMenuFor(null);
    onMove(memberId, to, beforeId);
  };
  const endDrag = () => {
    setDragId(null);
    setOver(null);
  };

  const empty = teams.find((t) => !t.members.length);
  // 오목: the team that starts plays black
  const stones = meta.id === 'omok';

  return (
    <section aria-labelledby={headId}>
      <SectionHeader
        step={3}
        id={headId}
        title="팀·자리"
        aside={
          n >= 2 && (
            <button
              type="button"
              onClick={onReshuffle}
              title="팀과 차례 무작위 재배정"
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors cursor-pointer active:scale-95"
            >
              <Shuffle className="w-3.5 h-3.5 text-slate-500" aria-hidden />
              <span>자동 배정</span>
            </button>
          )
        }
      />
      {!playable ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5">
          <p className="flex items-start gap-2 text-sm text-slate-600 break-keep">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-slate-400" aria-hidden />
            <span>
              {n === 0
                ? '멤버를 고르면 팀을 나눕니다.'
                : `${meta.name}${josa(meta.name, '은', '는')} 2명부터 합니다. 멤버를 1명 더 고르세요.`}
            </span>
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 flex flex-col gap-4">
          <ChipRow label="팀 수">
            {countChips(meta).map((c) => {
              const offered = meta.teamCounts.includes(c);
              const enough = c <= n || (solo && c === 2);
              const allowed = offered && enough;
              const title = !offered
                ? `${meta.name}${josa(meta.name, '은', '는')} ${meta.teamCounts.join('·')}팀만`
                : !enough
                  ? `${c}명부터`
                  : `${c}팀`;
              return (
                <Chip
                  key={c}
                  on={c === teamCount}
                  disabled={!allowed}
                  title={title}
                  onClick={() => onTeamCount(c)}
                  className="min-w-14 tabular-nums"
                >
                  {c}팀
                </Chip>
              );
            })}
          </ChipRow>

          {meta.options
            ?.filter((o) => !o.soloOnly || solo)
            .map((o) => (
              <ChipRow key={o.id} label={o.label}>
                {o.choices.map((ch) => (
                  <Chip
                    key={ch.value}
                    on={options[o.id] === ch.value}
                    title={`${o.label} ${ch.label}`}
                    onClick={() => onOption(o.id, ch.value)}
                    className="min-w-14"
                  >
                    {ch.label}
                  </Chip>
                ))}
              </ChipRow>
            ))}

          <div>
            <p className="text-xs font-bold text-slate-600 mb-2">팀 구성</p>
            <div
              ref={listRef}
              className={`grid gap-2.5 sm:gap-3 ${
                teams.length === 2
                  ? 'grid-cols-2'
                  : teams.length === 4
                    ? 'grid-cols-2 lg:grid-cols-4'
                    : 'grid-cols-2 md:grid-cols-3'
              }`}
            >
              {teams.map((t, ti) => {
                const c = MEMBER_COLORS[t.color];
                const dropping = dragId !== null && over?.team === ti;
                return (
                  <div
                    key={t.index}
                    onDragOver={(e) => {
                      if (!dragId) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (over?.team !== ti || over.before) setOver({ team: ti });
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragId) onMove(dragId, ti, over?.team === ti ? over.before : undefined);
                      endDrag();
                    }}
                    className="rounded-2xl bg-white border-2 border-slate-200 transition-colors"
                    style={{ borderTop: `4px solid ${c.solid}`, borderColor: dropping ? c.solid : undefined }}
                  >
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 border-b border-slate-100">
                      <span className="w-3 h-3 rounded-full shrink-0" style={{ background: c.solid }} />
                      <span className="text-sm font-black whitespace-nowrap" style={{ color: c.ink }}>
                        {t.name}
                      </span>
                      <span className="text-xs font-bold text-slate-500 tabular-nums whitespace-nowrap">
                        {t.members.length ? `${t.members.length}명` : solo ? '' : '0명'}
                      </span>
                      <span className="ml-auto flex items-center gap-1.5">
                        {stones && ti < 2 && <StoneMark black={ti === 0} />}
                        {ti === 0 && (
                          <span
                            title="이 팀부터 시작"
                            className="text-xs sm:text-sm font-black px-2 py-0.5 rounded-md bg-slate-900 text-white whitespace-nowrap"
                          >
                            먼저
                          </span>
                        )}
                      </span>
                    </div>
                    {t.members.length ? (
                      <ul className="p-1.5 grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-0.5">
                        {t.members.map((m, mi) => (
                          <MemberRow
                            key={m.id}
                            member={m}
                            dragging={dragId === m.id}
                            insertMark={dropping && over?.before === m.id ? c.solid : undefined}
                            menuOpen={menuFor === m.id}
                            onDragStart={(e) => {
                              e.dataTransfer.setData('text/plain', m.id);
                              e.dataTransfer.effectAllowed = 'move';
                              setMenuFor(null);
                              setDragId(m.id);
                            }}
                            onDragEnd={endDrag}
                            onDragOver={(e) => {
                              if (!dragId) return;
                              e.preventDefault();
                              e.stopPropagation();
                              e.dataTransfer.dropEffect = 'move';
                              const r = e.currentTarget.getBoundingClientRect();
                              const after = e.clientX > r.left + r.width / 2;
                              const before = after ? t.members[mi + 1]?.id : m.id;
                              if (over?.team !== ti || over.before !== before) setOver({ team: ti, before });
                            }}
                            onToggleMenu={() => setMenuFor(menuFor === m.id ? null : m.id)}
                            menu={
                              menuFor === m.id && (
                                <MoveMenu
                                  teams={teams}
                                  current={ti}
                                  index={mi}
                                  onPick={(to) => {
                                    if (to !== ti) moveFromMenu(m.id, to);
                                  }}
                                  onOrder={(step) =>
                                    // Before the previous teammate, or before the one after the next (the end if none)
                                    moveFromMenu(m.id, ti, step < 0 ? t.members[mi - 1]?.id : t.members[mi + 2]?.id)
                                  }
                                  onClose={closeMenu}
                                />
                              )
                            }
                          />
                        ))}
                        {dropping && !over?.before && (
                          <li
                            aria-hidden
                            className="h-9 rounded-xl border-2 border-dashed"
                            style={{ borderColor: c.solid, background: c.soft }}
                          />
                        )}
                      </ul>
                    ) : solo ? (
                      <div className="p-1.5">
                        <div className="flex items-center gap-2 pl-1.5 pr-2 py-1 text-sm font-extrabold text-slate-600">
                          <span className="w-4" />
                          <span className="w-7 h-7 flex items-center justify-center rounded-lg bg-slate-100">
                            <Bot className="w-4 h-4 text-slate-500" aria-hidden />
                          </span>
                          컴퓨터
                        </div>
                      </div>
                    ) : (
                      <div
                        className="m-2 h-24 flex flex-col items-center justify-center gap-0.5 rounded-xl border-2 border-dashed text-center"
                        style={{
                          borderColor: dropping ? c.solid : undefined,
                          background: dropping ? c.soft : undefined,
                        }}
                      >
                        <span className="text-sm font-bold text-slate-500">비어 있음</span>
                        <span className="text-xs text-slate-400">한 명 이상 옮겨 오세요</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-slate-500 break-keep">
              이름을 끌거나 눌러 팀과 순서를 바꿉니다. 팀 안에서는 앞 사람부터 차례대로 둡니다.
            </p>
          </div>

          {solo ? (
            <p className="flex items-start gap-2 text-sm text-slate-600 break-keep">
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-slate-400" aria-hidden />
              <span>혼자면 컴퓨터와 둡니다. 멤버를 1명 더 고르면 사람끼리 둡니다.</span>
            </p>
          ) : (
            empty && (
              <p className="text-sm font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5 break-keep">
                빈 팀이 있어 시작할 수 없습니다. 자동 배정을 누르거나 한 명 이상 옮겨 오세요.
              </p>
            )
          )}
        </div>
      )}
    </section>
  );
};

/** 흑·백 of an omok team: a stone and its name */
const StoneMark: React.FC<{ black: boolean }> = ({ black }) => (
  <span
    title={black ? '흑돌 (먼저 둠)' : '백돌'}
    className="flex items-center gap-1 text-xs sm:text-sm font-black text-slate-700 whitespace-nowrap"
  >
    <span
      aria-hidden
      className={`w-4 h-4 rounded-full ${
        black
          ? 'bg-[radial-gradient(circle_at_35%_30%,#555,#111_70%)]'
          : 'bg-[radial-gradient(circle_at_35%_30%,#fff,#d4d4d4_80%)] border border-slate-300'
      }`}
    />
    {black ? '흑' : '백'}
  </span>
);

const ChipRow: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div>
    <p className="text-xs font-bold text-slate-600 mb-2">{label}</p>
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {children}
    </div>
  </div>
);

const Chip: React.FC<{
  on: boolean;
  disabled?: boolean;
  title: string;
  onClick: () => void;
  className?: string;
  children: React.ReactNode;
}> = ({ on, disabled, title, onClick, className = '', children }) => (
  <button
    type="button"
    role="radio"
    aria-checked={on}
    aria-disabled={disabled || undefined}
    title={title}
    onClick={() => !disabled && onClick()}
    className={`px-3 py-2 rounded-xl text-sm font-extrabold border transition-colors ${className} ${
      on
        ? 'bg-slate-900 border-slate-900 text-white cursor-pointer'
        : disabled
          ? 'bg-slate-50 border-slate-200 text-slate-300 cursor-not-allowed'
          : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer'
    }`}
  >
    {children}
  </button>
);

const MemberRow: React.FC<{
  member: Participant;
  dragging: boolean;
  /** Team color of the bar marking a drop before this row */
  insertMark?: string;
  menuOpen: boolean;
  menu: React.ReactNode;
  onDragStart: (e: React.DragEvent) => void;
  onDragEnd: () => void;
  onDragOver: (e: React.DragEvent<HTMLLIElement>) => void;
  onToggleMenu: () => void;
}> = ({ member, dragging, insertMark, menuOpen, menu, onDragStart, onDragEnd, onDragOver, onToggleMenu }) => (
  <li className="relative" onDragOver={onDragOver}>
    {insertMark && (
      <span
        aria-hidden
        className="absolute -left-0.5 top-1 bottom-1 w-1 rounded-full"
        style={{ background: insertMark }}
      />
    )}
    <button
      type="button"
      data-member-row={member.id}
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={onToggleMenu}
      title="끌어서 이동, 눌러서 팀·순서 선택"
      aria-haspopup="menu"
      aria-expanded={menuOpen}
      className={`w-full flex items-center gap-2 pl-1.5 pr-2 py-1 rounded-xl border text-left cursor-grab active:cursor-grabbing transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 ${
        dragging ? 'opacity-40' : ''
      } ${menuOpen ? 'bg-slate-50 border-slate-400' : 'bg-white border-transparent hover:bg-slate-50 hover:border-slate-200'}`}
    >
      <GripVertical className="w-4 h-4 shrink-0 text-slate-300" aria-hidden />
      <CharacterSprite
        character={member.character}
        color={member.color}
        accessory={member.accessory}
        className="w-7 h-7 shrink-0"
      />
      <span className="text-sm font-extrabold text-slate-800 truncate">{member.name}</span>
    </button>
    {menu}
  </li>
);

/**
 * Popup of a member row: the team to move to, then 앞으로·뒤로 in the team's order. Up·down move through it; Esc, a
 * click outside, or focus leaving it (left·right on a remote) closes it.
 */
const MoveMenu: React.FC<{
  teams: Team[];
  current: number;
  /** The member's place in its team */
  index: number;
  onPick: (to: number) => void;
  /** -1 one place earlier, 1 one place later */
  onOrder: (step: -1 | 1) => void;
  onClose: () => void;
}> = ({ teams, current, index, onPick, onOrder, onClose }) => {
  const ref = useRef<HTMLDivElement>(null);
  // Opens upward when it would run under the lobby's start bar (or off screen) and fits above the row
  const [up, setUp] = useState(false);
  useLayoutEffect(() => {
    const menu = ref.current;
    const row = menu?.parentElement;
    if (!menu || !row) return;
    const limit = document.querySelector('[data-start-bar]')?.getBoundingClientRect().top ?? innerHeight;
    const r = menu.getBoundingClientRect();
    const top = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
    if (r.bottom > limit - 8 && row.getBoundingClientRect().top - r.height - 8 > top) setUp(true);
  }, []);
  useEffect(() => {
    const items = () => [...(ref.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])];
    items()
      .find((b) => !b.getAttribute('aria-disabled'))
      ?.focus();
    const row = ref.current?.parentElement;
    const trigger = row?.querySelector<HTMLButtonElement>('[aria-haspopup]');
    const close = (refocus: boolean) => {
      onClose();
      if (refocus) trigger?.focus();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Tab') {
        e.preventDefault();
        close(true);
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const list = items();
        const at = list.indexOf(document.activeElement as HTMLButtonElement);
        list[(at + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus();
      }
    };
    const onDown = (e: PointerEvent) => {
      if (row && !row.contains(e.target as Node)) close(false);
    };
    // Focus moved elsewhere on the page (no related target: the window lost focus, the menu stays)
    const onFocusOut = (e: FocusEvent) => {
      if (e.relatedTarget && row && !row.contains(e.relatedTarget as Node)) close(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    row?.addEventListener('focusout', onFocusOut);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
      row?.removeEventListener('focusout', onFocusOut);
    };
  }, [onClose]);

  const size = teams[current].members.length;
  const ITEM =
    'w-full flex items-center gap-2 px-3 py-1.5 text-sm font-bold focus-visible:outline-none focus-visible:bg-slate-100';
  const on = 'text-slate-800 hover:bg-slate-50 cursor-pointer';
  const off = 'text-slate-400 cursor-default';

  return (
    <div
      ref={ref}
      role="menu"
      aria-label="팀·순서"
      className={`absolute z-20 left-0 right-0 sm:right-auto sm:w-48 ${up ? 'bottom-full mb-1' : 'top-full mt-1'} bg-white rounded-xl border border-slate-200 shadow-lg py-1.5`}
    >
      <p className="px-3 pb-1 text-[11px] font-bold text-slate-500">옮길 팀</p>
      {teams.map((t, j) => {
        const here = j === current;
        return (
          <button
            key={t.index}
            type="button"
            role="menuitem"
            aria-disabled={here || undefined}
            title={here ? '지금 팀' : `${t.name}으로 이동`}
            onClick={() => onPick(j)}
            className={`${ITEM} ${here ? off : on}`}
          >
            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: MEMBER_COLORS[t.color].solid }} />
            <span className="flex-1 text-left">{t.name}</span>
            {here ? (
              <Check className="w-3.5 h-3.5 text-slate-400" aria-hidden />
            ) : (
              <span className="text-xs font-semibold text-slate-400 tabular-nums">{t.members.length}명</span>
            )}
          </button>
        );
      })}
      {size > 1 && (
        <>
          <p className="mt-1 px-3 pt-1.5 pb-1 border-t border-slate-100 text-[11px] font-bold text-slate-500">
            팀 안 순서
          </p>
          {([-1, 1] as const).map((step) => {
            const blocked = step < 0 ? index === 0 : index === size - 1;
            const Icon = step < 0 ? ArrowLeft : ArrowRight;
            return (
              <button
                key={step}
                type="button"
                role="menuitem"
                aria-disabled={blocked || undefined}
                title={blocked ? (step < 0 ? '이미 맨 앞' : '이미 맨 뒤') : step < 0 ? '한 칸 앞으로' : '한 칸 뒤로'}
                onClick={() => !blocked && onOrder(step)}
                className={`${ITEM} ${blocked ? off : on}`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden />
                <span className="flex-1 text-left">{step < 0 ? '앞으로' : '뒤로'}</span>
              </button>
            );
          })}
        </>
      )}
    </div>
  );
};
