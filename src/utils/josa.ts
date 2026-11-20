// Digits read in Korean: 0 영, 1 일, 3 삼, 6 육, 7 칠, 8 팔 end in a final consonant
const DIGIT_HAS_FINAL = [true, true, false, true, false, false, true, true, true, false];

/** Picks the particle that fits the word's last syllable: josa('커피', '을', '를') → '를'. */
export function josa(word: string, withFinal: string, withoutFinal: string): string {
  const ch = word.trim().slice(-1);
  if (!ch) return withoutFinal;
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) {
    const final = (code - 0xac00) % 28;
    // 으로/로: a ㄹ final takes 로
    if (withFinal === '으로' && final === 8) return withoutFinal;
    return final ? withFinal : withoutFinal;
  }
  if (ch >= '0' && ch <= '9') return DIGIT_HAS_FINAL[Number(ch)] ? withFinal : withoutFinal;
  return withoutFinal;
}
