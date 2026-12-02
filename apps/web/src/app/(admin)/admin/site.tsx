"use client";

import { useActionState, useState, type ReactNode } from "react";
import {
  clearSiteImage,
  createSocialLink,
  deleteSocialLink,
  saveSiteText,
  setSiteImage,
  updateSocialLink,
  type AdminResult,
} from "@/app/actions";
import { ImagePicker } from "@/components/image-picker";
import { SiteShots } from "./site-shots";
import { CameraIcon, CloseIcon } from "@/components/icons";
import { SocialIcon } from "@/components/social";
import { PLATFORMS } from "@/lib/platforms";
import { DEVICE_SLOTS } from "@/lib/device-slots";

const FIELD =
  "w-full rounded-xl border border-line bg-paper px-3 text-[13px] text-ink outline-none placeholder:text-faint";

/**
 * حقلُ نصٍّ في الموقع: يُحفظ بنفسه ويقول ما حدث.
 *
 * وكلٌّ بنموذجه لا نموذجٌ واحد بثلاثين حقلاً: خطأٌ في حقلٍ يردّ التسعةَ
 * والعشرين معه، وتعديلُ سطرٍ يُعيد كتابة ما لم يُمسّ فيضيع تمييزُ ما
 * تغيّر. والرسالة تحت الحقل نفسه، فيُعرف أيّها حُفظ.
 */
function TextField({
  siteKey,
  label,
  note,
  value,
  multiline,
  changed,
}: {
  siteKey: string;
  label: string;
  note?: string;
  value: string;
  multiline?: boolean;
  /** هل يخالف الافتراضيّ؟ — الشارة تقول ما حُرّر دون فتح كل حقل. */
  changed: boolean;
}) {
  const [state, run, pending] = useActionState<AdminResult, FormData>(
    saveSiteText.bind(null, siteKey),
    null,
  );

  return (
    <form action={run} className="rounded-2xl border border-line bg-card p-3">
      <div className="mb-1.5 flex items-center gap-2">
        <label className="text-[12px] font-bold" htmlFor={`f-${siteKey}`}>
          {label}
        </label>
        {changed ? (
          <span
            className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
            style={{ background: "var(--color-gold-soft)", color: "var(--color-clay-ink)" }}
          >
            مُعدّل
          </span>
        ) : null}
      </div>
      {note ? <p className="mb-1.5 text-[11px] leading-relaxed text-faint">{note}</p> : null}

      {multiline ? (
        <textarea
          id={`f-${siteKey}`}
          name="value"
          defaultValue={value}
          rows={4}
          className={`${FIELD} py-2.5 leading-relaxed`}
        />
      ) : (
        <input id={`f-${siteKey}`} name="value" defaultValue={value} className={`${FIELD} h-11`} />
      )}

      <div className="mt-2 flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="h-9 rounded-xl px-3.5 text-[12px] font-bold"
          style={{ background: "var(--color-clay)", color: "var(--color-on-brand)" }}
        >
          {pending ? "…" : "احفظ"}
        </button>
        <span className="text-[11px] text-faint">أفرغه ليرجع النصّ الأصليّ.</span>
        {state?.ok ? <span className="text-[11.5px] font-semibold text-clay-ink">{state.ok} ✓</span> : null}
        {state?.error ? (
          <span role="alert" className="text-[11.5px]" style={{ color: "var(--color-live)" }}>
            {state.error}
          </span>
        ) : null}
      </div>
    </form>
  );
}

/** صورة الرأس: تُرفع وتُنزع، وبلا صورةٍ يرسم الموقع لوحته المرسومة. */
function HeroImage({ mediaId }: { mediaId: string | null }) {
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="mb-5 rounded-2xl border border-line bg-card p-3">
      <p className="mb-1 text-[12px] font-bold">صورة الرأس</p>
      <p className="mb-2.5 text-[11px] leading-relaxed text-faint">
        تُعرض خلف الشعار في أعلى صفحة الهبوط، وفوقها درعٌ داكن يُبقي النصّ
        مقروءاً. وبلا صورة تُرسم اللوحة الافتراضية. الأفضل عريضةٌ ومظلمة
        الأطراف — ٢٠٠٠×٦٠٠ فما فوق.
      </p>

      <div
        className="mb-2.5 h-28 w-full rounded-xl"
        style={{
          background: mediaId
            ? `center / cover no-repeat url(/api/site-media/${mediaId})`
            : "linear-gradient(135deg,#0e1a24,#7a4a3e,#c9743f)",
        }}
      />

      <div className="flex items-center gap-2">
        <ImagePicker
          label="صورة الرأس"
          maxSize={1920}
          onError={setError}
          onPicked={async (file, width, height) => {
            const body = new FormData();
            body.append("image", file);
            body.append("width", String(width));
            body.append("height", String(height));
            await setSiteImage("hero", body);
          }}
          className="flex h-10 items-center gap-2 rounded-xl border border-line px-3.5 text-[12px] font-semibold"
        >
          <CameraIcon size={16} />
          {mediaId ? "بدّلها" : "ارفع صورة"}
        </ImagePicker>

        {mediaId ? (
          <button
            type="button"
            onClick={() => void clearSiteImage("hero")}
            className="flex h-10 items-center gap-1.5 rounded-xl border border-line px-3 text-[12px] font-semibold text-muted"
          >
            <CloseIcon size={14} />
            انزعها
          </button>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="mt-2 text-[11.5px]" style={{ color: "var(--color-live)" }}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** صورةُ شاشةٍ في «الأجهزة المدعومة» (القاعدة ٤٧٥): تُرفع وتُنزع كصورة الرأس. */
function DeviceImage({ slot, mediaId }: { slot: (typeof DEVICE_SLOTS)[number]; mediaId: string | null }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex gap-3 rounded-2xl border border-line bg-card p-3">
      <div
        className="h-24 w-16 shrink-0 rounded-lg border border-line"
        style={{
          background: mediaId
            ? `top / cover no-repeat url(/api/site-media/${mediaId})`
            : "linear-gradient(160deg,#0e1a24,#2a3540)",
        }}
      />
      <div className="min-w-0 flex-1">
        <p className="text-[12px] font-bold">{slot.label}</p>
        <p className="mb-2 text-[10.5px] leading-relaxed text-faint">{slot.hint}</p>
        <div className="flex flex-wrap items-center gap-2">
          <ImagePicker
            label={slot.label}
            maxSize={1600}
            onError={setError}
            onPicked={async (file, width, height) => {
              const body = new FormData();
              body.append("image", file);
              body.append("width", String(width));
              body.append("height", String(height));
              await setSiteImage(slot.key, body);
            }}
            className="flex h-9 items-center gap-1.5 rounded-xl border border-line px-3 text-[11.5px] font-semibold"
          >
            <CameraIcon size={14} />
            {mediaId ? "بدّلها" : "ارفع صورة"}
          </ImagePicker>
          {mediaId ? (
            <button
              type="button"
              onClick={() => void clearSiteImage(slot.key)}
              className="flex h-9 items-center gap-1 rounded-xl border border-line px-2.5 text-[11.5px] font-semibold text-muted"
            >
              <CloseIcon size={12} />
              انزعها
            </button>
          ) : null}
        </div>
        {error ? (
          <p role="alert" className="mt-1.5 text-[11px]" style={{ color: "var(--color-live)" }}>
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** صفُّ رابطِ تواصل: تعديلٌ في مكانه، وحذفٌ بنموذجٍ منفصل لا يتداخل. */
function SocialRow({
  link,
}: {
  link: { id: string; platform: string; url: string; sortOrder: number; hidden: boolean };
}) {
  const [state, run, pending] = useActionState<AdminResult, FormData>(
    updateSocialLink.bind(null, link.id),
    null,
  );

  return (
    <div className="rounded-2xl border border-line bg-card p-3">
      <form action={run} className="flex flex-wrap items-end gap-2">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
          style={{ background: "var(--color-chip)", color: "var(--color-ink-2)" }}
        >
          <SocialIcon platform={link.platform} />
        </span>

        <label className="flex flex-col gap-1">
          <span className="text-[10.5px] text-faint">المنصّة</span>
          <select
            name="platform"
            defaultValue={link.platform}
            className={`${FIELD} h-10 w-[120px]`}
          >
            {PLATFORMS.map((one) => (
              <option key={one.key} value={one.key}>
                {one.name}
              </option>
            ))}
          </select>
        </label>

        <label className="flex min-w-[180px] grow flex-col gap-1">
          <span className="text-[10.5px] text-faint">الرابط</span>
          <input name="url" dir="ltr" defaultValue={link.url} className={`${FIELD} h-10 text-left`} />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[10.5px] text-faint">الترتيب</span>
          <input
            name="sortOrder"
            type="number"
            min={0}
            defaultValue={link.sortOrder}
            className={`${FIELD} h-10 w-[74px]`}
          />
        </label>

        <label className="flex h-10 shrink-0 items-center gap-1.5 text-[11.5px] font-semibold text-muted">
          <input
            type="checkbox"
            name="hidden"
            defaultChecked={link.hidden}
            className="h-4 w-4 accent-[var(--color-clay)]"
          />
          مخفيّ
        </label>

        <button
          type="submit"
          disabled={pending}
          className="h-10 shrink-0 rounded-xl px-3.5 text-[12px] font-bold"
          style={{ background: "var(--color-clay)", color: "var(--color-on-brand)" }}
        >
          {pending ? "…" : "احفظ"}
        </button>
      </form>

      <div className="mt-2 flex items-center gap-3">
        <form action={deleteSocialLink.bind(null, link.id)}>
          <button
            type="submit"
            className="text-[11.5px] font-semibold"
            style={{ color: "var(--color-live)" }}
          >
            احذف
          </button>
        </form>
        {state?.ok ? <span className="text-[11.5px] font-semibold text-clay-ink">{state.ok} ✓</span> : null}
        {state?.error ? (
          <span role="alert" className="text-[11.5px]" style={{ color: "var(--color-live)" }}>
            {state.error}
          </span>
        ) : null}
      </div>
    </div>
  );
}

function NewSocial() {
  const [state, run, pending] = useActionState<AdminResult, FormData>(createSocialLink, null);

  return (
    <form action={run} className="mb-3 flex flex-wrap items-end gap-2 rounded-2xl border border-line bg-card p-3">
      <label className="flex flex-col gap-1">
        <span className="text-[10.5px] text-faint">المنصّة</span>
        <select name="platform" className={`${FIELD} h-10 w-[120px]`}>
          {PLATFORMS.map((one) => (
            <option key={one.key} value={one.key}>
              {one.name}
            </option>
          ))}
        </select>
      </label>

      <label className="flex min-w-[180px] grow flex-col gap-1">
        <span className="text-[10.5px] text-faint">الرابط</span>
        <input
          name="url"
          dir="ltr"
          required
          placeholder="https://…"
          className={`${FIELD} h-10 text-left`}
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-[10.5px] text-faint">الترتيب</span>
        <input name="sortOrder" type="number" min={0} defaultValue={0} className={`${FIELD} h-10 w-[74px]`} />
      </label>

      <button
        type="submit"
        disabled={pending}
        className="h-10 shrink-0 rounded-xl px-3.5 text-[12px] font-bold"
        style={{ background: "var(--color-clay)", color: "var(--color-on-brand)" }}
      >
        {pending ? "…" : "أضِف"}
      </button>

      {state?.error ? (
        <p role="alert" className="w-full text-[11.5px]" style={{ color: "var(--color-live)" }}>
          {state.error}
        </p>
      ) : null}
      {state?.ok ? <p className="w-full text-[11.5px] font-semibold text-clay-ink">{state.ok} ✓</p> : null}
    </form>
  );
}

/** أقسام الصفحة كما تُقرأ من أعلى إلى أسفل — لا كما تُخزَّن مفاتيحُها. */
const GROUPS: { title: string; note?: string; fields: { key: string; label: string; note?: string; multiline?: boolean }[] }[] = [
  /*
    روابطُ التحميل أوّلاً: هي ما يتغيّر يوم النشر، وتقرؤها أزرارُ الهبوط
    وزرُّ «حمّل التطبيق» في رأس الموقع وصفحةُ المشاركة `/u` معاً.
  */
  {
    title: "روابط تحميل التطبيق",
    note: "أزرار المتجرين في الموقع كلّه تفتح هذه الروابط. يبدأ الرابط بـhttps://",
    fields: [
      {
        key: "store.ios",
        label: "رابط App Store",
        note: "مثل https://apps.apple.com/app/id6814671198",
      },
      {
        key: "store.android",
        label: "رابط Google Play",
        note: "مثل https://play.google.com/store/apps/details?id=app.athar.mobile",
      },
      {
        key: "store.huawei",
        label: "رابط AppGallery (هواوي)",
        note: "مثل https://appgallery.huawei.com/app/C119730833 — فارغُه يُخفي الزرّ",
      },
    ],
  },
  {
    title: "حساب الدعم",
    note: "نماذجُ التواصل في الموقع والتطبيق تختم بسطرٍ يحيل إلى هذا الحساب. اجعله «مفتوحاً» من صفحته في «الحسابات» ليقبل الإضافة بنفسه ويُراسَل بلا إضافة.",
    fields: [{ key: "support.member", label: "رقم عضوية حساب الدعم", note: "مثل 1" }],
  },
  {
    title: "الرأس",
    note: "أوّل ما يُرى: الكلمة العملاقة خلف الهاتف، ثم العبارة ثم المتن.",
    fields: [
      { key: "hero.word", label: "الكلمة العملاقة", note: "كلمةٌ أو اثنتان خلف الهاتف." },
      { key: "hero.line", label: "العبارة الكبرى" },
      { key: "hero.latin", label: "سطرٌ لاتينيّ تحتها", note: "اتركه فارغاً ليختفي." },
      { key: "hero.body", label: "المتن", multiline: true },
    ],
  },
  {
    title: "ماذا تنشر",
    note: "ستّ بطاقات برسوم قوس النشر، بترتيبه.",
    fields: [
      { key: "post.title", label: "عنوان القسم" },
      { key: "post.sub", label: "سطرٌ تحته" },
      { key: "post.write.title", label: "لحظة — العنوان" },
      { key: "post.write.tags", label: "لحظة — الوسوم", note: "سطرٌ لكل وسم.", multiline: true },
      { key: "post.photo.title", label: "كاميرا — العنوان" },
      { key: "post.photo.tags", label: "كاميرا — الوسوم", note: "سطرٌ لكل وسم.", multiline: true },
      { key: "post.music.title", label: "موسيقى — العنوان" },
      { key: "post.music.tags", label: "موسيقى — الوسوم", note: "سطرٌ لكل وسم.", multiline: true },
      { key: "post.place.title", label: "موقع — العنوان" },
      { key: "post.place.tags", label: "موقع — الوسوم", note: "سطرٌ لكل وسم.", multiline: true },
      { key: "post.mood.title", label: "مود — العنوان" },
      { key: "post.mood.tags", label: "مود — الوسوم", note: "سطرٌ لكل وسم.", multiline: true },
      { key: "post.question.title", label: "سؤال — العنوان" },
      { key: "post.question.tags", label: "سؤال — الوسوم", note: "سطرٌ لكل وسم.", multiline: true },
    ],
  },
  {
    title: "من داخل التطبيق",
    fields: [
      { key: "shots.title", label: "عنوان القسم" },
      { key: "shots.sub", label: "سطرٌ تحته" },
    ],
  },
  {
    title: "ليش آثار",
    note: "ثماني مزايا بجانب صورة الهاتف، والثانيةُ مظلّلة.",
    fields: [
      { key: "why.title", label: "عنوان القسم" },
      { key: "why.sub", label: "سطرٌ تحته" },
      { key: "why.stamp", label: "نصّ الختم الدائر", note: "يتكرّر حول الدائرة — اختمه بفاصل." },
      { key: "feature.moments.title", label: "اللحظات — العنوان" },
      { key: "feature.moments.body", label: "اللحظات — المتن", multiline: true },
      { key: "feature.stories.title", label: "القصص — العنوان" },
      { key: "feature.stories.body", label: "القصص — المتن", multiline: true },
      { key: "feature.circle.title", label: "الدائرة — العنوان" },
      { key: "feature.circle.body", label: "الدائرة — المتن", multiline: true },
      { key: "feature.chat.title", label: "المحادثات — العنوان" },
      { key: "feature.chat.body", label: "المحادثات — المتن", multiline: true },
      { key: "feature.notes.title", label: "النوت — العنوان" },
      { key: "feature.notes.body", label: "النوت — المتن", multiline: true },
      { key: "feature.store.title", label: "المتجر — العنوان" },
      { key: "feature.store.body", label: "المتجر — المتن", multiline: true },
      { key: "feature.book.title", label: "كتاب السنة — العنوان" },
      { key: "feature.book.body", label: "كتاب السنة — المتن", multiline: true },
      { key: "feature.plus.title", label: "آثار+ — العنوان" },
      { key: "feature.plus.body", label: "آثار+ — المتن", multiline: true },
    ],
  },
  {
    title: "آثار تكبر معك",
    note: "ستّ بطاقاتٍ برسومها بعد «ليش آثار»: المزايا الجديدة.",
    fields: [
      { key: "new.title", label: "عنوان القسم" },
      { key: "new.sub", label: "سطرٌ تحته" },
      { key: "new.discover.title", label: "اكتشف العالم — العنوان" },
      { key: "new.discover.body", label: "اكتشف العالم — المتن", multiline: true },
      { key: "new.nearby.title", label: "من حولك — العنوان" },
      { key: "new.nearby.body", label: "من حولك — المتن", multiline: true },
      { key: "new.map.title", label: "خريطتي — العنوان" },
      { key: "new.map.body", label: "خريطتي — المتن", multiline: true },
      { key: "new.gallery.title", label: "المعرض — العنوان" },
      { key: "new.gallery.body", label: "المعرض — المتن", multiline: true },
      { key: "new.book.title", label: "الكتاب — العنوان" },
      { key: "new.book.body", label: "الكتاب — المتن", multiline: true },
      { key: "new.stickers.title", label: "الملصقات — العنوان" },
      { key: "new.stickers.body", label: "الملصقات — المتن", multiline: true },
      { key: "new.memories.title", label: "الذكريات — العنوان" },
      { key: "new.memories.body", label: "الذكريات — المتن", multiline: true },
    ],
  },
  {
    title: "الأجهزة المدعومة",
    note: "بعد «من داخل التطبيق»: آيفون وآيباد وآيفون القابل للطيّ بلقطاتٍ من التطبيق.",
    fields: [
      { key: "devices.badge", label: "الشارة" },
      { key: "devices.title", label: "العنوان" },
      { key: "devices.sub", label: "سطرٌ تحته", multiline: true },
      { key: "devices.iphone.title", label: "آيفون — العنوان" },
      { key: "devices.iphone.body", label: "آيفون — المتن", multiline: true },
      { key: "devices.ipad.title", label: "آيباد — العنوان" },
      { key: "devices.ipad.body", label: "آيباد — المتن", multiline: true },
      { key: "devices.fold.title", label: "القابل للطيّ — العنوان" },
      { key: "devices.fold.body", label: "القابل للطيّ — المتن", multiline: true },
      { key: "devices.note", label: "السطر الأخير" },
    ],
  },
  {
    title: "الخصوصية",
    fields: [
      { key: "privacy.title", label: "العنوان" },
      { key: "privacy.body", label: "المتن", multiline: true },
      { key: "privacy.no", label: "قائمة «لا»", note: "سطرٌ لكل بند.", multiline: true },
      { key: "privacy.yes", label: "قائمة «نعم»", note: "سطرٌ لكل بند.", multiline: true },
    ],
  },
  {
    title: "التفاعلات والتحميل",
    note: "آخرُ الصفحة: الوجوه الثمانية، وبجانبها أزرار المتاجر.",
    fields: [
      { key: "react.badge", label: "الشارة فوق الوجوه" },
      { key: "react.title", label: "العنوان" },
      { key: "react.body", label: "المتن", multiline: true },
      { key: "download.title", label: "عنوان التحميل" },
      { key: "download.body", label: "متن التحميل", multiline: true },
    ],
  },
  {
    title: "الذيل",
    note: "يظهر في كل صفحات الموقع.",
    fields: [
      { key: "foot.tagline", label: "الشعار تحت العلامة" },
      { key: "foot.follow", label: "عنوان «تابعنا»" },
      { key: "foot.rights", label: "سطر الحقوق" },
    ],
  },
];

/** قسمٌ يُطوى: عنوانُه وما فيه في سطر، والضغطةُ تفتحه وتغلقه. */
function Fold({ title, meta, children }: { title: string; meta?: string; children: ReactNode }) {
  return (
    <details className="admin-fold mb-2.5 rounded-2xl border border-line bg-card">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3.5 py-3">
        <span className="flex items-center gap-2 text-[13.5px] font-bold">
          <span className="h-4 w-1 rounded-full" style={{ background: "var(--color-clay)" }} />
          {title}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {meta ? <span className="rounded-full bg-paper px-2.5 py-0.5 text-[11px] font-semibold text-muted">{meta}</span> : null}
          <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="fold-chevron text-muted" aria-hidden>
            <path d="M6 9l6 6 6-6" />
          </svg>
        </span>
      </summary>
      <div className="border-t border-line p-3">{children}</div>
    </details>
  );
}

export function SitePanel({
  text,
  defaults,
  heroMediaId,
  devices,
  links,
  shots,
}: {
  text: Record<string, string>;
  defaults: Record<string, string>;
  heroMediaId: string | null;
  devices: Record<string, string>;
  links: { id: string; platform: string; url: string; sortOrder: number; hidden: boolean }[];
  shots: { id: string; label: string; mediaId: string; sortOrder: number; hidden: boolean }[];
}) {
  return (
    <>
      <h2 className="mb-1 text-[15px] font-bold">الموقع</h2>
      <p className="mb-3 text-[11.5px] leading-relaxed text-muted">
        كل نصٍّ في صفحة الهبوط وذيلِ الموقع يُحرَّر من هنا بلا نشر نسخة. وما
        لم يُعدَّل يتبع الأصل المكتوب في الكود — فحذفُ ما كتبتَه يردّه، ولا
        يتجمّد الموقع على نسخةٍ قديمة.
      </p>

      {/*
        كلُّ قسمٍ قائمةٌ تُطوى — **بقرار المالك** (القاعدة ٤٨٩): الصفحةُ كانت جداراً بستّين
        حقلاً تُمرَّر كلُّها لتبلغ واحداً. والسطرُ يقول ما فيه وكم عُدّل منه.
      */}
      <Fold title="صورة الرأس" meta={heroMediaId ? "مرفوعة" : "الافتراضية"}>
        <HeroImage mediaId={heroMediaId} />
      </Fold>

      <Fold title="لقطات من داخل التطبيق" meta={`${shots.length} لقطة`}>
        <SiteShots shots={shots} />
      </Fold>

      <Fold title="صور «الأجهزة المدعومة»" meta={`${Object.keys(devices).length} من ${DEVICE_SLOTS.length}`}>
        <p className="mb-2 text-[11px] leading-relaxed text-faint">
          الشاشةُ داخل كلّ جهازٍ في الصفحة. الصورةُ تملأ شاشته وتُقصّ من أسفلها إن طالت، وبلا
          صورةٍ تبقى اللقطاتُ المرسومة.
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {DEVICE_SLOTS.map((slot) => (
            <DeviceImage key={slot.key} slot={slot} mediaId={devices[slot.key] ?? null} />
          ))}
        </div>
      </Fold>

      {GROUPS.map((group) => {
        const edited = group.fields.filter((field) => text[field.key] !== defaults[field.key]).length;
        return (
          <Fold
            key={group.title}
            title={group.title}
            meta={edited ? `${edited} مُعدّل من ${group.fields.length}` : `${group.fields.length} حقل`}
          >
            {group.note ? <p className="mb-2 text-[11px] text-faint">{group.note}</p> : null}
            <div className="flex flex-col gap-2">
              {group.fields.map((field) => (
                <TextField
                  key={field.key}
                  siteKey={field.key}
                  label={field.label}
                  note={field.note}
                  multiline={field.multiline}
                  value={text[field.key] ?? ""}
                  changed={text[field.key] !== defaults[field.key]}
                />
              ))}
            </div>
          </Fold>
        );
      })}

      <Fold title="تابعنا" meta={`${links.length} رابط`}>
        <p className="mb-2 text-[11px] leading-relaxed text-faint">
          تظهر في ذيل الموقع وفي شاشة الخصوصية بالتطبيق معاً — مكانٌ واحد
          يُدار منه الاثنان. و«مخفيّ» يُبقي الصفّ ولا يعرضه.
        </p>
        <NewSocial />
        <div className="flex flex-col gap-2">
          {links.length === 0 ? (
            <p className="rounded-2xl border border-line bg-card p-5 text-center text-[12.5px] text-muted">
              لا روابط بعد.
            </p>
          ) : (
            links.map((link) => <SocialRow key={link.id} link={link} />)
          )}
        </div>
      </Fold>
    </>
  );
}
