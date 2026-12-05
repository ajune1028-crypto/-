// Words that read as a person would say them: the particle after a name follows the name's last
// sound (가람이, 나래가), where "나래이(가)" reads like a machine. Digits are read as said (방3이: 삼);
// a letter it cannot read (Sam) keeps both, as Korean apps write it.

// The final consonant (종성 index, 0 = none) of 영 일 이 삼 사 오 육 칠 팔 구.
const DIGIT_FINAL = [21, 8, 0, 16, 0, 0, 1, 8, 8, 0];
const RIEUL = 8;

/** The final consonant index of the word's last sound: 0 none, 8 ㄹ, null when it cannot be read. */
function lastFinal(word) {
  const ch = word.slice(-1);
  if (!ch) return null;
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28;
  if (ch >= "0" && ch <= "9") return DIGIT_FINAL[ch.charCodeAt(0) - 48];
  return null;
}

/**
 * The word with the particle its last sound takes: josa("가람", "이", "가") is "가람이",
 * josa("나래", "이", "가") "나래가", josa("하늘", "으로", "로") "하늘로" (ㄹ takes 로).
 */
export function josa(word, afterFinal, afterVowel) {
  const w = String(word ?? "").trimEnd();
  return w + particle(w, afterFinal, afterVowel);
}

/** Only the particle, for a word written in quotes: `'${name}'${particle(name, "을", "를")}`. */
export function particle(word, afterFinal, afterVowel) {
  const fin = lastFinal(String(word ?? "").trimEnd());
  if (fin === null) return `${afterFinal}(${afterVowel})`;
  const final = fin !== 0 && !(afterFinal === "으로" && fin === RIEUL);
  return final ? afterFinal : afterVowel;
}
