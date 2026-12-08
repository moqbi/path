"use client";

import { BirthSelect } from "@/components/birth-select";
import { useActionState, useEffect, useState } from "react";
import { signIn, signUp } from "@/app/actions";
import { useGoogleLogin } from "./google";
import { AthrWordmark, TAGLINE_AR } from "@/components/brand";
import { BackIcon, CheckIcon } from "@/components/icons";
import { BASE } from "@/lib/base";
import { LiveStrip, Orbit, SceneGround } from "./scene";

const PROVIDERS = [
  { key: "apple", label: "Apple", mark: <AppleMark /> },
  { key: "google", label: "Google", mark: <GoogleMark /> },
  { key: "snap", label: "Snapchat", mark: <SnapMark /> },
  { key: "tiktok", label: "TikTok", mark: <TikTokMark /> },
];

/** ما يقوله العائدُ من مزوّدٍ فشل — كان يُردّ إلى الشاشة صامتاً. */
const PROVIDER_NOTICE: Record<string, string> = {
  off: "هذا الباب غير مفعّل الآن. استخدم البريد أو مزوّداً آخر.",
  cancel: "ألغيت الدخول. تقدر تحاول مرة ثانية.",
  bad: "انتهت مهلة المحاولة. حاول مرة ثانية.",
  token: "تعذّر الدخول. حاول مرة ثانية.",
  fail: "تعذّر الدخول. حاول مرة ثانية.",
};

const NEED_CONSENT = "ضع علامة الموافقة على الشروط أولاً";

/**
 * شاشةُ الدخول بهيئة التطبيق (القاعدة ٣٧١ ← ٤٥٧): المدارُ في أعلى الشاشة،
 * فالاسمُ والعبارة، فالخطُّ الحيّ، فخياراتُ الدخول في لوحٍ زجاجيّ حيث يصل
 * الإبهام. وعلى سطح المكتب المشهدُ نفسه موسَّعاً: المدارُ والخطُّ في طرف
 * البداية، واللوحُ في الطرف الآخر.
 *
 * والدخولُ الأوّل في الجلسة يُرى بحركته (`ls-enter`)، وما بعده ساكنٌ في مكانه.
 */
export function LoginForm({ deleted = false, verify = "" }: { deleted?: boolean; verify?: string }) {
  const [enter, setEnter] = useState(true);
  useEffect(() => {
    try {
      if (sessionStorage.getItem("athr:intro") === "1") setEnter(false);
      else sessionStorage.setItem("athr:intro", "1");
    } catch {
      // التصفّح الخاصّ قد يمنع التخزين — تُعرض الحركة، ولا شيء يتعطّل.
    }
  }, []);

  const [showEmail, setShowEmail] = useState(false);
  /*
     بابان في مكانٍ واحد لا صفحتان: من فتح الشاشة ليُنشئ حساباً لا
     يُرسَل إلى عنوانٍ آخر ثمّ يُعاد. والحقلُ الثالث (الاسم) يظهر مع
     الإنشاء وحده.
  */
  const [newcomer, setNewcomer] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [state, action, pending] = useActionState(signIn, null);
  const [upState, upAction, upPending] = useActionState(signUp, null);

  const form = newcomer
    ? { action: upAction, error: upState?.error, pending: upPending, label: "إنشاء حساب" }
    : { action, error: state?.error, pending, label: "دخول" };

  /*
     ورسالةُ النجاح تحلّ محلّ النموذج لا تجلس فوقه: التسجيل لم يُنشئ
     حساباً بعد — أُرسل رابطٌ — فترك الحقول مفتوحةً يُقرأ «أعِد
     المحاولة» ويُنشئ طلباً ثانياً بالبريد نفسه.
  */
  const [confirmed, setConfirmed] = useState("");
  const sent = upState?.ok && upState.ok !== confirmed ? upState.ok : "";
  const [notice, setNotice] = useState<string | null>(
    // العودة إلى هذه الشاشة بعد الحذف تحتاج جملة تؤكد أن ما طُلب قد تمّ.
    deleted ? "حُذف حسابك وكل ما فيه. تسعدنا عودتك متى شئت." : null,
  );
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const reason = query.get("tiktok") ?? query.get("snap");
    if (reason && PROVIDER_NOTICE[reason]) setNotice(PROVIDER_NOTICE[reason]);
  }, []);
  // قوقل يُحمَّل عند أوّل عرضٍ لأزرار المزوّدين، ويفتح نافذته عند الضغط.
  const askGoogle = useGoogleLogin(setNotice);

  function withProvider(key: string) {
    setNotice(null);
    // الموافقةُ قبل كلّ باب: المزوّدُ يُنشئ حساباً لمن لا حسابَ له (القاعدة ٢٠٨).
    if (!agreed) {
      setError(NEED_CONSENT);
      return;
    }
    setError(null);
    if (key === "google") {
      askGoogle();
      return;
    }
    if (key === "tiktok") {
      // البدءُ والمبادلةُ على الخادم: السرُّ هناك.
      window.location.href = `${BASE}/api/tiktok/start`;
      return;
    }
    if (key === "snap") {
      // البدءُ من الخادم: المتحقّقُ والحارسُ يُولَّدان هناك.
      window.location.href = `${BASE}/api/snap/start`;
      return;
    }
    setNotice("الدخول بحساب آبل يعمل داخل التطبيق. استخدم البريد هنا.");
  }

  const consent = (
    <Consent
      agreed={agreed}
      onToggle={() => {
        setAgreed((was) => !was);
        setError(null);
      }}
    />
  );
  const shown = error ?? form.error;
  // النموذجُ الطويل يُذهب الشريطَ على الجوّال، والمدارَ معه على ما دون ٧٦٠.
  const long = showEmail || Boolean(sent);

  return (
    <div className={`screen login-page ls-scene${enter ? " ls-enter" : ""}${long ? " ls-long" : ""}`}>
      <SceneGround />

      <div className="ls-layout">
        <div className="ls-side">
          {/* الشعار أوّل ما يُرى (القاعدة ٧)، والمدارُ حوله. */}
          <div className="ls-head">
            <Orbit />
            <div className="ls-title">
              <AthrWordmark size={22} color="#f7f5ef" />
              <p>{TAGLINE_AR}</p>
            </div>
          </div>
          <LiveStrip />
        </div>

        {/* خيارات الدخول: تصعد من الأسفل بعد الشريط. */}
        <div className="ls-form">
          <div className="ls-glass">
            {verify ? (
              <p role="alert" className="ls-note" style={{ color: "#ffb9a4" }}>
                {verify}
              </p>
            ) : null}

            {sent ? (
              <div className="flex flex-col gap-3">
                <p role="status" className="ls-note text-center" style={{ fontSize: 13, padding: 16 }}>
                  {sent}
                  <br />
                  <span className="text-[11.5px]" style={{ color: "rgba(247,245,239,.62)" }}>
                    إن لم تجد الرسالة في الوارد فانظر في «البريد غير الهامّ».
                  </span>
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmed(sent);
                    setNewcomer(false);
                    setShowEmail(true);
                  }}
                  className="ls-link font-semibold"
                  style={{ color: "rgba(247,245,239,.86)" }}
                >
                  أكّدتُ — سجّل دخولي
                </button>
              </div>
            ) : showEmail ? (
              <form
                action={form.action}
                onSubmit={(event) => {
                  if (agreed) return;
                  event.preventDefault();
                  setError(NEED_CONSENT);
                }}
                className="flex flex-col gap-2.5"
              >
                <button
                  type="button"
                  onClick={() => {
                    setShowEmail(false);
                    setError(null);
                  }}
                  className="mb-1 flex items-center gap-1.5 self-start text-[12.5px]"
                  style={{ color: "#b9b2a8" }}
                >
                  <BackIcon size={15} /> كل الخيارات
                </button>

                {newcomer ? (
                  <input
                    name="name"
                    type="text"
                    autoComplete="name"
                    required
                    maxLength={40}
                    placeholder="اسمك"
                    className="ls-field"
                  />
                ) : null}
                {newcomer ? (
                  /* تاريخ الميلاد (القاعدة ٥٠١): إلزاميّ، ولا يظهر لأحد. */
                  <label className="flex flex-col gap-1 text-[12px]" style={{ color: "#b9b2a8" }}>
                    تاريخ ميلادك — للتأكد من أهليتك، ولا يظهر لأحد
                    <BirthSelect name="birthDate" fieldClass="ls-field min-w-0 px-2" />
                  </label>
                ) : null}
                <input name="email" type="email" autoComplete="email" required placeholder="البريد" className="ls-field" />
                <input
                  name="password"
                  type="password"
                  autoComplete={newcomer ? "new-password" : "current-password"}
                  required
                  minLength={newcomer ? 8 : undefined}
                  placeholder={newcomer ? "كلمة المرور — ٨ أحرف فأكثر" : "كلمة المرور"}
                  className="ls-field"
                />
                {shown ? (
                  <p role="alert" className="text-[12.5px] font-medium" style={{ color: "#ff9d84" }}>
                    {shown}
                  </p>
                ) : null}

                <button
                  type="submit"
                  disabled={form.pending}
                  className="brand-gradient mt-2 flex items-center justify-center rounded-xl text-[15.5px] font-bold disabled:opacity-60"
                  style={{ height: 54, color: "var(--color-on-brand)" }}
                >
                  {form.pending ? "لحظة…" : form.label}
                </button>

                {/*
                   ومن نسي كلمته لا يستطيع الدخول ليطلبها، فبابُها هنا —
                   ولا تُعرض لمن يُنشئ حساباً: لا كلمةَ له بعدُ لينساها.
                */}
                {newcomer ? null : (
                  <a href={`${BASE}/forgot`} className="ls-link font-medium" style={{ color: "rgba(247,245,239,.72)" }}>
                    نسيت كلمة المرور؟
                  </a>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setNewcomer((was) => !was);
                    setError(null);
                  }}
                  className="ls-link font-semibold"
                  style={{ color: "rgba(247,245,239,.86)" }}
                >
                  {newcomer ? "عندي حساب — سجّل دخولي" : "ما عندي حساب — أنشئ واحداً"}
                </button>
                {consent}
              </form>
            ) : (
              <div className="flex flex-col gap-2.5">
                <div className="flex gap-2.5">
                  {PROVIDERS.map((provider) => (
                    <button
                      key={provider.key}
                      type="button"
                      aria-label={`المتابعة بحساب ${provider.label}`}
                      onClick={() => withProvider(provider.key)}
                      className="flex flex-1 items-center justify-center rounded-xl transition hover:brightness-90"
                      style={{
                        height: 54,
                        background: "rgba(247,245,239,.94)",
                        border: "1px solid rgba(247,245,239,.3)",
                      }}
                    >
                      {provider.mark}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setNewcomer(false);
                    setShowEmail(true);
                    setError(null);
                  }}
                  className="brand-gradient mt-1 flex items-center justify-center rounded-xl text-[15px] font-bold"
                  style={{ height: 54, color: "var(--color-on-brand)" }}
                >
                  المتابعة بالبريد
                </button>

                {/* خطأُ المزوّد يُقرأ هنا تحت أزراره (القاعدة ١٦٩). */}
                {error ? (
                  <p role="alert" className="text-center text-[12.5px] font-medium" style={{ color: "#ff9d84" }}>
                    {error}
                  </p>
                ) : null}

                {notice ? (
                  <p role="status" className="ls-note mt-1">
                    {notice}
                  </p>
                ) : null}
                {consent}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * الموافقةُ على الشروط تحت أبواب الدخول كلّها (القاعدتان ٢٠٧ و٢٠٨) — نسخةُ
 * الجوّال. والشروطُ والخصوصيةُ على الموقع العامّ في جذر النطاق لا تحت `/app`.
 */
function Consent({ agreed, onToggle }: { agreed: boolean; onToggle: () => void }) {
  return (
    <label className="mt-1.5 flex cursor-pointer items-start gap-2.5">
      <input type="checkbox" checked={agreed} onChange={onToggle} className="peer sr-only" />
      <span
        aria-hidden="true"
        className="mt-px flex shrink-0 items-center justify-center rounded-md peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-white"
        style={{
          width: 22,
          height: 22,
          border: `1.5px solid ${agreed ? "var(--color-clay)" : "rgba(247,245,239,.6)"}`,
          background: agreed ? "var(--color-clay)" : "transparent",
          color: "var(--color-on-brand)",
        }}
      >
        {agreed ? <CheckIcon size={14} /> : null}
      </span>
      <span className="min-w-0 flex-1 text-[11.5px] leading-[19px]" style={{ color: "rgba(247,245,239,.78)" }}>
        أوافق على{" "}
        <a href="/terms" target="_blank" rel="noopener" className="font-bold underline" style={{ color: "#f7f5ef" }}>
          شروط الاستخدام
        </a>{" "}
        و
        <a href="/privacy" target="_blank" rel="noopener" className="font-bold underline" style={{ color: "#f7f5ef" }}>
          سياسة الخصوصية
        </a>
        ، ولا تسامح مع المحتوى المسيء أو المستخدمين المسيئين.
      </span>
    </label>
  );
}


/* شعارات المزوّدين — أشكال مبسّطة، بلا استعمال علاماتهم الرسمية. */
function AppleMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="#0e1a24">
      <path d="M16.4 12.7c0-2.4 2-3.6 2.1-3.6-1.1-1.7-2.9-1.9-3.6-1.9-1.5-.2-3 .9-3.8.9-.8 0-2-.9-3.3-.8-1.7 0-3.2 1-4.1 2.5-1.7 3-.4 7.5 1.3 9.9.8 1.2 1.8 2.5 3.1 2.5 1.2 0 1.7-.8 3.2-.8s1.9.8 3.2.8c1.3 0 2.2-1.2 3-2.4.9-1.4 1.3-2.7 1.3-2.8-.1 0-2.4-.9-2.4-3.6ZM14 5.6c.7-.8 1.1-2 1-3.1-1 0-2.2.7-2.9 1.5-.6.7-1.2 1.9-1 3 1.1.1 2.2-.6 2.9-1.4Z" />
    </svg>
  );
}
function GoogleMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24">
      <path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.9h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.4Z" />
      <path fill="#34A853" d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22Z" />
      <path fill="#FBBC05" d="M6.4 14a6 6 0 0 1 0-3.8V7.6H3.1a10 10 0 0 0 0 8.9L6.4 14Z" />
      <path fill="#EA4335" d="M12 5.9c1.5 0 2.8.5 3.8 1.5l2.8-2.8A10 10 0 0 0 3.1 7.6l3.3 2.6C7.2 7.8 9.4 5.9 12 5.9Z" />
    </svg>
  );
}
/**
 * شبحُ سناب — نسخةُ الجوّال حرفاً بحرف.
 *
 * وفيسبوك ذهب: مفاتيحُه لم تُسجَّل، وزرٌّ لا يعمل أسوأ من زرٍّ غائب.
 */
function SnapMark() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="#FFFC00" stroke="#0E1A24" strokeWidth="1">
      <path d="M12 2.6c2.7 0 4.5 2 4.5 4.6 0 .8-.1 1.6-.1 2 .3.2.8.2 1.2 0 .5-.2 1 .1 1.1.5.1.5-.2.9-.9 1.2-.6.3-1.2.4-1.1.9.2.9 2 2.9 3.6 3.3.4.1.5.4.4.7-.2.6-1.4.9-2.3 1-.3 0-.4.3-.5.7 0 .3-.1.6-.5.6-.5 0-1.1-.2-1.9-.1-.8.1-1.5.5-2.2 1.1-.4.3-.9.5-1.3.5s-.9-.2-1.3-.5c-.7-.6-1.4-1-2.2-1.1-.8-.1-1.4.1-1.9.1-.4 0-.5-.3-.5-.6-.1-.4-.2-.7-.5-.7-.9-.1-2.1-.4-2.3-1-.1-.3 0-.6.4-.7 1.6-.4 3.4-2.4 3.6-3.3.1-.5-.5-.6-1.1-.9-.7-.3-1-.7-.9-1.2.1-.4.6-.7 1.1-.5.4.2.9.2 1.2 0 0-.4-.1-1.2-.1-2C7.5 4.6 9.3 2.6 12 2.6Z" />
    </svg>
  );
}

/**
 * نوتةُ تيك توك بظلّيها السماويّ والورديّ — نسخةُ الجوّال حرفاً بحرف.
 * المسارُ من Simple Icons (CC0).
 */
const TIKTOK_PATH =
  "M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z";

function TikTokMark() {
  return (
    <svg width="22" height="22" viewBox="-1 -1 26 26">
      <path d={TIKTOK_PATH} fill="#25F4EE" transform="translate(-0.9 -0.9)" />
      <path d={TIKTOK_PATH} fill="#FE2C55" transform="translate(0.9 0.9)" />
      <path d={TIKTOK_PATH} fill="#0E1A24" />
    </svg>
  );
}
