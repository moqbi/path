/**
 * العمرُ (القاعدة ٥٠١) — نسخةُ `packages/shared/src/age.ts` حرفاً بحرف: مشروعُ الجذر لا يقرأ الحزم.
 */
export const MIN_AGE = 13;

export function parseBirth(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  if (y < 1900) return null;
  return date;
}

export function ageOn(birth: Date, at = new Date()): number {
  const riyadh = new Date(at.getTime() + 3 * 60 * 60 * 1000);
  let age = riyadh.getUTCFullYear() - birth.getUTCFullYear();
  const beforeBirthday =
    riyadh.getUTCMonth() < birth.getUTCMonth() ||
    (riyadh.getUTCMonth() === birth.getUTCMonth() && riyadh.getUTCDate() < birth.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age;
}
