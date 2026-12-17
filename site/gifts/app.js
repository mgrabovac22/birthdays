import { getQuiz, scoreAnswers, pickGift } from "./api.js";

const $ = (id) => document.getElementById(id);

const state = {
  config: null,
  index: 0,
  answers: [],
};

function totalQuestions() {
  return state.config.questions.length;
}

function currentQuestion() {
  return state.config.questions[state.index];
}

function render() {
  const q = currentQuestion();
  const total = totalQuestions();
  const n = state.index + 1;

  $("title").textContent = state.config.title || "Mali kviz iznenađenja";
  $("subtitle").textContent = state.config.subtitle || "";
  $("progress-label").textContent = `Pitanje ${n} / ${total}`;
  $("progress-bar").style.width = `${(n / total) * 100}%`;
  $("question-text").textContent = q.text;

  const optionsEl = $("options");
  optionsEl.replaceChildren();
  q.options.forEach((opt, i) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "option" + (state.answers[state.index] === i ? " selected" : "");
    btn.setAttribute("role", "radio");
    btn.setAttribute("aria-checked", state.answers[state.index] === i ? "true" : "false");
    btn.innerHTML = `<span class="dot" aria-hidden="true"></span><span class="opt-label"></span>`;
    btn.querySelector(".opt-label").textContent = opt.label;
    btn.addEventListener("click", () => {
      state.answers[state.index] = i;
      $("hint").textContent = "Odabrano. Možeš i promijeniti izbor prije nastavka.";
      render();
    });
    optionsEl.appendChild(btn);
  });

  $("back-btn").disabled = state.index === 0;
  $("next-btn").textContent = state.index === total - 1 ? "Pogledaj rezultat" : "Dalje";
}

function showResult() {
  for (let i = 0; i < totalQuestions(); i++) {
    if (state.answers[i] == null) {
      state.index = i;
      $("hint").textContent = "Odaberi odgovor na ovo pitanje pa nastavi.";
      render();
      return;
    }
  }

  const scores = scoreAnswers(state.config, state.answers);
  const gift = pickGift(state.config, state.answers, scores);
  const code = gift.mysteryCode || "Mystery ?";

  try {
    localStorage.setItem("gift_quiz_result", JSON.stringify({ code, at: new Date().toISOString() }));
  } catch { /* ignore */ }

  $("quiz-card").classList.add("hidden");
  $("result-card").classList.remove("hidden");
  $("mystery-badge").textContent = code;
  $("copy-status").textContent = "";

  window.GiftQuizAPI = {
    getResult: () => ({ code }),
    getConfigMeta: () => ({ questions: totalQuestions(), version: state.config.version || 1 }),
  };
}

function next() {
  if (state.answers[state.index] == null) {
    $("hint").textContent = "Prvo odaberi odgovor koji ti najviše paše.";
    return;
  }
  if (state.index < totalQuestions() - 1) {
    state.index += 1;
    $("hint").textContent = "Odgovori onako kako osjećaš — nema krivih izbora.";
    render();
  } else {
    showResult();
  }
}

function back() {
  if (state.index > 0) {
    state.index -= 1;
    $("hint").textContent = "";
    render();
  }
}

function restart() {
  state.index = 0;
  state.answers = [];
  $("result-card").classList.add("hidden");
  $("quiz-card").classList.remove("hidden");
  $("hint").textContent = "Odgovori onako kako osjećaš — nema krivih izbora.";
  render();
}

async function copyResult() {
  const code = $("mystery-badge").textContent.trim();
  const text = `Moja misteriozna opcija je: ${code}`;
  try {
    await navigator.clipboard.writeText(text);
    $("copy-status").textContent = "Kopirano. Možeš mi poslati poruku. :)";
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      $("copy-status").textContent = "Kopirano. Možeš mi poslati poruku. :)";
    } catch {
      $("copy-status").textContent = `Samo mi pošalji: ${code}`;
    }
    document.body.removeChild(ta);
  }
}

async function init() {
  $("next-btn").addEventListener("click", next);
  $("back-btn").addEventListener("click", back);
  $("restart-btn").addEventListener("click", restart);
  $("copy-btn").addEventListener("click", copyResult);

  try {
    state.config = await getQuiz();
    render();
  } catch (error) {
    console.error(error);
    $("question-text").textContent = "Kviz se trenutno nije uspio učitati.";
    $("hint").textContent = "Osvježi stranicu za koji trenutak.";
  }
}

init();
