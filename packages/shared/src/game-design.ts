/**
 * تصميمُ كلّ لعبة من لوحة التحكّم (القاعدة ٥٥٩) — **بقرار المالك**: صورٌ تُرفع فتتبدّل في الطاولة
 * بلا نشر نسخة. والخاناتُ قائمةٌ مغلقة لكلّ لعبة: ما لا يُرسم في لعبةٍ لا خانةَ له فيها.
 * فارغةً تُرسم الطاولةُ بـ«ليل آثار».
 */
export type GameSlot = "table" | "board" | "piece0" | "piece1" | "piece2" | "piece3" | "cardBack" | "music";

export const GAME_SLOT_LABEL: Record<GameSlot, { name: string; hint: string; size: number; alpha: boolean }> = {
  table: { name: "الخلفيّة", hint: "خلفيّةُ صفحة اللعبة كلّها، بنسبة الجوّال (١٠٨٠×١٩٢٠ تقريباً) — يُعتَم فوقها قليلاً ليُقرأ ما عليها", size: 1440, alpha: false },
  board: { name: "اللوح في الوسط", hint: "يحلّ محلّ اللوح المرسوم والأحجارُ فوقه — مربّع، وفي لودو وجاكارو بتقسيمهما المعروف واتّجاههما", size: 1440, alpha: true },
  piece0: { name: "الحجر الأوّل", hint: "PNG بخلفيّة شفّافة، مربّع", size: 256, alpha: true },
  piece1: { name: "الحجر الثاني", hint: "PNG بخلفيّة شفّافة، مربّع", size: 256, alpha: true },
  piece2: { name: "الحجر الثالث", hint: "PNG بخلفيّة شفّافة، مربّع", size: 256, alpha: true },
  piece3: { name: "الحجر الرابع", hint: "PNG بخلفيّة شفّافة، مربّع", size: 256, alpha: true },
  cardBack: { name: "ظهر الورق", hint: "بنسبة الورقة (٢:٣ تقريباً)", size: 480, alpha: false },
  music: { name: "الموسيقى", hint: "ملفّ MP3 أو M4A يُعاد بلا نهاية مكان الموسيقى المولَّدة — ٢ ميغا على الأكثر (نحو دقيقتين بجودةٍ ١٢٨)", size: 0, alpha: false },
};

/** ما يُرسم في كلّ لعبة. والأحجارُ بترتيب الألوان: الكهرمانيّ ثمّ المرجانيّ ثمّ الأزرق ثمّ الأخضر — وفي اكس او وكونكت فور الأوّلُ للمضيف. */
export const GAME_SLOTS: Record<string, GameSlot[]> = {
  XO: ["table", "board", "piece0", "piece1", "music"],
  CONNECT4: ["table", "board", "piece0", "piece1", "music"],
  DOTS: ["table", "board", "music"],
  LETTERS: ["table", "music"],
  JACKAROO: ["table", "board", "piece0", "piece1", "piece2", "piece3", "cardBack", "music"],
  LUDO: ["table", "board", "piece0", "piece1", "piece2", "piece3", "music"],
  BALOOT: ["table", "board", "cardBack", "music"],
};

/** أقصى حجمٍ لموسيقى لعبة: تُرسل للطاولة `data:` مرّةً عند فتحها. */
export const GAME_MUSIC_BYTES = 2_000_000;
/** ألوانُ اللاعبين الأربعة بترتيبها، ولونُ اللمسة — `#RRGGBB`، وفارغُها ألوانُ «ليل آثار». */
export const GAME_HEX = /^#[0-9a-fA-F]{6}$/;

export const isGameSlot = (kind: string, slot: string): slot is GameSlot => (GAME_SLOTS[kind] ?? []).includes(slot as GameSlot);
