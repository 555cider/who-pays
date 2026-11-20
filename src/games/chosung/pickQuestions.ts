import { rand, Rng, shuffle } from '../../utils/random';
import { readJson, STORAGE_KEYS, writeJson } from '../../data/storage';
import { QuizQuestion } from '../quiz/types';
import { ChosungCategory, ChosungEntry } from './bank';

/** Tiebreak pool on top of the main round */
const TIEBREAK_POOL = 5;
/** Answers remembered to avoid repeats (about the last three games) */
const RECENT_LIMIT = 60;

const CATEGORY_KEY = STORAGE_KEYS.chosungCategories;
const RECENT_KEY = STORAGE_KEYS.chosungRecent;
const COUNT_KEY = STORAGE_KEYS.chosungCount;

/** Saved category selection limited to known categories; all of them when nothing valid is saved */
export function loadCategories(all: readonly ChosungCategory[]): ChosungCategory[] {
  const saved = readJson(CATEGORY_KEY);
  if (Array.isArray(saved)) {
    const picked = all.filter((c) => saved.includes(c));
    if (picked.length) return picked;
  }
  return [...all];
}

export function saveCategories(cats: readonly ChosungCategory[]) {
  writeJson(CATEGORY_KEY, cats);
}

export function loadRecent(): string[] {
  const saved = readJson(RECENT_KEY);
  return Array.isArray(saved) ? saved.filter((x): x is string => typeof x === 'string') : [];
}

/** Remember the answers of this game (newest last), keeping the last RECENT_LIMIT */
export function rememberAnswers(answers: readonly string[]) {
  const recent = loadRecent().filter((a) => !answers.includes(a));
  writeJson(RECENT_KEY, [...recent, ...answers].slice(-RECENT_LIMIT));
}

export function loadCount(options: readonly number[], fallback: number): number {
  const saved = readJson(COUNT_KEY);
  return typeof saved === 'number' && options.includes(saved) ? saved : fallback;
}

export function saveCount(n: number) {
  writeJson(COUNT_KEY, n);
}

/**
 * Questions for one game: the selected categories, fresh answers first (not in `recent`),
 * shuffled; used ones only fill up when there are not enough fresh ones. Returns up to
 * questionCount + TIEBREAK_POOL questions (fewer when the bank is small).
 */
export function pickQuestions(
  bank: readonly ChosungEntry[],
  categories: readonly ChosungCategory[],
  questionCount: number,
  recent: readonly string[],
  rng: Rng = rand,
): QuizQuestion[] {
  const want = questionCount + TIEBREAK_POOL;
  const seen = new Set<string>();
  const pool = bank.filter((e) => {
    if (!categories.includes(e.category) || seen.has(e.answer)) return false;
    seen.add(e.answer);
    return true;
  });
  const old = new Set(recent);
  const fresh = shuffle(
    pool.filter((e) => !old.has(e.answer)),
    rng,
  );
  // Oldest used answers come back first.
  const used = pool
    .filter((e) => old.has(e.answer))
    .sort((a, b) => recent.indexOf(a.answer) - recent.indexOf(b.answer));
  return [...fresh, ...used].slice(0, want).map((e, i) => ({
    id: `chosung-${i}-${e.answer}`,
    answer: e.answer,
    prompt: { kind: 'chosung', category: e.category, ...(e.hint ? { hint: e.hint } : {}) },
  }));
}

/** Entries per category (for the chips) */
export function countByCategory(bank: readonly ChosungEntry[]): Map<ChosungCategory, number> {
  const m = new Map<ChosungCategory, number>();
  for (const e of bank) m.set(e.category, (m.get(e.category) ?? 0) + 1);
  return m;
}
