"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { pickBestAnswer } from "@/app/face-actions";

/** نجمةُ أفضل إجابة (القاعدة ٥٣٧) — لصاحب السؤال بجانب كلّ إجابةٍ من غيره. */
export function BestStar({ momentId, commentId, on }: { momentId: string; commentId: string; on: boolean }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  return (
    <button
      type="button"
      disabled={busy}
      aria-label={on ? "ألغِ أفضل إجابة" : "اختر أفضل إجابة"}
      onClick={() =>
        start(async () => {
          await pickBestAnswer(momentId, on ? null : commentId);
          router.refresh();
        })
      }
      className="ms-auto shrink-0 px-1 text-[16px] leading-none disabled:opacity-50"
      style={{ color: on ? "var(--color-gold, #F6B93B)" : "var(--color-faint)" }}
    >
      ★
    </button>
  );
}
