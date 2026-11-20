import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { PACK_FORMAT, PACK_VERSION, PackError, readPack, writePack } from './pack';

const jpeg = (n: number) => new Blob([new Uint8Array([0xff, 0xd8, n, 0xff, 0xd9])], { type: 'image/jpeg' });

function zipWith(manifest: unknown, files: Record<string, Uint8Array> = {}): Blob {
  return new Blob([zipSync({ 'manifest.json': strToU8(JSON.stringify(manifest)), ...files })]);
}

async function reason(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return 'resolved';
  } catch (e) {
    return e instanceof PackError ? e.reason : 'other error';
  }
}

describe('content pack', () => {
  it('reads back what it writes, in order, with bytes and type intact', async () => {
    const pack = await writePack('photo', [
      { answer: '김철수 어릴때', blob: jpeg(1) },
      { answer: '이영희', blob: jpeg(2) },
    ]);
    const out = await readPack(pack, 'photo');
    expect(out.map((e) => e.answer)).toEqual(['김철수 어릴때', '이영희']);
    expect(out[1].blob.type).toBe('image/jpeg');
    expect([...new Uint8Array(await out[1].blob.arrayBuffer())]).toEqual([0xff, 0xd8, 2, 0xff, 0xd9]);
  });

  it('rejects packs for another game, from a newer app, and files that are not packs', async () => {
    const other = zipWith({ format: PACK_FORMAT, version: PACK_VERSION, game: 'sound', items: [] });
    const newer = zipWith({ format: PACK_FORMAT, version: PACK_VERSION + 1, game: 'photo', items: [] });
    const noManifest = new Blob([zipSync({ 'a.jpg': new Uint8Array([1]) })]);
    expect(await reason(readPack(other, 'photo'))).toBe('other-game');
    expect(await reason(readPack(newer, 'photo'))).toBe('newer-version');
    expect(await reason(readPack(noManifest, 'photo'))).toBe('not-pack');
    expect(await reason(readPack(new Blob(['not a zip']), 'photo'))).toBe('not-pack');
  });

  it('skips bad items, ignores unknown fields and cleans answers', async () => {
    const pack = zipWith(
      {
        format: PACK_FORMAT,
        version: PACK_VERSION,
        game: 'photo',
        extra: true,
        items: [
          { file: 'images/1.jpg', answer: '  홍길동 \n 사원 ', hint: 'later field' },
          { file: 'images/missing.jpg', answer: '없음' },
          { file: 'images/1.jpg', answer: '   ' },
          { answer: '파일 없음' },
          { file: '__proto__', answer: '프로토' },
          { file: 'toString', answer: '메서드' },
        ],
      },
      { 'images/1.jpg': new Uint8Array([1, 2]) },
    );
    const out = await readPack(pack, 'photo');
    expect(out.map((e) => e.answer)).toEqual(['홍길동 사원']);
  });

  it('refuses an entry that inflates past the size limit before inflating it', async () => {
    const huge = new Uint8Array(21 * 1024 * 1024); // zeros: compresses to almost nothing
    const pack = zipWith(
      { format: PACK_FORMAT, version: PACK_VERSION, game: 'photo', items: [{ file: 'images/1.jpg', answer: 'a' }] },
      { 'images/1.jpg': huge },
    );
    expect(pack.size).toBeLessThan(1024 * 1024);
    expect(await reason(readPack(pack, 'photo'))).toBe('too-big');
  });
});
