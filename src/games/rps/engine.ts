import { Participant, GameResult } from '../../types';
import { Rng, rand, randInt, shuffle } from '../../utils/random';
import { rankedResults } from '../shared/suspense';

/**
 * Team rock-paper-scissors as a pairwise tournament sort.
 *
 * Everyone starts in one group covering ranks 1..n. Each round every group of two or more
 * is paired at random (odd size → one random member gets a bye), all pairs throw at once,
 * tied pairs re-throw until every pair is decided, then each group splits: winners take the
 * upper part of its rank range, losers the lower part. A group of one is a final rank.
 *
 * Suspense rule (the bet rank is decided LAST):
 * - The group holding the bet rank always keeps it in a group of two or more: with an odd size,
 *   the bye joins whichever side (winners or losers) the bet rank falls in.
 * - Once that group is down to two players it sits out ("결정전 대기") until every other rank is
 *   final, then plays alone as 운명의 결정전 — slower chant, re-throws on a tie, longer hold.
 *
 * Several winners (`count`, the bet ranks target … target+count-1, the top or the bottom of the table): what is
 * left to decide is who falls on which side of the band's edge (ranks `edge` | `edge`+1). The group holding both
 * ranks keeps them together: an odd group's bye joins the side that does, and an even group that would split
 * exactly there sends two members through on a bye instead. That edge pair is the 운명의 결정전.
 *
 * Fairness: members of a group are treated symmetrically (uniform shuffle for pairs and byes,
 * every throw uniform), so every seat's final rank is uniform whatever the bet rank is.
 *
 * Pure TS: time only moves through update(dt), all randomness comes from the rng argument.
 */

export type Hand = 'rock' | 'scissors' | 'paper';
export const HANDS: readonly Hand[] = ['rock', 'scissors', 'paper'];

/** Shows the new pairs before the chant */
export const PAIR_TIME = 0.5;
/** "가위… 바위… 보!" — beats at 0, half, and the reveal at the end */
export const CHANT_TIME = 1.2;
/** Hands stay on screen this long after a reveal */
export const HOLD_TIME = 0.75;
/** Faster chant / hold for tied pairs throwing again */
export const RETHROW_CHANT = 0.8;
export const RETHROW_HOLD = 0.5;
/**
 * From this throw on a pair cannot tie again (the second hand is drawn from the two that
 * differ), so a long tie streak cannot stall the game. Both sides stay equally likely to win.
 */
export const MAX_THROWS = 4;

/** 운명의 결정전: spotlight before the first chant */
export const FINALE_INTRO = 2.6;
/** First finale chant; every tie makes the next one quicker (down to FINALE_CHANT_MIN) */
export const FINALE_CHANT = 2.4;
export const FINALE_CHANT_STEP = 0.3;
export const FINALE_CHANT_MIN = 1.5;
/** Hands stay after a tied finale throw */
export const FINALE_TIE_HOLD = 1.2;
/** Hands stay after the deciding throw, before the game ends */
export const FINALE_HOLD = 2.2;
/** The finale may tie more often than a regular pair before the throw is forced decisive */
export const FINALE_MAX_THROWS = 6;

export function beats(a: Hand, b: Hand): boolean {
  return (a === 'rock' && b === 'scissors') || (a === 'scissors' && b === 'paper') || (a === 'paper' && b === 'rock');
}

/** 'bye' = 부전승 (moves up), 'byeLose' = 부전패 (bet-rank group only: moves down with the losers) */
export type Mark = 'win' | 'lose' | 'draw' | 'bye' | 'byeLose';

export interface RpsPlayer {
  participant: Participant;
  seat: number;
  /** Hand on screen (null while chanting or with a bye) */
  hand: Hand | null;
  /** Result of the current round so far */
  mark: Mark | null;
  /** Finished rounds: win / lose / bye */
  record: Mark[];
  rank?: number;
  decidedAt?: number;
}

export interface RpsPair {
  a: string;
  b: string;
  ha: Hand | null;
  hb: Hand | null;
  winner: string | null;
  /** Throws this pair made in the current round */
  throws: number;
}

export interface RpsGroup {
  id: number;
  /** Rank range lo..hi (1 = best) */
  lo: number;
  hi: number;
  members: string[];
  pairs: RpsPair[];
  /** Members sitting this round out: one in an odd group, two where an even group must not split at the edge */
  byes: string[];
  /** The byes join the losers (bet-rank group, bet rank in the lower part) */
  byeDown: boolean;
  /** The bet-rank pair sitting out until every other rank is final */
  held: boolean;
}

/** 'intro' = 운명의 결정전 spotlight before its first chant */
export type RpsPhase = 'start' | 'pair' | 'intro' | 'chant' | 'hold' | 'done';

export type RpsEvent =
  | { type: 'round'; round: number }
  /** 운명의 결정전 begins (the bet-rank pair alone; every other rank is final) */
  | { type: 'finale'; a: string; b: string }
  /** step 0 = 가위, 1 = 바위 (step 2 = 보 comes with the reveal) */
  | { type: 'beat'; step: 0 | 1; retry: boolean; finale: boolean }
  | { type: 'reveal'; retry: boolean; pairs: number; wins: number; draws: number; finale: boolean; throws: number }
  /** The finale throw that settles the bet rank: `target` is the finalist who takes a bet rank */
  | { type: 'verdict'; winner: string; loser: string; target: string }
  | { type: 'split'; round: number; decided: { id: string; rank: number }[] }
  | { type: 'finish' };

/** Rounds until the rank at 0-based `offset` inside a group of `size` is final (no suspense rule) */
export function roundsToDecide(size: number, offset: number): number {
  let m = size;
  let pos = offset;
  let k = 0;
  while (m > 1) {
    const w = Math.ceil(m / 2);
    if (pos < w) m = w;
    else {
      pos -= w;
      m -= w;
    }
    k++;
  }
  return k;
}

export function groupLabel(g: { lo: number; hi: number }): string {
  return g.lo === g.hi ? `${g.lo}등` : `${g.lo}~${g.hi}위 결정전`;
}

/** Korean word for each mark: record labels and the screen's badges */
export const MARK_KO: Record<Mark, string> = { win: '승', lose: '패', bye: '부전승', byeLose: '부전패', draw: '무' };

export class RpsGame {
  public readonly players: RpsPlayer[];
  /** First bet rank, clamped to 1..n */
  public readonly target: number;
  /** Bet ranks from `target` on (several winners) */
  public readonly count: number;
  /** Several winners: the band ends between `edge` and `edge`+1, the ranks the 결정전 is played for */
  public readonly edge: number;
  /** All groups sorted by rank range (size 1 = decided) */
  public groups: RpsGroup[];
  public phase: RpsPhase = 'start';
  /** Seconds spent in the current phase */
  public t = 0;
  public elapsed = 0;
  public round = 0;
  /** True while tied pairs throw again */
  public retry = false;
  /** True from the start of 운명의 결정전 */
  public finale = false;
  /** The 운명의 결정전 group and pair, kept after the game ends so the screen can keep showing it */
  public finaleMatch: { group: RpsGroup; pair: RpsPair } | null = null;
  /** Total simultaneous throws (first throws + re-throws) */
  public throwCount = 0;
  public done = false;

  private readonly byId = new Map<string, RpsPlayer>();
  private readonly rng: Rng;
  private nextGroupId = 1;
  private beatsSent = 0;
  private finishSent = false;

  constructor(participants: Participant[], targetRank = participants.length, rng: Rng = rand, targetCount = 1) {
    this.rng = rng;
    const n = participants.length;
    this.target = Math.min(Math.max(1, Math.round(targetRank)), Math.max(1, n));
    // someone has to get away: at most n-1 winners, and none past the last rank
    this.count = Math.max(1, Math.min(Math.round(targetCount) || 1, n - this.target + 1, n - 1));
    const end = this.target + this.count - 1;
    this.edge = end < n ? end : this.target - 1;
    this.players = participants.map((p, seat) => ({
      participant: p,
      seat,
      hand: null,
      mark: null,
      record: [],
    }));
    for (const pl of this.players) this.byId.set(pl.participant.id, pl);
    this.groups = n
      ? [
          {
            id: this.nextGroupId++,
            lo: 1,
            hi: n,
            members: participants.map((p) => p.id),
            pairs: [],
            byes: [],
            byeDown: false,
            held: false,
          },
        ]
      : [];
    if (n === 1) {
      this.players[0].rank = 1;
      this.players[0].decidedAt = 0;
    }
  }

  player(id: string): RpsPlayer | undefined {
    return this.byId.get(id);
  }

  get isFinished(): boolean {
    return this.done;
  }

  /** Groups still undecided (size ≥ 2), including a held bet-rank pair */
  get open(): RpsGroup[] {
    return this.groups.filter((g) => g.members.length > 1);
  }

  /** The rank pays (one of the bet ranks) */
  inBand(rank: number | undefined): boolean {
    return rank !== undefined && rank >= this.target && rank < this.target + this.count;
  }

  /** Undecided group still deciding who pays: it holds the bet rank (several winners: both sides of the edge) */
  get targetGroup(): RpsGroup | undefined {
    if (this.count > 1) return this.open.find((g) => g.lo <= this.edge && this.edge < g.hi);
    return this.open.find((g) => g.lo <= this.target && this.target <= g.hi);
  }

  /** Which finalist of a two-player group pays: its better rank pays (winner) or its worse one (loser) */
  payingSide(g: { lo: number }): 'winner' | 'loser' {
    return this.inBand(g.lo) ? 'winner' : 'loser';
  }

  /** Players holding a bet rank so far, best first */
  get payers(): RpsPlayer[] {
    return this.players.filter((p) => this.inBand(p.rank)).sort((a, b) => a.rank! - b.rank!);
  }

  /** Pairs throwing in the current chant */
  get throwing(): RpsPair[] {
    return this.open.flatMap((g) => g.pairs.filter((p) => !p.winner));
  }

  /** The 운명의 결정전 pair (only while the finale runs) */
  get finalePair(): RpsPair | undefined {
    return this.finaleMatch?.pair;
  }

  get chantTime(): number {
    if (this.finale) {
      const done = this.finalePair?.throws ?? 0;
      return Math.max(FINALE_CHANT_MIN, FINALE_CHANT - FINALE_CHANT_STEP * done);
    }
    return this.retry ? RETHROW_CHANT : CHANT_TIME;
  }

  get holdTime(): number {
    if (this.finale) return this.throwing.length ? FINALE_TIE_HOLD : FINALE_HOLD;
    return this.retry ? RETHROW_HOLD : HOLD_TIME;
  }

  update(dt: number): RpsEvent[] {
    const ev: RpsEvent[] = [];
    if (this.finishSent) return ev;
    if (this.phase !== 'start') {
      this.elapsed += dt;
      this.t += dt;
    }
    for (let guard = 0; guard < 64 && !this.finishSent; guard++) {
      if (!this.advance(ev)) break;
    }
    return ev;
  }

  /** Moves at most one phase forward; true when something changed */
  private advance(ev: RpsEvent[]): boolean {
    switch (this.phase) {
      case 'start':
        this.newRound(ev);
        return true;
      case 'pair':
        if (this.t < PAIR_TIME) return false;
        this.t -= PAIR_TIME;
        this.startChant();
        return true;
      case 'intro':
        if (this.t < FINALE_INTRO) return false;
        this.t -= FINALE_INTRO;
        this.startChant();
        return true;
      case 'chant': {
        const dur = this.chantTime;
        let moved = false;
        while (this.beatsSent < 2 && this.t >= (dur / 2) * this.beatsSent) {
          ev.push({ type: 'beat', step: this.beatsSent as 0 | 1, retry: this.retry, finale: this.finale });
          this.beatsSent++;
          moved = true;
        }
        if (this.t < dur) return moved;
        this.t -= dur;
        this.throwHands(ev);
        this.phase = 'hold';
        return true;
      }
      case 'hold': {
        const dur = this.holdTime;
        if (this.t < dur) return false;
        this.t -= dur;
        if (this.throwing.length) {
          this.retry = true;
          this.startChant();
        } else {
          this.split(ev);
          this.newRound(ev);
        }
        return true;
      }
      case 'done':
        if (!this.finishSent) {
          this.finishSent = true;
          ev.push({ type: 'finish' });
        }
        return false;
    }
  }

  private newRound(ev: RpsEvent[]) {
    const open = this.open;
    if (!open.length) {
      // hands and marks of the last throw stay on screen
      this.phase = 'done';
      this.done = true;
      this.t = 0;
      return;
    }
    for (const pl of this.players) {
      pl.hand = null;
      pl.mark = null;
    }
    this.round++;
    this.retry = false;
    const tg = this.targetGroup;
    for (const g of open) {
      g.byes = [];
      g.byeDown = false;
      g.pairs = [];
      g.held = g === tg && g.members.length === 2 && open.length > 1;
      if (g.held) continue;
      const order = shuffle(g.members, this.rng);
      const m = order.length;
      /** Several winners: members of this group above the edge (winners' side) */
      const above = this.edge - g.lo + 1;
      // An even bet group that would split right at the edge sends two through (both up), so the edge stays inside
      const twoByes = g === tg && this.count > 1 && m >= 4 && m % 2 === 0 && above === m / 2;
      if (m % 2 || twoByes) {
        // the shuffle is uniform, so taking the last members is a uniform random bye
        g.byes = order.splice(m % 2 ? m - 1 : m - 2);
        // Normally a bye counts as a win. In the bet-rank group it joins the side the bet rank
        // falls in, so the bet rank never ends up alone before its 1:1 결정전.
        const p = order.length / 2;
        if (g === tg && !twoByes) g.byeDown = this.count > 1 ? above === p + 1 : this.target >= g.lo + p + 1;
        for (const id of g.byes) this.byId.get(id)!.mark = g.byeDown ? 'byeLose' : 'bye';
      }
      for (let i = 0; i < order.length; i += 2) {
        g.pairs.push({ a: order[i], b: order[i + 1], ha: null, hb: null, winner: null, throws: 0 });
      }
    }
    if (tg && open.length === 1 && tg.members.length === 2) {
      this.finale = true;
      this.finaleMatch = { group: tg, pair: tg.pairs[0] };
      this.phase = 'intro';
      ev.push({ type: 'finale', a: tg.pairs[0].a, b: tg.pairs[0].b });
      return;
    }
    this.phase = 'pair';
    ev.push({ type: 'round', round: this.round });
  }

  private startChant() {
    for (const p of this.throwing) {
      p.ha = p.hb = null;
      this.byId.get(p.a)!.hand = null;
      this.byId.get(p.b)!.hand = null;
      this.byId.get(p.a)!.mark = null;
      this.byId.get(p.b)!.mark = null;
    }
    this.phase = 'chant';
    this.beatsSent = 0;
  }

  private throwHands(ev: RpsEvent[]) {
    const pairs = this.throwing;
    const cap = this.finale ? FINALE_MAX_THROWS : MAX_THROWS;
    let wins = 0;
    let draws = 0;
    this.throwCount++;
    for (const p of pairs) {
      const ha = HANDS[randInt(3, this.rng)];
      const hb =
        p.throws + 1 >= cap ? HANDS[(HANDS.indexOf(ha) + 1 + randInt(2, this.rng)) % 3] : HANDS[randInt(3, this.rng)];
      p.ha = ha;
      p.hb = hb;
      p.throws++;
      const A = this.byId.get(p.a)!;
      const B = this.byId.get(p.b)!;
      A.hand = ha;
      B.hand = hb;
      if (ha === hb) {
        A.mark = B.mark = 'draw';
        draws++;
      } else {
        const aWins = beats(ha, hb);
        p.winner = aWins ? p.a : p.b;
        A.mark = aWins ? 'win' : 'lose';
        B.mark = aWins ? 'lose' : 'win';
        wins++;
      }
    }
    const finalePair = this.finalePair;
    ev.push({
      type: 'reveal',
      retry: this.retry,
      pairs: pairs.length,
      wins,
      draws,
      finale: this.finale,
      throws: finalePair?.throws ?? 0,
    });
    const g = this.targetGroup;
    if (finalePair?.winner && g) {
      // The bet rank is settled right at this reveal: rank both now so every counter agrees.
      const w = finalePair.winner;
      const l = w === finalePair.a ? finalePair.b : finalePair.a;
      this.setRank(w, g.lo);
      this.setRank(l, g.hi);
      ev.push({ type: 'verdict', winner: w, loser: l, target: this.payingSide(g) === 'winner' ? w : l });
    }
  }

  private setRank(id: string, rank: number) {
    const pl = this.byId.get(id)!;
    if (pl.rank !== undefined) return;
    pl.rank = rank;
    pl.decidedAt = this.elapsed;
  }

  private split(ev: RpsEvent[]) {
    const decided: { id: string; rank: number }[] = [];
    const next: RpsGroup[] = [];
    for (const g of this.groups) {
      if (g.members.length < 2 || !g.pairs.length) {
        next.push(g);
        continue;
      }
      const winners: string[] = [];
      const losers: string[] = [];
      for (const p of g.pairs) {
        const w = p.winner!;
        const l = w === p.a ? p.b : p.a;
        winners.push(w);
        losers.push(l);
        this.byId.get(w)!.record.push('win');
        this.byId.get(l)!.record.push('lose');
      }
      for (const id of g.byes) {
        (g.byeDown ? losers : winners).push(id);
        this.byId.get(id)!.record.push(g.byeDown ? 'byeLose' : 'bye');
      }
      const mid = g.lo + winners.length;
      for (const [lo, hi, members] of [
        [g.lo, mid - 1, winners],
        [mid, g.hi, losers],
      ] as const) {
        next.push({
          id: this.nextGroupId++,
          lo,
          hi,
          members: [...members],
          pairs: [],
          byes: [],
          byeDown: false,
          held: false,
        });
        if (members.length === 1) {
          this.setRank(members[0], lo);
          decided.push({ id: members[0], rank: lo });
        }
      }
    }
    this.groups = next.sort((a, b) => a.lo - b.lo);
    ev.push({ type: 'split', round: this.round, decided });
  }

  results(): GameResult[] {
    const solo = this.players.length === 1;
    return rankedResults(
      this.players,
      (p) => p.decidedAt ?? this.elapsed,
      (p) => (solo ? '단독 참가' : p.record.map((m) => MARK_KO[m]).join(' · ')),
    );
  }
}
