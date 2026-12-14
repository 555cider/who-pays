import { Participant, GameResult } from '../../types';
import { rand, randInt, Rng, shuffle } from '../../utils/random';
import { exitKind, rankedResults, suspenseRankOrder } from '../shared/suspense';

/**
 * 복불복 컵: every round hides exactly one special cup among closed cups. Players take turns
 * (rng order) picking a cup — by hand through pick(), or automatically when the turn timer runs
 * out. Whoever finds the special cup leaves with the rank this round hands out and the round
 * ends at once.
 *
 * Ranks follow the shared suspense rule (suspenseRankOrder): worse-than-bet ranks first, then
 * better-than-bet ranks, so the bet rank is always decided by the very last round. The special
 * cup's meaning follows the rank: worse than the bet = 꽝 (탈락), better = 통과 cup (escape).
 * A 꼴등 bet is therefore a run of 통과 hunts and the one left at the end pays.
 *
 * Pacing: at most MAX_CUPS cups per round; with more players alive only the first MAX_CUPS of the
 * shuffled order pick this round (the special cup is always among them). Rounds with many cups use
 * shorter reveals. The final round (two players, two cups) is a duel: the first player chooses, the
 * other gets the remaining cup and both are lifted together after a long drumroll.
 *
 * Several winners (targetCount k ≥ 2, the ranks targetRank … targetRank+k-1): the final round has k+1 players and
 * k+1 cups. Everyone picks in turn without lifting (the last one gets the cup left over), then all cups are lifted
 * together; the k who missed the special cup take the band (a 꼴등 band: the k without the 통과 cup pay).
 *
 * Fairness: the special slot is uniform and hidden, the order is a uniform shuffle of everyone
 * alive, so every player has the same 1/(alive) chance to take this round's rank.
 *
 * Pure TS, time-stepped (update(dt) → events), deterministic for a given rng.
 */

/** Most cups on the table in one round */
export const MAX_CUPS = 6;
/** Rounds with this many cups or more use the quick reveal timings */
export const QUICK_CUPS = 5;
/** Cup shuffle show at the start of a round (seconds) */
export const SHUFFLE_TIME = 1.4;
/** Longer shuffle when the round's mission changes (first round, 꽝 → 통과, final) so it can be read */
export const INTRO_SHUFFLE_TIME = 2.2;
/** Number of cosmetic swaps during the shuffle (capped by cup count) */
export const SHUFFLE_SWAPS = 6;
/** Turn timer before the engine picks for the player (real seconds, the screen never speeds it up) */
export const TURN_TIME = 4;
/** First pick of the final duel gets a little longer */
export const FINAL_TURN_TIME = 6;
/** Cup lifting before its content shows */
export const LIFT_TIME = 0.4;
export const QUICK_LIFT_TIME = 0.3;
/** Pause after a plain cup before the next turn */
export const MISS_TIME = 0.65;
export const QUICK_MISS_TIME = 0.4;
/** Pause after the special cup before the next round */
export const EXIT_TIME = 1.7;
/** Final duel: drumroll while both cups tremble, then the double reveal */
export const FINAL_LIFT_TIME = 3;
export const FINAL_REVEAL_TIME = 2.4;

export type CupKind = 'out' | 'safe';

export interface CupsPlayer {
  participant: Participant;
  seat: number;
  alive: boolean;
  /** Round in which this player found the special cup */
  exitNo?: number;
  /** 'out' = 꽝 (worse than the bet), 'safe' = 통과 (better), 'last' = left at the end (a paying rank) */
  exit?: CupKind | 'last';
  rank?: number;
  outAt?: number;
}

export interface Cup {
  index: number;
  opened: boolean;
  /** Only set once revealed */
  special?: boolean;
  openedBy?: string;
}

export type CupsEvent =
  | {
      type: 'round';
      round: number;
      cups: number;
      /** Challengers of this round in pick order */
      order: string[];
      /** Alive players who sit this round out (more players than cups) */
      waiting: string[];
      swaps: [number, number][];
      /** Rank the finder of the special cup takes */
      rank: number;
      kind: CupKind;
      final: boolean;
    }
  | { type: 'turn'; player: string; turnNo: number; closed: number }
  | { type: 'pick'; player: string; cup: number; auto: boolean; forced: boolean }
  | { type: 'reveal'; player: string; cup: number; special: boolean }
  | { type: 'exit'; player: string; rank: number; kind: CupKind; exitNo: number }
  /** The players left take the band from `rank`, best rank first */
  | { type: 'finish'; lasts: string[]; rank: number };

export type CupsPhase = 'shuffle' | 'turn' | 'lift' | 'reveal' | 'done';

export type PickResult = 'ok' | 'not-turn' | 'wrong-player' | 'bad-cup' | 'opened';

export class CupsGame {
  public readonly players: CupsPlayer[];
  public readonly targetRank: number;
  /** Paying ranks from targetRank (당첨 인원) */
  public readonly targetCount: number;
  public phase: CupsPhase = 'shuffle';
  public elapsed = 0;
  public round = 0;
  /** Total rounds of this game (n - targetCount) */
  public readonly totalRounds: number;
  public cups: Cup[] = [];
  /** Pick order of this round (player ids) */
  public order: string[] = [];
  /** Alive players without a pick this round */
  public waiting: string[] = [];
  /** Index into order of the current picker */
  public turnNo = 0;
  /** Seconds spent in the current turn */
  public turnElapsed = 0;
  /** Cosmetic swap pairs of the current shuffle */
  public swaps: [number, number][] = [];
  /** Cup being lifted / just revealed (-1 = none) */
  public activeCup = -1;
  /** Final round: the last player's cup, given once every other finalist has picked (-1 = none) */
  public pairCup = -1;
  /** Rank the special cup hands out this round */
  public roundRank = 0;
  public roundKind: CupKind = 'out';
  /** This round is the final one: targetCount + 1 players and cups, lifted together */
  public final = false;
  /** Players left at the end, take the paying ranks (best rank first) */
  public lasts: string[] = [];

  private readonly rng: Rng;
  private readonly rankOrder: number[];
  private specialCup = -1;
  private phaseTime = 0;
  private phaseLen = 0;
  private finishSent = false;
  private pending: CupsEvent[] = [];

  constructor(participants: Participant[], targetRank = participants.length, rng: Rng = rand, targetCount = 1) {
    this.rng = rng;
    const n = participants.length;
    this.targetCount = Math.max(1, Math.min(Math.round(targetCount) || 1, n - 1));
    this.targetRank = Math.min(Math.max(1, Math.round(targetRank) || 1), Math.max(1, n - this.targetCount + 1));
    this.rankOrder = suspenseRankOrder(n, this.targetRank, this.targetCount);
    this.totalRounds = this.rankOrder.length;
    this.players = participants.map((p, seat) => ({ participant: p, seat, alive: true }));
    if (this.players.length <= 1) {
      this.phase = 'done';
      const only = this.players[0];
      if (only) {
        only.rank = 1;
        only.exit = 'last';
        only.outAt = 0;
        this.lasts = [only.participant.id];
      }
    } else {
      this.startRound(this.pending);
    }
  }

  get alive(): CupsPlayer[] {
    return this.players.filter((p) => p.alive);
  }

  get isFinished(): boolean {
    return this.phase === 'done';
  }

  get currentPlayer(): string {
    return this.phase === 'done' ? '' : (this.order[this.turnNo] ?? '');
  }

  /** Length of the current turn timer (real seconds) */
  get turnTime(): number {
    return this.final ? FINAL_TURN_TIME : TURN_TIME;
  }

  /** Seconds left before the auto pick (0 outside a turn) */
  get turnTimeLeft(): number {
    return this.phase === 'turn' ? Math.max(0, this.turnTime - this.turnElapsed) : 0;
  }

  /** 0..1 progress of the current phase */
  get phaseT(): number {
    return this.phaseLen > 0 ? Math.min(1, this.phaseTime / this.phaseLen) : 1;
  }

  /** Length of the current phase in game seconds */
  get phaseLength(): number {
    return this.phaseLen;
  }

  get closedCups(): Cup[] {
    return this.cups.filter((c) => !c.opened);
  }

  /** Player input: open cupIndex for playerId. Events come out of the next update(). */
  pick(playerId: string, cupIndex: number): PickResult {
    if (this.phase !== 'turn') return 'not-turn';
    if (playerId !== this.currentPlayer) return 'wrong-player';
    const cup = this.cups[cupIndex];
    if (!Number.isInteger(cupIndex) || !cup) return 'bad-cup';
    if (cup.opened) return 'opened';
    this.open(cupIndex, false, false, this.pending);
    return 'ok';
  }

  /** Random pick for the current player now (timer ran out, or the screen's 자동 진행) */
  autoPick(): PickResult {
    if (this.phase !== 'turn') return 'not-turn';
    const closed = this.closedCups;
    this.open(closed[randInt(closed.length, this.rng)].index, true, false, this.pending);
    return 'ok';
  }

  update(dt: number): CupsEvent[] {
    const ev: CupsEvent[] = this.pending;
    this.pending = [];
    if (this.phase === 'done') {
      if (!this.finishSent) {
        this.finishSent = true;
        ev.push({ type: 'finish', lasts: this.lasts, rank: this.targetRank });
      }
      return ev;
    }
    this.elapsed += dt;

    if (this.phase === 'turn') {
      this.turnElapsed += dt;
      if (this.turnElapsed >= this.turnTime) this.autoPick();
      ev.push(...this.pending);
      this.pending = [];
      return ev;
    }

    this.phaseTime += dt;
    if (this.phaseTime < this.phaseLen) return ev;

    if (this.phase === 'shuffle') {
      this.startTurn(0, ev);
    } else if (this.phase === 'lift') {
      const lifted = this.final ? this.cups.map((c) => c.index) : [this.activeCup];
      let finder = '';
      for (const i of lifted) {
        const cup = this.cups[i];
        cup.special = i === this.specialCup;
        ev.push({ type: 'reveal', player: cup.openedBy!, cup: i, special: cup.special });
        if (cup.special) finder = cup.openedBy!;
      }
      if (finder) this.exit(finder, ev);
      else this.setPhase('reveal', this.cups.length >= QUICK_CUPS ? QUICK_MISS_TIME : MISS_TIME);
    } else if (this.phase === 'reveal') {
      const found = this.cups.some((c) => c.special);
      if (found && this.alive.length <= this.targetCount) {
        this.phase = 'done';
        this.finishSent = true;
        ev.push({ type: 'finish', lasts: this.lasts, rank: this.targetRank });
      } else if (found) this.startRound(ev);
      else this.startTurn(this.turnNo + 1, ev);
    }
    return ev;
  }

  private setPhase(phase: CupsPhase, len: number) {
    this.phase = phase;
    this.phaseTime = 0;
    this.phaseLen = len;
  }

  private startRound(ev: CupsEvent[]) {
    const alive = this.alive;
    const prevKind = this.round > 0 ? this.roundKind : undefined;
    this.round++;
    this.roundRank = this.rankOrder[this.round - 1];
    this.roundKind = exitKind(this.roundRank, this.targetRank, this.targetCount);
    this.final = alive.length === this.targetCount + 1;
    const m = Math.min(alive.length, MAX_CUPS);
    this.cups = Array.from({ length: m }, (_, index) => ({ index, opened: false }));
    this.specialCup = randInt(m, this.rng);
    const shuffled = shuffle(alive, this.rng).map((p) => p.participant.id);
    this.order = shuffled.slice(0, m);
    this.waiting = shuffled.slice(m);
    this.turnNo = 0;
    this.activeCup = -1;
    this.pairCup = -1;
    const swapCount = Math.min(SHUFFLE_SWAPS, m * 2);
    this.swaps = [];
    for (let i = 0; i < swapCount; i++) {
      const a = randInt(m, this.rng);
      const b = (a + 1 + randInt(m - 1, this.rng)) % m;
      this.swaps.push([a, b]);
    }
    const intro = prevKind === undefined || prevKind !== this.roundKind || this.final;
    this.setPhase('shuffle', intro ? INTRO_SHUFFLE_TIME : SHUFFLE_TIME);
    ev.push({
      type: 'round',
      round: this.round,
      cups: m,
      order: [...this.order],
      waiting: [...this.waiting],
      swaps: this.swaps,
      rank: this.roundRank,
      kind: this.roundKind,
      final: this.final,
    });
  }

  private startTurn(turnNo: number, ev: CupsEvent[]) {
    this.turnNo = turnNo;
    this.turnElapsed = 0;
    this.activeCup = -1;
    this.phase = 'turn';
    this.phaseTime = 0;
    this.phaseLen = this.turnTime;
    const closed = this.closedCups;
    ev.push({ type: 'turn', player: this.currentPlayer, turnNo, closed: closed.length });
    // Nothing to choose from: open the last cup right away.
    if (closed.length === 1) this.open(closed[0].index, true, true, ev);
  }

  private open(cupIndex: number, auto: boolean, forced: boolean, ev: CupsEvent[]) {
    const cup = this.cups[cupIndex];
    const player = this.currentPlayer;
    cup.opened = true;
    cup.openedBy = player;
    this.activeCup = cupIndex;
    ev.push({ type: 'pick', player, cup: cupIndex, auto, forced });
    if (this.final) {
      // Final round: the pick stays down until everyone has one; the last player takes the cup left over and all
      // cups are lifted together.
      const closed = this.closedCups;
      if (closed.length > 1) {
        this.startTurn(this.turnNo + 1, ev);
        return;
      }
      const other = closed[0];
      const lastPicker = this.order[this.turnNo + 1];
      other.opened = true;
      other.openedBy = lastPicker;
      this.pairCup = other.index;
      ev.push({ type: 'pick', player: lastPicker, cup: other.index, auto: true, forced: true });
      this.setPhase('lift', FINAL_LIFT_TIME);
      return;
    }
    this.setPhase('lift', this.cups.length >= QUICK_CUPS ? QUICK_LIFT_TIME : LIFT_TIME);
  }

  private exit(id: string, ev: CupsEvent[]) {
    const p = this.players.find((x) => x.participant.id === id)!;
    p.alive = false;
    p.exitNo = this.round;
    p.exit = this.roundKind;
    p.rank = this.roundRank;
    p.outAt = this.elapsed;
    ev.push({ type: 'exit', player: id, rank: this.roundRank, kind: this.roundKind, exitNo: this.round });

    const alive = this.alive;
    if (alive.length === this.targetCount) {
      // The band left over: in random order when there are several (they missed the special cup together)
      const band = shuffle(alive, this.rng);
      band.forEach((last, i) => {
        last.rank = this.targetRank + i;
        last.exit = 'last';
        last.outAt = this.elapsed;
      });
      this.lasts = band.map((p) => p.participant.id);
    }
    this.setPhase('reveal', this.final ? FINAL_REVEAL_TIME : EXIT_TIME);
  }

  results(): GameResult[] {
    return rankedResults(
      this.players,
      (p) => p.outAt ?? this.elapsed,
      (p) =>
        p.exit === 'safe'
          ? `${p.exitNo}라운드 통과`
          : p.exit === 'out'
            ? `${p.exitNo}라운드 꽝`
            : this.targetRank === 1
              ? '최후 생존'
              : '끝까지 남음',
    );
  }
}
