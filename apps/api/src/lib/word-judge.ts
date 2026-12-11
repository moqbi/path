import { prisma } from "@athar/db";
import { LETTER_CATEGORIES, foldWord, startsWithLetter } from "../services/game-rules";

/**
 * حكَمُ «إنسان حيوان جماد» (القاعدة ٥٤٩) — **بقرار المالك**: قاموسٌ في القاعدة أوّلاً بلا كلفة،
 * وGemini للجديد وحده، ونتيجتُه تُحفظ فلا يُسأل عن الكلمة ثانيةً. «جبنة» تبدأ بالجيم وليست
 * جماداً — والحرفُ وحده كان يحسبها.
 *
 * - **الحرفُ أوّلاً**: ما لا يبدأ به صفرٌ ولا يُسأل عنه أحد.
 * - **ثمّ القاموس** (`GameWord`): الكلمةُ مطويّةً (`foldWord`) في خانتها، وحكمُها محفوظ. وما صحّحه
 *   مشرفٌ (`ADMIN`) لا يكتب فوقه الحكَم.
 * - **ثمّ Gemini للمجهول وحده**، بطلبٍ واحد للاعبٍ واحد: الكلماتُ وخاناتُها والحرفُ لا غير —
 *   لا اسمَ ولا حساب. ويردّ JSON بمخطّطٍ مقيّد، وما ردّه يُحفظ.
 * - **وبلا مفتاحٍ أو بفشله**: المجهولُ يُحكم بالحرف وحده ولا يُحفظ — عطلُ خدمةٍ ثالثة لا يُسقط
 *   جولةً ولا يكتب في القاموس حكماً لم يصدر.
 *
 * المفتاحُ `GEMINI_API_KEY` في `.env` الخادم وحده، والنموذجُ `GEMINI_MODEL` (افتراضاً
 * `gemini-3.5-flash` — يُراجَع في قائمة نماذج Google حين يتبدّل).
 */

const TIMEOUT_MS = 12_000;

const PROMPT =
  "أنت حكَمُ لعبة «إنسان حيوان جماد» العربية. لكلّ إجابةٍ قل هل هي فعلاً من خانتها: " +
  "إنسان = اسمُ علمٍ لشخص (مثل سارة، جاسم). حيوان = اسمُ حيوانٍ أو طائرٍ أو حشرةٍ أو سمكة. " +
  "نبات = نباتٌ أو شجرةٌ أو زهرةٌ أو خضارٌ أو فاكهةٌ أو حبوب. جماد = شيءٌ غيرُ حيٍّ ولا نبات ولا طعام (مثل جدار، كرسي)؛ " +
  "الأطعمةُ المصنوعة كالجبن والخبز ليست جماداً. بلاد = دولةٌ أو مدينةٌ أو منطقةٌ معروفة. " +
  "اقبل الأخطاءَ الإملائيّة اليسيرة والعامّيّة الخليجيّة الشائعة، وارفض الجملَ والكلماتِ التي لا تنتمي للخانة. " +
  "أعد مصفوفة valid بطول الإجابات وبترتيبها.";

type Row = { category: string; word: string; key: string; i: number };

/** يسأل Gemini عن المجهول — `null` بلا مفتاحٍ أو بفشلٍ أو بردٍّ لا يُقرأ. */
async function askGemini(letter: string, rows: Row[]): Promise<boolean[] | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash";
  const lines = rows.map((row, n) => `${n + 1}. الخانة: ${row.category} — الإجابة: «${row.word}»`).join("\n");
  const abort = new AbortController();
  const cut = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      signal: abort.signal,
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: PROMPT }] },
        contents: [{ role: "user", parts: [{ text: `الحرف: ${letter}\n${lines}` }] }],
        generationConfig: {
          temperature: 0,
          responseMimeType: "application/json",
          responseSchema: { type: "OBJECT", properties: { valid: { type: "ARRAY", items: { type: "BOOLEAN" } } }, required: ["valid"] },
        },
      }),
    });
    if (!res.ok) {
      console.warn(`[الحكم] ردّ Gemini ${res.status} — يبقى الحرفُ وحده`);
      return null;
    }
    const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const text = data.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
    const valid = (JSON.parse(text) as { valid?: unknown }).valid;
    if (!Array.isArray(valid) || valid.length !== rows.length) return null;
    return valid.map((one) => one === true);
  } catch (error) {
    console.warn("[الحكم] تعذّر سؤال Gemini — يبقى الحرفُ وحده", error instanceof Error ? error.message : error);
    return null;
  } finally {
    clearTimeout(cut);
  }
}

/** `true` لكلّ كلمةٍ صحيحةٍ في خانتها، و`false` لغيرها — أو `null` وما من حكَمٍ لأيٍّ منها. */
export async function judgeWords(letter: string, words: string[]): Promise<boolean[] | null> {
  const out = LETTER_CATEGORIES.map(() => false);
  const asked: Row[] = LETTER_CATEGORIES.map((category, i) => ({ category, word: words[i] ?? "", key: foldWord(words[i] ?? ""), i })).filter(
    (row) => startsWithLetter(row.word, letter) && row.key.length > 1,
  );
  if (!asked.length) return out;

  // القاموسُ أوّلاً — بلا كلفةٍ ولا انتظار.
  const known = await prisma.gameWord
    .findMany({
      where: { OR: asked.map((row) => ({ word: row.key, category: row.category })) },
      select: { word: true, category: true, valid: true },
    })
    .catch(() => [] as { word: string; category: string; valid: boolean }[]);
  const verdict = new Map(known.map((row) => [`${row.category}|${row.word}`, row.valid]));
  const unknown = asked.filter((row) => !verdict.has(`${row.category}|${row.key}`));
  for (const row of asked) {
    const hit = verdict.get(`${row.category}|${row.key}`);
    if (hit !== undefined) out[row.i] = hit;
  }
  if (known.length) {
    void prisma.gameWord
      .updateMany({ where: { OR: known.map((row) => ({ word: row.word, category: row.category })) }, data: { hits: { increment: 1 } } })
      .catch(() => undefined);
  }
  if (!unknown.length) return out;

  const answers = await askGemini(letter, unknown);
  if (!answers) {
    // بلا حكَم: المجهولُ يُحكم بالحرف، ولا يُحفظ حكمٌ لم يصدر. وإن لم يُعرف شيءٌ أصلاً فـ`null` كما كان.
    if (!known.length) return null;
    for (const row of unknown) out[row.i] = true;
    return out;
  }
  unknown.forEach((row, n) => {
    out[row.i] = answers[n]!;
  });
  // ما حكم به Gemini يُحفظ — وما صحّحه مشرفٌ لا يُكتب فوقه (`update` فارغ).
  await Promise.all(
    unknown.map((row, n) =>
      prisma.gameWord
        .upsert({
          where: { word_category: { word: row.key, category: row.category } },
          create: { word: row.key, category: row.category, valid: answers[n]!, source: "GEMINI" },
          update: {},
        })
        .catch(() => undefined),
    ),
  );
  return out;
}
