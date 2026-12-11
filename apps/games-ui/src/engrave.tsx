import { h } from "./dom";
import { ATHR_MARK } from "./logo";

/**
 * علامةُ آثار محفورةً في الطاولة (القاعدة ٥٦٩) — **بقرار المالك**: لا ملصقةً فوقها. شكلُ العلامة
 * من شفافيّتها وحدها: قاعٌ أغمقُ من السطح، وظلٌّ على حافّتها العليا كأنّ الضوءَ من فوق لا يصل
 * داخلها، وحافّةٌ مضيئة تحت حافّتها السفلى حيث يرتفع الخشبُ أو الجوخُ ثانيةً. فتُقرأ حفراً في
 * المادّة على أيّ لون، وتتبع ثيمَ اللعبة لأنّها لا تحمل لوناً من عندها.
 *
 * `<svg>` واحد يعمل في الصفحة (بموضعٍ مطلق) وداخل لوحِ SVG (بـx وy) — فالطاولاتُ كلُّها بنسخةٍ واحدة.
 */
const TONES = {
  // جوخُ البلوت: قاعٌ داكنٌ وحافّةٌ فاتحةٌ خفيفة.
  felt: { body: 0.3, rim: 0.55, lip: 0.16 },
  // خشبُ جاكارو والبلوت: حفرٌ أعمق.
  wood: { body: 0.34, rim: 0.6, lip: 0.22 },
  // ألواحُ «ليل آثار» الداكنة: الحافّةُ المضيئة تحمل الشكل.
  night: { body: 0.32, rim: 0.5, lip: 0.12 },
} as const;
export type EngraveTone = keyof typeof TONES;

export function Engrave({
  tone,
  size,
  x,
  y,
  style,
  className,
}: {
  tone: EngraveTone;
  size: number;
  x?: number;
  y?: number;
  style?: Record<string, string | number>;
  className?: string;
}) {
  const t = TONES[tone];
  const id = `carve-${tone}`;
  return (
    <svg
      className={`engrave${className ? ` ${className}` : ""}`}
      viewBox="0 0 100 100"
      width={size}
      height={size}
      x={x}
      y={y}
      style={style}
      aria-hidden="true"
    >
      <defs>
        <filter id={id} x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB">
          <feFlood flood-color="#000" flood-opacity={t.body} />
          <feComposite in2="SourceAlpha" operator="in" result="body" />
          <feOffset in="SourceAlpha" dy="2.4" result="down" />
          <feGaussianBlur in="down" stdDeviation="1.4" result="soft" />
          <feComposite in="SourceAlpha" in2="soft" operator="out" result="rimArea" />
          <feFlood flood-color="#000" flood-opacity={t.rim} />
          <feComposite in2="rimArea" operator="in" result="rim" />
          <feOffset in="SourceAlpha" dy="1.4" result="below" />
          <feComposite in="below" in2="SourceAlpha" operator="out" result="lipArea" />
          <feFlood flood-color="#fff" flood-opacity={t.lip} />
          <feComposite in2="lipArea" operator="in" result="lip" />
          <feMerge>
            <feMergeNode in="lip" />
            <feMergeNode in="body" />
            <feMergeNode in="rim" />
          </feMerge>
        </filter>
      </defs>
      <image href={ATHR_MARK} x="6" y="6" width="88" height="88" filter={`url(#${id})`} />
    </svg>
  );
}
