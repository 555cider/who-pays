import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BetSettings, GameId, GameResult } from './types';
import { loadBet, saveBet } from './data/betItems';
import { readJson, readString, STORAGE_KEYS, writeString } from './data/storage';
import { useIncomingMembers, useMembers } from './hooks/useMembers';
import { useBackLayer } from './hooks/useBackLayer';
import { useMuted } from './hooks/useMuted';
import { useWakeLock } from './hooks/useScreen';
import { LeaveGameDialog } from './components/LeaveGameDialog';
import { ImportMembersModal } from './components/lobby/ImportMembersModal';
import { Header } from './components/Header';
import { LobbyView } from './components/lobby/LobbyView';
import { ResultView } from './components/result/ResultView';
import { ReceivedResultPage, useReceivedResult } from './components/result/ReceivedResult';
import { RulesModal } from './components/RulesModal';
import { GameRulesContext } from './components/RulesButton';
import { ShareModal } from './components/ShareModal';
import { GAME_VIEWS } from './games';
import { DEFAULT_GAME, getGame, isGameId } from './games/registry';
import { fixedLoserWord, groupWord } from './data/betItems';
import { josa } from './utils/josa';
import { setGamePaused } from './utils/pause';
import { betGroup, betLosers, gameFitsBet, otherGameIds } from './utils/bet';
import { asksBeforeLeaving, type LeaveWay } from './utils/leave';
import { rand } from './utils/random';
import { clearToday, loadToday, msToNextDay, roundItem, saveRound } from './data/todayRecord';
import { BOARD_VIEWS } from './board';
import { BoardResultView, BoardSeries } from './board/BoardResultView';
import { BoardGameId, getBoardGame, isBoardGameId, optionValues } from './board/registry';
import { autoAssign, fitTeamCount } from './board/teams';
import type { BoardResult, Team } from './board/types';
import { useBoardSetup } from './board/useBoardSetup';

type Phase = 'LOBBY' | 'PLAYING' | 'RESULT';

export default function App() {
  const { members, toggle, sitOutMember, selectAll, save, addMany, remove, merge } = useMembers();
  const { incoming, pick, dismiss } = useIncomingMembers();
  // A result opened from a TV's QR code (`#result=…`) takes the lobby's place until 홈
  const received = useReceivedResult();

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
  const openRules = useCallback(() => setIsRulesOpen(true), []);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isMuted, toggleSound] = useMuted();

  // Bet settings (rank + treat), remembered between visits
  const [betSettings, setBetSettings] = useState<BetSettings>(loadBet);
  const updateBet = (bet: BetSettings) => {
    setBetSettings(bet);
    saveBet(bet);
  };

  // Players of the next game (memoized: a new array would make a running game restart its simulation)
  const players = useMemo(() => members.filter((p) => p.selected), [members]);

  // Today's record of who got stuck with what (bet games only); read again on every return to the lobby, when the
  // app comes back into view and at the day's turn (a lobby left on screen past 6 a.m. must not show yesterday)
  const [today, setToday] = useState(() => loadToday());
  useEffect(() => {
    if (phase === 'LOBBY') setToday(loadToday());
  }, [phase]);
  useEffect(() => {
    const reload = () => {
      if (document.visibilityState === 'visible') setToday(loadToday());
    };
    document.addEventListener('visibilitychange', reload);
    const timer = setTimeout(() => setToday(loadToday()), msToNextDay() + 1000);
    return () => {
      document.removeEventListener('visibilitychange', reload);
      clearTimeout(timer);
    };
  }, [today]);

  const board = useBoardSetup(players);
  // What is on screen while playing: a bet game, or a board game with the teams and options it started with
  const [played, setPlayed] = useState<
    { kind: 'bet' } | { kind: 'board'; id: BoardGameId; teams: Team[]; first: number; options: Record<string, number> }
  >({ kind: 'bet' });
  const [boardResult, setBoardResult] = useState<BoardResult | null>(null);

  // A board game on screen (also a finished board before 결과 보기)
  const inBoardGame = phase === 'PLAYING' && played.kind === 'board';
  const goLobby = showLobby;
  // A stray press must not end a running game: back, 홈 and the logo ask first, 경기 중단 only in a quiz. Returns
  // whether it asked.
  const [askLeave, setAskLeave] = useState(false);
  const leave = (way: LeaveWay): boolean => {
    const asks =
      phase === 'PLAYING' && asksBeforeLeaving(way, inBoardGame ? played : { kind: 'bet', id: playedGameId });
    if (asks) setAskLeave(true);
    else goLobby();
    return asks;
  };
  // Game and result share one history entry: back from a game asks, back from a result goes to the lobby. Every way
  // back to the lobby (buttons too) closes the layer and takes the entry along.
  useBackLayer(phase !== 'LOBBY', () => (leave('back') ? 'stay' : undefined));
  const stay = useCallback(() => setAskLeave(false), []);
  // The dialog belongs to the game it was asked in (a bet game may finish under it)
  useEffect(() => {
    if (phase !== 'PLAYING') setAskLeave(false);
  }, [phase]);
  // Back in the lobby from a game or a result: focus goes to the start button (the remote's next press is 시작)
  const lastPhase = useRef(phase);
  useEffect(() => {
    const from = lastPhase.current;
    lastPhase.current = phase;
    if (phase !== 'LOBBY' || from === 'LOBBY') return;
    const start = document.querySelector<HTMLButtonElement>('[data-lobby-start]');
    if (start && !start.disabled) start.focus({ preventScroll: true });
    else document.querySelector<HTMLElement>('main button:not([disabled])')?.focus({ preventScroll: true });
  }, [phase]);
  // The screen stays on while a game runs: nobody touches a luck game, and a screen gone dark stops it
  useWakeLock(phase === 'PLAYING');
  // A dialog over a game (게임 방법, 경기를 그만둘까요?) pauses it: loops, delayed steps, countdown, sound and music
  const gamePaused = phase === 'PLAYING' && (isRulesOpen || askLeave);
  useEffect(() => {
    setGamePaused(gamePaused);
  }, [gamePaused]);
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
    if (players.length < 1 || !gameFitsBet(gameId, betSettings.winners, players.length)) return;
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
  // Stable reference so a game's animation loop isn't restarted on re-render (the game and bet change only between
  // games, and a new game remounts the screen anyway)
  const finishGame = useCallback(
    (r: GameResult[]) => {
      setResults(r);
      const losers = betLosers(playedGameId, betSettings, r).map(({ participant: { id, name } }) => ({
        memberId: id,
        name,
      }));
      if (losers.length) {
        setToday(saveRound({ at: Date.now(), game: playedGameId, losers, item: roundItem(betSettings.item) }));
      }
      setPhase('RESULT');
    },
    [playedGameId, betSettings],
  );
  // 다른 게임: a random luck game other than the one just played with the same paying ranks, same players and bet;
  // it also becomes the lobby's choice
  const otherGames = otherGameIds(playedGameId, betSettings, players.length);
  const group = betGroup(playedGameId, betSettings, players.length);
  const playOtherGame = () => {
    if (!otherGames.length) return;
    const next = otherGames[Math.floor(rand() * otherGames.length)];
    selectGame(next);
    setPlayedGameId(next);
    play();
  };

  // 「<이름> 빼고 재경기」: those members (every winner of the round) are unpicked in the lobby (as a press on their
  // tiles) and the same game and bet start again
  const replayWithout = (ids: readonly string[]) => {
    sitOutMember(ids);
    play();
  };

  const GameView = GAME_VIEWS[playedGameId];
  // 게임 방법 in a game: that game only, and what this round plays for
  const rulesNow = (() => {
    if (phase !== 'PLAYING') return undefined;
    if (played.kind === 'board') {
      const meta = getBoardGame(played.id);
      const n = played.teams.reduce((sum, t) => sum + t.members.length, 0);
      const solo = played.teams.some((t) => !t.members.length);
      return { ...meta, line: solo ? `${n}명 · 컴퓨터 상대` : `${n}명 · ${played.teams.length}팀` };
    }
    const meta = getGame(playedGameId);
    const n = players.length;
    const g = betGroup(playedGameId, betSettings, n);
    const rank = meta.fixedLoser ? fixedLoserWord(meta.fixedLoser, g.count) : groupWord(g.start, g.count, n);
    const { emoji, name } = betSettings.item;
    return { ...meta, line: `${n}명 · ${rank}${josa(rank, '이', '가')} ${emoji} ${name}` };
  })();
  const BoardView = played.kind === 'board' ? BOARD_VIEWS[played.id] : null;

  return (
    // data-phase: the TV layout (index.css) hides the app header in a game and lays the screen out per phase
    <div
      data-phase={phase === 'PLAYING' ? (played.kind === 'board' ? 'board' : 'game') : phase.toLowerCase()}
      className="min-h-screen flex flex-col bg-amber-50/40 text-slate-800 font-sans selection:bg-amber-200"
    >
      <Header
        onOpenRules={openRules}
        onOpenShare={() => setIsShareOpen(true)}
        isMuted={isMuted}
        onToggleSound={toggleSound}
        // A board game is left only through its own 경기 중단 (asks twice): one stray tap must not lose a long game
        onHome={
          phase === 'LOBBY'
            ? received.read
              ? received.close
              : undefined
            : inBoardGame
              ? undefined
              : () => leave('home')
        }
        mode={phase === 'LOBBY' ? board.mode : played.kind}
        // Nobody shares the roster in the middle of a board game; the header keeps to rules, sound and full screen
        showShare={!inBoardGame}
      />

      <main className="flex-1 flex flex-col">
        {phase === 'LOBBY' && received.read && (
          <ReceivedResultPage read={received.read} members={members} onHome={received.close} />
        )}

        {phase === 'LOBBY' && !received.read && (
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
            onAddMembers={addMany}
            onRemoveMember={remove}
            board={board}
            today={today}
            onClearToday={() => setToday(clearToday())}
          />
        )}

        {/* 게임 방법 in a game's own bar (TV) */}
        <GameRulesContext value={openRules}>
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
              targetRank={group.start}
              targetCount={group.count}
              onFinish={finishGame}
              onCancel={() => leave('cancel')}
            />
          )}
        </GameRulesContext>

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
            onReplayWithout={replayWithout}
            onChangeParticipants={goLobby}
            onOtherGame={playOtherGame}
            canOtherGame={otherGames.length > 0}
            today={today}
            members={members}
          />
        )}
      </main>

      <RulesModal
        isOpen={isRulesOpen}
        onClose={() => setIsRulesOpen(false)}
        mode={phase === 'LOBBY' ? board.mode : played.kind}
        current={rulesNow}
      />
      <ShareModal isOpen={isShareOpen} onClose={() => setIsShareOpen(false)} members={members} />

      {askLeave && phase === 'PLAYING' && (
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
          pick={pick}
          onAccept={() => {
            merge(incoming, pick);
            dismiss();
          }}
          onClose={dismiss}
        />
      )}
    </div>
  );
}
