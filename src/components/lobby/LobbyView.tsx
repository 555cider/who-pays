import React, { useId, useState } from 'react';
import { Info, Play, Plus, UserPlus } from 'lucide-react';
import { Participant, BetSettings, GameId } from '../../types';
import { MemberEditor } from './MemberEditor';
import { BoardGamePicker, GamePicker } from './GamePicker';
import { ModeSwitch } from './ModeSwitch';
import { isSolo, TeamSetup } from './TeamSetup';
import { MemberTile } from './MemberTile';
import { SectionHeader } from './SectionHeader';
import { gameTargetRank } from '../../utils/bet';
import { josa } from '../../utils/josa';
import { getGame } from '../../games/registry';
import { draftMember } from '../../data/roster';
import { BET_ITEM_MAX, BET_PRESETS, CUSTOM_ITEM_EMOJI, rankWord } from '../../data/betItems';
import type { useBoardSetup } from '../../board/useBoardSetup';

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
  onRemoveMember: (id: string) => void;
  /** Board-game half of the lobby, including the mode */
  board: ReturnType<typeof useBoardSetup>;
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
  onRemoveMember,
  board,
}) => {
  const game = getGame(gameId);
  const selectedCount = participants.filter((p) => p.selected).length;
  const allSelected = participants.length > 0 && selectedCount === participants.length;
  const canStart = selectedCount >= 1;
  const targetRank = gameTargetRank(gameId, betSettings.targetRank, selectedCount);
  // A game with a fixed loser names them instead of a rank (the saved rank pick stays for other games)
  const rankLabel = game.fixedLoser ?? rankWord(targetRank, selectedCount);
  const item = betSettings.item;
  const isCustomItem = !BET_PRESETS.some((p) => p.name === item.name && p.emoji === item.emoji);
  const [customOpen, setCustomOpen] = useState(isCustomItem);
  const [customText, setCustomText] = useState(isCustomItem ? item.name : '');
  // 직접 입력 is chosen but empty: the saved item would silently be the old preset, so ask for one
  const customMissing = customOpen && !customText.trim();
  const betReady = selectedCount >= 1 && !customMissing;
  const applyCustom = (text: string) => {
    const name = text.trim();
    if (name) setItem(BET_PRESETS.find((p) => p.name === name) ?? { emoji: CUSTOM_ITEM_EMOJI, name });
  };

  const membersId = useId();
  const gameLabelId = useId();
  const betId = useId();

  // Member editor: the member being edited, or a draft for a new one
  const [editing, setEditing] = useState<{ member: Participant; isNew: boolean } | null>(null);

  const openNewMember = () => setEditing({ isNew: true, member: draftMember(participants) });

  const rankOptions = Array.from({ length: Math.max(1, selectedCount) }, (_, i) => i + 1);

  const setItem = (next: BetSettings['item']) => onUpdateBetSettings({ ...betSettings, item: next });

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
            ? '쏠 것을 입력하세요'
            : `${selectedCount}명 · ${rankLabel}${josa(rankLabel, '이', '가')} ${item.name}`,
        label: game.startLabel,
        ready: betReady,
      };

  return (
    <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 pt-5 sm:pt-7 pb-36 flex flex-col gap-7 sm:gap-8">
      <div className="-mb-2 sm:-mb-3">
        <ModeSwitch value={board.mode} onChange={board.setMode} />
      </div>

      {/* 1. Members */}
      <section aria-labelledby={membersId}>
        <SectionHeader
          step={1}
          id={membersId}
          title="참가 멤버"
          aside={
            participants.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-500 tabular-nums">
                  {selectedCount} / {participants.length}명
                </span>
                <button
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

        {participants.length === 0 ? (
          <div className="flex flex-col items-center text-center gap-3 py-10 px-4 rounded-3xl border-2 border-dashed border-slate-300 bg-white/70">
            <UserPlus className="w-8 h-8 text-slate-400" aria-hidden />
            <div>
              <p className="font-extrabold text-slate-800">아직 멤버가 없습니다</p>
              <p className="mt-1 text-sm text-slate-500">
                함께 할 사람을 추가하세요. 이름과 캐릭터, 색을 정할 수 있습니다.
              </p>
              <p className="mt-1 text-sm text-slate-500">
                팀원에게 멤버가 담긴 링크를 받았다면 그 링크로 열면 바로 채워집니다.
              </p>
            </div>
            <button
              type="button"
              onClick={openNewMember}
              className="flex items-center gap-1.5 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-sm font-extrabold cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden />
              <span>멤버 추가</span>
            </button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-8 gap-2 sm:gap-2.5">
              {participants.map((p) => (
                <MemberTile
                  key={p.id}
                  member={p}
                  onToggle={() => onToggleParticipant(p.id)}
                  onEdit={() => setEditing({ member: p, isNew: false })}
                />
              ))}
              <button
                type="button"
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
          <BoardGamePicker value={board.gameId} onChange={board.selectGame} labelledBy={gameLabelId} />
        ) : (
          <GamePicker value={gameId} onChange={onSelectGame} labelledBy={gameLabelId} />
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
              <p className="text-xs font-bold text-slate-600 mb-2">쏠 것</p>
              <div className="flex flex-wrap items-center gap-2">
                <div role="radiogroup" aria-label="쏠 것" className="contents">
                  {BET_PRESETS.map((preset) => {
                    const on = !customOpen && item.name === preset.name;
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
                    maxLength={BET_ITEM_MAX}
                    autoFocus={!isCustomItem}
                    aria-label="쏠 것 직접 입력"
                    placeholder="예: 떡볶이"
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
              <p className="text-xs font-bold text-slate-600 mb-2">쏘는 사람</p>
              {game.fixedLoser ? (
                <p className="flex items-start gap-2 text-sm text-slate-600 break-keep">
                  <Info className="w-4 h-4 shrink-0 mt-0.5 text-slate-400" aria-hidden />
                  <span>
                    {game.name}
                    {josa(game.name, '은', '는')} 등수와 상관없이 <b className="text-rose-600">{game.fixedLoser}</b>
                    {josa(game.fixedLoser, '이', '가')} 쏩니다.
                  </span>
                </p>
              ) : selectedCount === 0 ? (
                <p className="text-sm text-slate-500">멤버를 고르면 등수를 정할 수 있습니다.</p>
              ) : (
                <div role="radiogroup" aria-label="쏘는 사람 등수" className="flex flex-wrap items-center gap-2">
                  {rankOptions.map((rank) => {
                    const on = targetRank === rank;
                    return (
                      <button
                        key={rank}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() =>
                          onUpdateBetSettings({ ...betSettings, targetRank: rank === selectedCount ? 'last' : rank })
                        }
                        className={`min-w-12 px-3 py-2 rounded-xl text-sm font-extrabold border transition-colors cursor-pointer tabular-nums ${
                          on
                            ? 'bg-rose-500 border-rose-500 text-white'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-rose-50 hover:border-rose-300'
                        }`}
                      >
                        {rankWord(rank, selectedCount)}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {customMissing ? (
              <p className="text-sm font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
                쏠 것을 입력하세요.
              </p>
            ) : (
              selectedCount > 0 && (
                <p className="text-sm font-bold text-slate-800 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5 break-keep">
                  {selectedCount}명 중 <span className="text-rose-600">{rankLabel}</span>
                  {josa(rankLabel, '이', '가')} {item.emoji} {item.name}
                  {josa(item.name, '을', '를')} 쏩니다
                </p>
              )
            )}
          </div>
        </section>
      )}

      {/* Sticky start bar */}
      <div className="fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 px-4 py-3 shadow-lg">
        <div className="max-w-xl mx-auto flex items-center justify-between gap-3 sm:gap-4">
          <div className="flex flex-col min-w-0">
            <span className="text-xs text-slate-500 truncate">{bar.top}</span>
            <span className="text-sm font-extrabold text-slate-800 truncate">{bar.line}</span>
          </div>

          {/* 700 shades: the white label keeps 5:1 or more over the whole gradient */}
          <button
            onClick={onStartGame}
            disabled={!bar.ready}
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
