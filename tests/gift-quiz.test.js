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
  assert.equal(publicConfig.gifts.length, 6);
  for (const gift of publicConfig.gifts) {
    assert.match(gift.mysteryCode, /^Mystery [A-F]$/);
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

test("all _combo_1 files form one mystery with all their items together", () => {
  const combos = adminConfig.gifts.filter((g) => g.combo);
  const standalone = adminConfig.gifts.filter((g) => !g.combo);
  assert.equal(combos.length, 1, "combo_1 must be a single gift");
  assert.equal(standalone.length, 5);

  const combo = combos[0];
  assert.equal(combo.comboGroup, "combo_1");
  assert.equal(combo.mysteryCode, "Mystery F");
  assert.equal(combo.media.length, 2, "both combo_1 images stay in the same mystery");
  assert.deepEqual(combo.originalFiles, [
    "Sneakers_polo_combo_1.png",
    "Vest_combo_1.png",
  ]);
  assert.deepEqual(combo.comboItems, ["tenisice", "polo majica", "prsluk"]);
  assert.equal(new Set(adminConfig.gifts.map((g) => g.mysteryCode)).size, adminConfig.gifts.length);

  for (const g of standalone) assert.deepEqual(g.comboItems, []);
  for (const g of adminConfig.gifts) {
    for (const media of g.media) assert.match(media, /^m\/[0-9a-f]{16}\.png$/);
  }
});

test("answer scoring selects one of the available mystery codes", () => {
  const answers = Array.from({ length: publicConfig.questions.length }, (_, qi) => qi % 4);
  const scores = scoreAnswers(publicConfig, answers);
  const gift = pickGift(publicConfig, answers, scores);
  assert.ok(publicConfig.gifts.some((g) => g.id === gift.id));
  assert.match(gift.mysteryCode, /^Mystery [A-F]$/);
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
