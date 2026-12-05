import test from "node:test";
import assert from "node:assert/strict";
import { josa, particle } from "../src/core/josa.js";

// "나래이(가) 만듦" reads like a machine; a name takes the particle its last sound asks for.
test("josa picks the particle by the last syllable's final consonant (받침), digits by how they are read, else both", () => {
  assert.equal(josa("나래", "이", "가"), "나래가");
  assert.equal(josa("가람", "이", "가"), "가람이");
  assert.equal(josa("민수", "을", "를"), "민수를");
  assert.equal(josa("방", "은", "는"), "방은");
  assert.equal(josa("하늘", "으로", "로"), "하늘로", "ㄹ 받침 takes 로");
  assert.equal(josa("집", "으로", "로"), "집으로");
  assert.equal(josa("친구", "과", "와"), "친구와");
  assert.equal(josa("민수2", "이", "가"), "민수2가", "2 is 이");
  assert.equal(josa("방3", "이", "가"), "방3이", "3 is 삼");
  assert.equal(josa("Sam", "이", "가"), "Sam이(가)", "letters it cannot read take both");
  assert.equal(josa("", "이", "가"), "이(가)");
  assert.equal(josa("나래 ", "이", "가"), "나래가", "trailing space ignored");
  assert.equal(`'${"가족"}'${particle("가족", "을", "를")}`, "'가족'을", "a quoted name takes the particle after the quote");
  assert.equal(particle("순서 2", "을", "를"), "를");
});
