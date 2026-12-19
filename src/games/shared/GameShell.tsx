import React, { useEffect, useRef, useState } from 'react';
import { FastForward, LogOut, Timer } from 'lucide-react';
import { sound } from '../../utils/sound';
import { setBgmFinal, startBgm, stopBgm } from '../../utils/bgm';
import type { BgmKind } from '../../utils/bgmSongs';
import { pausableTimeout } from '../../utils/pause';
import { SoundButton } from '../../components/SoundButton';
import { RulesButton } from '../../components/RulesButton';
import type { GameId } from '../registry';
import { StageBackdrop, type StageMood } from '../stage/StageBackdrop';
import { STAGE_THEMES } from '../stage/themes';
import { useGamePaused } from './hooks';

/**
 * 3-2-1-GO countdown. Returns the number on screen (3..1, 0 = GO, -1 = done) and whether play has started. It holds
 * while the game is paused.
 */
export function useCountdown(): { count: number; started: boolean } {
  const [count, setCount] = useState<number>(3);

  useEffect(() => {
    let c = 3;
    sound.playCountdownNumber(3);
    let cancel = () => {};
    const step = () => {
      cancel = pausableTimeout(() => {
        c--;
        if (c > 0) {
          setCount(c);
          sound.playCountdownNumber(c);
          step();
        } else {
          setCount(0);
          sound.playGo();
          cancel = pausableTimeout(() => setCount(-1), 500);
        }
      }, 800);
    };
    step();
    return () => cancel();
  }, []);

  return { count, started: count <= 0 };
}

/**
 * Collects timeouts so a game can clear every pending step on unmount (e.g. "경기 중단"). They hold while the game is
 * paused.
 */
export function useTimers() {
  const ref = useRef<(() => void)[]>([]);
  useEffect(() => {
    const timers = ref.current;
    return () => timers.forEach((cancel) => cancel());
  }, []);
  return (fn: () => void, ms: number) => {
    ref.current.push(pausableTimeout(fn, ms));
  };
}

/**
 * Songs the shell plays by itself: from GO, faster once the stage light says the end is near (`mood`), out when the
 * bet is decided. The race and the bomb game cue theirs on their own moments (`music`); quizzes are played in quiet.
 */
const SONG_OF: Partial<Record<GameId, BgmKind>> = {
  marble: 'market',
  ladder: 'market',
  cups: 'market',
  sumo: 'duel',
  rps: 'duel',
  wheel: 'show',
  yut: 'folk',
};

interface GameShellProps {
  /** The game's meta (`<id>/meta.ts`): its name and emoji head the HUD and the GO overlay, its id picks the stage */
  game: { id: GameId; name: string; emoji: string };
  /** Light on the stage: the moment before the bet is decided, and after */
  mood?: StageMood;
  count: number;
  goText: string;
  /** Seconds since GO, shown as the HUD timer */
  elapsed?: number;
  /** Players still in play, shown as "남은 left / total명" */
  remaining?: { left: number; total: number; label?: string };
  /** Extra HUD items after the timer and the remaining count */
  status?: React.ReactNode;
  danger?: React.ReactNode;
  fast?: boolean;
  onToggleFast?: () => void;
  /** The game cues background music itself (see `SONG_OF`): its 음악 button joins the TV's 소리 button */
  music?: boolean;
  onCancel: () => void;
  children: React.ReactNode;
}

/**
 * Common frame for the new games: HUD bar, countdown overlay and the play area. On arrival the HUD bar takes the focus
 * (the lobby's start button is gone), unless the game already put it on its own control: the remote's arrows go on
 * from there to 2배속, 경기 중단 and the game.
 */
export const GameShell: React.FC<GameShellProps> = ({
  game,
  mood = 'calm',
  count,
  goText,
  elapsed,
  remaining,
  status,
  danger,
  fast,
  onToggleFast,
  music,
  onCancel,
  children,
}) => {
  const { name: title, emoji } = game;
  const song = SONG_OF[game.id];
  const playing = song && count <= 0 && mood !== 'win';
  useEffect(() => {
    if (!song || !playing) return;
    startBgm(song);
    return stopBgm;
  }, [song, playing]);
  useEffect(() => {
    if (playing && (mood === 'tense' || mood === 'final')) setBgmFinal();
  }, [playing, mood]);
  const paused = useGamePaused();
  const hudRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  // Effects played with `element.animate` hold too (the CSS ones do by themselves, `data-paused`)
  useEffect(() => {
    if (!paused) return;
    const held = (stageRef.current?.getAnimations({ subtree: true }) ?? []).filter(
      (a) => a.playState === 'running' && !(a instanceof CSSAnimation),
    );
    held.forEach((a) => a.pause());
    return () => held.forEach((a) => a.playState === 'paused' && a.play());
  }, [paused]);
  useEffect(() => {
    const now = document.activeElement;
    if (!now || now === document.body) hudRef.current?.focus({ preventScroll: true });
  }, []);
  return (
    // data-paused: CSS animations hold under the rules dialog (index.css)
    <div
      ref={stageRef}
      data-game-shell
      data-paused={paused || undefined}
      // A held OK key repeats: one press is one action, or it runs through turns and answers nobody meant
      onKeyDownCapture={(e) => {
        if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault();
      }}
      className="game-stage relative flex-1 flex flex-col gap-2 px-2 py-2 sm:px-4 select-none overflow-hidden"
    >
      <StageBackdrop theme={STAGE_THEMES[game.id]} mood={mood} />
      <div
        ref={hudRef}
        tabIndex={-1}
        data-focus-anchor
        role="group"
        aria-label={`${title} 진행`}
        className="stage-hud relative z-10"
      >
        <div className="stage-hud-group">
          <span className="stage-hud-title">
            <span aria-hidden>{emoji}</span>
            {title}
          </span>
          {elapsed !== undefined && (
            <span className="stage-chip">
              <Timer className="w-4 h-4" aria-hidden />
              {elapsed.toFixed(1)}s
            </span>
          )}
          {remaining && (
            <span className="stage-chip">
              {remaining.label ?? '남은 인원'} {remaining.left} / {remaining.total}명
            </span>
          )}
          {status}
        </div>
        <div className="stage-hud-group">{danger}</div>
        <div className="stage-hud-group stage-hud-controls">
          <RulesButton className="px-2.5 py-1" />
          <SoundButton className="px-2.5 py-1" music={music || !!song} />
          {onToggleFast && (
            <button
              type="button"
              onClick={onToggleFast}
              aria-pressed={fast}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              <FastForward className="w-3.5 h-3.5" aria-hidden />
              <span>2배속</span>
            </button>
          )}
          <button
            type="button"
            // A pointer press gives the focus back (a quiz asks first and goes on: Space must reach the game)
            onClick={(e) => {
              if (e.detail > 0) e.currentTarget.blur();
              onCancel();
            }}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden />
            <span>경기 중단</span>
          </button>
        </div>
      </div>

      {count >= 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 pointer-events-none">
          <div className="text-center">
            <div
              key={count}
              className={`text-8xl sm:text-9xl font-black drop-shadow-[0_10px_20px_rgba(0,0,0,0.5)] animate-pop-in ${
                count > 0 ? 'text-amber-400' : 'text-emerald-400'
              }`}
            >
              {count > 0 ? count : `GO! ${emoji}`}
            </div>
            <p className="mt-4 text-xl sm:text-2xl font-black text-white drop-shadow-md">
              {count > 0 ? '준비하시고...' : goText}
            </p>
          </div>
        </div>
      )}

      <div className="relative flex-1 lg:min-h-0 flex flex-col">{children}</div>
    </div>
  );
};

/** Small pill for the bet danger/target state in the HUD */
export const DangerPill: React.FC<{
  locked: boolean;
  label: string;
  name: string;
  pulse?: boolean;
}> = ({ locked, label, name, pulse }) => (
  <div
    key={`${locked}-${name}`}
    data-tone="pay"
    className={`stage-chip ${locked ? 'animate-pop-in' : ''} ${pulse ? 'animate-pulse' : ''}`}
  >
    <span aria-hidden>💸</span>
    <span>{label}</span>
    <span className="font-black">{name}</span>
  </div>
);
