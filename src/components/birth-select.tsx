"use client";

import { useState } from "react";

const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

/**
 * تاريخُ الميلاد اختيارٌ لا كتابة — نسخةُ `apps/mobile/components/birth-fields.tsx` في الويب
 * (القاعدة ٥٠٧): يومٌ وشهرٌ وسنة من قوائم، وأيّامُ الشهر تتبعه. حقلُ التاريخ يُكتب بصيغٍ تختلف
 * بين المتصفّحات واللغات فيردّه الخادم؛ والقوائمُ تُخرج `YYYY-MM-DD` دائماً. ولا قيمةَ حتى تُختار
 * الثلاثة — سنةٌ افتراضيّةٌ لم يلمسها صاحبُها ليست عمرَه.
 */
export function BirthSelect({
  name,
  onChange,
  tone = "dark",
  fieldClass,
}: {
  /** اسمُ الحقل في نموذجٍ يُرسَل (التسجيل). */
  name?: string;
  onChange?: (value: string) => void;
  tone?: "dark" | "light";
  fieldClass?: string;
}) {
  const [day, setDay] = useState("");
  const [month, setMonth] = useState("");
  const [year, setYear] = useState("");
  const now = new Date().getFullYear();
  const years = Array.from({ length: 101 }, (_, i) => String(now - i));
  const days = month && year ? new Date(Number(year), Number(month), 0).getDate() : 31;
  const value = day && month && year ? `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}` : "";

  const pick = (next: { day?: string; month?: string; year?: string }) => {
    const d = next.day ?? day;
    const m = next.month ?? month;
    const y = next.year ?? year;
    // يومٌ أكبرُ من أيّام الشهر الجديد يُرجع إلى آخره (٣١ ثمّ فبراير).
    const max = m && y ? new Date(Number(y), Number(m), 0).getDate() : 31;
    const fixed = d && Number(d) > max ? String(max) : d;
    setDay(fixed);
    setMonth(m);
    setYear(y);
    onChange?.(fixed && m && y ? `${y}-${m.padStart(2, "0")}-${fixed.padStart(2, "0")}` : "");
  };

  const style =
    tone === "dark"
      ? { background: "rgba(255,255,255,.08)", border: "1px solid rgba(255,255,255,.14)", color: "#fff", colorScheme: "dark" as const }
      : { background: "#EFE9DD", color: "#16212B", colorScheme: "light" as const };
  const cls = fieldClass ?? "h-[50px] min-w-0 rounded-xl px-2 text-[15px] outline-none";

  return (
    <div className="grid grid-cols-[1fr_1.4fr_1.2fr] gap-2" dir="rtl">
      <select aria-label="اليوم" required value={day} onChange={(e) => pick({ day: e.target.value })} className={cls} style={style}>
        <option value="">اليوم</option>
        {Array.from({ length: days }, (_, i) => String(i + 1)).map((d) => (
          <option key={d} value={d}>{d}</option>
        ))}
      </select>
      <select aria-label="الشهر" required value={month} onChange={(e) => pick({ month: e.target.value })} className={cls} style={style}>
        <option value="">الشهر</option>
        {MONTHS.map((label, i) => (
          <option key={label} value={String(i + 1)}>{label}</option>
        ))}
      </select>
      <select aria-label="السنة" required value={year} onChange={(e) => pick({ year: e.target.value })} className={cls} style={style}>
        <option value="">السنة</option>
        {years.map((y) => (
          <option key={y} value={y}>{y}</option>
        ))}
      </select>
      {name ? <input type="hidden" name={name} value={value} /> : null}
    </div>
  );
}
