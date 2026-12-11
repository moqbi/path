/**
 * تصميمُ كلّ لعبة من لوحة التحكّم (القاعدة ٥٥٩) — **بقرار المالك**: صورٌ تُرفع فتتبدّل في الطاولة
 * بلا نشر نسخة. والخاناتُ قائمةٌ مغلقة لكلّ لعبة: ما لا يُرسم في لعبةٍ لا خانةَ له فيها.
 * فارغةً تُرسم الطاولةُ بـ«ليل آثار».
 */
export type GameSlot = "table" | "piece0" | "piece1" | "piece2" | "piece3" | "cardBack";

export const GAME_SLOT_LABEL: Record<GameSlot, { name: string; hint: string; size: number; alpha: boolean }> = {
  table: { name: "صورة الطاولة", hint: "خلفيّةُ صفحة اللعبة كلّها، بنسبة الجوّال (١٠٨٠×١٩٢٠ تقريباً) — يُعتَم فوقها قليلاً ليُقرأ ما عليها", size: 1440, alpha: false },
  piece0: { name: "الحجر الأوّل", hint: "PNG بخلفيّة شفّافة، مربّع", size: 256, alpha: true },
  piece1: { name: "الحجر الثاني", hint: "PNG بخلفيّة شفّافة، مربّع", size: 256, alpha: true },
  piece2: { name: "الحجر الثالث", hint: "PNG بخلفيّة شفّافة، مربّع", size: 256, alpha: true },
  piece3: { name: "الحجر الرابع", hint: "PNG بخلفيّة شفّافة، مربّع", size: 256, alpha: true },
  cardBack: { name: "ظهر الورق", hint: "بنسبة الورقة (٢:٣ تقريباً)", size: 480, alpha: false },
};

/** ما يُرسم في كلّ لعبة. والأحجارُ بترتيب الألوان: الكهرمانيّ ثمّ المرجانيّ ثمّ الأزرق ثمّ الأخضر — وفي اكس او وكونكت فور الأوّلُ للمضيف. */
export const GAME_SLOTS: Record<string, GameSlot[]> = {
  XO: ["table", "piece0", "piece1"],
  CONNECT4: ["table", "piece0", "piece1"],
  DOTS: ["table"],
  LETTERS: ["table"],
  JACKAROO: ["table", "piece0", "piece1", "piece2", "piece3", "cardBack"],
  LUDO: ["table", "piece0", "piece1", "piece2", "piece3"],
  BALOOT: ["table", "cardBack"],
};

export const isGameSlot = (kind: string, slot: string): slot is GameSlot => (GAME_SLOTS[kind] ?? []).includes(slot as GameSlot);
