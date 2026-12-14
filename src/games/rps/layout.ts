import type { RpsGame, RpsGroup, RpsPair } from './engine';

/**
 * Where everybody stands. Pairs of the round fill the ground as duels as large as they fit (rows front to back, the
 * pair that plays for the bet in front); whoever is not throwing (부전승, the pair waiting for the 결정전, settled
 * ranks) watches from a row at the back. Everything is in field pixels; `y` is where the feet are.
 */
export interface Duel {
  pair: RpsPair;
  group: RpsGroup;
  /** Width of the duel: every size below is a share of it */
  u: number;
  cx: number;
  feet: number;
  char: number;
  charX: number;
  /** Width of a hand's box (`GLOVE_RATIO` gives its height) */
  hand: number;
  handX: number;
  handY: number;
  /** Centre line of the label that says what the pair plays for */
  labelY: number;
  /** Narrow tall field (phone, one pair): the hands meet over the heads */
  tall: boolean;
}

export type Role = 'line' | 'duel' | 'bye' | 'held' | 'done';

export interface Spot {
  x: number;
  y: number;
  size: number;
  role: Role;
  /** Duel side: 1 faces right (stands on the left), -1 faces left */
  face: 1 | -1;
  /** Room for the name */
  nameW: number;
}

export interface FieldLayout {
  duels: Duel[];
  spots: Map<string, Spot>;
}

/** Height / width of a hand's box */
export const GLOVE_RATIO = 160 / 170;
/** Ground line in the field: nobody stands above it */
const GROUND = 0.34;
const CHAR = 0.32;
/** Height of a duel over its width: the character and what it wears */
const BODY = CHAR * 1.1;

export function layoutField(game: RpsGame, w: number, h: number, su: number, wide: boolean): FieldLayout {
  const spots = new Map<string, Spot>();
  const label = wide ? 30 * su : 20;
  /** Bottom of the call word and its line */
  const wordH = wide ? 98 * su : 72;
  const bottom = h - label - 4 * su;

  const duels: Duel[] = [];
  const finale = game.finaleMatch;
  const fights: { pair: RpsPair; group: RpsGroup }[] = finale
    ? [finale]
    : game.open.flatMap((group) => group.pairs.map((pair) => ({ pair, group })));

  if (!fights.length) {
    // before the first pairing: everybody lined up, like a team photo
    const n = game.players.length;
    const top = wordH * 0.5;
    let cols = n;
    let size = 0;
    for (let c = 1; c <= n; c++) {
      const rows = Math.ceil(n / c);
      const s = Math.min((w / c) * 0.84, ((bottom - top) / rows - label) / 1.14, h * 0.46);
      if (s > size) {
        size = s;
        cols = c;
      }
    }
    const rows = Math.ceil(n / cols);
    const pitch = Math.min((bottom - top) / rows, size * 1.4 + label);
    game.players.forEach((p, i) => {
      const row = Math.floor(i / cols);
      const k = row < rows - 1 ? cols : n - cols * (rows - 1);
      const step = Math.min(w / k, size * 1.6);
      const x = w / 2 + ((i % cols) - (k - 1) / 2) * step;
      const y = bottom - ((bottom - top) / rows - pitch) * rows * 0.35 - (rows - 1 - row) * pitch;
      spots.set(p.participant.id, { x, y, size, role: 'line', face: 1, nameW: step * 0.96 });
    });
    return { duels, spots };
  }

  // ---- the row at the back, best rank at the left ----
  const fighting = new Set(fights.flatMap((f) => [f.pair.a, f.pair.b]));
  const back: { id: string; role: Role }[] = [];
  for (const g of game.groups)
    for (const id of g.members)
      if (!fighting.has(id)) back.push({ id, role: g.members.length === 1 ? 'done' : g.held ? 'held' : 'bye' });
  let top = wordH;
  if (back.length) {
    // the 결정전 keeps the middle clear for the lamp and the verdict's card: half of the crowd on each side
    const gap = finale && wide ? 350 * su : 0;
    const half = Math.ceil(back.length / 2);
    const step = Math.min(gap ? (w * 0.98 - gap) / 2 / half : (w * 0.98) / back.length, (wide ? 118 : 74) * su);
    const size = Math.min((wide ? 74 : 46) * su, step * 0.92);
    const y = Math.max(h * 0.31, wordH + (finale && !wide ? 14 : 0) + size + label * 0.85);
    back.forEach(({ id, role }, i) => {
      const x = gap
        ? w / 2 + (i < half ? -gap / 2 - (half - i - 0.5) * step : gap / 2 + (i - half + 0.5) * step)
        : w / 2 + (i - (back.length - 1) / 2) * step;
      spots.set(id, { x, y, size, role, face: x > w / 2 ? -1 : 1, nameW: step - 4 * su });
    });
    top = y + label * 1.15;
  }

  // ---- duels: the pair playing for the bet comes last, so it stands in front ----
  const tg = game.targetGroup;
  fights.sort((a, b) => Number(a.group === tg) - Number(b.group === tg));
  const P = fights.length;
  const room = bottom - top;

  const place = (f: (typeof fights)[number], u: number, cx: number, feet: number) => {
    const d: Duel = {
      ...f,
      u,
      cx,
      feet,
      char: CHAR * u,
      charX: 0.34 * u,
      hand: 0.225 * u,
      handX: 0.12 * u,
      handY: feet - CHAR * u * 0.42,
      labelY: feet - CHAR * u * 0.95,
      tall: false,
    };
    duels.push(d);
    return d;
  };

  if (P === 1 && room - label > 0.6 * w) {
    // one pair on a narrow field: bigger bodies, hands over their heads
    const u = Math.min(w, (room - 2 * label) / 0.78);
    const spare = room - 2 * label - 0.78 * u;
    const feet = bottom - label * 0.2 - spare * 0.35;
    const d = place(fights[0], u, w / 2, feet);
    d.tall = true;
    d.char = 0.4 * u;
    d.charX = 0.28 * u;
    d.hand = 0.37 * u;
    d.handX = 0.2 * u;
    d.handY = feet - 0.6 * u;
    d.labelY = d.handY - d.hand * 0.5 - label * 0.55;
  } else {
    let cols = 1;
    let u = 0;
    for (let c = 1; c <= P; c++) {
      const rows = Math.ceil(P / c);
      // two rows of one: left and right, so each keeps a side of the stage
      const widest = c === 1 && rows === 2 && wide ? 0.72 * w : w / c;
      const fit = Math.min(widest, (room / rows - label) / BODY);
      if (fit > u) {
        u = fit;
        cols = c;
      }
    }
    const rows = Math.ceil(P / cols);
    const front = P - cols * (rows - 1);
    const spare = room - rows * (u * BODY + label);
    const uFront = rows > 1 && front < cols ? Math.min(w / front, u * 1.35, u + (spare * 0.8) / BODY) : u;
    const gap = Math.max(0, spare - (uFront - u) * BODY) / (rows + 0.15);
    let y = top;
    let i = 0;
    for (let r = 0; r < rows; r++) {
      const last = r === rows - 1;
      const k = last ? front : cols;
      const size = last ? uFront : u;
      y += gap + size * BODY;
      const feet = Math.max(y, h * GROUND);
      for (let j = 0; j < k; j++) {
        const side = rows === 2 && cols === 1 ? (r ? 1 : -1) * ((w - size) / 2) : 0;
        place(fights[i++], size, (w * (j + 0.5)) / k + side, feet);
      }
      y += label;
    }
  }

  for (const d of duels) {
    const nameW = d.u * (d.tall ? 0.42 : 0.32);
    spots.set(d.pair.a, { x: d.cx - d.charX, y: d.feet, size: d.char, role: 'duel', face: 1, nameW });
    spots.set(d.pair.b, { x: d.cx + d.charX, y: d.feet, size: d.char, role: 'duel', face: -1, nameW });
  }
  return { duels, spots };
}
