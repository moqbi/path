import Link from "next/link";
import { SparkIcon } from "@/components/icons";

/**
 * بابُ إكسسواراتي — صفحتُها `/me/accessories` بهيئة التطبيق (القاعدة ٥٣٧).
 * كانت نافذةً هنا تلبس بالضغطة بلا معاينة.
 */
export function Accessories({ disc = false }: { disc?: boolean }) {
  return (
    <Link
      href="/me/accessories"
      aria-label={disc ? "إكسسواراتي" : undefined}
      className={
        disc
          ? "flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/15 bg-[rgba(14,26,36,0.6)] text-[#F6B93B] backdrop-blur-md"
          : "flex shrink-0 items-center justify-center rounded-xl border border-line bg-card px-3.5 text-[13.5px] font-semibold text-ink-2"
      }
      style={disc ? undefined : { height: 46 }}
    >
      {disc ? <SparkIcon size={16} /> : "إكسسواراتي"}
    </Link>
  );
}
