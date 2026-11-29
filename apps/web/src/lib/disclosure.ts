/**
 * أسبابُ فتح محادثةٍ خاصّة من اللوحة (القاعدة ٥٠٠) — قائمةٌ مغلقة يقرؤها النموذجُ والإجراءُ معاً،
 * فلا تجلس في ملفّ `"use server"` (القاعدة ١١٧). وما ليس منها يُردّ.
 */
export const DISCLOSURE_PURPOSES = [
  "طلب قضائي",
  "طلب جهة حكومية مختصة",
  "حماية حياة أو سلامة شخص",
] as const;

export type DisclosurePurpose = (typeof DISCLOSURE_PURPOSES)[number];

/** صلاحيةُ الفتح بعد كتابة سببه: نصف ساعة، ثمّ يُطلب السببُ من جديد. */
export const DISCLOSURE_MINUTES = 30;
