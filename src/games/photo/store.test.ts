import { describe, expect, it } from 'vitest';
import { ANSWER_MAX, clampAnswer, hasJpegApp1 } from './store';

const seg = (marker: number, len: number) => [0xff, marker, len >> 8, len & 0xff, ...new Array(len - 2).fill(0)];

describe('photo store helpers', () => {
  it('finds EXIF (APP1) before image data and passes a plain JFIF', () => {
    const jfif = new Uint8Array([0xff, 0xd8, ...seg(0xe0, 16), ...seg(0xdb, 6), 0xff, 0xda, 0, 2, 1, 2]);
    const exif = new Uint8Array([0xff, 0xd8, ...seg(0xe0, 16), ...seg(0xe1, 10), 0xff, 0xda, 0, 2]);
    expect(hasJpegApp1(jfif)).toBe(false);
    expect(hasJpegApp1(exif)).toBe(true);
    expect(hasJpegApp1(new Uint8Array([0x89, 0x50]))).toBe(true);
    expect(hasJpegApp1(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(true); // truncated
  });

  it('caps answers by characters without splitting an emoji', () => {
    expect(clampAnswer('  김철수 \n 어릴때 ')).toBe('김철수 어릴때');
    const long = '가'.repeat(ANSWER_MAX - 1) + '😀😀';
    expect(Array.from(clampAnswer(long))).toHaveLength(ANSWER_MAX);
    expect(clampAnswer(long).endsWith('😀')).toBe(true);
  });
});
