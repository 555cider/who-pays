import React, { useState } from 'react';
import { Bot, Frown, Handshake, Sparkles, Trophy } from 'lucide-react';
import { APP_NAME } from '../brand';
import { MEMBER_COLORS } from '../data/roster';
import { CharacterSprite } from '../components/character/MemberCharacter';
import { ResultShell } from '../components/result/ResultShell';
import { BoardGameId, getBoardGame } from './registry';
import type { BoardResult, BoardStanding, Team } from './types';

/** Games played today by the same teams in the same game, kept in memory only */
export interface BoardSeries {
  games: number;
  /** Wins per team seat (`Team.index`) */
  wins: Record<number, number>;
}

interface BoardResultViewProps {
  gameId: BoardGameId;
  result: BoardResult;
  /** Shown from the second game with the same teams */
  series?: BoardSeries;
  onPlayAgain: () => void;
  onChangeTeams: () => void;
}

const MEDALS = ['🥇', '🥈', '🥉'];

const memberNames = (t: Team) => (t.members.length ? t.members.map((m) => m.name).join(' · ') : '컴퓨터');
/** The computer's team goes by 「컴퓨터」, not by its seat color */
const displayName = (t: Team) => (t.members.length ? t.name : '컴퓨터');

/** What the last team says on the result card */
export const LOSER_LINES = [
  '다음 판은 진짜 다릅니다',
  '연습 경기였습니다',
  '봐준 겁니다, 진짜로',
  '졌지만 잘 싸웠다',
  '한 판만 더 해요',
  '오늘 컨디션이 좀…',
  '아, 이게 지네',
  '인정합니다, 오늘은 졌습니다',
  '복수는 다음 판에서',
  '운이 안 따랐을 뿐',
] as const;
/** …and what the computer says when it loses */
export const COMPUTER_LOSER_LINES = [
  '다시 계산해 보겠습니다',
  '계산 착오가 있었습니다',
  '오류가 발생했습니다',
  '업데이트하고 오겠습니다',
] as const;

/** Teams in last place, or none when every team shares first place (a draw) */
export function lastPlace(standings: readonly BoardStanding[]): BoardStanding[] {
  const worst = Math.max(...standings.map((s) => s.rank));
  return worst > 1 ? standings.filter((s) => s.rank === worst) : [];
}

/** One line per losing team, from its pool, no line twice */
export function pickLines(teams: readonly Team[], random: () => number = Math.random): string[] {
  const left = { people: [...LOSER_LINES] as string[], computer: [...COMPUTER_LOSER_LINES] as string[] };
  return teams.map((t) => {
    const pool = t.members.length ? left.people : left.computer;
    return pool.splice(Math.floor(random() * pool.length), 1)[0] ?? '';
  });
}

/** A team's faces: member sprites, or the computer */
const Faces: React.FC<{ team: Team; className: string }> = ({ team, className }) =>
  team.members.length ? (
    <>
      {team.members.map((m) => (
        <CharacterSprite
          key={m.id}
          character={m.character}
          color={m.color}
          accessory={m.accessory}
          className={className}
        />
      ))}
    </>
  ) : (
    <span className={`${className} flex items-center justify-center rounded-lg bg-slate-100`}>
      <Bot className="w-2/3 h-2/3 text-slate-500" aria-hidden />
    </span>
  );

/** Final ranking of a board game: the winning team (or a draw), team rows, records and highlights. No bet. */
export const BoardResultView: React.FC<BoardResultViewProps> = ({
  gameId,
  result,
  series,
  onPlayAgain,
  onChangeTeams,
}) => {
  const game = getBoardGame(gameId);
  const { standings, highlights = [] } = result;
  const winners = standings.filter((s) => s.rank === 1);
  const draw = winners.length !== 1;
  const winner = draw ? null : winners[0];
  const people = standings.reduce((n, s) => n + s.team.members.length, 0);
  const vsComputer = standings.some((s) => !s.team.members.length);
  // One player against the computer: the card speaks from the player's side
  const human = vsComputer ? standings.find((s) => s.team.members.length) : undefined;
  const humanLost = !!human && !!winner && winner !== human;

  const losers = lastPlace(standings);
  // Picked once per result screen (a rematch remounts it)
  const [lines] = useState(() => pickLines(losers.map((s) => s.team)));

  const copyText = () =>
    [
      `${game.emoji} ${game.name} 결과`,
      !winner
        ? '🤝 무승부'
        : human
          ? `${humanLost ? '😵' : '🏆'} ${memberNames(human.team)} ${humanLost ? '패배' : '승리'} (컴퓨터 상대)`
          : `🏆 ${winner.team.name} 승리 (${memberNames(winner.team)})`,
      ...losers.map((s, i) => `💬 ${displayName(s.team)}: “${lines[i]}”`),
      '',
      ...standings.map((s) => {
        const head = draw && s.rank === 1 ? '공동' : s.rank <= 3 ? MEDALS[s.rank - 1] : `${s.rank}.`;
        return `${head} ${s.team.name} · ${s.record} (${memberNames(s.team)})`;
      }),
      ...(highlights.length ? ['', ...highlights.map((h) => `· ${h}`)] : []),
      '',
      `— ${APP_NAME}`,
    ].join('\n');

  const hero = humanLost ? (
    <LoserHero
      team={human.team}
      line={winner.record ? `컴퓨터 승리 · ${winner.record}` : '컴퓨터 승리'}
      quote={lines[0]}
    />
  ) : winner ? (
    <WinnerHero
      team={winner.team}
      solo={!!human}
      line={
        human
          ? winner.record || '컴퓨터 상대 승리'
          : `${standings.length}팀 중 1위${winner.record ? ` · ${winner.record}` : ''}`
      }
    />
  ) : (
    <DrawHero
      teams={winners.map((s) => s.team)}
      line={winners.every((s) => s.record === winners[0].record) ? winners[0]?.record : undefined}
    />
  );

  return (
    <ResultShell
      headline={
        <>
          <span aria-hidden>{game.emoji}</span> {game.name} ·{' '}
          {vsComputer ? '컴퓨터 상대' : `${standings.length}팀 · ${people}명`}
        </>
      }
      hero={hero}
      afterHero={
        <>
          {/* The losing player already speaks in the hero */}
          {!humanLost &&
            losers.map((s, i) => (
              <LoserLine key={s.team.index} team={s.team} quote={lines[i]} last={standings.length > 2} />
            ))}
          {series && series.games > 1 && <SeriesLine series={series} teams={standings.map((s) => s.team)} />}
        </>
      }
      rankingTitle="최종 순위"
      ranking={standings.map((s) => {
        const c = MEMBER_COLORS[s.team.color];
        return (
          <li key={s.team.index} className="flex items-center gap-3 px-3 sm:px-5 py-2.5">
            <span className="w-8 text-center shrink-0">
              {draw && s.rank === 1 ? (
                <span className="text-sm font-black text-slate-500">공동</span>
              ) : s.rank <= 3 ? (
                <span className="text-2xl" role="img" aria-label={`${s.rank}위`}>
                  {MEDALS[s.rank - 1]}
                </span>
              ) : (
                <span className="text-sm font-black text-slate-500 tabular-nums">{s.rank}</span>
              )}
            </span>
            <span className="min-w-0 flex-1 flex flex-col gap-1">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: c.solid }} />
                <span className="text-sm sm:text-base font-black" style={{ color: c.ink }}>
                  {s.team.name}
                </span>
              </span>
              <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                <span className="flex -space-x-1.5 shrink-0">
                  <Faces team={s.team} className="w-6 h-6" />
                </span>
                <span className="text-xs font-semibold text-slate-500">{memberNames(s.team)}</span>
              </span>
            </span>
            <span className="text-xs sm:text-sm font-bold text-slate-600 tabular-nums text-right shrink-0">
              {s.record}
            </span>
          </li>
        );
      })}
      afterRanking={
        highlights.length > 0 && (
          <div className="bg-white rounded-2xl border border-amber-200/80 px-4 sm:px-5 py-3">
            <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
              <Sparkles className="w-4 h-4 text-amber-500" aria-hidden />
              명장면
            </h3>
            <ul className="mt-2 pl-[1.375rem] flex flex-col gap-1 text-sm font-semibold text-slate-700 list-disc marker:text-slate-300">
              {highlights.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          </div>
        )
      }
      copyText={copyText}
      fileTag={game.id}
      playAgainLabel={`${game.name} 재경기`}
      playAgainTitle="같은 팀으로 한 판 더"
      onPlayAgain={onPlayAgain}
      changeTitle="멤버·팀·게임 변경"
      onChangeSettings={onChangeTeams}
    />
  );
};

/** `solo`: the player who beat the computer goes by their own name, like 패배 does */
const WinnerHero: React.FC<{ team: Team; line: string; solo?: boolean }> = ({ team, line, solo }) => {
  const c = MEMBER_COLORS[team.color];
  return (
    <div
      className="relative border-2 rounded-3xl px-5 pt-6 pb-5 text-center flex flex-col items-center shadow-md"
      style={{ borderColor: c.solid, backgroundImage: `linear-gradient(to bottom, ${c.soft}, #fff 55%, #fff)` }}
    >
      <p className="flex items-center gap-1.5 text-sm sm:text-base font-black" style={{ color: c.ink }}>
        <Trophy className="w-5 h-5" aria-hidden />
        승리
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-x-1 gap-y-2 max-w-md">
        {team.members.length ? (
          team.members.map((m) => (
            <div key={m.id} className={`flex flex-col items-center ${solo ? 'w-20' : 'w-16'}`}>
              <CharacterSprite
                character={m.character}
                color={m.color}
                accessory={m.accessory}
                mood="happy"
                crown
                className={solo ? 'w-20 h-20' : 'w-14 h-14'}
              />
              {!solo && (
                <span className="mt-1 text-xs font-extrabold text-slate-700 truncate max-w-full">{m.name}</span>
              )}
            </div>
          ))
        ) : (
          <Faces team={team} className="w-14 h-14" />
        )}
      </div>
      <h2 className="mt-3 text-4xl sm:text-5xl font-black tracking-tight" style={{ color: c.ink }}>
        {solo ? memberNames(team) : displayName(team)}
      </h2>
      <p className="mt-2 text-sm font-bold text-slate-600">{line}</p>
    </div>
  );
};

const DrawHero: React.FC<{ teams: Team[]; line?: string }> = ({ teams, line }) => (
  <div className="relative bg-gradient-to-b from-slate-100 via-white to-white border-2 border-slate-300 rounded-3xl px-5 pt-6 pb-5 text-center flex flex-col items-center shadow-md">
    <p className="flex items-center gap-1.5 text-sm sm:text-base font-black text-slate-600">
      <Handshake className="w-5 h-5" aria-hidden />
      무승부
    </p>
    <div className="mt-4 w-full max-w-md flex items-center justify-center gap-2 sm:gap-4">
      {teams.map((t, i) => (
        <React.Fragment key={t.index}>
          {i > 0 && <span className="text-lg font-black text-slate-300">vs</span>}
          <div className="flex-1 min-w-0 flex flex-col items-center gap-1.5">
            <div className="flex flex-wrap justify-center gap-0.5 max-w-[7.5rem] sm:max-w-[10rem]">
              <Faces team={t} className="w-9 h-9 sm:w-10 sm:h-10" />
            </div>
            <span
              className="text-2xl sm:text-3xl font-black whitespace-nowrap"
              style={{ color: MEMBER_COLORS[t.color].ink }}
            >
              {displayName(t)}
            </span>
          </div>
        </React.Fragment>
      ))}
    </div>
    {line && <p className="mt-3 text-sm font-bold text-slate-600">{line}</p>}
  </div>
);

/** The player who lost to the computer: sweating faces, 패배 and their one line */
const LoserHero: React.FC<{ team: Team; line: string; quote: string }> = ({ team, line, quote }) => (
  <div className="relative bg-gradient-to-b from-slate-100 via-white to-white border-2 border-slate-300 rounded-3xl px-5 pt-6 pb-5 text-center flex flex-col items-center shadow-md">
    <p className="flex items-center gap-1.5 text-sm sm:text-base font-black text-slate-600">
      <Frown className="w-5 h-5" aria-hidden />
      패배
    </p>
    <Quote text={quote} className="mt-4" />
    <div className="mt-3 flex flex-wrap justify-center gap-1">
      {team.members.map((m) => (
        <CharacterSprite
          key={m.id}
          character={m.character}
          color={m.color}
          accessory={m.accessory}
          mood="sweat"
          className="w-20 h-20"
        />
      ))}
    </div>
    <h2
      className="mt-2 text-4xl sm:text-5xl font-black tracking-tight"
      style={{ color: MEMBER_COLORS[team.color].ink }}
    >
      {memberNames(team)}
    </h2>
    <p className="mt-2 text-sm font-bold text-slate-600">{line}</p>
  </div>
);

/** The last team's reaction under the winner: sweating faces and one line */
const LoserLine: React.FC<{ team: Team; quote: string; last: boolean }> = ({ team, quote, last }) => {
  const c = MEMBER_COLORS[team.color];
  return (
    <div className="flex items-center gap-3 sm:gap-4 bg-white border border-slate-200 rounded-2xl px-4 sm:px-5 py-3">
      <div className="flex -space-x-2 shrink-0">
        {team.members.length ? (
          team.members.map((m) => (
            <CharacterSprite
              key={m.id}
              character={m.character}
              color={m.color}
              accessory={m.accessory}
              mood="sweat"
              className="w-11 h-11 sm:w-12 sm:h-12"
            />
          ))
        ) : (
          <Faces team={team} className="w-11 h-11 sm:w-12 sm:h-12" />
        )}
      </div>
      <div className="min-w-0 flex flex-col items-start gap-1">
        <span className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
          <span className="w-2.5 h-2.5 rounded-full" style={{ background: c.solid }} />
          <span className="font-black" style={{ color: team.members.length ? c.ink : undefined }}>
            {displayName(team)}
          </span>
          {last ? '꼴찌' : '패배'}
        </span>
        <Quote text={quote} />
      </div>
    </div>
  );
};

/** A speech bubble */
const Quote: React.FC<{ text: string; className?: string }> = ({ text, className = '' }) => (
  <p
    className={`max-w-full bg-white border-2 border-slate-300 rounded-2xl px-3 py-1 text-sm sm:text-base font-black text-slate-800 break-keep ${className}`}
  >
    “{text}”
  </p>
);

const SeriesLine: React.FC<{ series: BoardSeries; teams: Team[] }> = ({ series, teams }) => (
  <div className="flex items-center justify-center flex-wrap gap-x-3 gap-y-1 text-sm">
    <span className="text-xs font-bold text-slate-500">오늘 전적 · {series.games}판</span>
    {[...teams]
      .sort((a, b) => a.index - b.index)
      .map((t) => (
        <span key={t.index} className="flex items-center gap-1.5 font-extrabold text-slate-800">
          <span className="w-2.5 h-2.5 rounded-full" style={{ background: MEMBER_COLORS[t.color].solid }} />
          {t.name} <span className="tabular-nums">{series.wins[t.index] ?? 0}승</span>
        </span>
      ))}
  </div>
);
