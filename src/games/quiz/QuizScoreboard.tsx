import React, { useEffect, useRef } from 'react';
import { Check, Crown, RotateCcw, X } from 'lucide-react';
import { Participant } from '../../types';
import { CharacterSprite } from '../../components/character/MemberCharacter';
import { colorOf, type Mood } from '../../data/roster';
import { arrowTarget } from '../../utils/arrowNav';
import { bump, floatUp, shake } from './motion';

export interface QuizChip {
  participant: Participant;
  score: number;
  /** Live rank by score (ties share the best rank) */
  rank: number;
  leader: boolean;
  /** Sits at the bet's target rank right now */
  danger: boolean;
  /** Few enough are in danger for it to show on the whole player, not the badge alone */
  alarm: boolean;
  /** May answer this question (tiebreak: only the tied group) */
  eligible: boolean;
  /** 오답 given this question */
  locked: boolean;
}

/** One-shot effect on a chip; a new `key` replays it */
export interface QuizChipFx {
  kind: 'correct' | 'wrong';
  id: string;
  /** Shown as +N on correct (0 in a tiebreak: nothing) */
  points: number;
  key: number;
}

interface Shared {
  /** A question is open: chips take 정답 / 오답 */
  active: boolean;
  /** The answer is out: a chip picks who got it (no 오답) */
  judging: boolean;
  /** 오답 buttons under the players (진행자 창 open); their place stays while no question is open */
  wrongButtons: boolean;
  /** Only the tied ones play on: they come up, the others step back */
  tiebreak: boolean;
  /** Every rank is settled: the boards show them */
  done: boolean;
  /** Ranks are not shown until somebody has scored */
  showRanks: boolean;
  fx: QuizChipFx | null;
  /** Show 1–0 key hints (desktop) */
  keyHints: boolean;
}

interface Props extends Shared {
  chips: QuizChip[];
  /** Who got the question on screen: steps forward and cheers */
  cheerId?: string;
  onCorrect: (id: string) => void;
  onWrong: (id: string) => void;
  onUnlock: (id: string) => void;
}

const KEY_LABELS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];

const Chip: React.FC<
  Shared & {
    chip: QuizChip;
    seat: number;
    /** Where the player grows from (wide screen, phone), so the ones at the ends stay on the stage */
    origins: [string, string];
    cheer: boolean;
    /** Somebody else is cheering */
    back: boolean;
    onCorrect: () => void;
    onWrong: () => void;
    onUnlock: () => void;
  }
> = ({
  chip,
  seat,
  origins,
  active,
  judging,
  wrongButtons,
  cheer,
  back,
  tiebreak,
  done,
  showRanks,
  fx,
  keyHints,
  onCorrect,
  onWrong,
  onUnlock,
}) => {
  const { participant: p, score, rank, leader, danger, alarm, eligible, locked } = chip;
  const btnRef = useRef<HTMLButtonElement>(null);
  const scoreRef = useRef<HTMLElement>(null);
  const floatRef = useRef<HTMLSpanElement>(null);
  const lastFx = useRef(0);

  useEffect(() => {
    if (!fx || fx.id !== p.id || fx.key === lastFx.current) return;
    lastFx.current = fx.key;
    if (fx.kind === 'wrong') shake(btnRef.current);
    else {
      bump(scoreRef.current);
      floatUp(floatRef.current);
    }
  }, [fx, p.id]);

  const canAnswer = (active || judging) && eligible && !locked;
  const key = KEY_LABELS[seat];
  const mood: Mood = cheer ? 'happy' : locked ? 'dizzy' : danger && alarm ? 'sweat' : done ? 'happy' : 'normal';

  // One badge on the board: the most pressing thing to know about this player
  let badge: { tone?: string; body: React.ReactNode } | null = null;
  if (done) badge = { tone: danger ? 'pay' : rank === 1 ? 'lead' : undefined, body: `${rank}등` };
  else if (!eligible) badge = { body: '관전' };
  else if (locked) badge = { body: '오답' };
  else if (judging)
    badge = {
      tone: 'pick',
      body: (
        <>
          <Check aria-hidden />
          정답
        </>
      ),
    };
  else if (cheer && tiebreak) badge = null;
  else if (danger) badge = { tone: 'pay', body: '위기' };
  else if (showRanks)
    badge = {
      tone: leader ? 'lead' : undefined,
      body: (
        <>
          {leader && <Crown aria-hidden />}
          {rank}위
        </>
      ),
    };

  return (
    <li
      className="quiz-player"
      data-danger={(danger && alarm && eligible && !cheer) || undefined}
      data-locked={locked || undefined}
      data-cheer={cheer || undefined}
      data-payer={(done && danger) || undefined}
      data-back={back || undefined}
      data-out={(tiebreak && !eligible) || undefined}
      data-up={(tiebreak && eligible && !back && !cheer) || undefined}
      style={{ '--team': colorOf(p).solid, '--ox': origins[0], '--ox-s': origins[1] } as React.CSSProperties}
    >
      <button
        ref={btnRef}
        type="button"
        data-chip={p.id}
        onClick={onCorrect}
        disabled={!canAnswer}
        aria-label={`${p.name} 정답${keyHints && key ? ` (단축키 ${key})` : ''}`}
        className="quiz-player-btn"
      >
        <span className="quiz-sprite">
          <span
            className={`block ${cheer || locked || !eligible ? '' : 'quiz-bob'}`}
            style={{ animationDelay: `${-seat * 0.43}s` }}
          >
            <CharacterSprite
              character={p.character}
              color={p.color}
              accessory={p.accessory}
              mood={mood}
              isRunning={cheer}
              crown={leader}
            />
          </span>
        </span>
        <span className="quiz-tag">
          {keyHints && key && <kbd className="quiz-key">{key}</kbd>}
          {badge && (
            <span className="quiz-badge" data-tone={badge.tone}>
              {badge.body}
            </span>
          )}
          <span className={`quiz-tag-name ${locked ? 'line-through' : ''}`}>{p.name}</span>
          <span className="quiz-tag-score">
            <b ref={scoreRef}>{score}</b>점
          </span>
        </span>
      </button>
      {wrongButtons && (
        <button
          type="button"
          onClick={locked ? onUnlock : onWrong}
          disabled={!active || !eligible}
          aria-label={locked ? `${p.name} 오답 해제` : `${p.name} 오답`}
          data-undo={locked || undefined}
          className="quiz-wrong"
        >
          {locked ? <RotateCcw aria-hidden /> : <X aria-hidden />}
          {locked ? '해제' : '오답'}
        </button>
      )}
      <span ref={floatRef} aria-hidden className="quiz-float">
        {fx && fx.id === p.id && fx.kind === 'correct' && fx.points > 0 ? `+${fx.points}` : ''}
      </span>
    </li>
  );
};

/** Players in one row up to this many; past it, rows of up to ten */
const ONE_ROW = 12;
/** Up to this many do not fill the row and stand apart in its middle */
const FEW = 4;

const originOf = (seat: number, cols: number) => (cols > 1 ? `${((seat % cols) / (cols - 1)) * 100}%` : '50%');

/**
 * The players in seat order on the deck, holding their score boards: press = 정답, the button under one = 오답 (해제
 * when already locked out); while judging, press = 맞힌 사람
 */
export const QuizScoreboard: React.FC<Props> = ({ chips, cheerId, onCorrect, onWrong, onUnlock, ...shared }) => {
  const n = chips.length;
  const cols = n <= ONE_ROW ? n : Math.min(10, Math.ceil(n / 2));
  const colsPhone = n <= 3 ? n : n <= 6 && n !== 4 ? 3 : 4;
  return (
    <ol
      // Left / right go between those who may answer, over the ones who may not (a 연장전 of a few): left alone, the
      // TV's spatial navigation would rather take a button of the row above
      onKeyDown={(e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        const open = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not([disabled])')];
        const at = open.indexOf(document.activeElement as HTMLButtonElement);
        const next = arrowTarget(
          open.map((b) => b.getBoundingClientRect()),
          at,
          e.key,
        );
        if (next < 0) return;
        e.preventDefault();
        open[next].focus();
      }}
      aria-label="점수판"
      className="quiz-players"
      data-few={n <= FEW || undefined}
      data-tight={n > 8 || undefined}
      data-crowd={n > ONE_ROW || undefined}
      data-long={chips.some((c) => c.participant.name.length > 5) || undefined}
      style={{ '--cols': cols, '--cols-s': colsPhone } as React.CSSProperties}
    >
      <li className="quiz-deck" role="presentation" aria-hidden />
      {chips.map((c, seat) => {
        const id = c.participant.id;
        return (
          <Chip
            key={id}
            {...shared}
            chip={c}
            seat={seat}
            origins={[n <= FEW ? '50%' : originOf(seat, cols), originOf(seat, colsPhone)]}
            cheer={cheerId === id}
            back={shared.done ? !c.danger : !!cheerId && cheerId !== id}
            onCorrect={() => onCorrect(id)}
            onWrong={() => onWrong(id)}
            onUnlock={() => onUnlock(id)}
          />
        );
      })}
    </ol>
  );
};
