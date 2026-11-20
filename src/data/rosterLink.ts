import { Participant } from '../types';
import { parseSavedMembers } from './roster';

/*
 * Members travel in the link's hash (`#members=…`), which browsers never send to the host, so a public site
 * holds no names: whoever opens the link gets the list in their own browser only.
 */

const KEY = 'members';
/** Fields that matter to someone else's browser (selection is per session). */
type Shared = Pick<Participant, 'id' | 'name' | 'character' | 'color' | 'accessory' | 'catchphrase'>;

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s: string): string {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/** This page's address with the member list in the hash (no query, so dev-only switches never leak into it). */
export function membersLink(members: Participant[]): string {
  // Not origin + pathname: a page opened from disk has the origin "null".
  const base = location.href.split(/[?#]/)[0];
  if (members.length === 0) return base;
  const shared: Shared[] = members.map(({ id, name, character, color, accessory, catchphrase }) => ({
    id,
    name,
    character,
    color,
    accessory,
    catchphrase,
  }));
  return `${base}#${KEY}=${toBase64Url(JSON.stringify(shared))}`;
}

/** Members carried by the current URL, or null when there are none (or the link is damaged). */
export function readMembersFromHash(hash = location.hash): Participant[] | null {
  const raw = new URLSearchParams(hash.replace(/^#/, '')).get(KEY);
  if (!raw) return null;
  try {
    const members = parseSavedMembers(JSON.parse(fromBase64Url(raw)));
    return members && members.length > 0 ? members.map((m) => ({ ...m, selected: false })) : null;
  } catch {
    return null;
  }
}

/** Drops the member list from the address bar, so a reload doesn't offer it again. */
export function clearMembersHash(): void {
  history.replaceState(history.state, '', `${location.pathname}${location.search}`);
}

/**
 * Adds incoming members to the list. A member with the same id, or failing that the same name, is replaced in place
 * (keeping whether they're picked for today); everyone else is appended.
 */
export function mergeMembers(current: Participant[], incoming: Participant[]): Participant[] {
  const out = [...current];
  for (const m of incoming) {
    const at = out.findIndex((p) => p.id === m.id);
    const i = at >= 0 ? at : out.findIndex((p) => p.name.trim() === m.name.trim());
    if (i >= 0) out[i] = { ...m, id: out[i].id, selected: out[i].selected };
    else out.push(m);
  }
  return out;
}
