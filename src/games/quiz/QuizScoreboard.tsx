import React, { useEffect, useRef } from 'react';
import { Crown, RotateCcw, TriangleAlert, X } from 'lucide-react';
import { Participant } from '../../types';
import { MemberCharacter } from '../../components/character/MemberCharacter';
import { bump, floatUp, shake } from './motion';

export interface QuizChip {
  participant: Participant;
  score: number;
  /** Live rank by score (ties share the best rank) */
  rank: number;
  leader: boolean;
  /** Sits at the bet's target rank right now */
  danger: boolean;
  /** May answer this question (tiebreak: only the tied group) */
  eligible: boolean;
  /** 오답 given this question */
  locked: boolean;
}

/** One-shot effect on a chip; a new `key` replays it */
export interface QuizChipFx {
  kind: 'correct' | 'wrong';
  id: string;
  /** Shown as +N on correct (0 = 연장 승 in a tiebreak) */
  points: number;
  key: number;
}

interface Props {
  chips: QuizChip[];
  /** A question is open: chips take 정답 / 오답 */
  active: boolean;
  /** Ranks are not shown until somebody has scored */
  showRanks: boolean;
  dangerLabel: string;
  fx: QuizChipFx | null;
  /** Show 1–0 key hints (desktop) */
  keyHints: boolean;
  onCorrect: (id: string) => void;
  onWrong: (id: string) => void;
  onUnlock: (id: string) => void;
}

const KEY_LABELS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];

const Chip: React.FC<{
  chip: QuizChip;
  seat: number;
  active: boolean;
  showRanks: boolean;
  dangerLabel: string;
  fx: QuizChipFx | null;
  keyHints: boolean;
  onCorrect: () => void;
  onWrong: () => void;
  onUnlock: () => void;
}> = ({ chip, seat, active, showRanks, dangerLabel, fx, keyHints, onCorrect, onWrong, onUnlock }) => {
  const { participant: p, score, rank, leader, danger, eligible, locked } = chip;
  const liRef = useRef<HTMLLIElement>(null);
  const scoreRef = useRef<HTMLSpanElement>(null);
  const floatRef = useRef<HTMLSpanElement>(null);
  const lastFx = useRef(0);

  useEffect(() => {
    if (!fx || fx.id !== p.id || fx.key === lastFx.current) return;
    lastFx.current = fx.key;
    if (fx.kind === 'wrong') shake(liRef.current);
    else {
      bump(scoreRef.current);
      floatUp(floatRef.current);
    }
  }, [fx, p.id]);

  const canAnswer = active && eligible && !locked;
  const key = KEY_LABELS[seat];
  const tone = !eligible
    ? 'bg-stone-100 border-stone-200 opacity-50'
    : locked
      ? 'bg-stone-100 border-stone-300'
      : danger
        ? 'bg-rose-50 border-rose-300'
        : leader
          ? 'bg-amber-50 border-amber-400'
          : 'bg-white border-amber-200';

  return (
    <li ref={liRef} className={`relative flex items-stretch rounded-2xl border-2 transition-colors ${tone}`}>
      <button
        type="button"
        onClick={onCorrect}
        disabled={!canAnswer}
        aria-label={`${p.name} 정답${key ? ` (단축키 ${key})` : ''}`}
        className={`group flex-1 min-w-0 flex items-center gap-2 pl-2 pr-1 py-1.5 rounded-l-2xl text-left outline-none focus-visible:ring-4 focus-visible:ring-sky-400 ${
          canAnswer ? 'cursor-pointer hover:bg-emerald-50 active:bg-emerald-100' : 'cursor-default'
        }`}
      >
        <span className={`relative shrink-0 ${locked ? 'grayscale opacity-50' : ''}`}>
          <MemberCharacter participant={p} size="sm" showDust={false} />
        </span>
        <span className="min-w-0 flex-1 flex flex-col leading-tight">
          <span
            className={`flex items-center gap-1 text-[13px] sm:text-sm font-bold ${locked ? 'text-stone-400 line-through' : 'text-stone-800'}`}
          >
            {leader && <Crown className="w-3.5 h-3.5 shrink-0 text-amber-500 fill-amber-300" aria-label="1위" />}
            <span className="truncate">{p.name}</span>
          </span>
          <span className="flex items-baseline gap-1">
            <span ref={scoreRef} className="inline-block text-xl sm:text-2xl font-black tabular-nums text-stone-900">
              {score}
            </span>
            <span className="text-[11px] font-bold text-stone-500">점</span>
            {showRanks && eligible && (
              <span className="ml-0.5 text-[11px] font-bold text-stone-400 tabular-nums">{rank}위</span>
            )}
          </span>
        </span>
        {danger && eligible && (
          <span className="absolute -top-2 left-2 flex items-center gap-0.5 px-1.5 py-px rounded-full bg-rose-600 text-white text-[10px] font-black shadow-sm whitespace-nowrap">
            <TriangleAlert className="w-3 h-3" aria-hidden />
            {dangerLabel}
          </span>
        )}
        {keyHints && key && (
          <kbd className="hidden md:flex absolute top-1 right-[3.25rem] items-center justify-center min-w-5 h-5 px-1 rounded-md border border-stone-300 bg-stone-50 text-[10px] font-bold text-stone-500 shadow-[0_1px_0_#d6d3d1]">
            {key}
          </kbd>
        )}
      </button>
      {eligible ? (
        <button
          type="button"
          onClick={locked ? onUnlock : onWrong}
          disabled={!active}
          aria-label={locked ? `${p.name} 오답 해제` : `${p.name} 오답`}
          className={`shrink-0 w-12 flex flex-col items-center justify-center gap-0.5 rounded-r-2xl border-l-2 text-[10px] font-bold outline-none focus-visible:ring-4 focus-visible:ring-sky-400 ${
            !active
              ? 'border-transparent text-stone-300 cursor-default'
              : locked
                ? 'border-stone-200 text-stone-600 hover:bg-stone-200 cursor-pointer'
                : 'border-amber-100 text-rose-600 hover:bg-rose-50 active:bg-rose-100 cursor-pointer'
          }`}
        >
          {locked ? <RotateCcw className="w-4 h-4" aria-hidden /> : <X className="w-4 h-4" aria-hidden />}
          {locked ? '해제' : '오답'}
        </button>
      ) : (
        <span className="shrink-0 w-12 flex items-center justify-center text-[10px] font-bold text-stone-400">
          관전
        </span>
      )}
      <span
        ref={floatRef}
        aria-hidden
        className="pointer-events-none absolute -top-3 right-14 text-lg font-black text-emerald-600 opacity-0 drop-shadow-[0_1px_0_#fff]"
      >
        {fx && fx.id === p.id && fx.kind === 'correct' ? (fx.points > 0 ? `+${fx.points}` : '연장 승') : ''}
      </span>
    </li>
  );
};

/** Player chips in seat order: tap = 정답, side button = 오답 (해제 when already locked out) */
export const QuizScoreboard: React.FC<Props> = ({
  chips,
  active,
  showRanks,
  dangerLabel,
  fx,
  keyHints,
  onCorrect,
  onWrong,
  onUnlock,
}) => (
  <ol aria-label="점수판" className="grid gap-2 pt-2 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
    {chips.map((c, seat) => (
      <Chip
        key={c.participant.id}
        chip={c}
        seat={seat}
        active={active}
        showRanks={showRanks}
        dangerLabel={dangerLabel}
        fx={fx}
        keyHints={keyHints}
        onCorrect={() => onCorrect(c.participant.id)}
        onWrong={() => onWrong(c.participant.id)}
        onUnlock={() => onUnlock(c.participant.id)}
      />
    ))}
  </ol>
);
