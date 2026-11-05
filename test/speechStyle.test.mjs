import test from "node:test";
import assert from "node:assert/strict";

import {
  hasFinalJongseong,
  formatAvatarText,
  parseExpressionTags,
} from "../src/features/speechStyle/textFormatter.ts";
import {
  DIALOGUE_BANKS,
  SPEECH_STYLE_OPTIONS,
} from "../src/features/speechStyle/speechBank.ts";

test("hasFinalJongseong detects Hangul and English endings correctly", () => {
  // 한글 받침 없는 경우
  assert.equal(hasFinalJongseong("제나"), false);
  assert.equal(hasFinalJongseong("하나"), false);
  assert.equal(hasFinalJongseong("바보"), false);

  // 한글 받침 있는 경우
  assert.equal(hasFinalJongseong("라파엘"), true);
  assert.equal(hasFinalJongseong("선생님"), true);
  assert.equal(hasFinalJongseong("주인님"), true);

  // 영문/숫자 (ZENA -> 'a' 받침 없음)
  assert.equal(hasFinalJongseong("ZENA"), false);
  assert.equal(hasFinalJongseong("Rachel"), true); // ends in 'l' -> 받침 취급
  assert.equal(hasFinalJongseong("Model1"), true);  // ends in '1' -> 받침 취급
});

test("formatAvatarText formats Korean postpositions accurately", () => {
  const template = "{name}이(가) 오늘은 {name}은(는) {name}이랑(랑) {name}이에요(예요)!";

  // ZENA (받침 없음)
  const zenaText = formatAvatarText(template, "ZENA");
  assert.equal(zenaText, "ZENA가 오늘은 ZENA는 ZENA랑 ZENA예요!");

  // 라파엘 (받침 있음)
  const raphaelText = formatAvatarText(template, "라파엘");
  assert.equal(raphaelText, "라파엘이 오늘은 라파엘은 라파엘이랑 라파엘이에요!");
});

test("parseExpressionTags cleanly strips tags and extracts expressions", () => {
  const tagged = "[하트, 홍조] 심쿵할 준비 되셨나요~?";
  const parsed = parseExpressionTags(tagged);
  assert.equal(parsed.cleanText, "심쿵할 준비 되셨나요~?");
  assert.deepEqual(parsed.expressions, ["heart", "blush"]);

  const untagged = "그냥 평범한 문장입니다.";
  const parsed2 = parseExpressionTags(untagged);
  assert.equal(parsed2.cleanText, "그냥 평범한 문장입니다.");
  assert.deepEqual(parsed2.expressions, []);
});

test("Dialogue banks and options are completely populated including zerotwo dance", () => {
  assert.equal(SPEECH_STYLE_OPTIONS.length, 3);
  for (const style of ["cute", "tsundere", "queen"]) {
    const bank = DIALOGUE_BANKS[style];
    assert.ok(bank);
    assert.ok(bank.mode_switch.length > 0);
    assert.ok(bank.idle_chat.length > 0);
    assert.ok(bank.outfit_zerotwo.length > 0);
    assert.ok(bank.idle_zerotwo.length > 0);

    // 제로투 댄스 대사 포매팅 검증
    for (const line of bank.outfit_zerotwo) {
      const formatted = formatAvatarText(line, "제나");
      const { cleanText } = parseExpressionTags(formatted);
      assert.ok(cleanText.length > 0);
      assert.ok(!cleanText.includes("{name}"));
    }
  }
});
