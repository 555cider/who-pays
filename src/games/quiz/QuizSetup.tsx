import React, { useLayoutEffect, useRef } from 'react';
import { Flame, Megaphone, Play, Swords, TrendingDown } from 'lucide-react';
import { CharacterSprite } from '../../components/character/MemberCharacter';
import type { Participant } from '../../types';
import { isTv } from '../../utils/tv';
import { useHostWindowOpen } from './hostLink';
import { HostWindowButton } from './HostWindowButton';
import { QuizSign } from './QuizSign';

/** Setup of a quiz on the same stage: the choices on the sign, the rules and 퀴즈 시작 under it, the players waiting */
export const QuizSetupStage: React.FC<{
  participants: Participant[];
  /** How the points fall with time */
  pointsRule: string;
  /** Questions are left over for a tiebreak; otherwise a tie is drawn by lot */
  spare: boolean;
  /** Offer the 진행자 창 */
  host: boolean;
  /** Focus starts on 퀴즈 시작 (the last choices are remembered) */
  focusStart?: boolean;
  startDisabled: boolean;
  onStart: () => void;
  children: React.ReactNode;
}> = ({ participants, pointsRule, spare, host, focusStart, startDisabled, onStart, children }) => {
  const hostOpen = useHostWindowOpen() && !isTv;
  const startRef = useRef<HTMLButtonElement>(null);
  // A layout effect, so it lands before GameShell's arrival focus on the HUD bar, which keeps a focus the game
  // already placed
  useLayoutEffect(() => {
    if (focusStart && document.activeElement === document.body) startRef.current?.focus();
    // only on arrival
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const n = participants.length;
  return (
    <div className="quiz-setup-stage">
      <span className="quiz-deck" aria-hidden />
      <div className="quiz-setup">
        <QuizSign>
          <div className="quiz-setup-screen">{children}</div>
        </QuizSign>
        <div className="quiz-setup-floor">
          <div className="flex flex-col gap-3">
            <ul className="quiz-rules">
              <li>
                <Megaphone aria-hidden />
                <span>
                  {hostOpen
                    ? '아는 사람이 외치고, 진행자가 그 사람 이름을 누릅니다'
                    : '아는 사람이 외치면 정답 공개, 먼저 맞힌 사람을 진행자가 고릅니다'}
                </span>
              </li>
              <li>
                <TrendingDown aria-hidden />
                <span>{pointsRule}</span>
              </li>
              <li>
                <Flame aria-hidden />
                <span>마지막 문제는 점수 2배</span>
              </li>
              <li>
                <Swords aria-hidden />
                <span>{spare ? '당첨 등수가 동점이면 연장 문제' : '당첨 등수가 동점이면 추첨'}</span>
              </li>
            </ul>
            {host && <HostWindowButton variant="setup" />}
            {/* Left, under 문제 수: arrow up from here reaches the setting next to it first */}
            <button
              ref={startRef}
              type="button"
              onClick={onStart}
              disabled={startDisabled}
              data-main
              data-start
              className="quiz-btn self-stretch sm:self-start"
            >
              <Play className="fill-current" aria-hidden />
              퀴즈 시작
            </button>
          </div>
          <ul
            className="quiz-crowd"
            data-rows={n > 6 || undefined}
            style={{ '--cols': Math.min(6, n) } as React.CSSProperties}
            aria-hidden
          >
            {participants.slice(0, 12).map((p, i) => (
              <li key={p.id} className="quiz-bob" style={{ animationDelay: `${-i * 0.43}s` }}>
                <CharacterSprite character={p.character} color={p.color} accessory={p.accessory} />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};

/** 문제 수 5 · 10 · 15, with what the choice means beside it */
export const QuizCountPicker: React.FC<{
  options: number[];
  value: number;
  onPick: (n: number) => void;
  note: React.ReactNode;
  warn?: boolean;
}> = ({ options, value, onPick, note, warn }) => (
  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
    <h2 className="quiz-setup-title">문제 수</h2>
    <div role="group" aria-label="문제 수" className="flex gap-2">
      {options.map((o) => (
        <button
          key={o}
          type="button"
          aria-pressed={value === o}
          onClick={() => onPick(o)}
          className="quiz-pill min-w-14 justify-center tabular-nums"
        >
          {o}
        </button>
      ))}
    </div>
    <span className={`text-sm font-bold ${warn ? 'text-rose-300' : 'text-white/75'}`}>{note}</span>
  </div>
);
