import { useCallback, useEffect, useMemo, useState } from 'react';
import { BetSettings, GameId, GameResult } from './types';
import { loadBet, saveBet } from './data/betItems';
import { readString, STORAGE_KEYS, writeString } from './data/storage';
import { useIncomingMembers, useMembers } from './hooks/useMembers';
import { useLobbyHistory } from './hooks/useLobbyHistory';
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
  const goLobby = useLobbyHistory(phase === 'LOBBY', showLobby);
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

  const play = () => {
    setPlayKey((k) => k + 1);
    setPhase('PLAYING');
  };
  const startGame = () => {
    if (players.length < 1) return;
    setPlayedGameId(gameId);
    play();
  };
  // Stable reference so a game's animation loop isn't restarted on re-render
  const finishGame = useCallback((r: GameResult[]) => {
    setResults(r);
    setPhase('RESULT');
  }, []);

  const GameView = GAME_VIEWS[playedGameId];

  return (
    <div className="min-h-screen flex flex-col bg-amber-50/40 text-slate-800 font-sans selection:bg-amber-200">
      <Header
        onOpenRules={() => setIsRulesOpen(true)}
        onOpenShare={() => setIsShareOpen(true)}
        isMuted={isMuted}
        onToggleSound={() => setIsMuted(sound.toggleMute())}
        onHome={phase === 'LOBBY' ? undefined : goLobby}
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
          />
        )}

        {phase === 'PLAYING' && (
          <GameView
            key={playKey}
            participants={players}
            targetRank={gameTargetRank(playedGameId, betSettings.targetRank, players.length)}
            onFinish={finishGame}
            onCancel={goLobby}
          />
        )}

        {phase === 'RESULT' && (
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

      <RulesModal isOpen={isRulesOpen} onClose={() => setIsRulesOpen(false)} />
      <ShareModal isOpen={isShareOpen} onClose={() => setIsShareOpen(false)} members={members} />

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
