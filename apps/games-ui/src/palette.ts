/**
 * ألوانُ اللاعبين (القاعدة ٥٦٠) — **من لوحة التحكّم إن ضُبطت**، وإلّا ألوانُ «ليل آثار»: الكهرمانيّ ثمّ المرجانيّ
 * ثمّ الأزرق ثمّ الأخضر. مصفوفتان تُكتبان في مكانهما (`setColors`) فكلُّ رسمٍ يقرأ اللونَ الحاليّ بلا تمريره.
 * وجاكارو يرتّبها بفريقيه: الكهرمانيّ والأخضر ضدّ الأزرق والمرجانيّ.
 */
export const DEFAULT_COLORS = ["#F6B93B", "#FF7A5A", "#4FB6E8", "#5CCB8A"];
export const SEAT_COLORS = [...DEFAULT_COLORS];
export const JACK_COLORS = [DEFAULT_COLORS[0], DEFAULT_COLORS[2], DEFAULT_COLORS[3], DEFAULT_COLORS[1]];

const HEX = /^#[0-9a-fA-F]{6}$/;
export function setColors(colors: string[] | undefined) {
  for (let i = 0; i < 4; i++) SEAT_COLORS[i] = colors && HEX.test(colors[i] ?? "") ? colors[i] : DEFAULT_COLORS[i];
  JACK_COLORS[0] = SEAT_COLORS[0];
  JACK_COLORS[1] = SEAT_COLORS[2];
  JACK_COLORS[2] = SEAT_COLORS[3];
  JACK_COLORS[3] = SEAT_COLORS[1];
}
