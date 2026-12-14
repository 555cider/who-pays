import React, { useEffect, useRef, useMemo, useState } from 'react';
import { UserMinus } from 'lucide-react';
import { GameResult, BetSettings, GameId, Participant } from '../../types';
import { MemberCharacter } from '../character/MemberCharacter';
import { RevealOverlay } from './RevealOverlay';
import { sound } from '../../utils/sound';
import { betGroup, betLosers, inGroup, sitOut } from '../../utils/bet';
import { getGame, recordText } from '../../games/registry';
import { colorOf } from '../../data/roster';
import { groupWord, rankWord, resultTitle, shareLine, thanksLine } from '../../data/betItems';
import { APP_NAME } from '../../brand';
import confetti from 'canvas-confetti';
import { ResultShell, type ReceivedParts } from './ResultShell';
import { QrShareButton } from './QrShare';
import { TodayTally } from './TodayTally';
import type { TodayRecord } from '../../data/todayRecord';

interface ResultViewProps {
  gameId: GameId;
  results: GameResult[];
  betSettings: BetSettings;
  onPlayAgain: () => void;
  /** 「<이름> 빼고 재경기」: every winner unpicked in the lobby, the same game and bet right away */
  onReplayWithout: (ids: readonly string[]) => void;
  onChangeParticipants: () => void;
  /** Another luck game with the same paying ranks, same players and bet */
  onOtherGame: () => void;
  /** Some other game pays the same rank (else 다른 게임 is disabled) */
  canOtherGame: boolean;
  /** Today's record, this game already in it */
  today: TodayRecord;
  /** Whole roster (order and characters of the tally) */
  members: readonly Participant[];
  /** Opened from a result link: shown read-only, without the reveal or its fanfare */
  received?: ReceivedParts;
}

const MEDALS = ['🥇', '🥈', '🥉'];

export const ResultView: React.FC<ResultViewProps> = ({
  gameId,
  results,
  betSettings,
  onPlayAgain,
  onReplayWithout,
  onChangeParticipants,
  onOtherGame,
  canOtherGame,
  today,
  members,
  received,
}) => {
  const game = getGame(gameId);
  const [isRevealed, setIsRevealed] = useState<boolean>(!!received);

  const total = results.length;
  // A received result keeps the paying ranks the TV used, whatever this build's rules say
  const group = received?.group ?? betGroup(gameId, betSettings, total);
  const rankLabel = groupWord(group.start, group.count, total);
  // One array per result: the reveal restarts on a new one (today's record is read again on every return to the app)
  const fromLink = !!received;
  const targets = useMemo(
    () =>
      fromLink
        ? results.filter((r) => inGroup(group, r.rank)).sort((a, b) => a.rank - b.rank)
        : betLosers(gameId, betSettings, results),
    // the group is rebuilt each render; its numbers are what count
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fromLink, group.start, group.count, gameId, betSettings, results],
  );
  const target = targets[0] as GameResult | undefined;
  const multi = targets.length > 1;
  const names = targets.map((t) => t.participant.name).join('·');
  const item = betSettings.item;
  const playing = new Set(results.map((r) => r.participant.id));
  // This game's round is the record's last one unless the record was cleared or the day turned since
  const last = today.rounds.at(-1);
  const sameRound =
    !!last &&
    last.losers.length === targets.length &&
    last.losers.every((l, i) => l.memberId === targets[i].participant.id);
  const nowIds = new Set(sameRound ? last.losers.map((l) => l.memberId) : []);
  // Beside the card on wide screens, under the big card on phones (twice in the page, one shown); not in the image
  const tally = today.rounds.length > 0 && (
    <TodayTally record={today} members={members} playing={playing} nowIds={nowIds} />
  );

  // Celebratory fanfare & confetti once the suspense reveal is over
  const stopConfetti = useRef<() => void>(() => {});
  useEffect(() => {
    if (!isRevealed || received) return;
    sound.playVictoryFanfare();

    let raf = 0;
    try {
      const animationEnd = Date.now() + 2500;
      const colors = ['#F59E0B', '#EF4444', '#10B981', '#3B82F6', '#EC4899'];
      const frame = () => {
        confetti({ disableForReducedMotion: true, particleCount: 5, angle: 60, spread: 60, origin: { x: 0 }, colors });
        confetti({ disableForReducedMotion: true, particleCount: 5, angle: 120, spread: 60, origin: { x: 1 }, colors });
        if (Date.now() < animationEnd) raf = requestAnimationFrame(frame);
      };
      frame();
    } catch {
      // Silent catch
    }
    // Leaving the result (back to the lobby, 재경기) or opening the QR window clears the confetti still falling
    const stop = () => {
      cancelAnimationFrame(raf);
      confetti.reset();
    };
    stopConfetti.current = stop;
    return stop;
  }, [isRevealed]);

  const copyText = () => {
    if (!target) return '';
    const lines = [
      `${game.emoji} ${game.name} — ${item.name} 내기 결과`,
      multi
        ? `${item.emoji} ${resultTitle(item, targets.length)}: ${names} (${total}명 중 ${rankLabel}, ${shareLine(item, targets.length)})`
        : `${item.emoji} ${resultTitle(item)}: ${target.participant.name} (${total}명 중 ${rankLabel})`,
      thanksLine(item),
      '',
      ...results.map((r) => {
        const head = r.rank <= 3 ? MEDALS[r.rank - 1] : `${r.rank}.`;
        const quote = r.rank === 1 && r.participant.catchphrase ? ` “${r.participant.catchphrase}”` : '';
        const mark = inGroup(group, r.rank) ? ` 👈 ${item.name}` : '';
        return `${head} ${r.participant.name} · ${recordText(r)}${quote}${mark}`;
      }),
      '',
      `— ${APP_NAME}`,
    ];
    return lines.join('\n');
  };

  const targetColor = target ? colorOf(target.participant) : null;
  // 빼고 재경기 leaves out every winner of the round; two or more must stay to play again without them
  const sitOutIds = targets.map((t) => t.participant.id);
  const canSitOut = sitOutIds.length > 0 && sitOut(members, sitOutIds) !== null;
  const sitOutButton = target && (
    // Not in the shared image. data-result-up: the TV remote's up from the action bar lands here. aria-disabled, not
    // disabled: it keeps its place and its focus when it can't be used
    <button
      type="button"
      data-html2canvas-ignore
      data-result-up
      // Not on a result opened from a link: nobody plays there
      hidden={!!received}
      onClick={() => canSitOut && onReplayWithout(sitOutIds)}
      aria-disabled={!canSitOut || undefined}
      title={canSitOut ? `${names}님을 참가 멤버에서 빼고 같은 게임·내기로 바로 시작` : '빼면 1명만 남음'}
      className="mt-4 max-w-full flex items-center justify-center gap-1.5 px-4 py-2.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 rounded-xl font-bold text-sm whitespace-nowrap active:scale-95 transition-all cursor-pointer aria-disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:hover:bg-white aria-disabled:active:scale-100"
    >
      <UserMinus className="w-4 h-4 shrink-0 text-slate-500" aria-hidden />
      {/* Long names give way, the action never does */}
      <span className="min-w-0 truncate">{names}</span>
      <span className="shrink-0">빼고 재경기</span>
    </button>
  );

  return (
    <ResultShell
      headline={
        <>
          <span aria-hidden>{game.emoji}</span> {game.name} · {total}명 · {rankLabel} 당첨
        </>
      }
      hero={
        multi ? (
          <MultiHero
            targets={targets}
            total={total}
            rankLabel={rankLabel}
            item={item}
            className={isRevealed ? '' : 'invisible'}
            action={sitOutButton}
          />
        ) : (
          target &&
          targetColor && (
            // Kept in the layout but not drawn until the reveal is over, so it does not show through the cover
            <div
              className={`relative bg-gradient-to-b from-rose-100 via-white to-white border-2 border-rose-400 rounded-3xl px-5 pt-6 pb-5 text-center flex flex-col items-center shadow-md ${isRevealed ? '' : 'invisible'}`}
            >
              <p className="text-sm sm:text-base font-black text-rose-600">
                <span aria-hidden>{item.emoji}</span> {resultTitle(item)}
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
              {sitOutButton}
            </div>
          )
        )
      }
      afterHero={
        today.rounds.length > 0 && (
          <div data-html2canvas-ignore className="lg:hidden">
            {tally}
          </div>
        )
      }
      aside={tally}
      rankingTitle="전체 순위"
      ranking={
        <>
          {results.map((r) => {
            const isTarget = inGroup(group, r.rank);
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
      onOtherGame={onOtherGame}
      otherTitle="방금 한 게임 빼고 당첨 등수가 같은 무작위 게임, 같은 멤버·내기로 바로 시작"
      otherDisabledTitle={canOtherGame ? undefined : '같은 규칙의 다른 게임 없음'}
      overlayOpen={!isRevealed && !!target}
      qrShare={
        <QrShareButton
          gameId={gameId}
          results={results}
          betSettings={betSettings}
          onOpen={() => stopConfetti.current()}
        />
      }
      received={received}
    >
      {!isRevealed && target && (
        <RevealOverlay
          results={results}
          targets={targets}
          headline={`${total}명 중 ${rankLabel}`}
          item={item}
          onDone={() => setIsRevealed(true)}
        />
      )}
    </ResultShell>
  );
};

/**
 * Sizes per winner count: character box and the scale of the 80px sprite that fills it, the name size (`--name`, a
 * long name shrinks to its column), the record line and the gap between the columns
 */
const MULTI_SIZE: Record<number, { box: string; scale: string; name: string; line: string; gap: string }> = {
  2: {
    box: 'w-28 h-28 sm:w-36 sm:h-36',
    scale: 'scale-[1.4] sm:scale-[1.8]',
    name: '[--name:2.25rem]',
    line: 'text-sm',
    gap: 'gap-8',
  },
  3: {
    box: 'w-24 h-24 sm:w-32 sm:h-32',
    scale: 'scale-[1.2] sm:scale-[1.6]',
    name: '[--name:1.875rem] sm:[--name:2.25rem]',
    line: 'text-xs sm:text-sm',
    gap: 'gap-4 sm:gap-6',
  },
};

/** Big card for 2~3 winners: side by side in rank order, each with rank and record, then how they share it */
const MultiHero: React.FC<{
  targets: GameResult[];
  total: number;
  rankLabel: string;
  item: BetSettings['item'];
  className: string;
  /** Under the card (빼고 재경기) */
  action: React.ReactNode;
}> = ({ targets, total, rankLabel, item, className, action }) => {
  const k = targets.length;
  const size = MULTI_SIZE[k] ?? MULTI_SIZE[3];
  return (
    // Kept in the layout but not drawn until the reveal is over, so it does not show through the cover
    <div
      className={`relative bg-gradient-to-b from-rose-100 via-white to-white border-2 border-rose-400 rounded-3xl px-4 sm:px-5 pt-6 pb-5 text-center flex flex-col items-center shadow-md ${className}`}
    >
      <p className="text-sm sm:text-base font-black text-rose-600">
        <span aria-hidden>{item.emoji}</span> {resultTitle(item, k)}
      </p>
      <ul className={`mt-3 w-full flex justify-center ${size.gap}`}>
        {targets.map((t) => (
          // Equal columns (a container for the name size), no wider than a character with room around it
          <li
            key={t.participant.id}
            className="flex-1 basis-0 min-w-0 max-w-44 [container-type:inline-size] flex flex-col items-center"
          >
            <div className={`${size.box} flex items-center justify-center`}>
              <div className={size.scale}>
                <MemberCharacter
                  participant={t.participant}
                  isWinner={t.rank === 1}
                  showCatchphrase={false}
                  mood="sweat"
                  size="lg"
                  showDust={false}
                />
              </div>
            </div>
            <h2
              // A shrunk name keeps the full-size line height, so the record lines stay level across the columns
              className={`mt-2 ${size.name} h-[calc(var(--name)*1.25)] flex items-center font-black tracking-tight leading-tight whitespace-nowrap`}
              style={{
                color: colorOf(t.participant).ink,
                fontSize: `min(var(--name), ${(96 / Math.max(t.participant.name.length, 1)).toFixed(1)}cqw)`,
              }}
            >
              {t.participant.name}
            </h2>
            {/* On a phone the rank and the record take a line each; a long record wraps before it meets its neighbor's */}
            <p
              className={`mt-1 ${size.line} w-max max-w-[calc(100%+0.75rem)] sm:max-w-[calc(100%+1.25rem)] font-bold text-slate-600 break-keep`}
            >
              <span className="block sm:inline">{rankWord(t.rank, total)}</span>
              <span className="hidden sm:inline"> · </span>
              {recordText(t)}
            </p>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm font-bold text-slate-600">
        {total}명 중 {rankLabel} · {shareLine(item, k)}
      </p>
      <p className="mt-3 px-4 py-1.5 rounded-full bg-rose-500 text-white text-sm font-extrabold break-keep">
        {targets.map((t) => t.participant.name).join('·')}님, {thanksLine(item)}
      </p>
      {action}
    </div>
  );
};
