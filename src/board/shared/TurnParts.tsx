import React from 'react';
import { Lightbulb, MessagesSquare, MicOff } from 'lucide-react';
import { MEMBER_COLORS } from '../../data/roster';
import type { Team } from '../types';
import type { HuddleApi } from './huddle';
import { HUDDLE_MS } from './huddle';
import { focusKeyHomeSoon } from './keyNav';
import { formatClock, LAST_SECONDS } from './turnClock';

/** Seconds left of the move, for the turn card: red in the last seconds, grey while 작전 타임 stops it */
export const TurnTimerRing: React.FC<{ left: number; total: number; paused?: boolean }> = ({ left, total, paused }) => {
  const secs = Math.max(0, Math.ceil(left / 1000));
  const red = !paused && secs <= LAST_SECONDS;
  const r = 26;
  const len = 2 * Math.PI * r;
  const frac = total > 0 ? Math.max(0, Math.min(1, left / total)) : 0;
  return (
    <div className="relative shrink-0 w-16 h-16" title={paused ? '작전 타임 동안 멈춤' : '이 수의 남은 시간'}>
      <svg viewBox="0 0 64 64" className="w-full h-full -rotate-90">
        <circle cx="32" cy="32" r={r} fill="none" stroke="#e2e8f0" strokeWidth="6" />
        <circle
          cx="32"
          cy="32"
          r={r}
          fill="none"
          stroke={red ? '#dc2626' : paused ? '#94a3b8' : '#0f172a'}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={len}
          strokeDashoffset={len * (1 - frac)}
          style={{ transition: 'stroke-dashoffset .2s linear' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span
          className={`font-black tabular-nums text-2xl ${
            red ? 'text-red-600' : paused ? 'text-slate-400' : 'text-slate-900'
          }`}
        >
          {secs}
        </span>
        <span className="text-xs font-bold text-slate-500 mt-0.5">초</span>
      </div>
    </div>
  );
};

/** 「상의 금지」 for the turn card's line, shown while a team of two or more plays without 작전 타임 */
export const NoTalkNote: React.FC = () => (
  <span className="inline-flex items-center gap-1 align-middle">
    <MicOff className="w-3.5 h-3.5" aria-hidden />
    상의 금지
  </span>
);

/**
 * The move just played, on its stone: put inside the stone's `relative` box. One look for every game (not the team
 * color), kept until the next move.
 */
export const LastMoveMark: React.FC = () => <span className="last-move-mark" aria-label="직전 수" />;

/** LastMoveMark for an SVG board: a ring 40% of the stone's diameter `d` around (`x`, `y`), in board units */
export const SvgLastMoveMark: React.FC<{ x: number; y: number; d: number }> = ({ x, y, d }) => {
  const r = d * 0.2;
  const w = d * 0.07;
  return (
    <g pointerEvents="none" aria-label="직전 수">
      <circle cx={x} cy={y} r={r} fill="none" stroke="#0f172a" strokeWidth={w * 2.2} />
      <circle cx={x} cy={y} r={r} fill="none" stroke="#fff" strokeWidth={w} />
    </g>
  );
};

/** 작전 타임 button for the turn card (`action`), for the team to move; nothing for a team that cannot have one */
export const HuddleButton: React.FC<{ team: Team; huddle: HuddleApi; enabled: boolean }> = ({
  team,
  huddle,
  enabled,
}) => {
  if (team.members.length < 2) return null;
  const used = huddle.used(team);
  const off = !enabled || !huddle.can(team);
  return (
    <button
      type="button"
      // aria-disabled, not disabled: the button keeps a remote's focus once pressed or while the computer moves
      onClick={() => !off && huddle.start(team)}
      aria-disabled={off}
      title={used ? '작전 타임을 이미 씀' : `${HUDDLE_MS / 1000}초 동안 팀원끼리 상의, 시간 멈춤 (팀당 1번)`}
      className="h-8 px-2 rounded-lg border border-slate-300 text-sm font-bold text-slate-700 flex items-center gap-1 whitespace-nowrap hover:bg-slate-100 active:translate-y-px cursor-pointer aria-disabled:cursor-default aria-disabled:text-slate-400 aria-disabled:border-slate-200 aria-disabled:hover:bg-transparent"
    >
      <MessagesSquare className="w-3.5 h-3.5" aria-hidden />
      작전 타임 {used ? 0 : 1}
    </button>
  );
};

/** How long a hint stays on the board */
export const HINT_MS = 2000;

/**
 * 훈수 button for the turn card (`action`, beside 작전 타임): once per team, the game shows the computer's pick on
 * the board for `HINT_MS`. The game keeps which teams used it and records it as a highlight.
 */
export const HintButton: React.FC<{ used: boolean; enabled: boolean; onHint: () => void }> = ({
  used,
  enabled,
  onHint,
}) => (
  <button
    type="button"
    // aria-disabled, not disabled: the button keeps a remote's focus once pressed
    onClick={() => enabled && !used && onHint()}
    aria-disabled={!enabled || used}
    title={used ? '훈수를 이미 씀' : '컴퓨터가 고른 자리를 잠깐 표시 (팀당 1번)'}
    className="h-8 px-2 rounded-lg border border-slate-300 text-sm font-bold text-slate-700 flex items-center gap-1 whitespace-nowrap hover:bg-slate-100 active:translate-y-px cursor-pointer aria-disabled:cursor-default aria-disabled:text-slate-400 aria-disabled:border-slate-200 aria-disabled:hover:bg-transparent"
  >
    <Lightbulb className="w-3.5 h-3.5" aria-hidden />
    훈수 {used ? 0 : 1}
  </button>
);

/** 작전 타임 in progress, under the turn card: who, time left, 끝내기 */
export const HuddleCard: React.FC<{ team: Team; huddle: HuddleApi }> = ({ team, huddle }) => (
  <div className="h-16 flex items-center gap-3 rounded-2xl bg-white border-2 border-slate-900 px-4">
    <MessagesSquare className="w-6 h-6 text-slate-500 shrink-0" aria-hidden />
    <div className="flex-1 min-w-0 text-sm">
      <div className="font-bold text-slate-900 truncate">
        작전 타임 · <span style={{ color: MEMBER_COLORS[team.color].ink }}>{team.name}</span>
      </div>
      <div className="text-slate-600 text-sm truncate">팀원끼리 상의 가능</div>
    </div>
    <span className="text-2xl font-black tabular-nums text-slate-900 w-14 text-right">{formatClock(huddle.left)}</span>
    <button
      type="button"
      onClick={() => {
        huddle.end();
        // The card goes away: a player on keys goes back to the board
        focusKeyHomeSoon();
      }}
      title="작전 타임을 끝내고 시간을 다시 잼"
      className="text-sm font-bold text-slate-700 border border-slate-300 rounded-lg px-2.5 py-1.5 hover:bg-slate-50 active:translate-y-px cursor-pointer"
    >
      끝내기
    </button>
  </div>
);
