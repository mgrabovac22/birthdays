import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const giftsDir = resolve(root, "gifts");
const outDir = resolve(root, "site", "gifts");
const mediaOut = join(outDir, "m");
const cfgPath = join(outDir, "gifts.config.json");

function hashName(name, salt) {
  return createHash("sha256").update(`${salt}:${name}`).digest("hex").slice(0, 16);
}

const cfg = JSON.parse(await readFile(cfgPath, "utf8"));
// Real key comes from GIFT_ADMIN_KEY (GitHub Secret or local env).
// The config value is only a local fallback placeholder, never the production key.
const adminKey = process.env.GIFT_ADMIN_KEY?.trim() || cfg.adminKey || "gift-salt";
const salt = adminKey;

// Masked questions are generated from the tag vocabulary used by the gifts.
const questionBlueprints = [
  {
    tag: "prilika",
    text: "Kakav ti je idealan dan?",
    labels: {
      svakidan: "Običan dan s malim ritualima",
      posebno: "Dan koji se pamti",
      iznenađenje: "Plan koji nastane usput",
    },
  },
  {
    tag: "boja",
    text: "Koji ton te najčešće privuče?",
    labels: {
      zemljani: "Topli, zemljani tonovi",
      svijetli: "Nježni svijetli tonovi",
      neutralno: "Neutralno, lako za kombiniranje",
      mix: "Miks boja i sitnih detalja",
    },
  },
  {
    tag: "odvaznost",
    text: "Koliko voliš da nešto iznenadi?",
    labels: {
      sigurno: "Držim se onoga što znam",
      srednje: "Mala promjena mi je baš ok",
      hrabro: "Daj mi nešto s karakterom",
    },
  },
  {
    tag: "stil",
    text: "Koji opis ti najviše sjedne?",
    labels: {
      klasicno: "Opušteno i bez kompliciranja",
      elegantno: "Sporožajno i malo elegantno",
      sportsko: "Lagano i za svaki dan",
      odvazno: "Zabavno i drugačije",
      glam: "Malo blještavo, ali tvoje",
      slojevito: "Praktično s detaljem koji čini razliku",
    },
  },
  {
    tag: "osjecaj",
    text: "Koji osjećaj bi ti najviše pašao?",
    labels: {
      udobno: "Udobno i prirodno",
      dotjerano: "Dotjerano i spremno",
      lagano: "Lagano i prozračno",
      posebno: "Nešto posebno baš za tebe",
    },
  },
  {
    tag: "energija",
    text: "Koji mali mood biraš danas?",
    labels: {
      mirno: "Miran i siguran",
      svjeze: "Svjež i lagan",
      razigrano: "Zaigran i spreman na iznenađenje",
    },
  },
];

function generateQuestions(gifts) {
  return questionBlueprints.flatMap(({ tag, text, labels }) => {
    const values = [...new Set(gifts.map((g) => g.tags?.[tag]).filter(Boolean))];
    if (values.length < 2) return [];
    return [{
      id: `q_${tag}`,
      text,
      options: values.map((value) => ({
        label: labels[value] || value,
        scores: { [tag]: { [value]: 3 } },
      })),
    }];
  });
}

const generatedQuestions = generateQuestions(cfg.gifts);
await rm(mediaOut, { recursive: true, force: true });
await mkdir(mediaOut, { recursive: true });
await mkdir(join(outDir, "api"), { recursive: true });

const publicGifts = [];
const adminGifts = [];
const comboGroups = new Map();

for (const g of cfg.gifts) {
  const src = join(giftsDir, g.file);
  const hashed = hashName(g.file, salt);
  // hashed filename keeps casual discovery hard while preserving image content type
  const mediaName = `${hashed}.png`;
  await copyFile(src, join(mediaOut, mediaName));

  const source = {
    id: g.id,
    file: g.file,
    label: g.label,
    items: g.items || [],
    media: `m/${mediaName}`,
    tags: g.tags || {},
    mysteryCode: g.mysteryCode,
  };

  // Any file whose name contains _combo_1 (or _combo_N) joins that single combo.
  const rawGroup = g.comboGroup || g.file.match(/_combo_(\d+)/i)?.[1];
  const comboGroup = rawGroup ? String(rawGroup).replace(/^combo_/i, "") : null;
  if (!comboGroup) {
    publicGifts.push({ id: g.id, mysteryCode: g.mysteryCode, combo: false, tags: g.tags });
    adminGifts.push({
      ...source,
      combo: false,
      comboGroup: null,
      comboItems: [],
      sources: [source],
      media: [source.media],
      originalFiles: [source.file],
    });
    continue;
  }
  if (!comboGroups.has(comboGroup)) comboGroups.set(comboGroup, []);
  comboGroups.get(comboGroup).push(source);
}

for (const [groupKey, sources] of comboGroups) {
  const first = sources[0];
  const comboItems = sources.flatMap((s) => s.items);
  const tags = {};
  for (const source of sources) {
    for (const [tag, value] of Object.entries(source.tags)) {
      if (!tags[tag]) tags[tag] = value;
    }
  }
  const id = `combo_${groupKey}`;
  publicGifts.push({ id, mysteryCode: first.mysteryCode, combo: true, tags });
  adminGifts.push({
    id,
    mysteryCode: first.mysteryCode,
    combo: true,
    comboGroup: `combo_${groupKey}`,
    comboItems,
    tags,
    label: `Combo ${groupKey}: ${comboItems.join(" + ")}`,
    // admin only: all images in this combo stay together
    sources,
    media: sources.map((s) => s.media),
    originalFiles: sources.map((s) => s.file),
  });
}

const publicConfig = {
  version: cfg.version,
  title: cfg.title,
  subtitle: cfg.subtitle,
  questions: generatedQuestions,
  gifts: publicGifts,
};

// No key in the public map: the hidden admin page carries the check locally.
const adminConfig = {
  version: cfg.version,
  title: cfg.title,
  gifts: adminGifts,
};

await writeFile(join(outDir, "quiz.public.json"), JSON.stringify(publicConfig));
await writeFile(join(outDir, "map.admin.json"), JSON.stringify(adminConfig));
await writeFile(join(outDir, "api", "quiz.json"), JSON.stringify({ ok: true, ...publicConfig }));
await writeFile(join(outDir, "api", "_meta.json"), JSON.stringify({
  ok: true,
  note: "Static hosting: JSON files act as read endpoints. Quiz scoring is client-side to keep it GitHub Pages compatible.",
  endpoints: {
    quiz: "./api/quiz.json",
    adminMap: "bundled only inside the hash-derived admin directory"
  }
}));

const adminSlug = createHash("sha256").update(`admin:${salt}`).digest("hex").slice(0, 24);
console.log(`Prepared ${publicGifts.length} gifts (images obfuscated in site/gifts/m/).`);
// Don't print the hidden path in public GitHub Actions logs.
if (process.env.GITHUB_ACTIONS !== "true") {
  console.log(`Hidden admin page: /gifts/${adminSlug}/index.html`);
}
