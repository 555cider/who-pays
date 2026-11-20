import { Participant, GameResult } from '../../types';

export interface RaceRunnerState {
  participantId: string;
  progress: number; // 0 to 100%
  finished: boolean;
  finishTime?: number; // seconds
  finalRank?: number; // 1 to N
  currentRank: number; // dynamically computed live position
  isLeader: boolean;
  isSurging: boolean;
}
import { rand, Rng } from '../../utils/random';

export interface DynamicRunner {
  participant: Participant;
  progress: number; // 0 to 100%
  baseSpeed: number; // % per second (approx 8.0)
  currentSpeed: number;
  burstTimer: number; // countdown until next speed fluctuation
  burstMultiplier: number; // 0.7 ~ 1.45
  isSurging: boolean;
  finished: boolean;
  finishTime?: number;
  finishOrder?: number;
}

/**
 * LiveRaceSimulation
 * Implements exciting "엎치락뒤치락" (dynamic comebacks & overtakes)
 * Keeps runners competitive, exchanging leads throughout the race,
 * with a climactic final sprint at the finish line!
 */
export class LiveRaceSimulation {
  public runners: DynamicRunner[];
  public elapsedSeconds: number = 0;
  public isFinished: boolean = false;
  private nextFinishOrder: number = 1;

  constructor(
    participants: Participant[],
    private readonly rng: Rng = rand,
  ) {
    // Initialize runners with higher base speeds (~15.2 to 16.5 %/s)
    // Over a 100% track, the race finishes strictly within 6.0 ~ 7.8 seconds (< 8s)!
    this.runners = participants.map((p) => {
      const baseSpeed = 15.2 + this.rng() * 1.3;
      return {
        participant: p,
        progress: 0,
        baseSpeed,
        currentSpeed: baseSpeed,
        burstTimer: 0.3 + this.rng() * 0.7,
        burstMultiplier: 0.95 + this.rng() * 0.25,
        isSurging: false,
        finished: false,
      };
    });
  }

  /**
   * Advance simulation by dt seconds (called ~60 times per second)
   */
  public update(dt: number): {
    newlyFinished: DynamicRunner[];
    leaderId: string;
    allDone: boolean;
  } {
    // Clamp dt to avoid huge jumps on tab switch/lag
    const clampedDt = Math.min(0.06, Math.max(0.001, dt));
    this.elapsedSeconds += clampedDt;
    const newlyFinished: DynamicRunner[] = [];

    // Compute average progress of unfinished runners to maintain tight pack drama
    const unfinished = this.runners.filter((r) => !r.finished);
    const avgProgress =
      unfinished.length > 0 ? unfinished.reduce((sum, r) => sum + r.progress, 0) / unfinished.length : 100;

    for (const runner of this.runners) {
      if (runner.finished) continue;

      // Update burst timer with rapid turnaround for exciting overtakes
      runner.burstTimer -= clampedDt;

      if (runner.burstTimer <= 0) {
        // Quick burst intervals (0.4 ~ 0.8s) for fast-paced comebacks within 8 seconds
        runner.burstTimer = 0.4 + this.rng() * 0.45;

        // Dynamic overtakes & comebacks logic:
        const isTrailing = runner.progress < avgProgress - 2.5;
        const isLeading = runner.progress > avgProgress + 3.0;

        let surgeChance = 0.4;
        if (isTrailing) surgeChance = 0.72; // High comeback probability!
        if (isLeading) surgeChance = 0.18; // Leader can get tired, enabling overtakes!

        // Final sprint boost near the end
        if (runner.progress > 70) {
          surgeChance = 0.55;
        }

        const willSurge = this.rng() < surgeChance;
        runner.isSurging = willSurge;

        if (willSurge) {
          // Surge forward! (1.20x to 1.45x speed)
          runner.burstMultiplier = 1.2 + this.rng() * 0.28;
        } else {
          // Normal/cruising pace
          runner.burstMultiplier = 0.78 + this.rng() * 0.25;
        }
      }

      // Smooth current speed toward target burst speed
      const targetSpeed = runner.baseSpeed * runner.burstMultiplier;
      runner.currentSpeed += (targetSpeed - runner.currentSpeed) * Math.min(1, clampedDt * 5.5);

      // Move forward strictly monotonically
      runner.progress += runner.currentSpeed * clampedDt;

      // Check finish line (100%)
      if (runner.progress >= 100) {
        // Back out the exact crossing moment from the overshoot, so same-frame finishes
        // are ordered by who actually crossed first (not by participant list order)
        const overshoot = runner.progress - 100;
        const crossTime =
          runner.currentSpeed > 0 ? this.elapsedSeconds - overshoot / runner.currentSpeed : this.elapsedSeconds;
        runner.progress = 100;
        runner.finished = true;
        runner.finishTime = crossTime;
        runner.isSurging = false;
        newlyFinished.push(runner);
      }
    }

    // Assign finish order by exact crossing time (random tie-break for exact equality)
    newlyFinished
      .map((runner) => ({ runner, tieBreak: this.rng() }))
      .sort((a, b) => a.runner.finishTime! - b.runner.finishTime! || a.tieBreak - b.tieBreak)
      .forEach(({ runner }) => {
        runner.finishOrder = this.nextFinishOrder++;
        runner.finishTime = parseFloat(runner.finishTime!.toFixed(2));
      });
    newlyFinished.sort((a, b) => a.finishOrder! - b.finishOrder!);

    // Determine current leader (first to cross or highest progress)
    const sorted = [...this.runners].sort((a, b) => {
      if (a.finished && b.finished) {
        return (a.finishOrder || 0) - (b.finishOrder || 0);
      }
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });

    const leaderId = sorted.length > 0 ? sorted[0].participant.id : '';
    const allDone = this.runners.every((r) => r.finished);
    this.isFinished = allDone;

    return {
      newlyFinished,
      leaderId,
      allDone,
    };
  }

  /**
   * Format runner states for React UI
   */
  public getStates(currentLeaderId: string): RaceRunnerState[] {
    // Sort to determine live real-time ranks
    const sorted = [...this.runners].sort((a, b) => {
      if (a.finished && b.finished) {
        return (a.finishOrder || 0) - (b.finishOrder || 0);
      }
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });

    const rankMap = new Map<string, number>();
    sorted.forEach((r, idx) => {
      rankMap.set(r.participant.id, idx + 1);
    });

    return this.runners.map((r) => ({
      participantId: r.participant.id,
      progress: Math.min(100, Math.max(0, r.progress)),
      finished: r.finished,
      finishTime: r.finishTime,
      finalRank: r.finishOrder,
      currentRank: rankMap.get(r.participant.id) || 1,
      isLeader: r.participant.id === currentLeaderId && !r.finished,
      isSurging: r.isSurging && !r.finished,
    }));
  }

  /**
   * Produce final race results
   */
  public getFinalResults(): GameResult[] {
    const finishedRunners = [...this.runners].sort((a, b) => {
      return (a.finishOrder || 999) - (b.finishOrder || 999);
    });

    return finishedRunners.map((r, idx) => {
      const rank = r.finishOrder || idx + 1;
      return {
        rank,
        participant: r.participant,
        finishTime: r.finishTime || this.elapsedSeconds,
      };
    });
  }
}
