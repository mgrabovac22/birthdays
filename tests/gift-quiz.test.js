import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { pickGift, scoreAnswers, classifyAnswer } from "../site/gifts/api.js";

const publicConfig = JSON.parse(
  await readFile(fileURLToPath(new URL("../site/gifts/quiz.public.json", import.meta.url)), "utf8")
);
const adminConfig = JSON.parse(
  await readFile(fileURLToPath(new URL("../site/gifts/map.admin.json", import.meta.url)), "utf8")
);

test("quiz contains only masked options and no gift images/labels", () => {
  assert.equal(publicConfig.questions.length, 6);
  assert.equal(publicConfig.gifts.length, 7);
  for (const gift of publicConfig.gifts) {
    assert.match(gift.mysteryCode, /^Mystery [A-G]$/);
    assert.equal(gift.label, undefined);
    assert.equal(gift.media, undefined);
    assert.equal(gift.originalFile, undefined);
    assert.equal(gift.comboItems, undefined);
  }
  const raw = JSON.stringify(publicConfig);
  for (const name of ["Boots_best_option_brown.png", "Calvin_Klein", "Prsluk", "Polo tenisice"]) {
    assert.ok(!raw.includes(name));
  }
});

test("every gift is standalone, while each combo bundles two items into one mystery", () => {
  const combos = adminConfig.gifts.filter((g) => g.combo);
  const standalone = adminConfig.gifts.filter((g) => !g.combo);
  assert.equal(combos.length, 2);
  assert.equal(standalone.length, 5);
  for (const g of combos) {
    assert.equal(g.comboItems.length, 2, `${g.mysteryCode} must contain exactly two items`);
    assert.equal(new Set(g.comboItems).size, 2);
  }
  // One mystery code per combo, never one code per item.
  assert.equal(new Set(combos.map((g) => g.mysteryCode)).size, combos.length);
  for (const g of standalone) assert.deepEqual(g.comboItems, []);
  for (const g of adminConfig.gifts) {
    assert.ok(g.media?.startsWith("m/"));
    assert.match(g.media, /\/[0-9a-f]{16}\.png$/);
  }
});

test("answer scoring selects one of the available mystery codes", () => {
  const answers = Array.from({ length: publicConfig.questions.length }, (_, qi) => qi % 4);
  const scores = scoreAnswers(publicConfig, answers);
  const gift = pickGift(publicConfig, answers, scores);
  assert.ok(publicConfig.gifts.some((g) => g.id === gift.id));
  assert.match(gift.mysteryCode, /^Mystery [A-G]$/);
  assert.deepEqual(classifyAnswer(publicConfig, 0, 0), publicConfig.questions[0].options[0].scores);
});

test("different answer profiles can produce different gifts", () => {
  const codes = new Set();
  for (let seed = 0; seed < 40; seed++) {
    const answers = Array.from({ length: publicConfig.questions.length }, (_, qi) => (qi + seed) % 4);
    codes.add(pickGift(publicConfig, answers).mysteryCode);
  }
  assert.ok(codes.size > 1, "quiz should not always return the same gift");
});
