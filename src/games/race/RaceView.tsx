import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { GameViewProps } from '../../types';
import type { DynamicRunner, RaceRunnerState } from './engine';
import { LiveRaceSimulation } from './engine';
import { meta } from './meta';
import { MemberCharacter } from '../../components/character/MemberCharacter';
import { sound } from '../../utils/sound';
import { resolveTargetRank } from '../../utils/rank';
import { rankWord } from '../../data/betItems';
import { Trophy, Flame, Zap } from 'lucide-react';
import { characterOf, emojiOf } from '../../data/roster';
import { DangerPill, GameShell, useCountdown, useTimers } from '../shared/GameShell';
import { celebrate, useGameLoop, useLatest, usePlayers } from '../shared/hooks';
import { ClimaxCaption, PhotoFlash, PhotoFrame, useArrivalClimax } from '../shared/climax';

/** Progress (%) of the front contender that starts the slow-motion build-up */
const SLOWMO_AT = 84;
/** Lanes never grow past this, so 2–4 runners don't get giant empty lanes */
const LANE_MAX = 112;
/** MemberCharacter size="lg" box (px); the sprite is scaled from it to fit the lane */
const SPRITE_BASE = 80;

/** Finished runners first in arrival order, then by progress */
const liveOrder = (a: DynamicRunner, b: DynamicRunner) => {
  if (a.finished && b.finished) return (a.finishOrder ?? 0) - (b.finishOrder ?? 0);
  if (a.finished) return -1;
  if (b.finished) return 1;
  return b.progress - a.progress;
};

export const RaceView: React.FC<GameViewProps> = ({ participants, targetRank, onFinish, onCancel }) => {
  const { count, started } = useCountdown();
  const later = useTimers();
  const onFinishRef = useLatest(onFinish);
  const { byId, nameOf } = usePlayers(participants);

  const simRef = useRef<LiveRaceSimulation | null>(null);
  if (!simRef.current) simRef.current = new LiveRaceSimulation(participants);
  const [runnerStates, setRunnerStates] = useState<RaceRunnerState[]>(() => simRef.current!.getStates(''));
  const [currentLeaderId, setCurrentLeaderId] = useState<string>('');
  const [elapsedTime, setElapsedTime] = useState<number>(0);
  const [hasFirstWinnerCrossed, setHasFirstWinnerCrossed] = useState<boolean>(false);
  const [finished, setFinished] = useState(false);

  // Bet danger zone: who currently sits at the target rank, and who ended up there
  const [dangerId, setDangerId] = useState<string>('');
  const [dangerAlert, setDangerAlert] = useState<{ key: number; escaped: string; caught: string } | null>(null);

  const n = participants.length;
  const target = resolveTargetRank(targetRank, n);

  // Climax: build-up (slow motion) → photo finish freeze → verdict
  const climax = useArrivalClimax<DynamicRunner>({
    n,
    target,
    idOf: (r) => r.participant.id,
    nameOf: (r) => r.participant.name,
    isFinished: (r) => r.finished,
    orderOf: (r) => r.finishOrder,
    aheadOf: (r) => r.progress,
    isNear: (front) => front.progress >= SLOWMO_AT,
    isClose: (up) => 100 - up.progress < 1.6,
    slowScale: { normal: 0.3, reduced: 0.45 },
    lerpRate: 7,
    snapOnVerdict: true,
    photoSub: '결승선 통과 순서 확인 중',
  });
  const { ctl } = climax;
  const targetLockedId = climax.lockedId;

  // Lane size → sprite size
  const lanesRef = useRef<HTMLDivElement>(null);
  const [laneH, setLaneH] = useState(64);

  const loop = useRef({ prevLeader: '', prevDanger: '', lastDangerSound: 0, firstFinished: false, finishing: false });

  // the starting whistle goes with GO
  useEffect(() => {
    if (count === 0) sound.playWhistle();
  }, [count]);

  useEffect(() => {
    if (!dangerAlert) return;
    const t = setTimeout(() => setDangerAlert(null), 1000);
    return () => clearTimeout(t);
  }, [dangerAlert]);

  // the verdict replaces any 역전 alert still on screen
  useEffect(() => {
    if (climax.stage === 'verdict') setDangerAlert(null);
  }, [climax.stage]);

  useLayoutEffect(() => {
    const el = lanesRef.current;
    if (!el) return;
    const measure = () => {
      const gap = n > 8 ? 4 : 8;
      const h = (el.clientHeight - gap * Math.max(0, n - 1)) / Math.max(1, n);
      setLaneH(Math.max(16, Math.min(LANE_MAX, Math.floor(h))));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [n]);

  const finishRace = (sim: LiveRaceSimulation) => {
    const L = loop.current;
    if (L.finishing) return;
    L.finishing = true;
    setFinished(true);
    sound.playVictoryFanfare();
    later(() => onFinishRef.current(sim.getFinalResults()), 1600);
  };

  // Main racing loop
  useGameLoop(
    (realDt, timestamp) => {
      const sim = simRef.current!;
      const L = loop.current;
      if (L.finishing) return;

      // ---- photo finish freeze: nothing moves, then the verdict ----
      const photo = ctl.photoStep(timestamp);
      if (photo === 'hold') return;
      if (photo === 'verdict' && sim.isFinished) {
        finishRace(sim);
        return;
      }
      if (sim.isFinished) return;

      // ---- build-up: the next arrival settles the bet rank and the front contender nears the line ----
      ctl.build(timestamp, [...sim.runners].sort(liveOrder));
      const timeScale = ctl.timeScale(timestamp, realDt);

      const { newlyFinished, leaderId, allDone } = sim.update(realDt * timeScale);

      setElapsedTime(sim.elapsedSeconds);
      setCurrentLeaderId(leaderId);
      const states = sim.getStates(leaderId);
      setRunnerStates(states);

      const danger = states.find((s) => (s.finished ? s.finalRank : s.currentRank) === target);
      const nextDangerId = danger ? danger.participantId : '';
      let dangerSwapped = false;
      if (nextDangerId !== L.prevDanger) {
        const prevDangerId = L.prevDanger;
        if (prevDangerId && nextDangerId && !danger?.finished && sim.elapsedSeconds > 1.5 && ctl.is('none')) {
          setDangerAlert({ key: timestamp, escaped: nameOf(prevDangerId), caught: nameOf(nextDangerId) });
          if (timestamp - L.lastDangerSound > 350) {
            L.lastDangerSound = timestamp;
            sound.playDangerSwap();
            dangerSwapped = true;
          }
        }
        L.prevDanger = nextDangerId;
        setDangerId(nextDangerId);
      }

      if (leaderId && leaderId !== L.prevLeader && L.prevLeader !== '' && !dangerSwapped) {
        sound.playWhoosh();
      }
      L.prevLeader = leaderId;

      for (const r of newlyFinished) {
        if (r.finishOrder === 1 && !L.firstFinished) {
          L.firstFinished = true;
          setHasFirstWinnerCrossed(true);
          // no confetti when this very arrival is the one being photo-checked
          if (ctl.decisive === 1 && ctl.is('build')) sound.playFinishLine(true);
          else
            celebrate({
              particles: 80,
              spread: 70,
              colors: ['#F59E0B', '#EF4444', '#10B981', '#3B82F6', '#EC4899'],
              fanfare: () => sound.playFinishLine(true),
            });
        } else {
          sound.playFinishLine(false);
        }

        // A lone runner: nothing to decide, just mark it
        if (ctl.decisive === 0 && r.finishOrder === target) ctl.lock(r.participant.id);

        // The deciding arrival: freeze for the photo, reveal after
        ctl.arrive(timestamp, r, sim.runners);
      }

      if (allDone && !ctl.is('photo')) finishRace(sim);
    },
    count < 0, // runners set off once the GO overlay is gone, so the start is seen
    0.08,
  );

  const racing = started && !finished;
  const phase = finished ? 'FINISHED' : started ? 'RACING' : 'COUNTDOWN';
  const leaderRunner = byId.get(currentLeaderId);
  const finishedCount = runnerStates.filter((r) => r.finished).length;
  const dangerRunner = byId.get(targetLockedId || dangerId);
  const stage = climax.stage;
  const contenders = climax.contenders;
  const spotlight = stage === 'build' || stage === 'photo';
  const slowmo = spotlight;

  // Lane layout from the measured lane height
  const roomy = laneH >= 72;
  const spritePx = Math.round(Math.max(16, Math.min(84, roomy ? laneH - 22 : laneH - 6)));
  const spriteScale = spritePx / SPRITE_BASE;
  const nameSize = laneH >= 56 ? 'text-sm sm:text-lg' : laneH >= 40 ? 'text-xs sm:text-base' : 'text-xs';
  const gapClass = n > 8 ? 'gap-1' : 'gap-2';

  return (
    <GameShell
      game={meta}
      count={count}
      goText="달려라 간식들!"
      elapsed={elapsedTime}
      onCancel={onCancel}
      status={
        <>
          <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">
            완주 <span className="text-emerald-600 font-extrabold">{finishedCount}</span> / {n}명
          </span>
          {slowmo && (
            <span className="px-2 py-0.5 rounded-md bg-slate-900 text-amber-300 text-[10px] sm:text-xs font-black tracking-wide">
              슬로모션
            </span>
          )}
          {leaderRunner && racing && !hasFirstWinnerCrossed && (
            <span className="hidden sm:flex items-center gap-1.5 px-3 py-1 bg-gradient-to-r from-amber-400/20 to-orange-400/20 border border-amber-300 rounded-full text-xs font-bold text-amber-900">
              <Flame className="w-3.5 h-3.5 text-orange-500" aria-hidden />
              <span>현재 선두</span>
              <span className="font-black text-orange-700">{leaderRunner.name}</span>
            </span>
          )}
          {hasFirstWinnerCrossed && !finished && (
            <span className="hidden sm:flex items-center gap-1.5 px-3 py-1 bg-emerald-100 text-emerald-900 border border-emerald-300 rounded-full text-xs font-bold">
              <Trophy className="w-3.5 h-3.5 text-amber-500" aria-hidden />
              <span>1위 결승선 통과 · 나머지 순위 결정 중</span>
            </span>
          )}
        </>
      }
      danger={
        dangerRunner && started && stage !== 'photo' ? (
          dangerAlert && !targetLockedId ? (
            <DangerPill
              key={dangerAlert.key}
              locked
              label={`역전! ${dangerAlert.escaped} 탈출 →`}
              name={`${dangerAlert.caught} 위험`}
            />
          ) : (
            <DangerPill
              locked={!!targetLockedId}
              label={targetLockedId ? '당첨 확정:' : `${rankWord(target, n)} 위험:`}
              name={dangerRunner.name}
            />
          )
        ) : null
      }
    >
      {/* Main Track Arena: a zero basis so the lanes fit the screen instead of stretching the page */}
      <div
        className={`w-full flex-1 basis-0 min-h-[340px] p-1.5 sm:p-3 rounded-3xl border-2 shadow-inner flex flex-col gap-1.5 relative overflow-hidden transition-[background-color,border-color] duration-500 ${
          spotlight ? 'bg-slate-800 border-slate-900' : 'bg-amber-100/60 border-amber-300/80'
        }`}
        style={stage === 'photo' ? { filter: 'grayscale(0.85) contrast(1.15)' } : undefined}
      >
        {/* Track header markers */}
        <div
          className={`relative w-full h-5 shrink-0 flex items-center text-[10px] sm:text-xs font-bold border-b pb-1 px-2 ${
            spotlight ? 'text-slate-400 border-slate-600' : 'text-slate-400 border-amber-300/60'
          }`}
        >
          <div className="w-24 sm:w-40 shrink-0 text-slate-500">참가자 · 실시간 순위</div>
          <div className="relative flex-1 h-full">
            <span className="absolute left-0">출발</span>
            <span className="absolute left-1/2 -translate-x-1/2">반환점</span>
            <span className="absolute right-3 sm:right-5 font-black text-rose-600">FINISH</span>
          </div>
        </div>

        {/* Lanes */}
        <div ref={lanesRef} className={`flex-1 min-h-0 flex flex-col justify-center-safe ${gapClass}`}>
          {participants.map((p, idx) => {
            const state = runnerStates.find((r) => r.participantId === p.id);
            const progress = state ? state.progress : 0;
            const isFinished = state ? state.finished : false;
            const finalRank = state ? state.finalRank : undefined;
            const currentRank = state ? state.currentRank : idx + 1;
            const isLeader = state ? state.isLeader : false;
            const isSurging = state ? state.isSurging : false;
            const isDanger = p.id === dangerId && !isFinished && phase === 'RACING' && !targetLockedId;
            const isTargetLocked = p.id === targetLockedId;
            const isContender = spotlight && contenders.includes(p.id);
            // during the photo check the contenders' ranks stay hidden until the verdict
            const sealed = stage === 'photo' && isContender;
            const dimmed = spotlight && !isContender;

            // 0% at the start line, 85% at the finish line (sprite box sits left of the line)
            const leftPercent = Math.min(88, Math.max(0, progress * 0.85));

            const badge = sealed
              ? null
              : isDanger
                ? { text: '💸 위험', cls: 'bg-rose-600 text-white' }
                : isLeader && !isFinished
                  ? { text: '👑 1위', cls: 'bg-amber-500 text-white' }
                  : null;

            return (
              <div
                key={p.id}
                style={{ height: laneH }}
                className={`relative shrink-0 flex items-center rounded-xl sm:rounded-2xl border transition-[opacity,background-color] duration-300 ${
                  dimmed ? 'opacity-30' : ''
                } ${
                  isContender
                    ? 'bg-amber-50 border-amber-400 ring-4 ring-amber-300 z-10'
                    : isTargetLocked
                      ? 'bg-rose-100 border-rose-500 shadow-md ring-2 ring-rose-400 animate-shake'
                      : isDanger
                        ? 'bg-rose-50 border-rose-400 shadow-md ring-2 ring-rose-300'
                        : isLeader && !isFinished
                          ? 'bg-amber-100/90 border-amber-400 shadow-md ring-1 ring-amber-300'
                          : isFinished
                            ? 'bg-slate-100/80 border-slate-300'
                            : 'bg-white/90 border-amber-200/80'
                }`}
              >
                {/* Left: rank + name */}
                <div className="w-24 sm:w-40 h-full flex items-center gap-1.5 sm:gap-2 px-1.5 sm:px-3 bg-amber-50/90 rounded-l-xl sm:rounded-l-2xl border-r border-amber-200 shrink-0">
                  <div
                    className={`w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center text-xs sm:text-sm font-black shrink-0 shadow-xs ${
                      isTargetLocked
                        ? 'bg-rose-600 text-white'
                        : isLeader
                          ? 'bg-amber-500 text-white ring-2 ring-amber-300'
                          : currentRank === 2
                            ? 'bg-slate-300 text-slate-800'
                            : currentRank === 3
                              ? 'bg-amber-700 text-amber-50'
                              : 'bg-amber-200 text-amber-800'
                    }`}
                  >
                    {sealed ? '?' : isFinished && finalRank !== undefined ? finalRank : currentRank}
                  </div>
                  <div className="min-w-0 leading-tight text-left">
                    <div className={`${nameSize} font-black text-slate-900 truncate`}>
                      {laneH < 44 && <span aria-hidden>{emojiOf(p)} </span>}
                      {p.name}
                    </div>
                    {laneH >= 44 && (
                      <div className="text-[10px] sm:text-xs text-slate-500 font-medium truncate">
                        {emojiOf(p)} {characterOf(p).name}
                      </div>
                    )}
                  </div>
                </div>

                {/* Lane body */}
                <div className="relative flex-1 h-full overflow-hidden flex items-center">
                  <div className="absolute inset-0 pointer-events-none flex">
                    <div className="w-1/4 border-r border-dashed border-amber-200/80 h-full" />
                    <div className="w-1/4 border-r border-dashed border-amber-300/80 h-full" />
                    <div className="w-1/4 border-r border-dashed border-amber-200/80 h-full" />
                    <div className="w-1/4 h-full" />
                  </div>

                  {/* Finish line */}
                  <div className="absolute right-3 sm:right-5 top-0 bottom-0 w-3 checkered-pattern border-x border-slate-700/30 opacity-70" />

                  {/* Runner */}
                  <div
                    className="absolute top-1/2 -translate-y-1/2 z-10 flex flex-col items-center"
                    style={{ left: `${leftPercent}%` }}
                  >
                    {roomy && (
                      <div
                        className={`text-[10px] sm:text-xs font-extrabold px-1.5 rounded-md shadow-xs whitespace-nowrap mb-0.5 flex items-center gap-0.5 ${
                          badge
                            ? badge.cls
                            : isSurging && !isFinished
                              ? 'bg-rose-500 text-white'
                              : isFinished
                                ? 'bg-slate-700 text-white'
                                : 'bg-white/95 text-slate-800 border border-slate-200'
                        }`}
                      >
                        <span>{p.name}</span>
                        {badge && <span>{badge.text}</span>}
                        {!badge && isSurging && !isFinished && (
                          <span className="flex items-center text-amber-200">
                            <Zap className="w-2.5 h-2.5 fill-current" aria-hidden /> 스퍼트
                          </span>
                        )}
                      </div>
                    )}
                    <div className="relative" style={{ width: spritePx, height: spritePx }}>
                      <div
                        className="absolute left-0 top-0 origin-top-left"
                        style={{ transform: `scale(${spriteScale})`, width: SPRITE_BASE, height: SPRITE_BASE }}
                      >
                        <MemberCharacter
                          participant={p}
                          isRunning={phase === 'RACING' && !isFinished && stage !== 'photo'}
                          isLeader={isLeader && !isFinished}
                          isWinner={finalRank === 1}
                          mood={
                            isTargetLocked
                              ? 'shock'
                              : finalRank === 1
                                ? 'happy'
                                : isDanger && !isFinished
                                  ? 'sweat'
                                  : 'normal'
                          }
                          size="lg"
                          showDust={phase === 'RACING' && !isFinished && stage !== 'photo'}
                        />
                      </div>
                      {!roomy && badge && (
                        <span
                          className={`absolute -top-1 left-full -ml-2 text-[9px] sm:text-[11px] font-black px-1 rounded whitespace-nowrap shadow-xs ${badge.cls}`}
                        >
                          {badge.text}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Rank stamp */}
                  {isFinished && finalRank !== undefined && !sealed && (
                    <div className="absolute top-1/2 -translate-y-1/2 z-20" style={{ right: 'calc(15% + 6px)' }}>
                      <div
                        className={`flex items-center gap-1 px-2 sm:px-2.5 py-0.5 rounded-lg sm:rounded-xl font-black text-xs sm:text-sm shadow-md border whitespace-nowrap ${
                          isTargetLocked
                            ? 'bg-rose-600 text-white border-rose-700 ring-2 ring-rose-300'
                            : finalRank === 1
                              ? 'bg-amber-400 text-amber-950 border-amber-500 ring-2 ring-amber-300'
                              : finalRank === 2
                                ? 'bg-slate-200 text-slate-800 border-slate-400'
                                : finalRank === 3
                                  ? 'bg-amber-700 text-amber-50 border-amber-800'
                                  : 'bg-white/95 text-slate-700 border-slate-300'
                        }`}
                      >
                        {isTargetLocked
                          ? `💸 ${finalRank}위 당첨`
                          : finalRank === 1
                            ? '🥇 1위 완주'
                            : `${finalRank}위 완주`}
                        {laneH >= 40 && (
                          <span className="hidden sm:inline text-[10px] font-normal opacity-80">
                            ({state?.finishTime}s)
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {stage === 'photo' && <PhotoFrame />}
        <PhotoFlash fireKey={climax.flashKey} />
      </div>

      {climax.caption && <ClimaxCaption info={climax.caption} className="top-2 sm:top-3" />}
    </GameShell>
  );
};
