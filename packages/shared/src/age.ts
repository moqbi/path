/**
 * العمرُ والأهليّة (القاعدة ٥٠١) — يُحسب على الخادم من تاريخ الميلاد بيوم الرياض، ولا يُصدَّق
 * رقمٌ يرسله الجهاز. والشاشةُ تقرأ الحدودَ نفسها لتقول ما يُقال قبل الإرسال.
 */
export const MIN_AGE = 13;
export const ADULT_AGE = 18;

/** «YYYY-MM-DD» → تاريخٌ في منتصف يومه UTC، أو `null` إن لم يكن يوماً حقيقيّاً. */
export function parseBirth(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  if (y < 1900) return null;
  return date;
}

/** العمرُ بالسنين الكاملة في يوم الرياض. */
export function ageOn(birth: Date, at = new Date()): number {
  const riyadh = new Date(at.getTime() + 3 * 60 * 60 * 1000);
  let age = riyadh.getUTCFullYear() - birth.getUTCFullYear();
  const beforeBirthday =
    riyadh.getUTCMonth() < birth.getUTCMonth() ||
    (riyadh.getUTCMonth() === birth.getUTCMonth() && riyadh.getUTCDate() < birth.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age;
}

/** نسخةُ نصّ موافقة الظهور: تتغيّر حين يتغيّر النصّ فيُعرف ما وافق عليه كلٌّ. */
export const DISCOVER_CONSENT_VERSION = "2026-11-v1";

export const DISCOVER_CONSENT_TEXT =
  "عند تفعيل الظهور في «اكتشف العالم»، ستتمكّن حسابات آثار البالغة والمؤهّلة من مشاهدة: صورة العرض، " +
  "وصورة الغلاف، والاسم، والنبذة التعريفية. سيظلّ ملفك الشخصي مغلقاً، ولن تظهر لحظاتك أو تفاصيل حسابك " +
  "الخاصة للآخرين. يمكنك إيقاف الظهور في أي وقت من إعدادات الخصوصية، دون التأثير على أصدقائك الحاليين.";

/** حالاتُ الأهليّة كما تقرؤها الشاشة. */
export type DiscoverAccess = "ok" | "needBirth" | "minor" | "review" | "suspended" | "banned";
