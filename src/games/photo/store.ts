// Photo pack for 인물 퀴즈: kept only in this browser (IndexedDB). No object URLs are held here —
// callers create and revoke their own.

export interface PhotoItem {
  id: string;
  /** The answer shown after reveal; defaults to the cleaned-up file name */
  answer: string;
  /** Re-encoded JPEG, long edge ≤ MAX_EDGE */
  blob: Blob;
  width: number;
  height: number;
  createdAt: number;
}

export type AddFailReason = 'not-image' | 'decode' | 'too-many' | 'quota' | 'duplicate';

/** One image to add: a picked file, or an entry from a pack with its answer already set */
export interface PhotoSource {
  /** Shown in failure lists; also the answer when `answer` is missing */
  name: string;
  blob: Blob;
  answer?: string;
  /** From an exported pack: already downsized by this app (see downscale) */
  fromPack?: boolean;
}

export interface AddResult {
  added: PhotoItem[];
  failed: { name: string; reason: AddFailReason }[];
}

export interface AddProgress {
  /** Files handled so far (added or failed) */
  done: number;
  total: number;
  /** The photo just stored, if the last file succeeded */
  added?: PhotoItem;
}

export const MAX_PHOTOS = 60;
const MAX_EDGE = 1024;
const JPEG_QUALITY = 0.85;

const DB_NAME = 'who-pays-photo-quiz';
/** Where photos were kept under the app's first name; moved over on open (see moveOldPhotos). */
const OLD_DB_NAME = 'zodiac-photo-quiz';
const STORE = 'photos';
const NO_NAME = '이름 없음';

// ---------- IndexedDB helpers ----------

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('indexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => {
      const db = req.result;
      // another tab upgrading: let go so it can proceed; reopen lazily next call
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      db.onclose = () => {
        dbPromise = null;
      };
      // A failed move keeps the old database, so it is tried again next time
      moveOldPhotos(db)
        .catch(() => {})
        .then(() => resolve(db));
    };
    req.onerror = () => reject(req.error);
    // Another tab still holds an older version open; the request finishes once it closes.
    req.onblocked = () => {};
  });
  dbPromise.catch(() => {
    dbPromise = null;
  });
  return dbPromise;
}

/**
 * Copies the photos saved under the app's first name into `db`, then deletes the old database. Does nothing when
 * there is none. Delete this (and OLD_DB_NAME) once the browsers in use have opened 인물 퀴즈 since the rename.
 */
async function moveOldPhotos(db: IDBDatabase): Promise<void> {
  const old = await new Promise<IDBDatabase | null>((resolve, reject) => {
    const req = indexedDB.open(OLD_DB_NAME);
    // An upgrade here means it never existed: cancel so opening it doesn't create it
    req.onupgradeneeded = () => req.transaction?.abort();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => (req.error?.name === 'AbortError' ? resolve(null) : reject(req.error));
  });
  if (!old) return;
  try {
    if (old.objectStoreNames.contains(STORE)) {
      const items = await new Promise<PhotoItem[]>((resolve, reject) => {
        const req = old.transaction(STORE, 'readonly').objectStore(STORE).getAll();
        req.onsuccess = () => resolve(req.result as PhotoItem[]);
        req.onerror = () => reject(req.error);
      });
      if (items.length) {
        await new Promise<void>((resolve, reject) => {
          const t = db.transaction(STORE, 'readwrite');
          const s = t.objectStore(STORE);
          for (const item of items) s.put(item);
          t.oncomplete = () => resolve();
          t.onerror = () => reject(t.error);
          t.onabort = () => reject(t.error);
        });
      }
    }
  } finally {
    old.close();
  }
  indexedDB.deleteDatabase(OLD_DB_NAME);
}

/** Runs `fn` in one transaction and resolves when the transaction commits */
async function tx<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    let result: T;
    const req = fn(t.objectStore(STORE));
    if (req) req.onsuccess = () => (result = req.result);
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error ?? req?.error);
    t.onabort = () => reject(t.error ?? new DOMException('aborted', 'AbortError'));
  });
}

// ---------- public API ----------

let lastCreated = 0;
/** Strictly increasing timestamp so photos added in one batch keep their order */
function nextCreatedAt(): number {
  lastCreated = Math.max(Date.now(), lastCreated + 1);
  return lastCreated;
}

function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 10)}`;
}

/** Oldest first */
export async function listPhotos(): Promise<PhotoItem[]> {
  const all = await tx<PhotoItem[]>('readonly', (s) => s.getAll() as IDBRequest<PhotoItem[]>);
  return (all ?? []).sort((a, b) => a.createdAt - b.createdAt);
}

export async function updateAnswer(id: string, answer: string): Promise<void> {
  const clean = clampAnswer(answer) || NO_NAME;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const t = db.transaction(STORE, 'readwrite');
    const s = t.objectStore(STORE);
    const get = s.get(id);
    get.onsuccess = () => {
      const item = get.result as PhotoItem | undefined;
      if (item) s.put({ ...item, answer: clean });
    };
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error ?? new DOMException('aborted', 'AbortError'));
  });
}

export async function removePhoto(id: string): Promise<void> {
  await tx('readwrite', (s) => s.delete(id));
}

export async function clearPhotos(): Promise<void> {
  await tx('readwrite', (s) => s.clear());
}

async function countPhotos(): Promise<number> {
  return tx<number>('readonly', (s) => s.count());
}

const IMAGE_EXT = /\.(jpe?g|jfif|png|gif|webp|avif|bmp|ico|svg|tiff?|heic|heif)$/i;

function looksLikeImage(src: PhotoSource): boolean {
  if (src.blob.type) return src.blob.type.startsWith('image/');
  return IMAGE_EXT.test(src.name);
}

function isQuotaError(e: unknown): boolean {
  const name = (e as { name?: string } | null)?.name;
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED';
}

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * Decodes, downsizes and stores images one by one (in order). Each photo is its own transaction,
 * so photos stored before a failure stay. `onProgress` fires after every image. An image whose
 * answer and bytes match a stored photo is skipped, so loading the same pack twice adds nothing.
 */
export async function addPhotos(
  sources: PhotoSource[],
  opts: { onProgress?: (p: AddProgress) => void } = {},
): Promise<AddResult> {
  const added: PhotoItem[] = [];
  const failed: AddResult['failed'] = [];
  const total = sources.length;
  const existing = await listPhotos();
  const seen = new Set(existing.map((p) => `${p.answer}\n${p.blob.size}`));
  let count = existing.length;
  let quotaHit = false;

  for (let i = 0; i < sources.length; i++) {
    const src = sources[i];
    let item: PhotoItem | undefined;
    if (!looksLikeImage(src)) {
      failed.push({ name: src.name, reason: 'not-image' });
    } else if (quotaHit) {
      failed.push({ name: src.name, reason: 'quota' });
    } else {
      let encoded: { blob: Blob; width: number; height: number } | null = null;
      try {
        encoded = await downscale(src.blob, src.fromPack === true);
      } catch {
        failed.push({ name: src.name, reason: 'decode' });
      }
      const answer = clampAnswer(src.answer ?? '') || answerFromFileName(src.name);
      const key = encoded && `${answer}\n${encoded.blob.size}`;
      // duplicates first, so a full set re-imported reads "already there", not "too many"
      if (key && seen.has(key)) {
        failed.push({ name: src.name, reason: 'duplicate' });
      } else if (encoded && count >= MAX_PHOTOS) {
        failed.push({ name: src.name, reason: 'too-many' });
      } else if (encoded && key) {
        seen.add(key);
        const candidate: PhotoItem = {
          id: newId(),
          answer,
          ...encoded,
          createdAt: nextCreatedAt(),
        };
        try {
          await tx('readwrite', (s) => s.add(candidate));
          item = candidate;
          added.push(candidate);
          count++;
        } catch (e) {
          if (isQuotaError(e)) {
            quotaHit = true;
            failed.push({ name: src.name, reason: 'quota' });
          } else throw e;
        }
      }
    }
    opts.onProgress?.({ done: i + 1, total, added: item });
    // let the page paint between files
    await tick();
  }
  return { added, failed };
}

/**
 * "김철수_어릴때.jpg" → "김철수 어릴때", "IMG_0001 (1).png" → "IMG".
 * Strips the extension, copy markers ("(1)", "복사본", "copy") and trailing numbers.
 */
function answerFromFileName(name: string): string {
  let s = name.normalize('NFC');
  s = s.replace(/^.*[\\/]/, ''); // path parts, just in case
  s = s.replace(/\.[a-z0-9]{1,5}$/i, '');
  s = s.replace(/[_\-.]+/g, ' ');
  let prev = '';
  while (prev !== s) {
    prev = s;
    s = s
      .replace(/\s*[([]\s*\d+\s*[)\]]\s*$/, '') // (1) [2]
      .replace(/\s*(?:-\s*)?(?:복사본|사본|copy)(?:\s*\d+)?\s*$/i, '')
      .replace(/(^|\s)\d+\s*$/, '$1') // trailing numbers on their own ("IMG 0001"), not "2NE1"
      .trim();
  }
  return clampAnswer(s) || NO_NAME;
}

/** Same length cap as the answer input and packs, counted in characters (never splits an emoji) */
export const ANSWER_MAX = 40;
export function clampAnswer(s: string): string {
  return Array.from(s.replace(/\s+/g, ' ').trim()).slice(0, ANSWER_MAX).join('').trim();
}

// ---------- image decode / re-encode ----------

interface Decoded {
  source: CanvasImageSource;
  width: number;
  height: number;
  close(): void;
}

async function decode(file: Blob): Promise<Decoded> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      // fall through to <img> (e.g. SVG in some browsers)
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    const width = img.naturalWidth;
    const height = img.naturalHeight;
    if (!width || !height) throw new Error('empty image');
    return { source: img, width, height, close: () => {} };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** A 1024px JPEG at our quality is a few hundred KB; anything far bigger is padded */
const KEEP_MAX_BYTES = 1.5 * 1024 * 1024;

/** True when the JPEG carries an APP1 segment (EXIF, XMP): where GPS and camera data live */
export function hasJpegApp1(b: Uint8Array): boolean {
  if (b[0] !== 0xff || b[1] !== 0xd8) return true; // not a plain JPEG: treat as unsafe
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return true;
    const marker = b[i + 1];
    if (marker === 0xda || marker === 0xd9) return false; // image data starts: no more metadata
    if (marker === 0xe1) return true;
    i += 2 + ((b[i + 2] << 8) | b[i + 3]);
  }
  return true;
}

async function downscale(file: Blob, keepSmallJpeg: boolean): Promise<{ blob: Blob; width: number; height: number }> {
  const d = await decode(file);
  try {
    // A pack JPEG already within bounds is kept byte for byte: it was re-encoded when first added,
    // so again would only lose quality, and equal bytes let a re-imported pack be skipped as
    // duplicates. Picked files are always re-encoded, which also drops EXIF such as GPS.
    // Packs are untrusted, so only bytes that look like ours qualify: small, and no APP1 (EXIF/XMP).
    if (
      keepSmallJpeg &&
      file.type === 'image/jpeg' &&
      file.size <= KEEP_MAX_BYTES &&
      Math.max(d.width, d.height) <= MAX_EDGE &&
      !hasJpegApp1(new Uint8Array(await file.arrayBuffer()))
    ) {
      return { blob: file, width: d.width, height: d.height };
    }
    const scale = Math.min(1, MAX_EDGE / Math.max(d.width, d.height));
    const width = Math.max(1, Math.round(d.width * scale));
    const height = Math.max(1, Math.round(d.height * scale));
    const draw = (ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D) => {
      // JPEG has no alpha: put transparent PNGs on white
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, width, height);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(d.source, 0, 0, width, height);
    };
    if (typeof OffscreenCanvas !== 'undefined') {
      const c = new OffscreenCanvas(width, height);
      const ctx = c.getContext('2d');
      if (ctx) {
        draw(ctx);
        const blob = await c.convertToBlob({ type: 'image/jpeg', quality: JPEG_QUALITY });
        return { blob, width, height };
      }
    }
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('no 2d context');
    draw(ctx);
    const blob = await new Promise<Blob>((resolve, reject) =>
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('encode failed'))), 'image/jpeg', JPEG_QUALITY),
    );
    return { blob, width, height };
  } finally {
    d.close();
  }
}
