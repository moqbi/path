"use client";

import { createContext, useContext, useEffect, useState } from "react";
import type { Banner } from "@/lib/notices";

/**
 * شريطُ التنبيه تحت رأس كلّ تبويب (القاعدة ٥٣٢) — نسخةُ `apps/mobile/components/notice-banner.tsx`.
 * يُقرأ مرّةً في التخطيط ويصل الرؤوسَ بسياق: الرأسُ يُرسم في مكوّناتٍ لا تقرأ القاعدة (القاعدة ١١٢).
 * و**يُغلق بـ×** (القاعدة ٥٤٦): لهذه الرسالة بعينها في هذا المتصفّح — رسالةٌ جديدةٌ تظهر من جديد.
 */
const NoticeContext = createContext<Banner | null>(null);
const KEY = "athr.banner.closed";

function mark(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return String(h >>> 0);
}

export function NoticeProvider({ banner, children }: { banner: Banner | null; children: React.ReactNode }) {
  return <NoticeContext.Provider value={banner}>{children}</NoticeContext.Provider>;
}

export function NoticeBanner() {
  const banner = useContext(NoticeContext);
  // بعد التركيب: التخزينُ المحلّيّ لا يُقرأ على الخادم، وإلّا اختلف النصّان عند الترطيب.
  const [closed, setClosed] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    try {
      setClosed(localStorage.getItem(KEY));
    } catch {
      setClosed(null);
    }
  }, []);
  if (!banner || closed === undefined) return null;
  const id = mark(banner.text);
  if (closed === id) return null;
  return (
    <div
      className="flex shrink-0 items-center gap-1 py-1.5 ps-4 pe-1.5 text-[13px] font-bold leading-5"
      style={{ background: banner.bg, color: banner.fg }}
    >
      <span className="min-w-0 flex-1 py-0.5 text-center">{banner.text}</span>
      <button
        type="button"
        aria-label="إخفاء التنبيه"
        onClick={() => {
          setClosed(id);
          try {
            localStorage.setItem(KEY, id);
          } catch {
            /* متصفّحٌ يمنع التخزين: يُخفى لهذه الزيارة */
          }
        }}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>
  );
}
