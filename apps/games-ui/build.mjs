// يبني طاولاتِ الألعاب (القاعدة ٥٥٤): **لكلّ لعبةٍ صفحتُها** — الجافاسكربت والأنماطُ داخل HTML فلا
// تطلب الصفحةُ شيئاً من الشبكة — ويكتبها نصوصاً في التطبيق (`apps/mobile/lib/games-html.ts`) فتصل
// بتحديث OTA. ومعها المشاهدةُ الحيّة: نافذةُ الألعاب الزجاجيّة، وكلُّ لعبةٍ صفحةٌ بقواعدٍ محلّيّة.
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const css = await readFile(resolve(here, "src/styles.css"), "utf8");
const GAMES = { XO: "xo", CONNECT4: "connect4", DOTS: "dots", LETTERS: "letters", JACKAROO: "jackaroo", LUDO: "ludo", BALOOT: "baloot" };
const NAMES = { XO: "اكس او", CONNECT4: "كونكت فور", DOTS: "النقاط والمربعات", LETTERS: "إنسان حيوان جماد", JACKAROO: "جاكارو", LUDO: "لودو", BALOOT: "بلوت" };

async function bundle(entry, define = {}) {
  const out = await build({
    entryPoints: [resolve(here, entry)], bundle: true, write: false, format: "iife", target: ["safari15", "chrome100"],
    minify: true, jsxFactory: "h", jsxFragment: "Fragment", charset: "utf8", legalComments: "none", define,
  });
  return out.outputFiles[0].text;
}
const safe = (js) => js.replace(/<\/script/gi, "<\\/script");
const page = (js, title, inApp) => `<!DOCTYPE html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no${inApp ? ",viewport-fit=cover" : ""}">
<title>${title}</title><style>${css}</style></head>
<body><div id="app"></div><script>${safe(js)}</script></body></html>`;

await mkdir(resolve(here, "dist"), { recursive: true });
const pages = {};
for (const [kind, file] of Object.entries(GAMES)) pages[kind] = page(await bundle(`src/entries/${file}.ts`), `آثار · ${NAMES[kind]}`, true);
await writeFile(
  resolve(here, "../mobile/lib/games-html.ts"),
  `// مولَّدٌ من apps/games-ui (\`pnpm --filter @athar/games-ui build\`) — لا يُحرَّر بيده (القاعدة ٥٥٤).\n` +
    `// لكلّ لعبةٍ صفحتُها: الطاولةُ لا تحمل إلا لعبتها.\n` +
    `export const GAMES_HTML: Record<string, string> = ${JSON.stringify(pages)};\n`,
);

for (const [kind, file] of Object.entries(GAMES))
  await writeFile(resolve(here, `dist/${file}.html`), page(await bundle(`src/demo/${file}.ts`, { __KIND__: JSON.stringify(kind) }), `${NAMES[kind]} — مشاهدة حية`, false));
const launcher = (await readFile(resolve(here, "src/demo/launcher.html"), "utf8"));
await writeFile(resolve(here, "dist/index.html"), launcher);
// أشكالُ الطاولات المقترحة (القاعدة ٥٥٨) — صفحةُ مقارنةٍ لا تدخل التطبيق.
await writeFile(resolve(here, "dist/styles.html"), await readFile(resolve(here, "src/demo/styles.html"), "utf8"));
console.log(Object.entries(pages).map(([k, v]) => `${k} ${(v.length / 1024).toFixed(0)}KB`).join(" · "));
