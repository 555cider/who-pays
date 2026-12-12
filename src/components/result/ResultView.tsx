import React, { useEffect, useState } from 'react';
import { GameResult, BetSettings, GameId } from '../../types';
import { MemberCharacter } from '../character/MemberCharacter';
import { RevealOverlay } from './RevealOverlay';
import { sound } from '../../utils/sound';
import { gameTargetRank } from '../../utils/bet';
import { getGame, recordText } from '../../games/registry';
import { colorOf } from '../../data/roster';
import { rankWord, thanksLine } from '../../data/betItems';
import { APP_NAME } from '../../brand';
import confetti from 'canvas-confetti';
import { ResultShell } from './ResultShell';

interface ResultViewProps {
  gameId: GameId;
  results: GameResult[];
  betSettings: BetSettings;
  onPlayAgain: () => void;
  onChangeParticipants: () => void;
}

const MEDALS = ['🥇', '🥈', '🥉'];

export const ResultView: React.FC<ResultViewProps> = ({
  gameId,
  results,
  betSettings,
  onPlayAgain,
  onChangeParticipants,
}) => {
  const game = getGame(gameId);
  const [isRevealed, setIsRevealed] = useState<boolean>(false);

  const total = results.length;
  const targetRank = gameTargetRank(gameId, betSettings.targetRank, total);
  const rankLabel = rankWord(targetRank, total);
  const target = results.find((r) => r.rank === targetRank) || results[results.length - 1];
  const item = betSettings.item;

  // Celebratory fanfare & confetti once the suspense reveal is over
  useEffect(() => {
    if (!isRevealed) return;
    sound.playVictoryFanfare();

    try {
      const animationEnd = Date.now() + 2500;
      const colors = ['#F59E0B', '#EF4444', '#10B981', '#3B82F6', '#EC4899'];
      const frame = () => {
        confetti({ disableForReducedMotion: true, particleCount: 5, angle: 60, spread: 60, origin: { x: 0 }, colors });
        confetti({ disableForReducedMotion: true, particleCount: 5, angle: 120, spread: 60, origin: { x: 1 }, colors });
        if (Date.now() < animationEnd) requestAnimationFrame(frame);
      };
      frame();
    } catch {
      // Silent catch
    }
  }, [isRevealed]);

  const copyText = () => {
    if (!target) return '';
    const lines = [
      `${game.emoji} ${game.name} — ${item.name} 내기 결과`,
      `${item.emoji} ${item.name} 쏘는 사람: ${target.participant.name} (${total}명 중 ${rankLabel})`,
      thanksLine(item),
      '',
      ...results.map((r) => {
        const head = r.rank <= 3 ? MEDALS[r.rank - 1] : `${r.rank}.`;
        const quote = r.rank === 1 && r.participant.catchphrase ? ` “${r.participant.catchphrase}”` : '';
        const mark = r.rank === targetRank ? ` 👈 ${item.name}` : '';
        return `${head} ${r.participant.name} · ${recordText(r)}${quote}${mark}`;
      }),
      '',
      `— ${APP_NAME}`,
    ];
    return lines.join('\n');
  };

  const targetColor = target ? colorOf(target.participant) : null;

  return (
    <ResultShell
      headline={
        <>
          <span aria-hidden>{game.emoji}</span> {game.name} · {total}명 · {rankLabel} 당첨
        </>
      }
      hero={
        target &&
        targetColor && (
          <div className="relative bg-gradient-to-b from-rose-100 via-white to-white border-2 border-rose-400 rounded-3xl px-5 pt-6 pb-5 text-center flex flex-col items-center shadow-md">
            <p className="text-sm sm:text-base font-black text-rose-600">
              <span aria-hidden>{item.emoji}</span> {item.name} 쏘는 사람
            </p>
            {/* The 1st-place catchphrase sits above the character here, where it can wrap instead of running off a phone screen */}
            {target.rank === 1 && target.participant.catchphrase && (
              <p
                className="mt-3 max-w-full bg-white border-2 rounded-2xl px-3 py-1 text-sm sm:text-base font-black break-keep shadow-sm"
                style={{ borderColor: targetColor.solid, color: targetColor.ink }}
              >
                “{target.participant.catchphrase}”
              </p>
            )}
            <div
              className={`${target.rank === 1 ? 'mt-6 sm:mt-8' : 'mt-3'} w-28 h-28 sm:w-36 sm:h-36 flex items-center justify-center`}
            >
              <div className="scale-[1.4] sm:scale-[1.8]">
                <MemberCharacter
                  participant={target.participant}
                  isWinner={target.rank === 1}
                  showCatchphrase={false}
                  mood="sweat"
                  size="lg"
                  showDust={false}
                />
              </div>
            </div>
            <h2
              className="mt-2 text-4xl sm:text-5xl font-black tracking-tight break-keep"
              style={{ color: targetColor.ink }}
            >
              {target.participant.name}
            </h2>
            <p className="mt-2 text-sm font-bold text-slate-600">
              {total}명 중 {rankLabel} · {recordText(target)}
            </p>
            <p className="mt-3 px-4 py-1.5 rounded-full bg-rose-500 text-white text-sm font-extrabold">
              {target.participant.name}님, {thanksLine(item)}
            </p>
          </div>
        )
      }
      rankingTitle="전체 순위"
      ranking={
        <>
          {results.map((r) => {
            const isTarget = r.rank === targetRank;
            const c = colorOf(r.participant);
            const quote = r.rank === 1 ? r.participant.catchphrase : undefined;
            return (
              <li
                key={r.participant.id}
                className={`flex items-center gap-3 px-3 sm:px-5 py-2.5 ${isTarget ? 'bg-rose-50' : ''}`}
              >
                <span className="w-8 text-center shrink-0">
                  {r.rank <= 3 ? (
                    <span className="text-2xl" role="img" aria-label={`${r.rank}등`}>
                      {MEDALS[r.rank - 1]}
                    </span>
                  ) : (
                    <span className="text-sm font-black text-slate-500 tabular-nums">{r.rank}</span>
                  )}
                </span>
                <span className="w-10 h-10 shrink-0 flex items-center justify-center">
                  <MemberCharacter
                    participant={r.participant}
                    size="sm"
                    isWinner={r.rank === 1}
                    mood={isTarget ? 'sweat' : r.rank === 1 ? 'happy' : 'normal'}
                    showDust={false}
                  />
                </span>
                <span className="min-w-0 flex-1 flex items-center gap-1.5 flex-wrap">
                  <span className="text-sm sm:text-base font-black text-slate-900">{r.participant.name}</span>
                  {quote && (
                    <span
                      className="text-xs font-black px-2 py-0.5 rounded-full bg-white border-2"
                      style={{ borderColor: c.solid, color: c.ink }}
                    >
                      “{quote}”
                    </span>
                  )}
                  {isTarget && (
                    <span className="text-xs font-black px-2 py-0.5 rounded-full bg-rose-500 text-white whitespace-nowrap">
                      {item.emoji} {item.name}
                    </span>
                  )}
                </span>
                <span className="text-xs sm:text-sm font-bold text-slate-600 tabular-nums text-right shrink-0">
                  {recordText(r)}
                </span>
              </li>
            );
          })}
        </>
      }
      copyText={copyText}
      fileTag={game.id}
      playAgainLabel={game.playAgainLabel}
      playAgainTitle="같은 멤버로 한 판 더"
      onPlayAgain={onPlayAgain}
      changeTitle="멤버·게임·내기 변경"
      onChangeSettings={onChangeParticipants}
    >
      {!isRevealed && target && (
        <RevealOverlay
          results={results}
          target={target}
          headline={`${total}명 중 ${rankLabel}`}
          item={item}
          onDone={() => setIsRevealed(true)}
        />
      )}
    </ResultShell>
  );
};
