import { randomFrom } from "./themes.js";

const jokes = [
  ["Službena dozvola za tortu", "Danas možeš uzeti i rub i sredinu. Čestitka je upravo ovjerila dozvolu."],
  ["Izvještaj iz svemira", "Zvijezde tvrde da danas izgledaš sjajno. Neovisno mišljenje Mjeseca još čekamo."],
  ["Rođendanska prognoza", "Izgledni su naleti smijeha, pljuskovi konfeta i vrlo visoka vjerojatnost druge kriške torte."],
  ["Poklon iz budućnosti", "Tvoja buduća verzija poručuje da je ova godina bila odlična. Posebno preporučuje više plesa."],
];

const surprises = [
  ["Mini izazov", "Zaželi jednu malu i jednu ludu želju. Malu pokušaj ostvariti ovaj tjedan. Ludu zadrži za sebe."],
  ["Tri sekunde slave", "Uspravi se kao da upravo primaš nagradu za najbolju osobu na tulumu. Pljesak je zaslužen."],
  ["Odaberi pjesmu dana", "Pusti onu pjesmu koju uvijek pojačaš kad si sam. Danas je prva na popisu."],
  ["Kupon za jedan spontani plan", "Odaberi dobro društvo i napravite nešto što sutra vrijedi prepričati."],
];

export function giftDeck(name, seed, round = 0) {
  const rng = randomFrom(seed ^ Math.imul(round + 1, 0x6e62a9));
  const deck = [
    jokes[Math.floor(rng() * jokes.length)],
    surprises[Math.floor(rng() * surprises.length)],
    [name ? `Za tebe, ${name} ✦` : "Velika rođendanska želja ✦",
      "Neka ti nova godina donese puno zdravlja, dobra iznenađenja i ljude s kojima je svaki običan dan pomalo slavlje. Sretan rođendan!"],
  ];
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export function createGiftGame({ onOpenChange, chime, canAnimate }) {
  const byId = (id) => document.getElementById(id);
  const dialog = byId("gift-game");
  const launch = byId("gift-game-open");
  const choices = [...byId("gift-grid").querySelectorAll("button")];
  const confetti = byId("game-confetti");
  const reward = byId("gift-reward");
  const again = byId("gift-game-again");
  const opened = new Set();
  const count = byId("gift-game-count");
  let opening;
  let name = "";
  let seed = 0;
  let round = 0;
  let deck = giftDeck(name, seed);

  function countGifts(bump = false) {
    count.textContent = `Otvoreno ${opened.size} / ${choices.length}`;
    again.hidden = opened.size < choices.length;
    dialog.classList.toggle("is-complete", opened.size === choices.length);
    count.classList.remove("is-bumped");
    if (bump && canAnimate()) {
      void count.offsetWidth;
      count.classList.add("is-bumped");
    }
  }

  function reset() {
    clearTimeout(opening);
    opened.clear();
    deck = giftDeck(name, seed, round);
    choices.forEach((choice) => {
      choice.classList.remove("is-open", "is-opening");
      choice.setAttribute("aria-pressed", "false");
    });
    confetti.replaceChildren();
    reward.hidden = true;
    byId("gift-reward-title").textContent = "";
    byId("gift-reward-message").textContent = "";
    countGifts();
  }

  // Paper confetti with a real arc: it bursts up, slows, then tumbles down out of the panel.
  function scatter(choice, amount = 56, rain = false) {
    if (!canAnimate()) return;
    const center = choice.getBoundingClientRect();
    const panel = confetti.getBoundingClientRect();
    const palette = ["#fef0ba", "#fb88b3", "#b9aeff", "#76e5db", "#ffb477", "#ffffff"];
    const shapes = ["", "dot", "ribbon"];
    while (confetti.childElementCount > 160) confetti.firstElementChild.remove();
    for (let i = 0; i < amount; i += 1) {
      const spark = document.createElement("i");
      const shape = shapes[i % 3];
      if (shape) spark.className = shape;
      const angle = rain ? Math.PI / 2 + (Math.random() - .5) * .6 : -Math.PI / 2 + (Math.random() - .5) * 2.6;
      const power = rain ? 40 + Math.random() * 60 : 90 + Math.random() * 170;
      const dx = Math.cos(angle) * power;
      const dy = Math.sin(angle) * power;
      const drift = (Math.random() - .5) * 120;
      const fall = 220 + Math.random() * 260;
      const spin = (Math.random() < .5 ? -1 : 1) * (360 + Math.random() * 720);
      const flip = 180 + Math.random() * 540;
      spark.style.left = rain ? `${Math.random() * panel.width}px` : `${center.left - panel.left + center.width / 2}px`;
      spark.style.top = rain ? "-20px" : `${center.top - panel.top + center.height * .39}px`;
      spark.style.setProperty("--bit", palette[i % palette.length]);
      const flight = spark.animate([
        { transform: "translate(-50%, -50%) rotate(0deg) rotateX(0deg) scale(.4)", opacity: 1, easing: "cubic-bezier(.15, .75, .35, 1)" },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(${spin * .4}deg) rotateX(${flip * .4}deg) scale(1)`, opacity: 1, offset: .3, easing: "cubic-bezier(.45, 0, .85, .55)" },
        { transform: `translate(calc(-50% + ${dx + drift}px), calc(-50% + ${dy + fall}px)) rotate(${spin}deg) rotateX(${flip}deg) scale(.85)`, opacity: 0 },
      ], { duration: 1500 + Math.random() * 900, delay: rain ? Math.random() * 500 : Math.random() * 80, fill: "both" });
      flight.finished.then(() => spark.remove(), () => spark.remove());
      confetti.append(spark);
    }
  }

  function reveal(index) {
    const [title, text] = deck[index];
    byId("gift-reward-title").textContent = title;
    byId("gift-reward-message").textContent = text;
    reward.hidden = false;
    reward.classList.remove("is-shown");
    if (canAnimate()) {
      void reward.offsetWidth;
      reward.classList.add("is-shown");
    }
  }

  choices.forEach((choice, index) => choice.addEventListener("click", () => {
    if (choice.classList.contains("is-opening")) return;
    const firstVisit = !opened.has(index);
    choices.forEach((button, i) => button.setAttribute("aria-pressed", String(i === index)));
    if (!firstVisit) {
      reveal(index);
      return;
    }
    const unwrap = () => {
      choice.classList.remove("is-opening");
      opened.add(index);
      choice.classList.add("is-open");
      reveal(index);
      countGifts(true);
      scatter(choice);
      const complete = opened.size === choices.length;
      if (complete) setTimeout(() => scatter(choice, 70, true), 260);
      chime(complete ? "reveal" : "spark");
    };
    if (!canAnimate()) {
      unwrap();
      return;
    }
    choice.classList.add("is-opening");
    chime("step", index + 1);
    opening = setTimeout(unwrap, 430);
  }));

  launch.addEventListener("click", () => {
    if (dialog.open) return;
    dialog.showModal();
    onOpenChange(true);
    (choices.find((_, index) => !opened.has(index)) ?? again).focus({ preventScroll: true });
  });
  byId("gift-game-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    onOpenChange(false);
    launch.focus({ preventScroll: true });
    confetti.replaceChildren();
  });
  again.addEventListener("click", () => {
    round += 1;
    reset();
    choices[0].focus({ preventScroll: true });
  });

  countGifts();
  return {
    setGreeting(value, newSeed) {
      if (name === value && seed === newSeed) return;
      name = value;
      seed = newSeed;
      round = 0;
      reset();
    },
  };
}
