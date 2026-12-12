"use client";

import { useActionState, useState } from "react";
import { deactivateMyAccount } from "@/app/actions";
import { GlassSheet } from "@/components/glass-sheet";

/**
 * إيقافُ الحساب (القاعدة ٥٤٨) — نسخةُ الجوّال: صفٌّ بلا «شهرين»، والضغطُ يفتح نافذةَ تأكيدٍ
 * زجاجيّة تقول المدّةَ وما يجري (القاعدة ٥٧٧)، والتأكيدُ كتأكيد الحذف.
 */
export function DeactivateAccount({ hasPassword, answer, hasEmail }: { hasPassword: boolean; answer: string; hasEmail: boolean }) {
  const [error, action, pending] = useActionState(deactivateMyAccount, null);
  const [open, setOpen] = useState(false);
  const field = hasPassword ? "كلمة المرور" : hasEmail ? "البريد" : "الاسم";
  const lines = [
    "يختفي حسابك عن الجميع: لا يراك أحد في دائرته، ولا تُرى لحظاتك ولا ملفّك.",
    "تخرج من كل أجهزتك في الحال.",
    "يُطفأ ظهورك في «اكتشف العالم»، وتشغّله بيدك إن رجعت.",
    "ادخل من جديد خلال الستين يوماً ويرجع كل شي كما كان: لحظاتك وأصدقاؤك ورصيدك.",
    hasEmail ? "قبل نهاية المدّة بأسبوع يصلك بريد يذكّرك." : "ما عندك بريد مربوط، فلن يصلك تذكير قبل نهاية المدّة.",
  ];
  return (
    <div className="mb-3 rounded-2xl border border-line bg-card">
      <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center justify-between p-4">
        <span className="text-[13.5px] font-semibold text-ink">إيقاف الحساب</span>
        <span aria-hidden className="text-[18px] text-faint">‹</span>
      </button>
      {open ? (
        <GlassSheet title="إيقاف الحساب" subtitle="مؤقّت — وترجع متى شئت" onClose={() => setOpen(false)} centered>
          <form action={action} className="flex flex-col gap-3 px-[18px] pb-4">
            <div className="flex items-baseline gap-1.5 self-start rounded-xl px-3 py-1.5" style={{ background: "rgba(255,255,255,.12)" }}>
              <span className="text-[20px] font-extrabold text-white">٦٠</span>
              <span className="text-[13px]" style={{ color: "rgba(255,255,255,.75)" }}>
                يوماً يبقى فيها حسابك موقوفاً
              </span>
            </div>
            <ul className="flex flex-col gap-1.5 text-[13px] leading-relaxed" style={{ color: "rgba(255,255,255,.88)" }}>
              {lines.map((line) => (
                <li key={line}>• {line}</li>
              ))}
              <li style={{ color: "#FFB8A6" }}>• إن ما رجعت خلال الستين يوماً يُحذف حسابك نهائياً بكل ما فيه، ولا يُستعاد.</li>
            </ul>
            <a href="/privacy" target="_blank" rel="noopener" className="text-[12px] underline" style={{ color: "rgba(255,255,255,.6)" }}>
              التفاصيل في سياسة الخصوصية وشروط الاستخدام
            </a>
            <p className="text-[13px] font-bold text-white">
              {hasPassword ? "اكتب كلمة مرورك للتأكيد" : hasEmail ? "اكتب بريدك كما هو للتأكيد:" : "اكتب اسمك كما هو للتأكيد:"}
            </p>
            {hasPassword ? null : (
              <p dir="auto" className="select-all text-[13px]" style={{ color: "rgba(255,255,255,.85)" }}>
                {answer}
              </p>
            )}
            <input
              name="password"
              type={hasPassword ? "password" : "text"}
              required
              autoComplete={hasPassword ? "current-password" : "off"}
              placeholder={field}
              aria-label={field}
              className="rounded-xl px-4 text-[14px] text-white outline-none"
              style={{ height: 48, background: "rgba(255,255,255,.1)", border: "1px solid rgba(255,255,255,.18)" }}
            />
            {error ? (
              <p role="alert" className="text-[12.5px]" style={{ color: "#FFB8A6" }}>
                {error}
              </p>
            ) : null}
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="flex-1 rounded-xl text-[14px] font-semibold text-white"
                style={{ height: 48, background: "rgba(255,255,255,.12)" }}
              >
                تراجع
              </button>
              <button
                type="submit"
                disabled={pending}
                className="rounded-xl text-[14px] font-bold text-white disabled:opacity-60"
                style={{ height: 48, flex: 1.4, background: "var(--color-live)" }}
              >
                {pending ? "نوقف…" : "أوقف حسابي"}
              </button>
            </div>
          </form>
        </GlassSheet>
      ) : null}
    </div>
  );
}
