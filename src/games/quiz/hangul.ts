import { rand, Rng, shuffle } from '../../utils/random';

/**
 * Hangul helpers for 초성 퀴즈. Pure functions, no DOM.
 */

const SYLLABLE_FIRST = 0xac00;
const SYLLABLE_LAST = 0xd7a3;
/** 21 medial vowels × 28 finals per initial consonant */
const PER_INITIAL = 21 * 28;

/** The 19 initial consonants in Unicode order (쌍자음 included) */
const CHOSUNG = [
  'ㄱ',
  'ㄲ',
  'ㄴ',
  'ㄷ',
  'ㄸ',
  'ㄹ',
  'ㅁ',
  'ㅂ',
  'ㅃ',
  'ㅅ',
  'ㅆ',
  'ㅇ',
  'ㅈ',
  'ㅉ',
  'ㅊ',
  'ㅋ',
  'ㅌ',
  'ㅍ',
  'ㅎ',
] as const;

/** True for a precomposed Hangul syllable (가..힣) */
function isSyllable(ch: string): boolean {
  const c = ch.codePointAt(0) ?? 0;
  return ch.length === 1 && c >= SYLLABLE_FIRST && c <= SYLLABLE_LAST;
}

/** Initial consonant of one syllable; any other character comes back unchanged */
function chosungOfChar(ch: string): string {
  if (!isSyllable(ch)) return ch;
  return CHOSUNG[Math.floor((ch.codePointAt(0)! - SYLLABLE_FIRST) / PER_INITIAL)];
}

/** Indices (into Array.from(answer)) of the Hangul syllables, in a random reveal order */
export function revealOrder(answer: string, rng: Rng = rand): number[] {
  const idx: number[] = [];
  Array.from(answer).forEach((ch, i) => {
    if (isSyllable(ch)) idx.push(i);
  });
  return shuffle(idx, rng);
}

/**
 * How many syllables are shown at a hint stage: none at stage 0, one at stage 1,
 * about half from stage 2 on — and always at least one syllable stays hidden.
 */
export function revealCount(stage: number, syllables: number): number {
  const max = Math.max(0, syllables - 1);
  if (stage <= 0) return 0;
  if (stage === 1) return Math.min(1, max);
  return Math.min(max, Math.max(1, Math.ceil(syllables / 2)));
}

export interface ChosungCell {
  /** What the tile shows: the 초성, or the syllable once revealed */
  text: string;
  revealed: boolean;
}

/**
 * The answer split into words of tiles. Spaces separate words; characters that are not
 * Hangul syllables are shown as they are.
 */
export function chosungCells(answer: string, revealed: ReadonlySet<number>): ChosungCell[][] {
  const words: ChosungCell[][] = [[]];
  Array.from(answer).forEach((ch, i) => {
    if (/\s/.test(ch)) {
      if (words[words.length - 1].length) words.push([]);
      return;
    }
    const syl = isSyllable(ch);
    const open = !syl || revealed.has(i);
    words[words.length - 1].push({ text: open ? ch : chosungOfChar(ch), revealed: syl && open });
  });
  return words.filter((w) => w.length);
}
