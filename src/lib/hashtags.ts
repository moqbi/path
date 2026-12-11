// نسخةُ `packages/shared/src/hashtags.ts` حرفاً بحرف — مشروعُ الجذر لا يرى الحزم (القاعدة ١٤٢).
/**
 * الهاشتاق في اللحظة (القاعدة ٥٦٦) — **بقرار المالك**: «#» في نصّ اللحظة يصير وسماً يُضغط،
 * والرائجُ منه في البحث الذكيّ، وضغطُه يُري من استعمله ولحظاتِه — ممّا يراه القارئ وحده.
 *
 * والحروفُ قائمةٌ مكتوبة لا `\p{L}`: الهجرةُ تستخرج ما نُشر قبلها بتعبير Postgres، فالمجموعةُ
 * نفسُها في المكانين — حرفٌ يقبله أحدهما ويرفضه الآخر يجعل وسماً يُرى ولا يُوجد. لاتينيّةٌ وأرقامٌ
 * و«_» والعربيّةُ من الهمزة إلى الياء وأرقامُها وحروفُ الفارسيّة الشائعة.
 */
export const HASHTAG_CHARS = "0-9A-Za-z_\\u0621-\\u064A\\u0660-\\u0669\\u066E-\\u06D3";
export const HASHTAG_MAX = 30;
/** وسومٌ في اللحظة الواحدة على الأكثر — ما زاد ضجيجٌ لا يُبحث به. */
export const HASHTAGS_PER_MOMENT = 10;

const TAG = new RegExp(`#([${HASHTAG_CHARS}]{1,${HASHTAG_MAX}})`, "g");

/** الوسمُ مطويّاً: «#الرياض» و«#الرياض» و«#Riyadh» و«#riyadh» واحد. */
export function foldTag(tag: string): string {
  return tag
    .replace(/^#/, "")
    .replace(/ـ/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .toLowerCase();
}

/** وسومُ النصّ مطويّةً بلا تكرار — بترتيب ظهورها. */
export function extractHashtags(text: string | null | undefined): string[] {
  if (!text) return [];
  const out: string[] = [];
  for (const match of text.matchAll(TAG)) {
    const tag = foldTag(match[1]!);
    // وسمٌ من رقمٍ وحده ليس وسماً («#١» ترقيم).
    if (tag.length < 2 || /^[0-9٠-٩_]+$/.test(tag)) continue;
    if (!out.includes(tag)) out.push(tag);
    if (out.length >= HASHTAGS_PER_MOMENT) break;
  }
  return out;
}

/** النصُّ قطعاً: نصٌّ عاديّ ووسومٌ تُضغط — للرسم في الجوّال والويب. */
export function splitHashtags(text: string): { text: string; tag?: string }[] {
  const out: { text: string; tag?: string }[] = [];
  let last = 0;
  for (const match of text.matchAll(TAG)) {
    const at = match.index ?? 0;
    const tag = foldTag(match[1]!);
    if (tag.length < 2 || /^[0-9٠-٩_]+$/.test(tag)) continue;
    if (at > last) out.push({ text: text.slice(last, at) });
    out.push({ text: match[0], tag });
    last = at + match[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}
