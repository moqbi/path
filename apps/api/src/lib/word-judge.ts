import Anthropic from "@anthropic-ai/sdk";
import { LETTER_CATEGORIES, startsWithLetter } from "../services/game-rules";

/**
 * حكَمُ «إنسان حيوان جماد» (القاعدة ٥٤٤): هل الكلمةُ من خانتها فعلاً؟ «جبنة» تبدأ بالجيم
 * وليست جماداً، و«جملة» ليست حيواناً — والحرفُ وحده كان يحسبهما صحيحتين.
 *
 * يُسأل Claude مرّةً لكلّ لاعبٍ حين يسلّم، بالكلمات الخمس وحدها — لا اسمَ ولا حساب —
 * ويردّ JSON بمخطّطٍ مقيّد. **وبلا مفتاحٍ أو بفشله يبقى الحرفُ هو الحكم** (`null`):
 * عطلُ خدمةٍ ثالثة لا يُسقط جولة.
 */

let client: Anthropic | null = null;
function api() {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  client ??= new Anthropic({ timeout: 15_000, maxRetries: 1 });
  return client;
}

const SCHEMA = {
  type: "object",
  properties: {
    valid: { type: "array", items: { type: "boolean" } },
  },
  required: ["valid"],
  additionalProperties: false,
} as const;

/** `true` لكلّ كلمةٍ صحيحةٍ في خانتها، و`false` لغيرها — أو `null` وما من حكَم. */
export async function judgeWords(letter: string, words: string[]): Promise<boolean[] | null> {
  const anthropic = api();
  if (!anthropic) return null;
  // ما لا يبدأ بالحرف صفرٌ أصلاً: لا يُسأل عنه.
  const asked = LETTER_CATEGORIES.map((category, i) => ({ category, word: words[i] ?? "", i })).filter((row) =>
    startsWithLetter(row.word, letter),
  );
  const out = LETTER_CATEGORIES.map(() => false);
  if (!asked.length) return out;

  const lines = asked.map((row, n) => `${n + 1}. الخانة: ${row.category} — الإجابة: «${row.word}»`).join("\n");
  try {
    const response = await anthropic.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 2000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      system:
        "أنت حكَمُ لعبة «إنسان حيوان جماد» العربية. لكلّ إجابةٍ قل هل هي فعلاً من خانتها: " +
        "إنسان = اسمُ علمٍ لشخص (مثل سارة، جاسم). حيوان = اسمُ حيوانٍ أو طائرٍ أو حشرةٍ أو سمكة. " +
        "نبات = نباتٌ أو شجرةٌ أو زهرةٌ أو خضارٌ أو فاكهةٌ أو حبوب. جماد = شيءٌ غيرُ حيٍّ ولا نبات ولا طعام (مثل جدار، كرسي)؛ " +
        "الأطعمةُ المصنوعة كالجبن والخبز ليست جماداً. بلاد = دولةٌ أو مدينةٌ أو منطقةٌ معروفة. " +
        "اقبل الأخطاءَ الإملائيّة اليسيرة والعامّيّة الخليجيّة الشائعة، وارفض الجملَ والكلماتِ التي لا تنتمي للخانة. " +
        "أعد مصفوفة `valid` بطول الإجابات وبترتيبها.",
      messages: [{ role: "user", content: `الحرف: ${letter}\n${lines}` }],
    });
    if (response.stop_reason === "refusal") return null;
    const text = response.content.find((block) => block.type === "text");
    if (!text || text.type !== "text") return null;
    const parsed = JSON.parse(text.text) as { valid?: unknown };
    const valid = parsed.valid;
    if (!Array.isArray(valid) || valid.length !== asked.length) return null;
    asked.forEach((row, n) => {
      out[row.i] = valid[n] === true;
    });
    return out;
  } catch (error) {
    console.warn("[الحكم] تعذّر الحكم على الإجابات — يبقى الحرفُ وحده", error instanceof Error ? error.message : error);
    return null;
  }
}
