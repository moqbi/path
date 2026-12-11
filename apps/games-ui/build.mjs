// يبني طاولةَ الألعاب صفحةً واحدة (القاعدة ٥٥٤): الجافاسكربت والأنماطُ داخل HTML، فلا تطلب
// الصفحةُ شيئاً من الشبكة. ويكتبها نصّاً في التطبيق (`apps/mobile/lib/games-html.ts`) فتصل
// بتحديث OTA مع بقيّة الواجهة، ومعها صفحةُ العرض الحيّ بقواعدٍ محلّيّة ولاعبين آليّين.
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const css = await readFile(resolve(here, "src/styles.css"), "utf8");

async function bundle(entry) {
  const out = await build({
    entryPoints: [resolve(here, entry)],
    bundle: true,
    write: false,
    format: "iife",
    target: ["safari15", "chrome100"],
    minify: true,
    jsxFactory: "h",
    jsxFragment: "Fragment",
    charset: "utf8",
    legalComments: "none",
  });
  return out.outputFiles[0].text;
}

const page = (js, title, demo = false) => `<!DOCTYPE html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no${demo ? "" : ",viewport-fit=cover"}">
<title>${title}</title>${demo ? '<meta name="claude:search" content="مشاهدة حية لطاولات ألعاب آثار: بلوت وجاكارو ولودو واكس او وكونكت فور والنقاط وإنسان حيوان جماد. تلعب ضد لاعبين آليين بقواعد الخادم نفسها، ومعها مشهد الفوز بالكأس والقصاصات. Live demo of card and board game tables.">' : ""}<style>${css}</style></head>
<body><div id="app"></div><script>${js.replace(/<\/script/gi, "<\\/script")}</script></body></html>`;

await mkdir(resolve(here, "dist"), { recursive: true });
const table = page(await bundle("src/app.tsx"), "آثار · الطاولة");
await writeFile(resolve(here, "dist/table.html"), table);
await writeFile(
  resolve(here, "../mobile/lib/games-html.ts"),
  `// مولَّدٌ من apps/games-ui (\`pnpm --filter @athar/games-ui build\`) — لا يُحرَّر بيده (القاعدة ٥٥٤).\nexport const GAMES_HTML = ${JSON.stringify(table)};\n`,
);
const demo = page(await bundle("src/demo/main.tsx"), "ألعاب آثار — مشاهدة حية", true);
await writeFile(resolve(here, "dist/demo.html"), demo);
console.log(`table ${(table.length / 1024).toFixed(1)}KB · demo ${(demo.length / 1024).toFixed(1)}KB`);
