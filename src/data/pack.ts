import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';

/**
 * Content pack: one zip holding `manifest.json` and the images it lists. Games that need pictures
 * (인물 퀴즈 now, later ones too) share this format so a pack can be moved between browsers,
 * handed around a team, or later served from a URL.
 *
 * manifest.json:
 *   { "format": "who-pays-pack", "version": 1, "game": "photo",
 *     "items": [{ "file": "images/001.jpg", "answer": "김철수" }] }
 *
 * Readers ignore fields they do not know, so a later version can add per-item fields (hint, …)
 * without breaking older apps. Bump `version` only for changes an older reader would misread.
 */
export const PACK_FORMAT = 'who-pays-pack';
export const PACK_VERSION = 1;

export type PackGame = 'photo';

export interface PackEntry {
  answer: string;
  /** Image with its MIME type set from the file extension */
  blob: Blob;
}

export type PackErrorReason = 'not-pack' | 'other-game' | 'newer-version' | 'too-big';

export class PackError extends Error {
  constructor(readonly reason: PackErrorReason) {
    super(reason);
    this.name = 'PackError';
  }
}

/** Guards against zip bombs and accidental huge files; far above what a quiz needs */
const MAX_PACK_BYTES = 200 * 1024 * 1024;
const MAX_ENTRY_BYTES = 20 * 1024 * 1024;
const MAX_ITEMS = 500;
const MAX_ANSWER = 40;
const MANIFEST = 'manifest.json';

const EXT_TYPE: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
  gif: 'image/gif',
};
const TYPE_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif',
};

export function isPackFile(file: { name: string; type: string }): boolean {
  return /\.zip$/i.test(file.name) || file.type === 'application/zip' || file.type === 'application/x-zip-compressed';
}

export async function writePack(game: PackGame, entries: readonly PackEntry[]): Promise<Blob> {
  const files: Zippable = {};
  const width = String(entries.length).length;
  const items = await Promise.all(
    entries.map(async (e, i) => {
      const ext = TYPE_EXT[e.blob.type] ?? 'jpg';
      const file = `images/${String(i + 1).padStart(Math.max(3, width), '0')}.${ext}`;
      // images are already compressed: store them as-is
      files[file] = [new Uint8Array(await e.blob.arrayBuffer()), { level: 0 }];
      return { file, answer: e.answer };
    }),
  );
  const manifest = { format: PACK_FORMAT, version: PACK_VERSION, game, items };
  files[MANIFEST] = strToU8(JSON.stringify(manifest, null, 2));
  return new Blob([zipSync(files)], { type: 'application/zip' });
}

/** Reads a pack for `game`. Throws PackError when the file is not a usable pack. */
export async function readPack(file: Blob, game: PackGame): Promise<PackEntry[]> {
  if (file.size > MAX_PACK_BYTES) throw new PackError('too-big');
  const bytes = new Uint8Array(await file.arrayBuffer());

  const manifest = parseManifest(unzipOnly(bytes, (name) => name === MANIFEST)[MANIFEST]);
  if (manifest.game !== game) throw new PackError('other-game');

  const wanted = new Set(manifest.items.map((it) => it.file));
  const images = unzipOnly(bytes, (name) => wanted.has(name));
  const out: PackEntry[] = [];
  for (const it of manifest.items) {
    const data = Object.hasOwn(images, it.file) ? images[it.file] : undefined;
    if (!data) continue; // listed but missing: skip rather than fail the whole pack
    const ext = it.file.split('.').pop()?.toLowerCase() ?? '';
    out.push({ answer: it.answer, blob: new Blob([data as Uint8Array<ArrayBuffer>], { type: EXT_TYPE[ext] ?? '' }) });
  }
  return out;
}

function unzipOnly(bytes: Uint8Array, keep: (name: string) => boolean): Record<string, Uint8Array> {
  let total = 0;
  try {
    return unzipSync(bytes, {
      filter: (f) => {
        if (!keep(f.name)) return false;
        total += f.originalSize;
        if (f.originalSize > MAX_ENTRY_BYTES || total > MAX_PACK_BYTES) throw new PackError('too-big');
        return true;
      },
    });
  } catch (e) {
    if (e instanceof PackError) throw e;
    throw new PackError('not-pack');
  }
}

interface Manifest {
  game: string;
  items: { file: string; answer: string }[];
}

function parseManifest(data: Uint8Array | undefined): Manifest {
  if (!data) throw new PackError('not-pack');
  let raw: unknown;
  try {
    raw = JSON.parse(strFromU8(data));
  } catch {
    throw new PackError('not-pack');
  }
  const m = raw as { format?: unknown; version?: unknown; game?: unknown; items?: unknown };
  if (m?.format !== PACK_FORMAT || !Array.isArray(m.items) || typeof m.game !== 'string') {
    throw new PackError('not-pack');
  }
  if (typeof m.version !== 'number' || m.version > PACK_VERSION) throw new PackError('newer-version');
  const items: Manifest['items'] = [];
  for (const it of m.items.slice(0, MAX_ITEMS)) {
    const { file, answer } = (it ?? {}) as { file?: unknown; answer?: unknown };
    if (typeof file !== 'string' || typeof answer !== 'string') continue;
    const clean = Array.from(answer.replace(/\s+/g, ' ').trim()).slice(0, MAX_ANSWER).join('').trim();
    if (clean) items.push({ file, answer: clean });
  }
  return { game: m.game, items };
}
