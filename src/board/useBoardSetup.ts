import { useEffect, useMemo, useState } from 'react';
import type { Participant } from '../types';
import { readJson, readString, STORAGE_KEYS, writeJson, writeString } from '../data/storage';
import { BoardGameId, DEFAULT_BOARD_GAME, getBoardGame, isBoardGameId, optionValues } from './registry';
import { autoAssign, fitTeamCount, makeTeam, moveMember, reseat, Seating } from './teams';
import type { BoardOptionValues } from './types';

export type LobbyMode = 'bet' | 'board';

/** The saved seating with today's member data; `reseat` then decides whether it still fits */
function savedSeating(players: readonly Participant[]): Seating {
  const saved = readJson(STORAGE_KEYS.boardSeating) as { teams?: unknown; manual?: unknown } | null;
  const ids = saved && Array.isArray(saved.teams) ? saved.teams : [];
  const byId = new Map(players.map((p) => [p.id, p]));
  const teams = ids.map((t, i) =>
    makeTeam(
      i,
      (Array.isArray(t) ? t : []).flatMap((id) => {
        const p = byId.get(String(id));
        return p ? [p] : [];
      }),
    ),
  );
  return { teams, manual: saved?.manual === true };
}

/** Board-game half of the lobby: mode, chosen game, its options and the teams, remembered between visits. */
export function useBoardSetup(players: Participant[]) {
  const [mode, setModeState] = useState<LobbyMode>(() => (readString(STORAGE_KEYS.mode) === 'board' ? 'board' : 'bet'));
  const setMode = (m: LobbyMode) => {
    setModeState(m);
    writeString(STORAGE_KEYS.mode, m);
  };

  const [gameId, setGameId] = useState<BoardGameId>(() => {
    const saved = readString(STORAGE_KEYS.boardGame);
    return isBoardGameId(saved) ? saved : DEFAULT_BOARD_GAME;
  });
  const selectGame = (id: BoardGameId) => {
    setGameId(id);
    writeString(STORAGE_KEYS.boardGame, id);
  };
  const meta = getBoardGame(gameId);

  const [allOptions, setAllOptions] = useState<Record<string, unknown>>(() => {
    const saved = readJson(STORAGE_KEYS.boardOptions);
    return saved && typeof saved === 'object' ? (saved as Record<string, unknown>) : {};
  });
  const options: BoardOptionValues = useMemo(() => optionValues(meta, allOptions[gameId]), [meta, allOptions, gameId]);
  const setOption = (id: string, value: number) => {
    const next = { ...allOptions, [gameId]: { ...options, [id]: value } };
    setAllOptions(next);
    writeJson(STORAGE_KEYS.boardOptions, next);
  };

  const [wantedTeamCount, setWantedTeamCount] = useState<number>(() => {
    const n = Number(readString(STORAGE_KEYS.boardTeamCount));
    return Number.isInteger(n) && n >= 2 ? n : 2;
  });
  const setTeamCount = (n: number) => {
    setWantedTeamCount(n);
    writeString(STORAGE_KEYS.boardTeamCount, String(n));
  };
  // The wanted count is kept, so it comes back when enough members are selected again
  const teamCount = fitTeamCount(wantedTeamCount, meta.teamCounts, players.length);

  // Seating survives selection changes once members were moved by hand (see `reseat`)
  // and a reload: the teams people arranged must not be dealt again
  const [seating, setSeating] = useState<Seating>(() => reseat(savedSeating(players), players, teamCount));
  const teams = seating.teams;
  useEffect(() => {
    setSeating((prev) => reseat(prev, players, teamCount));
  }, [players, teamCount]);
  useEffect(() => {
    writeJson(STORAGE_KEYS.boardSeating, {
      teams: seating.teams.map((t) => t.members.map((m) => m.id)),
      manual: seating.manual,
    });
  }, [seating]);
  const reshuffle = () => setSeating({ teams: autoAssign(players, teamCount), manual: false });
  /** Drag or menu move: to team `to`, before member `beforeId` or to the end */
  const move = (memberId: string, to: number, beforeId?: string) =>
    setSeating((prev) => {
      const teams = moveMember(prev.teams, memberId, to, beforeId);
      // Dropping a name back where it was is not a hand-made seating
      return teams === prev.teams ? prev : { teams, manual: true };
    });

  const canStart = players.length >= meta.minPlayers && (players.length < 2 || teams.every((t) => t.members.length));

  return {
    mode,
    setMode,
    gameId,
    selectGame,
    meta,
    options,
    setOption,
    teamCount,
    setTeamCount,
    teams,
    move,
    reshuffle,
    canStart,
  };
}
