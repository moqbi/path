"use client";

import { createContext, useContext } from "react";
import type { Banner } from "@/lib/notices";

/**
 * شريطُ التنبيه تحت رأس كلّ تبويب (القاعدة ٥٣٢) — نسخةُ `apps/mobile/components/notice-banner.tsx`.
 * يُقرأ مرّةً في التخطيط ويصل الرؤوسَ بسياق: الرأسُ يُرسم في مكوّناتٍ لا تقرأ القاعدة (القاعدة ١١٢).
 * لا يُغلق من المتصفّح — إعلانُ الإدارة لكلّ أحد.
 */
const NoticeContext = createContext<Banner | null>(null);

export function NoticeProvider({ banner, children }: { banner: Banner | null; children: React.ReactNode }) {
  return <NoticeContext.Provider value={banner}>{children}</NoticeContext.Provider>;
}

export function NoticeBanner() {
  const banner = useContext(NoticeContext);
  if (!banner) return null;
  return (
    <div
      className="shrink-0 px-4 py-2 text-center text-[13px] font-bold leading-5"
      style={{ background: banner.bg, color: banner.fg }}
    >
      {banner.text}
    </div>
  );
}
