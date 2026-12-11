import { push, type PushMessage } from "./push";

/**
 * تنبيهاتُ التفاعل مجمّعة (القاعدة ٥٦٥) — **بقرار المالك**: أوّلُ تفاعلٍ على الشيء يصل في الحال،
 * وما يأتي بعده في خمس دقائق لا يقرع جرساً لكلّ واحد، بل يُجمع ويصل في آخرها تنبيهاً واحداً
 * «Sara وNoura و٢ غيرهم تفاعلوا مع لحظتك». عشرون تفاعلاً في دقيقتين عشرون رنّةً تُسكَت.
 *
 * في الذاكرة لا في القاعدة: تنبيهٌ تأخّر خمس دقائق لا يُحفظ عبر إعادة تشغيل — أسوأُ ما يقع أن
 * يضيع ملخّصٌ واحد، والتبويبُ سجلُّه كاملاً.
 */
export const BATCH_MS = 5 * 60_000;

type Pending = { names: string[]; faces: string[]; last: PushMessage | null; body?: string; timer: ReturnType<typeof setTimeout> | null };
const open = new Map<string, Pending>();

/** «A»، «A وB»، «A وB و٣ غيرهم». */
function names(list: string[]): string {
  if (list.length <= 1) return list[0] ?? "صديقك";
  if (list.length === 2) return `${list[0]} و${list[1]}`;
  return list.length === 3 ? `${list[0]} و${list[1]} وشخص آخر` : `${list[0]} و${list[1]} و${(list.length - 2).toLocaleString("ar-SA")} غيرهم`;
}

/**
 * @param key   ما يُجمع عليه: `r:<لحظة>` أو `cr:<تعليق>` أو `sr:<قصّة>` أو `nr:<نوت>`، مع صاحبه.
 * @param who   اسمُ من فعل — للملخّص.
 * @param face  وجهُ التفاعل — للملخّص.
 * @param verb  الفعلُ بالجمع: «تفاعلوا مع لحظتك».
 * @param body  متنُ الملخّص إن اختلف عن متن التنبيه المفرد.
 */
export function pushBatched(key: string, message: PushMessage, who: string, face: string, verb: string, body?: string): void {
  const now = open.get(key);
  if (!now) {
    // الأوّلُ في الحال، ونافذةٌ تُفتح بعده.
    void push(message);
    const row: Pending = { names: [], faces: [], last: null, timer: null };
    row.timer = setTimeout(() => flush(key, verb), BATCH_MS);
    row.timer.unref?.();
    open.set(key, row);
    return;
  }
  if (!now.names.includes(who)) now.names.unshift(who);
  if (face && !now.faces.includes(face) && now.faces.length < 3) now.faces.push(face);
  now.last = message;
  now.body = body;
}

function flush(key: string, verb: string) {
  const row = open.get(key);
  open.delete(key);
  if (!row?.last || !row.names.length) return;
  const many = row.names.length > 1;
  void push({
    ...row.last,
    ...(row.body ? { body: row.body } : {}),
    title: `${names(row.names)} ${many ? verb : verb.replace(/^تفاعلوا/, "تفاعل")} ${row.faces.join("")}`.trim(),
  });
}
