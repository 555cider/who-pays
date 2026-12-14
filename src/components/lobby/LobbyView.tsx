import React, { useEffect, useId, useRef, useState } from 'react';
import { Briefcase, House, Info, PartyPopper, Play, Plus, Users, Utensils } from 'lucide-react';
import { Participant, BetPackId, BetSettings, GameId } from '../../types';
import { MemberEditor } from './MemberEditor';
import { BoardGamePicker, GamePicker } from './GamePicker';
import { ModeSwitch } from './ModeSwitch';
import { type Segment, SegmentSwitch } from './SegmentSwitch';
import { isSolo, TeamSetup } from './TeamSetup';
import { MemberTile } from './MemberTile';
import { SectionHeader } from './SectionHeader';
import { TodaySummary } from './TodaySummary';
import { hasStreak, roundsByMember, streakOf, type TodayRecord } from '../../data/todayRecord';
import { betGroup, fitWinners, gameFitsBet, MAX_WINNERS } from '../../utils/bet';
import { josa } from '../../utils/josa';
import { getGame } from '../../games/registry';
import { draftMember, STARTER_COUNTS, starterMembers } from '../../data/roster';
import {
  BET_ITEM_MAX,
  BET_PACKS,
  betObject,
  betPack,
  betVerb,
  CUSTOM_ITEM_EMOJI,
  customBetItem,
  fixedLoserWord,
  groupWord,
  isPackPreset,
  payerRole,
  pickBetItem,
  rankWord,
  switchBetPack,
} from '../../data/betItems';
import type { useBoardSetup } from '../../board/useBoardSetup';
import { isTv } from '../../utils/tv';
import { leaveFieldVertically } from '../../utils/fieldExit';

const PACK_ICONS: Record<BetPackId, Segment<BetPackId>['Icon']> = {
  food: Utensils,
  home: House,
  work: Briefcase,
  party: PartyPopper,
};
const PACK_SEGMENTS: Segment<BetPackId>[] = BET_PACKS.map((p) => ({
  id: p.id,
  label: p.label,
  Icon: PACK_ICONS[p.id],
}));
const WINNER_COUNTS = Array.from({ length: MAX_WINNERS }, (_, i) => i + 1);

interface LobbyViewProps {
  participants: Participant[];
  gameId: GameId;
  onSelectGame: (id: GameId) => void;
  betSettings: BetSettings;
  onUpdateBetSettings: (settings: BetSettings) => void;
  onToggleParticipant: (id: string) => void;
  onSelectAll: () => void;
  onDeselectAll: () => void;
  onStartGame: () => void;
  onSaveMember: (member: Participant) => void;
  /** Several new members at once (the empty lobby's head count) */
  onAddMembers: (members: Participant[]) => void;
  onRemoveMember: (id: string) => void;
  /** Board-game half of the lobby, including the mode */
  board: ReturnType<typeof useBoardSetup>;
  /** Today's record: wins on the member tiles, 오늘 N판 · 기록 지우기 by the heading */
  today: TodayRecord;
  onClearToday: () => void;
}

export const LobbyView: React.FC<LobbyViewProps> = ({
  participants,
  gameId,
  onSelectGame,
  betSettings,
  onUpdateBetSettings,
  onToggleParticipant,
  onSelectAll,
  onDeselectAll,
  onStartGame,
  onSaveMember,
  onAddMembers,
  onRemoveMember,
  board,
  today,
  onClearToday,
}) => {
  const game = getGame(gameId);
  const selectedCount = participants.filter((p) => p.selected).length;
  const allSelected = participants.length > 0 && selectedCount === participants.length;
  const canStart = selectedCount >= 1;
  // 당첨 인원 and paying ranks as they fit the players now (the saved picks stay for when more play)
  const winners = fitWinners(betSettings.winners, selectedCount);
  const group = betGroup(gameId, betSettings, selectedCount);
  const targetRank = group.start;
  // The two chips for several winners follow the pick, not the game (a fixed-loser game always pays the last ones)
  const lastGroup = betSettings.targetRank === 'last';
  // A game with a fixed loser names them instead of a rank (the saved rank pick stays for other games)
  const fixedLoser = game.fixedLoser ? fixedLoserWord(game.fixedLoser, winners) : '';
  const rankLabel = fixedLoser || groupWord(group.start, group.count, selectedCount);
  // This game draws one winner only, and more are asked for
  const unfit = selectedCount > 0 && !gameFitsBet(gameId, betSettings.winners, selectedCount);
  const item = betSettings.item;
  const pack = betPack(betSettings.pack);
  const isCustomItem = !isPackPreset(pack, item);
  const [customOpen, setCustomOpen] = useState(isCustomItem);
  const [customText, setCustomText] = useState(isCustomItem ? item.name : '');
  // 직접 입력 is chosen but empty: the saved item would silently be the old preset, so ask for one
  const customMissing = customOpen && !customText.trim();
  // Wording follows what is being typed in (a task outside the food set), not the preset still saved meanwhile
  const shownItem = customMissing ? customBetItem(pack.id, '') : item;
  const role = payerRole(shownItem);
  const missingLine = `${pack.field}${josa(pack.field, '을', '를')} 입력하세요`;
  const betReady = selectedCount >= 1 && !customMissing && !unfit;
  const setItem = (next: BetSettings['item']) => onUpdateBetSettings(pickBetItem(betSettings, next));
  const applyCustom = (text: string) => {
    if (text.trim()) setItem(customBetItem(pack.id, text));
  };
  // Another set: its last pick (a typed-in one reopens the field) or its first item
  const switchPack = (id: BetPackId) => {
    const next = switchBetPack(betSettings, id);
    const custom = !isPackPreset(betPack(id), next.item);
    setCustomOpen(custom);
    setCustomText(custom ? next.item.name : '');
    onUpdateBetSettings(next);
  };

  const membersId = useId();
  const gameLabelId = useId();
  const betId = useId();
  const packRef = useRef<HTMLDivElement>(null);

  // Member editor: the member being edited, or a draft for a new one
  const [editing, setEditing] = useState<{ member: Participant; isNew: boolean } | null>(null);
  // The closed editor gives the focus back to the button that opened it (멤버 추가 when that member was deleted or
  // the first member replaced the empty state), so arrow keys go on from there instead of from nowhere
  const editorOpener = useRef<HTMLElement | null>(null);
  const openEditor = (next: { member: Participant; isNew: boolean }) => {
    editorOpener.current = document.activeElement as HTMLElement | null;
    setEditing(next);
  };
  const openNewMember = () => openEditor({ isNew: true, member: draftMember(participants) });
  // TV: a game picked with OK is usually the last choice before playing, so the focus goes on to the start button
  // (the bet chips in between stay one arrow up). Clicks and arrow moves elsewhere leave the focus where it is.
  const toStart = () => {
    if (isTv) requestAnimationFrame(() => startRef.current?.focus({ preventScroll: true }));
  };
  const pickGame = (id: GameId) => {
    onSelectGame(id);
    toStart();
  };
  const pickBoardGame: typeof board.selectGame = (id) => {
    board.selectGame(id);
    toStart();
  };
  // A head count fills the lobby, and the focus moves on to the start button (the chips are gone)
  const focusStartNext = useRef(false);
  const addStarters = (count: number) => {
    focusStartNext.current = true;
    onAddMembers(starterMembers(count));
  };
  useEffect(() => {
    if (!focusStartNext.current || !participants.length) return;
    focusStartNext.current = false;
    startRef.current?.focus({ preventScroll: true });
  }, [participants.length]);

  const rankOptions = Array.from({ length: Math.max(1, selectedCount) }, (_, i) => i + 1);
  // 당첨 인원: more than one fewer than the players can't be picked; a 꼴등 bet stays on the last ones, a rank goes
  // to the first ones
  const winnerSegments: Segment<string>[] = WINNER_COUNTS.map((k) => ({
    id: String(k),
    label: `${k}명`,
    title: k > selectedCount - 1 && k > 1 ? `멤버 ${k + 1}명부터` : `당첨 ${k}명`,
    disabled: k > 1 && k > selectedCount - 1,
  }));
  // Rank chips: every rank for one winner; for several only the first ones and the last ones
  const rankChips: { key: string; label: string; on: boolean; pick: BetSettings['targetRank'] }[] =
    winners === 1
      ? rankOptions.map((rank) => ({
          key: String(rank),
          label: rankWord(rank, selectedCount),
          on: targetRank === rank,
          pick: rank === selectedCount ? 'last' : rank,
        }))
      : [
          { key: 'first', label: groupWord(1, winners, selectedCount), on: !lastGroup, pick: 1 },
          {
            key: 'last',
            label: groupWord(selectedCount - winners + 1, winners, selectedCount),
            on: lastGroup,
            pick: 'last',
          },
        ];
  // The rank pick stays as it is (going back to 1명 brings back 3등; the TV's arrows pick each count they pass)
  const setWinners = (k: number) => {
    if (k !== betSettings.winners) onUpdateBetSettings({ ...betSettings, winners: k });
  };

  const isBoard = board.mode === 'board';
  const players = participants.filter((p) => p.selected);
  const emptyTeam = board.teams.find((t) => !t.members.length);
  const solo = isSolo(board.meta, selectedCount);
  // Start bar: what starts, and the one thing still missing
  const bar = isBoard
    ? {
        top: `${board.meta.emoji} ${board.meta.name}`,
        line:
          selectedCount === 0
            ? '참가할 멤버를 고르세요'
            : selectedCount < board.meta.minPlayers
              ? '멤버를 1명 더 고르세요'
              : solo
                ? `1명 · 컴퓨터 상대 · ${board.teams[0].members[0]?.name ?? '컴퓨터'} 먼저`
                : emptyTeam
                  ? `${emptyTeam.name}${josa(emptyTeam.name, '이', '가')} 비어 있습니다`
                  : `${selectedCount}명 · ${board.teams.length}팀 · ${board.teams[0].name} 먼저`,
        label: board.meta.startLabel,
        ready: board.canStart,
      }
    : {
        top: `${game.emoji} ${game.name}`,
        line: !canStart
          ? '참가할 멤버를 고르세요'
          : customMissing
            ? missingLine
            : unfit
              ? '당첨 1명 게임입니다'
              : `${selectedCount}명 · ${rankLabel}${josa(rankLabel, '이', '가')} ${item.name}`,
        label: game.startLabel,
        ready: betReady,
      };

  const membersRef = useRef<HTMLElement>(null);
  const winsById = roundsByMember(today);
  const hasRecord = today.rounds.length > 0;
  // The cleared summary takes its button along: the focus moves on to 전체 해제·전원 선택 beside it
  const selectAllRef = useRef<HTMLButtonElement>(null);
  const clearToday = () => {
    const hadFocus = !!document.activeElement?.closest('[data-today-summary]');
    onClearToday();
    if (hadFocus) selectAllRef.current?.focus();
  };
  useEffect(() => {
    const opener = editorOpener.current;
    if (editing || !opener) return;
    editorOpener.current = null;
    (opener.isConnected ? opener : membersRef.current?.querySelector<HTMLElement>('[data-add-member]'))?.focus();
  }, [editing]);
  const startRef = useRef<HTMLButtonElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  // TV: the remote needs a focused control to start from. Ready to play: the start button (Enter replays the last
  // setup); otherwise the first member, or a head count (4) when there are none.
  useEffect(() => {
    if (!isTv || (document.activeElement && document.activeElement !== document.body)) return;
    const target = bar.ready
      ? startRef.current
      : membersRef.current?.querySelector<HTMLElement>('[role="checkbox"], [data-head-count="4"]');
    target?.focus();
    // On arrival only
  }, []);
  // A control focused by keys can sit under the sticky header or start bar: scroll it clear. Not on a click (the
  // page would move between press and release and lose the click).
  const keepClear = (e: React.FocusEvent) => {
    const t = e.target as HTMLElement;
    if (!t.matches(':focus-visible') || barRef.current?.contains(t) || t.closest('[role="dialog"]')) return;
    const r = t.getBoundingClientRect();
    const top = (document.querySelector('header')?.getBoundingClientRect().bottom ?? 0) + 12;
    const bottom = (barRef.current?.getBoundingClientRect().top ?? innerHeight) - 12;
    if (r.bottom > bottom) scrollBy(0, Math.min(r.bottom - bottom, r.top - top));
    else if (r.top < top) scrollBy(0, r.top - top);
  };

  return (
    <div
      onFocus={keepClear}
      className="max-w-6xl w-full mx-auto px-4 sm:px-6 pt-5 sm:pt-7 pb-36 flex flex-col gap-7 sm:gap-8"
    >
      <div className="-mb-2 sm:-mb-3">
        <ModeSwitch value={board.mode} onChange={board.setMode} />
      </div>

      {/* 1. Members */}
      <section ref={membersRef} aria-labelledby={membersId}>
        <SectionHeader
          step={1}
          id={membersId}
          title="참가 멤버"
          aside={
            participants.length > 0 && (
              <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1.5">
                {hasRecord && (
                  <div data-today-summary className="hidden sm:flex items-center gap-2">
                    <TodaySummary rounds={today.rounds.length} onClear={clearToday} />
                    <span aria-hidden className="w-px h-5 bg-slate-300 mx-1" />
                  </div>
                )}
                <span className="text-xs font-bold text-slate-500 tabular-nums">
                  {selectedCount} / {participants.length}명
                </span>
                <button
                  ref={selectAllRef}
                  type="button"
                  onClick={allSelected ? onDeselectAll : onSelectAll}
                  className="px-3 py-1.5 text-xs font-bold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors cursor-pointer"
                >
                  {allSelected ? '전체 해제' : '전원 선택'}
                </button>
              </div>
            )
          }
        />

        {/* Phones: the summary gets its own line, the heading row has no room for it */}
        {hasRecord && participants.length > 0 && (
          <div data-today-summary className="sm:hidden -mt-1 mb-3 flex justify-end">
            <TodaySummary rounds={today.rounds.length} onClear={clearToday} />
          </div>
        )}
        {participants.length === 0 ? (
          <div className="flex flex-col items-center text-center gap-3 py-10 px-4 rounded-3xl border-2 border-dashed border-slate-300 bg-white/70">
            <Users className="w-8 h-8 text-slate-400" aria-hidden />
            <div>
              <p className="font-extrabold text-slate-800">몇 명이 하나요?</p>
              <p className="mt-1 text-sm text-slate-500">
                고르면 캐릭터 이름(만두·붕어빵…)으로 바로 채워집니다. 이름은 연필 단추로 바꿀 수 있습니다.
              </p>
              {!isTv && (
                <p className="mt-1 text-sm text-slate-500">
                  팀원에게 멤버가 담긴 링크를 받았다면 그 링크로 열면 바로 채워집니다.
                </p>
              )}
            </div>
            <div className="flex flex-wrap justify-center gap-2.5">
              {STARTER_COUNTS.map((n) => (
                <button
                  key={n}
                  type="button"
                  data-head-count={n}
                  onClick={() => addStarters(n)}
                  className="min-w-[72px] py-3 rounded-2xl border-2 border-slate-300 bg-white hover:bg-slate-50 hover:border-slate-400 text-base font-extrabold text-slate-900 tabular-nums cursor-pointer"
                >
                  {n}명
                </button>
              ))}
            </div>
            <button
              type="button"
              data-add-member
              onClick={openNewMember}
              className="flex items-center gap-1 px-3.5 py-2 text-sm font-bold text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden />
              <span>한 명씩 추가</span>
            </button>
          </div>
        ) : (
          <>
            {/* A 🔥 badge sits over the tile's top edge: rows leave it room */}
            <div
              className={`grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-8 gap-2 sm:gap-2.5 ${
                hasStreak(today) ? 'gap-y-4 sm:gap-y-4' : ''
              }`}
            >
              {participants.map((p) => (
                <MemberTile
                  key={p.id}
                  member={p}
                  onToggle={() => onToggleParticipant(p.id)}
                  onEdit={() => openEditor({ member: p, isNew: false })}
                  wins={hasRecord ? (winsById.get(p.id)?.length ?? 0) : undefined}
                  streak={streakOf(today, p.id)}
                />
              ))}
              <button
                type="button"
                data-add-member
                onClick={openNewMember}
                className="flex flex-col items-center justify-center gap-1 min-h-[96px] sm:min-h-[108px] rounded-2xl border-2 border-dashed border-slate-300 text-slate-500 hover:text-slate-800 hover:border-slate-400 hover:bg-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300"
              >
                <Plus className="w-6 h-6" aria-hidden />
                <span className="text-xs font-bold">멤버 추가</span>
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              오늘 함께 하는 사람을 누르세요. 연필 단추로 이름·캐릭터·색·소품을 바꿀 수 있습니다.
            </p>
          </>
        )}
      </section>

      {/* 2. Game */}
      <section aria-labelledby={gameLabelId}>
        <SectionHeader step={2} id={gameLabelId} title="게임" />
        {isBoard ? (
          <BoardGamePicker value={board.gameId} onChange={pickBoardGame} labelledBy={gameLabelId} />
        ) : (
          <GamePicker value={gameId} onChange={pickGame} labelledBy={gameLabelId} winners={winners} />
        )}
      </section>

      {/* 3. Teams (board) or bet */}
      {isBoard ? (
        <TeamSetup
          meta={board.meta}
          players={players}
          teams={board.teams}
          teamCount={board.teamCount}
          onTeamCount={board.setTeamCount}
          options={board.options}
          onOption={board.setOption}
          onMove={board.move}
          onReshuffle={board.reshuffle}
        />
      ) : (
        <section aria-labelledby={betId}>
          <SectionHeader step={3} id={betId} title="내기" />
          <div className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 flex flex-col gap-4">
            <div>
              <p className="text-xs font-bold text-slate-600 mb-2">{pack.field}</p>
              <div ref={packRef} className="mb-2.5">
                <SegmentSwitch
                  segments={PACK_SEGMENTS}
                  value={pack.id}
                  onChange={switchPack}
                  label="내기 묶음"
                  itemClass="sm:w-28"
                />
              </div>
              {/* Up from any chip of the first row goes to the set switch, even from chips far right of it */}
              <div
                className="flex flex-wrap items-center gap-2"
                onKeyDown={(e) => {
                  const first = e.currentTarget.querySelector('[role="radio"]');
                  const t = e.target as HTMLElement;
                  if (e.key !== 'ArrowUp' || !first || t.getAttribute('role') !== 'radio') return;
                  if (t.getBoundingClientRect().top > first.getBoundingClientRect().top + 1) return;
                  e.preventDefault();
                  packRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
                }}
              >
                <div role="radiogroup" aria-label={pack.field} className="contents">
                  {pack.items.map((preset) => {
                    const on = !customOpen && item.name === preset.name && item.emoji === preset.emoji;
                    return (
                      <button
                        key={preset.name}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => {
                          setCustomOpen(false);
                          setItem(preset);
                        }}
                        className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-bold border transition-colors cursor-pointer ${
                          on
                            ? 'bg-slate-900 border-slate-900 text-white'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span aria-hidden>{preset.emoji}</span>
                        <span>{preset.name}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    role="radio"
                    aria-checked={customOpen}
                    onClick={() => {
                      setCustomOpen(true);
                      applyCustom(customText);
                    }}
                    className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-bold border transition-colors cursor-pointer ${
                      customOpen
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span aria-hidden>{CUSTOM_ITEM_EMOJI}</span>
                    <span>직접 입력</span>
                  </button>
                </div>
                {customOpen && (
                  <input
                    type="text"
                    value={customText}
                    onKeyDown={leaveFieldVertically}
                    maxLength={BET_ITEM_MAX}
                    autoFocus={!isCustomItem}
                    aria-label={`${pack.field} 직접 입력`}
                    placeholder={pack.placeholder}
                    aria-invalid={customMissing}
                    onChange={(e) => {
                      setCustomText(e.target.value);
                      applyCustom(e.target.value);
                    }}
                    className={`w-36 text-sm font-semibold px-3 py-2 border rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-amber-300 ${
                      customMissing ? 'border-rose-400' : 'border-slate-300'
                    }`}
                  />
                )}
              </div>
            </div>

            <div>
              <p className="text-xs font-bold text-slate-600 mb-2">{role}</p>
              {selectedCount === 0 ? (
                <p className="text-sm text-slate-500">멤버를 고르면 등수를 정할 수 있습니다.</p>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <SegmentSwitch
                    segments={winnerSegments}
                    value={String(winners)}
                    onChange={(id) => setWinners(Number(id))}
                    label="당첨 인원"
                    itemClass="sm:w-16"
                  />
                  <span aria-hidden className="hidden sm:block w-px h-6 bg-slate-300 mx-1" />
                  {/* A fixed-loser game names who pays instead of rank chips: its loser, or k of them for several */}
                  {fixedLoser ? (
                    <p className="flex items-start gap-2 min-w-0 basis-60 flex-1 text-sm text-slate-600 break-keep">
                      <Info className="w-4 h-4 shrink-0 mt-0.5 text-slate-400" aria-hidden />
                      <span>
                        {game.name}
                        {josa(game.name, '은', '는')} 등수와 상관없이 <b className="text-rose-600">{fixedLoser}</b>
                        {josa(fixedLoser, '이', '가')} {betVerb(shownItem, winners)}.
                      </span>
                    </p>
                  ) : (
                    <div role="radiogroup" aria-label={`${role} 등수`} className="flex flex-wrap items-center gap-2">
                      {rankChips.map(({ key, label, on, pick }) => (
                        <button
                          key={key}
                          type="button"
                          role="radio"
                          aria-checked={on}
                          onClick={() => onUpdateBetSettings({ ...betSettings, targetRank: pick })}
                          className={`min-w-12 px-3 py-2 rounded-xl text-sm font-extrabold border transition-colors cursor-pointer tabular-nums ${
                            on
                              ? 'bg-rose-500 border-rose-500 text-white'
                              : 'bg-white border-slate-300 text-slate-700 hover:bg-rose-50 hover:border-rose-300'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* What is missing (as the start bar says), else the summary */}
            {customMissing || unfit ? (
              <p className="text-sm font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
                {customMissing ? missingLine : '당첨 1명 게임입니다'}.
              </p>
            ) : (
              selectedCount > 0 && (
                <p className="text-sm font-bold text-slate-800 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5 break-keep">
                  {selectedCount}명 중 <span className="text-rose-600">{rankLabel}</span>
                  {josa(rankLabel, '이', '가')} {betObject(item, winners)}
                </p>
              )
            )}
          </div>
        </section>
      )}

      {/* Sticky start bar */}
      <div
        ref={barRef}
        data-start-bar
        className="fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 px-4 py-3 shadow-lg"
      >
        <div className="max-w-xl mx-auto flex items-center justify-between gap-3 sm:gap-4">
          <div className="flex flex-col min-w-0">
            <span className="text-xs text-slate-500 truncate">{bar.top}</span>
            <span className="text-sm font-extrabold text-slate-800 truncate">{bar.line}</span>
          </div>

          {/* 700 shades: the white label keeps 5:1 or more over the whole gradient */}
          {/* aria-disabled, not disabled: it stays reachable by arrow keys and keeps its focus when the setup changes */}
          <button
            ref={startRef}
            data-lobby-start
            type="button"
            onClick={() => bar.ready && onStartGame()}
            aria-disabled={!bar.ready || undefined}
            title={bar.label}
            className={`shrink-0 px-5 sm:px-6 py-3 rounded-xl font-black text-sm sm:text-base flex items-center gap-2 transition-all shadow-md cursor-pointer ${
              bar.ready
                ? 'bg-gradient-to-r from-amber-700 via-orange-700 to-rose-700 hover:from-amber-800 hover:via-orange-800 hover:to-rose-800 text-white active:scale-95'
                : 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none'
            }`}
          >
            <Play className="w-4 h-4 fill-current" aria-hidden />
            <span>{bar.label}</span>
          </button>
        </div>
      </div>

      {editing && (
        <MemberEditor
          member={editing.member}
          isNew={editing.isNew}
          otherNames={participants.filter((p) => p.id !== editing.member.id).map((p) => p.name)}
          onSave={(m) => {
            onSaveMember(m);
            setEditing(null);
          }}
          onDelete={(id) => {
            onRemoveMember(id);
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
};
