"use client";

import { usePathname, useRouter } from "next/navigation";

/**
 * «رد» تحت التعليق (القاعدة ٥٢٤) — نسخةُ الجوّال: يكتب «@فلان » في حقل التعليق ويُرسَل الردُّ تحت
 * تعليقه. الحقلُ في صفحة اللحظة، فالضغطةُ من الخطّ الزمنيّ تفتح اللحظة ومعها `?reply=`، وفي
 * صفحتها حدثٌ يلتقطه الحقل.
 */
export const REPLY_EVENT = "athr:reply";
export type ReplyDraft = { momentId: string; commentId: string; person: { id: string; name: string } };

export function ReplyButton({ momentId, commentId, person }: ReplyDraft) {
  const router = useRouter();
  const path = usePathname();
  return (
    <button
      type="button"
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (path === `/m/${momentId}`) {
          window.dispatchEvent(new CustomEvent<ReplyDraft>(REPLY_EVENT, { detail: { momentId, commentId, person } }));
        } else router.push(`/m/${momentId}?reply=${commentId}`);
      }}
      className="text-[11px] font-semibold text-muted hover:text-ink-2"
    >
      رد
    </button>
  );
}
