import type { Context } from "hono";

/**
 * أنواعُ اللحظات التي لا يعرفها جوّالٌ قديم (القاعدة ٢٢٦).
 *
 * النسخةُ المنشورة ترسم ما لا تعرفه بطاقةً فارغة — «غيّر صورته» عند أوّل
 * صورة عرضٍ لحسابٍ جديد كانت قالباً أبيض بزرّ تفاعلٍ وحده. ونسخةٌ في المتجر
 * لا تُصحَّح إلا بتحديثٍ يُنزّله صاحبُها، فالخادمُ يحجبها عمّن لا يقول إنّه
 * يعرفها. والجوّالُ يقول ذلك في `x-moment-kinds`: كلُّ نوعٍ جديدٍ يرفع الرقم
 * ويُضاف هنا بدرجته.
 */
const SINCE: Record<string, number> = {
  AVATAR_CHANGED: 2,
  COINS_GRANTED: 2,
  // المودُ والسؤال (القاعدة ٤٨٤).
  MOOD: 3,
  QUESTION: 3,
  // اللعبةُ داخل اللحظة (القاعدة ٥٤١).
  GAME: 4,
  // كونكت فور والنقاط وإنسان حيوان جماد (القاعدة ٥٤٣): نسخةُ الدرجة ٤ ترسم كلَّ لعبةٍ لوحةَ اكس او.
  GAME_MORE: 5,
};

/**
 * شرطُ ما يُعرض — الأنواعُ المحجوبة، و`GAME_MORE` ليس نوعاً بل ألعابٌ غيرُ اكس او
 * تُحجب عمّن يعرف اللعبةَ ولا يعرفها.
 */
export function knownWhere(hide: string[]) {
  const kinds = hide.filter((kind) => kind !== "GAME_MORE");
  const parts: object[] = [];
  if (kinds.length) parts.push({ kind: { notIn: kinds } });
  if (hide.includes("GAME_MORE")) parts.push({ NOT: { game: { is: { kind: { not: "XO" } } } } });
  return parts.length ? { AND: parts } : {};
}

export function unknownKinds(c: Context) {
  const level = Number(c.req.header("x-moment-kinds") ?? 1) || 1;
  return Object.entries(SINCE)
    .filter(([, since]) => level < since)
    .map(([kind]) => kind);
}
