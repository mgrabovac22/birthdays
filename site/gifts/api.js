// Tiny client-side "API" for the gift quiz.
// Suitable for GitHub Pages: everything is static, no server runtime needed.

const BASE = typeof document !== "undefined" && document.baseURI ? document.baseURI : "./";

async function getJSON(path) {
  const response = await fetch(new URL(path, BASE), { cache: "no-store" });
  if (!response.ok) throw new Error(`Gift API: ${path} -> ${response.status}`);
  return response.json();
}

export async function getQuiz() {
  const data = await getJSON("api/quiz.json");
  return { ...data };
}

export async function getAdminMap(mapUrl = "map.admin.json") {
  // The map itself has no key. The hidden admin page verifies the key locally.
  return getJSON(mapUrl);
}

export function scoreAnswers(config, answers) {
  const scores = {};
  config.questions.forEach((q, qi) => {
    const ai = answers[qi];
    if (ai == null) return;
    const sc = q.options[ai]?.scores || {};
    for (const [tag, values] of Object.entries(sc)) {
      scores[tag] = scores[tag] || {};
      for (const [value, points] of Object.entries(values)) {
        scores[tag][value] = (scores[tag][value] || 0) + Number(points || 0);
      }
    }
  });
  return scores;
}

export function pickGift(config, answers, scores = scoreAnswers(config, answers)) {
  let best = null;
  let bestScore = -Infinity;
  let bestTie = -Infinity;
  config.gifts.forEach((g, idx) => {
    let s = 0;
    for (const [tag, value] of Object.entries(g.tags || {})) {
      s += scores[tag]?.[value] || 0;
    }
    if (g.combo) {
      const neutral = (scores.boja?.neutralno || 0) + (scores.stil?.slojevito || 0);
      const sporty = scores.stil?.sportsko || 0;
      s += Math.min(2, (neutral + sporty) * 0.15);
    }
    const tie = (answers.reduce((a, v) => a + (v ?? 0), 0) * 7 + idx * 3) % 100;
    if (s > bestScore || (s === bestScore && tie > bestTie)) {
      best = g; bestScore = s; bestTie = tie;
    }
  });
  return best || config.gifts[0];
}

export function classifyAnswer(config, questionIndex, optionIndex) {
  const q = config.questions[questionIndex];
  if (!q) return {};
  return q.options[optionIndex]?.scores || {};
}
