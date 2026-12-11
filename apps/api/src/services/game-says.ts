import { badRequest } from "../lib/errors";

/**
 * الرسائلُ الجاهزة داخل الألعاب (القاعدة ٥٥٧) — **بقرار المالك**: قائمةٌ مغلقة لا نصٌّ حرّ (فلا تمرّ
 * بقائمة الكلمات ولا يُكتب فيها شيء)، تظهر فقاعةً عند صورة مرسلها ثوانيَ ثمّ تذهب. **في الذاكرة لا في
 * القاعدة**: عمرُها ثماني ثوانٍ — كالمنارة في «من حولك» (القاعدة ٢٨٠)، عمليّةٌ واحدة. والخطُّ الحيّ
 * يوصلها (`announceGame` بعد كلّ POST على اللعبة).
 */
export const PHRASES = ["أحسنت 👏", "يا حظّك!", "دورك 😏", "استعجل شوي", "حركة حلوة!", "ههههه", "لعبة حلوة 🤝", "ثانية بس…"];
const LIFE = 8000;
const says = new Map<string, { userId: string; phrase: number; at: number }[]>();
const last = new Map<string, number>();

export function say(gameId: string, userId: string, phrase: number) {
  if (!Number.isInteger(phrase) || phrase < 0 || phrase >= PHRASES.length) throw badRequest("رسالة غير معروفة");
  const key = `${gameId}:${userId}`;
  const now = Date.now();
  if (now - (last.get(key) ?? 0) < 1500) throw badRequest("على مهلك 🙂");
  last.set(key, now);
  const list = (says.get(gameId) ?? []).filter((s) => now - s.at < LIFE && s.userId !== userId);
  list.push({ userId, phrase, at: now });
  says.set(gameId, list);
}

/** ما يظهر الآن عند صور اللاعبين: الرسالةُ نصّاً، وكم بقي لها. */
export function saysOf(gameId: string) {
  const now = Date.now();
  const list = (says.get(gameId) ?? []).filter((s) => now - s.at < LIFE);
  if (!list.length) says.delete(gameId);
  return list.map((s) => ({ userId: s.userId, text: PHRASES[s.phrase], id: `${s.userId}:${s.at}`, left: LIFE - (now - s.at) }));
}

// كنسٌ كلَّ دقيقة: لا تبقى مفاتيحُ ألعابٍ انتهت.
setInterval(() => {
  const now = Date.now();
  for (const [k, list] of says) if (!list.some((s) => now - s.at < LIFE)) says.delete(k);
  for (const [k, at] of last) if (now - at > 60000) last.delete(k);
}, 60000).unref?.();
