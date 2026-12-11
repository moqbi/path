"use client";

import { useActionState } from "react";
import { deactivateMyAccount } from "@/app/actions";

/**
 * إيقافُ الحساب شهرين (القاعدة ٥٤٨) — نسخةُ الجوّال: يختفي عن الجميع ويخرج من كلّ جهاز، ويرجع
 * بالدخول، وإن لم يرجع في شهرين يُحذف نهائياً. مطويٌّ كالحذف، والتأكيدُ كتأكيده.
 */
export function DeactivateAccount({ hasPassword, answer, hasEmail }: { hasPassword: boolean; answer: string; hasEmail: boolean }) {
  const [error, action, pending] = useActionState(deactivateMyAccount, null);
  return (
    <details className="mb-3 rounded-2xl border border-line bg-card">
      <summary className="flex cursor-pointer list-none items-center justify-between p-4">
        <span className="text-[13.5px] font-semibold text-ink">إيقاف الحساب</span>
        <span className="text-[11.5px] text-muted">شهرين</span>
      </summary>
      <form action={action} className="flex flex-col gap-3 border-t border-line p-4">
        <p className="text-[12.5px] leading-relaxed text-muted">
          يختفي حسابك عن الجميع وتخرج من كل أجهزتك: لا يراك أحد في دائرته ولا تُرى لحظاتك. ادخل من جديد متى شئت ويرجع كل
          شي كما كان. وإن ما رجعت خلال شهرين يُحذف نهائياً، ويصلك بريد قبلها بأسبوع.{" "}
          {hasPassword ? "اكتب كلمة مرورك للتأكيد." : hasEmail ? "اكتب بريدك للتأكيد:" : "اكتب اسمك للتأكيد:"}
        </p>
        {hasPassword ? null : (
          <p dir="auto" className="select-all text-[13px] font-semibold text-ink">
            {answer}
          </p>
        )}
        <input
          name="password"
          type={hasPassword ? "password" : "text"}
          required
          autoComplete={hasPassword ? "current-password" : "off"}
          placeholder={hasPassword ? "كلمة المرور" : hasEmail ? "البريد" : "الاسم"}
          aria-label={hasPassword ? "كلمة المرور" : hasEmail ? "البريد" : "الاسم"}
          className="rounded-xl border border-line bg-paper px-4 text-[13.5px] text-ink outline-none focus:border-clay"
          style={{ height: 48 }}
        />
        {error ? (
          <p role="alert" className="text-[12px]" style={{ color: "var(--color-live)" }}>
            {error}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={pending}
          className="rounded-xl text-[14px] font-bold disabled:opacity-60"
          style={{ height: 48, background: "var(--color-ink)", color: "var(--color-card)" }}
        >
          {pending ? "نوقف…" : "أوقف حسابي"}
        </button>
      </form>
    </details>
  );
}
