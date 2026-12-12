import { useCallback, useEffect, useMemo, useState } from 'react';
import { BetSettings, GameId, GameResult } from './types';
import { loadBet, saveBet } from './data/betItems';
import { readJson, readString, STORAGE_KEYS, writeString } from './data/storage';
import { useIncomingMembers, useMembers } from './hooks/useMembers';
import { useLobbyHistory } from './hooks/useLobbyHistory';
import { useWakeLock } from './hooks/useScreen';
import { LeaveGameDialog } from './components/LeaveGameDialog';
import { ImportMembersModal } from './components/lobby/ImportMembersModal';
import { Header } from './components/Header';
import { LobbyView } from './components/lobby/LobbyView';
import { ResultView } from './components/result/ResultView';
import { RulesModal } from './components/RulesModal';
import { ShareModal } from './components/ShareModal';
import { GAME_VIEWS } from './games';
import { DEFAULT_GAME, isGameId } from './games/registry';
import { sound } from './utils/sound';
import { gameTargetRank } from './utils/bet';
import { BOARD_VIEWS } from './board';
import { BoardResultView, BoardSeries } from './board/BoardResultView';
import { BoardGameId, getBoardGame, isBoardGameId, optionValues } from './board/registry';
import { autoAssign, fitTeamCount } from './board/teams';
import type { BoardResult, Team } from './board/types';
import { useBoardSetup } from './board/useBoardSetup';

type Phase = 'LOBBY' | 'PLAYING' | 'RESULT';

export default function App() {
  const { members, toggle, selectAll, save, remove, merge } = useMembers();
  const { incoming, dismiss } = useIncomingMembers();

  const [gameId, setGameId] = useState<GameId>(() => {
    const saved = readString(STORAGE_KEYS.game);
    return isGameId(saved) ? saved : DEFAULT_GAME;
  });
  const selectGame = (id: GameId) => {
    setGameId(id);
    writeString(STORAGE_KEYS.game, id);
  };
  // Game whose results are on screen (the lobby choice can't change mid-game, but keep them paired)
  const [playedGameId, setPlayedGameId] = useState<GameId>(gameId);
  // Bumped on every start/replay so the game view remounts with a fresh simulation
  const [playKey, setPlayKey] = useState(0);
  const [results, setResults] = useState<GameResult[]>([]);

  const [phase, setPhase] = useState<Phase>('LOBBY');
  const showLobby = useCallback(() => setPhase('LOBBY'), []);
  // A new screen starts at the top (the lobby's scroll position would hide a game's HUD on phones)
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [phase, playKey]);

  const [isRulesOpen, setIsRulesOpen] = useState(false);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isMuted, setIsMuted] = useState(() => sound.getIsMuted());

  // Bet settings (rank + treat), remembered between visits
  const [betSettings, setBetSettings] = useState<BetSettings>(loadBet);
  const updateBet = (bet: BetSettings) => {
    setBetSettings(bet);
    saveBet(bet);
  };

  // Players of the next game (memoized: a new array would make a running game restart its simulation)
  const players = useMemo(() => members.filter((p) => p.selected), [members]);

  const board = useBoardSetup(players);
  // What is on screen while playing: a bet game, or a board game with the teams and options it started with
  const [played, setPlayed] = useState<
    { kind: 'bet' } | { kind: 'board'; id: BoardGameId; teams: Team[]; first: number; options: Record<string, number> }
  >({ kind: 'bet' });
  const [boardResult, setBoardResult] = useState<BoardResult | null>(null);

  // A board game on screen (also a finished board before 결과 보기): back asks first, the screen stays on
  const inBoardGame = phase === 'PLAYING' && played.kind === 'board';
  const [askLeave, setAskLeave] = useState(false);
  const askToLeave = useCallback(() => setAskLeave(true), []);
  const goLobby = useLobbyHistory(phase === 'LOBBY', showLobby, inBoardGame ? askToLeave : undefined);
  const stay = useCallback(() => setAskLeave(false), []);
  // The dialog belongs to the game it was asked in
  useEffect(() => {
    if (!inBoardGame) setAskLeave(false);
  }, [inBoardGame]);
  useWakeLock(inBoardGame);
  // Today's record of the same game with the same teams (rematches); a new game or new teams start over
  const [series, setSeries] = useState<{ key: string } & BoardSeries>({ key: '', games: 0, wins: {} });
  const seriesKey =
    played.kind === 'board'
      ? `${played.id}|${JSON.stringify(played.options)}|${played.teams.map((t) => t.members.map((m) => m.id).join(',')).join('|')}`
      : '';

  const play = () => {
    setPlayKey((k) => k + 1);
    setPhase('PLAYING');
  };
  const startGame = () => {
    if (board.mode === 'board') {
      if (!board.canStart) return;
      setPlayed({ kind: 'board', id: board.gameId, teams: board.teams, first: 0, options: board.options });
      play();
      return;
    }
    if (players.length < 1) return;
    setPlayedGameId(gameId);
    setPlayed({ kind: 'bet' });
    play();
  };
  // A rematch hands the first move to the next team, as players expect after each game
  const replayBoard = () => {
    setPlayed((p) => (p.kind === 'board' ? { ...p, first: (p.first + 1) % p.teams.length } : p));
    play();
  };
  const finishBoard = useCallback(
    (r: BoardResult) => {
      setBoardResult(r);
      const winners = r.standings.filter((s) => s.rank === 1);
      setSeries((prev) => {
        const base = prev.key === seriesKey ? prev : { key: seriesKey, games: 0, wins: {} };
        const wins = { ...base.wins };
        if (winners.length === 1) wins[winners[0].team.index] = (wins[winners[0].team.index] ?? 0) + 1;
        return { key: seriesKey, games: base.games + 1, wins };
      });
      setPhase('RESULT');
    },
    [seriesKey],
  );

  // Dev shortcut `/?board=<id>&teams=<n>`: straight into a board game with every saved member, dealt into n teams
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const id = q.get('board');
    if (!isBoardGameId(id) || !members.length) return;
    const meta = getBoardGame(id);
    const n = fitTeamCount(Number(q.get('teams')) || 2, meta.teamCounts, members.length);
    const options = optionValues(meta, (readJson(STORAGE_KEYS.boardOptions) as Record<string, unknown> | null)?.[id]);
    setPlayed({ kind: 'board', id, teams: autoAssign(members, n), first: 0, options });
    play();
    // Only once, on the first load
  }, []);
  // Stable reference so a game's animation loop isn't restarted on re-render
  const finishGame = useCallback((r: GameResult[]) => {
    setResults(r);
    setPhase('RESULT');
  }, []);

  const GameView = GAME_VIEWS[playedGameId];
  const BoardView = played.kind === 'board' ? BOARD_VIEWS[played.id] : null;

  return (
    <div className="min-h-screen flex flex-col bg-amber-50/40 text-slate-800 font-sans selection:bg-amber-200">
      <Header
        onOpenRules={() => setIsRulesOpen(true)}
        onOpenShare={() => setIsShareOpen(true)}
        isMuted={isMuted}
        onToggleSound={() => setIsMuted(sound.toggleMute())}
        // A board game is left only through its own 경기 중단 (asks twice): one stray tap must not lose a long game
        onHome={phase === 'LOBBY' || inBoardGame ? undefined : goLobby}
        mode={phase === 'LOBBY' ? board.mode : played.kind}
        // Nobody shares the roster in the middle of a board game; the header keeps to rules, sound and full screen
        showShare={!inBoardGame}
      />

      <main className="flex-1 flex flex-col">
        {phase === 'LOBBY' && (
          <LobbyView
            participants={members}
            gameId={gameId}
            onSelectGame={selectGame}
            betSettings={betSettings}
            onUpdateBetSettings={updateBet}
            onToggleParticipant={toggle}
            onSelectAll={() => selectAll(true)}
            onDeselectAll={() => selectAll(false)}
            onStartGame={startGame}
            onSaveMember={save}
            onRemoveMember={remove}
            board={board}
          />
        )}

        {phase === 'PLAYING' && played.kind === 'board' && BoardView && (
          <BoardView
            key={playKey}
            teams={played.teams}
            first={played.first}
            options={played.options}
            paused={askLeave || isRulesOpen}
            onFinish={finishBoard}
            onCancel={goLobby}
          />
        )}

        {phase === 'PLAYING' && played.kind === 'bet' && (
          <GameView
            key={playKey}
            participants={players}
            targetRank={gameTargetRank(playedGameId, betSettings.targetRank, players.length)}
            onFinish={finishGame}
            onCancel={goLobby}
          />
        )}

        {phase === 'RESULT' && played.kind === 'board' && boardResult && (
          <BoardResultView
            key={playKey}
            gameId={played.id}
            result={boardResult}
            series={series.key === seriesKey ? series : undefined}
            onPlayAgain={replayBoard}
            onChangeTeams={goLobby}
          />
        )}

        {phase === 'RESULT' && played.kind === 'bet' && (
          <ResultView
            key={playKey}
            gameId={playedGameId}
            results={results}
            betSettings={betSettings}
            onPlayAgain={play}
            onChangeParticipants={goLobby}
          />
        )}
      </main>

      <RulesModal
        isOpen={isRulesOpen}
        onClose={() => setIsRulesOpen(false)}
        mode={phase === 'LOBBY' ? board.mode : played.kind}
      />
      <ShareModal isOpen={isShareOpen} onClose={() => setIsShareOpen(false)} members={members} />

      {askLeave && inBoardGame && (
        <LeaveGameDialog
          onStay={stay}
          onLeave={() => {
            setAskLeave(false);
            goLobby();
          }}
        />
      )}

      {incoming && (
        <ImportMembersModal
          members={incoming}
          current={members}
          onAccept={() => {
            merge(incoming);
            dismiss();
          }}
          onClose={dismiss}
        />
      )}
    </div>
  );
}
