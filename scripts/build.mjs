import { copyFile, cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { build } from "esbuild";

const run = promisify(execFile);
const root = fileURLToPath(new URL("../", import.meta.url));
const dist = resolve(root, "dist");
if (dirname(dist) !== resolve(root)) throw new Error("Invalid build output directory.");
await rm(dist, { recursive: true, force: true });
await Promise.all(["assets", "js", "licenses", "gifts", "gifts/api"].map((folder) =>
  mkdir(join(dist, folder), { recursive: true })));

const sources = [
  "index.html", "styles.css", "assets/star.png", "assets/celestial-envelope.webp",
  "js/app.js", "js/birthday-screens.js", "js/calendar.js", "js/gift-game.js", "js/playground.js", "js/themes.js",
  "gifts/index.html", "gifts/gifts.css", "gifts/api.js", "gifts/app.js", "gifts/admin.js",
  "gifts/api/quiz.json", "gifts/api/_meta.json",
];
const fontSources = {
  "@fontsource-variable/dm-sans": ["dm-sans-latin-wght-normal.woff2", "dm-sans-latin-ext-wght-normal.woff2"],
  "@fontsource/dm-serif-display": [
    "dm-serif-display-latin-400-normal.woff2",
    "dm-serif-display-latin-ext-400-normal.woff2",
    "dm-serif-display-latin-400-italic.woff2",
    "dm-serif-display-latin-ext-400-italic.woff2",
  ],
};

await run(process.execPath, [join(root, "scripts", "build-gifts.mjs")], { cwd: root, stdio: "inherit" });
await cp(join(root, "site", "gifts", "m"), join(dist, "gifts", "m"), { recursive: true });

await Promise.all([
  ...sources.map((file) => copyFile(join(root, "site", file), join(dist, file))),
  ...Object.entries(fontSources).flatMap(([pkg, files]) => [
    ...files.map((file) => copyFile(join(root, "node_modules", pkg, "files", file), join(dist, "assets", file))),
    copyFile(join(root, "node_modules", pkg, "LICENSE"), join(dist, "licenses", `${pkg.split("/").at(-1)}.txt`)),
  ]),
  copyFile(join(root, "node_modules/three/LICENSE"), join(dist, "licenses/three.txt")),
  writeFile(join(dist, ".nojekyll"), ""),
  build({
    absWorkingDir: root,
    entryPoints: ["site/js/scene.js"],
    outfile: join(dist, "js/scene.js"),
    format: "esm",
    target: "es2022",
    bundle: true,
    minify: true,
    legalComments: "none",
  }),
]);
// Admin page and its map live at a hash-derived path, never at a guessable URL.
const giftConfig = JSON.parse(await readFile(join(root, "site", "gifts", "gifts.config.json"), "utf8"));
const adminKey = process.env.GIFT_ADMIN_KEY?.trim() || giftConfig.adminKey || "gift-salt";
const adminSlug = createHash("sha256").update(`admin:${adminKey}`).digest("hex").slice(0, 24);
const adminDir = join(dist, "gifts", adminSlug);
await mkdir(adminDir, { recursive: true });
const escapeAttr = (value) => String(value).replace(/[&<>"']/g, (c) => (
  { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
));
const adminHtml = (await readFile(join(root, "site", "gifts", "admin.html"), "utf8"))
  .replace("<head>", [
    "<head>",
    '    <base href="../">',
    `    <meta name="gift-admin-key" content="${escapeAttr(adminKey)}">`,
    `    <meta name="gift-admin-map" content="./${adminSlug}/map.json">`,
  ].join("\n"));
await writeFile(join(adminDir, "index.html"), adminHtml);
await copyFile(join(root, "site", "gifts", "map.admin.json"), join(adminDir, "map.json"));
console.log("Static site built in dist/.");
