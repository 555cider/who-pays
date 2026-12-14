/**
 * localStorage access for the whole app. Storage can be full or blocked (private modes, some file:// setups),
 * so every read falls back to null and every write is best-effort: the app keeps working without it.
 */

/** Every key the app stores. */
export const STORAGE_KEYS = {
  members: 'who-pays.members',
  game: 'who-pays.game',
  bet: 'who-pays.bet',
  soundMuted: 'who-pays.sound-muted',
  /** Background music in the bet games; unset = on for the TV only */
  musicOn: 'who-pays.music-on',
  chosungCategories: 'who-pays.chosung-categories',
  chosungRecent: 'who-pays.chosung-recent',
  chosungCount: 'who-pays.chosung-count',
  photoCount: 'who-pays.photo-count',
  /** 'bet' (mini games deciding who pays) or 'board' (board games) */
  mode: 'who-pays.mode',
  boardGame: 'who-pays.board-game',
  /** { [boardGameId]: { [optionId]: number } } */
  boardOptions: 'who-pays.board-options',
  boardTeamCount: 'who-pays.board-team-count',
  /** { teams: member ids per team, manual: moved by hand since the last deal } */
  boardSeating: 'who-pays.board-seating',
  /** Today's bet rounds (who got stuck with what), see `todayRecord.ts` */
  today: 'who-pays.today',
} as const;

export type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS];

/**
 * Keys the app saved under its first name, moved to the keys above on the first load after the rename so nobody
 * loses their members. Delete this (and the call below) once the browsers in use have opened the app since.
 */
const OLD_KEYS: Partial<Record<keyof typeof STORAGE_KEYS, string>> = {
  members: 'zodiac_participants_data',
  game: 'zodiac_game',
  bet: 'zodiac_bet',
  soundMuted: 'zodiac_sound_muted',
  chosungCategories: 'zodiac_chosung_categories',
  chosungRecent: 'zodiac_chosung_recent',
  chosungCount: 'zodiac_chosung_count',
  photoCount: 'zodiac_photo_count',
};

function moveOldKeys(): void {
  try {
    for (const [name, oldKey] of Object.entries(OLD_KEYS)) {
      if (!oldKey) continue;
      const old = localStorage.getItem(oldKey);
      if (old === null) continue;
      const key = STORAGE_KEYS[name as keyof typeof STORAGE_KEYS];
      // A value already under the new key is newer; the old one is dropped either way
      if (localStorage.getItem(key) === null) localStorage.setItem(key, old);
      localStorage.removeItem(oldKey);
    }
  } catch {
    // Blocked or full storage: the old keys stay and the move is tried again next load
  }
}
// Runs when this module is first imported, before anything reads storage
moveOldKeys();

export function readString(key: StorageKey): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeString(key: StorageKey, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Full or blocked: nothing is remembered, nothing breaks
  }
}

/** Parsed JSON, or null when missing, unreadable or malformed. Callers validate the shape. */
export function readJson(key: StorageKey): unknown {
  const raw = readString(key);
  if (raw === null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function writeJson(key: StorageKey, value: unknown): void {
  writeString(key, JSON.stringify(value));
}
