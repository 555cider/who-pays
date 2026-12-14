import { Participant } from '../types';

/**
 * Snack mascots a member can pick (who pays for the snacks is the whole point of the app). Each has its own sprite
 * in components/character/cast; the emoji stands in where a sprite is too big.
 */
export const CHARACTERS = [
  { id: 'mandu', name: '만두', emoji: '🥟' },
  { id: 'bungeo', name: '붕어빵', emoji: '🐟' },
  { id: 'ramen', name: '컵라면', emoji: '🍜' },
  { id: 'onigiri', name: '주먹밥', emoji: '🍙' },
  { id: 'egg', name: '계란후라이', emoji: '🍳' },
  { id: 'pudding', name: '푸딩', emoji: '🍮' },
  { id: 'milk', name: '우유', emoji: '🥛' },
  { id: 'goguma', name: '군고구마', emoji: '🍠' },
  { id: 'tangerine', name: '귤', emoji: '🍊' },
  { id: 'toast', name: '식빵', emoji: '🍞' },
  { id: 'strawberry', name: '딸기', emoji: '🍓' },
  { id: 'corn', name: '옥수수', emoji: '🌽' },
  { id: 'broccoli', name: '브로콜리', emoji: '🥦' },
  { id: 'mushroom', name: '표고버섯', emoji: '🍄' },
  { id: 'potato', name: '감자', emoji: '🥔' },
  { id: 'avocado', name: '아보카도', emoji: '🥑' },
] as const;

export type CharacterId = (typeof CHARACTERS)[number]['id'];

/** Member colors: `solid` for rings, discs and sprite gear, `soft` for fills, `ink` for text on `soft`. */
export const MEMBER_COLORS = {
  red: { name: '빨강', solid: '#EF4444', soft: '#FEE2E2', ink: '#991B1B' },
  orange: { name: '주황', solid: '#F97316', soft: '#FFEDD5', ink: '#9A3412' },
  amber: { name: '노랑', solid: '#EAB308', soft: '#FEF9C3', ink: '#854D0E' },
  green: { name: '초록', solid: '#22C55E', soft: '#DCFCE7', ink: '#166534' },
  teal: { name: '청록', solid: '#14B8A6', soft: '#CCFBF1', ink: '#115E59' },
  blue: { name: '파랑', solid: '#3B82F6', soft: '#DBEAFE', ink: '#1E40AF' },
  violet: { name: '보라', solid: '#8B5CF6', soft: '#EDE9FE', ink: '#5B21B6' },
  pink: { name: '분홍', solid: '#EC4899', soft: '#FCE7F3', ink: '#9D174D' },
  slate: { name: '회색', solid: '#64748B', soft: '#F1F5F9', ink: '#1E293B' },
} as const;

/** Props worn on top of any character, so two members with the same species still look different. */
export const ACCESSORIES = [
  { id: 'none', name: '없음' },
  { id: 'sunglasses', name: '선글라스' },
  { id: 'glasses', name: '동그란 안경' },
  { id: 'cap', name: '야구모자' },
  { id: 'beanie', name: '비니' },
  { id: 'ribbon', name: '리본' },
  { id: 'headphones', name: '헤드폰' },
  { id: 'flower', name: '꽃' },
  { id: 'bowtie', name: '나비넥타이' },
  { id: 'party', name: '고깔모자' },
] as const;

export type AccessoryId = (typeof ACCESSORIES)[number]['id'];

export function isAccessoryId(v: unknown): v is AccessoryId {
  return ACCESSORIES.some((a) => a.id === v);
}

/**
 * Face a character makes. `happy` for 1st place / escaping, `sweat` for the one who pays (even when that is 1st),
 * `shock` at the reveal, `dizzy` for knocked out. Screens that don't care leave it `normal`.
 */
export type Mood = 'normal' | 'happy' | 'sweat' | 'shock' | 'dizzy';

export type MemberColor = keyof typeof MEMBER_COLORS;
export const MEMBER_COLOR_IDS = Object.keys(MEMBER_COLORS) as MemberColor[];

export const NAME_MAX = 8;
export const CATCHPHRASE_MAX = 14;

export function characterOf(p: Pick<Participant, 'character'>) {
  return CHARACTERS.find((c) => c.id === p.character) ?? CHARACTERS[0];
}
export const emojiOf = (p: Pick<Participant, 'character'>): string => characterOf(p).emoji;
export const colorOf = (p: Pick<Participant, 'color'>) => MEMBER_COLORS[p.color] ?? MEMBER_COLORS.slate;
/** Inline style for a round avatar disc in the member's color (Tailwind can't build classes from runtime colors). */
export const discStyle = (p: Pick<Participant, 'color'>) => {
  const c = colorOf(p);
  return { borderColor: c.solid, backgroundColor: c.soft };
};

function isCharacterId(v: unknown): v is CharacterId {
  return CHARACTERS.some((c) => c.id === v);
}
function isMemberColor(v: unknown): v is MemberColor {
  return typeof v === 'string' && v in MEMBER_COLORS;
}

/**
 * A new member waiting in the editor: the least-used character and color so they look different from everyone else,
 * and an empty name (the editor offers the character's name and uses it when nothing is typed).
 */
export function draftMember(members: readonly Participant[]): Participant {
  const used = new Map<string, number>();
  members.forEach((p) => used.set(p.character, (used.get(p.character) ?? 0) + 1));
  const character = [...CHARACTERS].sort((a, b) => (used.get(a.id) ?? 0) - (used.get(b.id) ?? 0))[0].id;
  return { id: `m-${Date.now().toString(36)}`, name: '', character, color: nextFreeColor(members), selected: true };
}

/** Head counts the empty lobby offers in one press */
export const STARTER_COUNTS = [2, 3, 4, 5, 6, 7, 8] as const;

/**
 * A whole group in one go, for when nobody wants to type names: different characters and colors, each named after
 * its character (renamed later with the pencil button, if at all).
 */
export function starterMembers(count: number): Participant[] {
  const stamp = Date.now().toString(36);
  return CHARACTERS.slice(0, Math.min(count, CHARACTERS.length)).map((c, i) => ({
    id: `m-${stamp}-${i}`,
    name: c.name,
    character: c.id,
    color: MEMBER_COLOR_IDS[i % MEMBER_COLOR_IDS.length],
    selected: true,
  }));
}

/** Least-used color, so a new member stands apart from the rest. */
export function nextFreeColor(members: readonly Participant[]): MemberColor {
  const used = new Map<MemberColor, number>();
  members.forEach((m) => used.set(m.color, (used.get(m.color) ?? 0) + 1));
  return [...MEMBER_COLOR_IDS].sort((a, b) => (used.get(a) ?? 0) - (used.get(b) ?? 0))[0];
}

/** A new member's name before anyone types one: the character's name, numbered when it's taken (만두, 만두 2 …). */
export function defaultMemberName(character: CharacterId, taken: readonly string[]): string {
  const base = CHARACTERS.find((c) => c.id === character)?.name ?? '멤버';
  const names = new Set(taken.map((n) => n.trim()));
  if (!names.has(base)) return base;
  let i = 2;
  while (names.has(`${base} ${i}`)) i++;
  return `${base} ${i}`;
}

/** Colors taken out of the palette, mapped to the nearest one left (sky went so the swatches fit one row) */
const REMOVED_COLOR: Record<string, MemberColor> = { sky: 'blue' };

/** Reads saved (or link-shared) members. Returns null when the input is not a member list. */
export function parseSavedMembers(raw: unknown): Participant[] | null {
  if (!Array.isArray(raw)) return null;
  const out: Participant[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    if (typeof o.id !== 'string' || typeof o.name !== 'string') continue;
    const selected = o.selected === true;
    // An unknown character or color (e.g. one removed later) falls back instead of dropping the member
    out.push({
      id: o.id,
      name: o.name.slice(0, NAME_MAX) || '이름 없음',
      character: isCharacterId(o.character) ? o.character : CHARACTERS[0].id,
      color: isMemberColor(o.color) ? o.color : (REMOVED_COLOR[String(o.color)] ?? 'slate'),
      catchphrase:
        typeof o.catchphrase === 'string' && o.catchphrase ? o.catchphrase.slice(0, CATCHPHRASE_MAX) : undefined,
      accessory: isAccessoryId(o.accessory) ? o.accessory : undefined,
      selected,
    });
  }
  return out;
}
