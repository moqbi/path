"use client";

import { useState, useTransition } from "react";
import { revokeDevice, revokeOtherDevices } from "@/app/security-actions";

export type Device = {
  id: string;
  label: string;
  platform: string;
  method: string;
  since: string | null;
  lastAt: string;
  current: boolean;
};

export type Login = {
  id: string;
  kind: "LOGIN" | "LOGOUT" | "REVOKED" | "SECURED";
  method: string;
  platform: string;
  label: string;
  newDevice: boolean;
  createdAt: string;
};

const METHOD: Record<string, string> = {
  PASSWORD: "البريد وكلمة المرور",
  GOOGLE: "Google",
  APPLE: "Apple",
  SNAP: "Snapchat",
  TIKTOK: "TikTok",
  LINK: "رابط الدخول",
};
const PLATFORM: Record<string, string> = { ios: "iPhone", android: "أندرويد", web: "المتصفّح" };
const KIND: Record<Login["kind"], string> = { LOGIN: "دخول", LOGOUT: "خروج", REVOKED: "أُخرج جهاز", SECURED: "أُمّن الحساب" };

const when = (iso: string) =>
  new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-arab", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

export function DeviceList({ sessions, logins }: { sessions: Device[]; logins: Login[] }) {
  const [asking, setAsking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const list = [...sessions].sort((a, b) => Number(b.current) - Number(a.current));
  const others = list.filter((s) => !s.current).length;

  const run = (job: () => Promise<{ error?: string }>) =>
    start(async () => {
      const got = await job();
      setError(got.error ?? null);
      setAsking(null);
    });

  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-[15px] font-bold text-ground-ink">الأجهزة الداخلة الآن</h2>
      <p className="text-[12px] leading-relaxed text-ground-ink">
        جهازٌ لا تعرفه؟ أخرجه ثمّ غيّر كلمة المرور. وكلُّ دخولٍ من جهازٍ جديد يصلك تنبيهٌ عنه وبريد.
      </p>

      <ul className="overflow-hidden rounded-2xl border border-line bg-card">
        {list.length === 0 ? <li className="p-5 text-center text-[13px] text-muted">لا أجهزة</li> : null}
        {list.map((s) => (
          <li key={s.id} className="flex items-center gap-3 border-t border-line p-3.5 first:border-t-0">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-[14px] font-bold">{s.label}</span>
                {s.current ? (
                  <span className="shrink-0 rounded-full bg-clay px-2 py-0.5 text-[10.5px] font-bold text-on-brand">هذا الجهاز</span>
                ) : null}
              </div>
              <p className="mt-0.5 text-[11.5px] text-muted">
                {[PLATFORM[s.platform], METHOD[s.method], s.since ? `منذ ${when(s.since)}` : null, `آخر نشاط ${when(s.lastAt)}`]
                  .filter(Boolean)
                  .join(" │ ")}
              </p>
            </div>
            {s.current ? null : (
              <button
                type="button"
                disabled={pending}
                onClick={() => (asking === s.id ? run(() => revokeDevice(s.id)) : setAsking(s.id))}
                className={`shrink-0 rounded-full px-3 py-1.5 text-[12px] font-bold ${
                  asking === s.id ? "bg-[var(--color-live)] text-white" : "border border-line text-[var(--color-live)]"
                }`}
              >
                {asking === s.id ? "تأكيد" : "أخرجه"}
              </button>
            )}
          </li>
        ))}
      </ul>

      {others > 0 ? (
        <button
          type="button"
          disabled={pending}
          onClick={() => (asking === "*" ? run(revokeOtherDevices) : setAsking("*"))}
          className="rounded-2xl border border-[var(--color-live)] py-3 text-[13.5px] font-bold text-[var(--color-live)]"
        >
          {asking === "*" ? "اضغط ثانيةً للتأكيد" : "أخرج كل الأجهزة الأخرى"}
        </button>
      ) : null}
      {error ? <p className="text-center text-[13px] text-[var(--color-live)]">{error}</p> : null}

      <h2 className="mt-4 text-[15px] font-bold text-ground-ink">سجل الدخول والخروج</h2>
      <p className="text-[12px] text-ground-ink">آخر ٩٠ يوماً</p>
      <ul className="overflow-hidden rounded-2xl border border-line bg-card">
        {logins.length === 0 ? (
          <li className="p-5 text-center text-[13px] text-muted">لا شيء بعد — يبدأ السجلّ من أوّل دخولٍ بعد هذا التحديث</li>
        ) : null}
        {logins.map((row) => (
          <li key={row.id} className="border-t border-line p-3.5 first:border-t-0">
            <div className="flex items-center gap-2">
              <span className={`text-[13.5px] font-bold ${row.kind === "LOGIN" ? "" : "text-[var(--color-live)]"}`}>{KIND[row.kind]}</span>
              {row.newDevice ? (
                <span className="rounded-full border border-[var(--color-live)] px-1.5 text-[10px] font-bold text-[var(--color-live)]">جهاز جديد</span>
              ) : null}
            </div>
            <p className="mt-0.5 text-[11.5px] text-muted">
              {[row.label, METHOD[row.method], when(row.createdAt)].filter(Boolean).join(" │ ")}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
