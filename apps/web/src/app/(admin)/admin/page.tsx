import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  grantCoinsToTag,
  setTicketState,
  editTicketReply,
  deleteTicketReply,
  deleteTicket,
  createCategory,
  createStoreItem,
  createTag,
  deleteCategory,
  updateCategory,
  deleteStoreItem,
  deleteTag,
  replyTicket,
  setAdminScope,
  setOpenAccount,
  setUserTag,
  updateStoreItem,
  updateTag,
  moveMediaToCloud,
  storageState,
  testStorage,
  decideReport,
  addBannedWord,
  dropBannedWord,
  signOut,
  createCoinPack,
  updateCoinPack,
  deleteCoinPack,
  restoreMember,
  vacantMembers,
} from "@/app/actions";
import { itemPaint, ScreenHeader, TagPill } from "@/components/ui";
import { Saver } from "./saver";
import { ConfirmDelete } from "./confirm-delete";
import { AdminEmail } from "./email";
import { SitePanel } from "./site";
import { FitEditor, FrameEditor } from "./fit-editor";
import { setItemExclusiveTag } from "@/app/actions";
import { TOPIC_LABEL } from "@/lib/topics";
import { Suspend } from "./suspend";
import { PlusGrant } from "./plus";
import { CoinsGrant } from "./coins";
import { SITE_TEXT, siteText, siteImage, siteImages, type SiteKey } from "@/lib/site";
import { DEVICE_SLOTS } from "@/lib/device-slots";
import { ItemImage } from "./item-image";
import { BookImages, HallImages, ItemCover, ItemPromo } from "./item-cover";
import { BundleItems } from "./bundle";
import { CollectionsView, ItemHideAt, ItemPlans } from "./store-extras";
import { InvitesView } from "./invites";
import { coinText, ar, relative, riyals } from "@/lib/format";
import { groundInkOf, parsePalette } from "@/lib/theme";
import { ReportContext } from "./report-context";
import { BOOK_PATTERN_LABEL, BOOK_PATTERNS, BOOK_SKIN_FIELDS, bookSkinOf, HALL_FIELDS } from "@athar/shared";
import { type LinkedResult } from "@/lib/linked";
import { StickersSection } from "./stickers";
import { BroadcastsSection } from "./broadcasts";
import { OccasionsSection } from "./occasions";
import { InterestsSection } from "./interests";
import { MoodsSection } from "./moods";
import { GamesSection } from "./games";
import { WorldSection } from "./world";
import { BlogSection } from "./blog";
import { BadgesSection } from "./badges";
import { AnalyticsSection } from "./analytics";
import { HomeSection } from "./home";
import { CommandBar } from "./command-bar";

const FIELD =
  "rounded-xl border border-line bg-card px-4 text-[13.5px] text-ink outline-none focus:border-clay";

/** حقل لون: منتقي النظام ومعه القيمة نصاً، فتُنسخ وتُلصق كما هي. */
function Color({ name, label, value }: { name: string; label: string; value: string }) {
  return (
    <label className="flex grow items-center gap-2 rounded-xl border border-line bg-card px-3" style={{ height: 48 }}>
      <span className="shrink-0 text-[12px] text-muted">{label}</span>
      <input
        type="color"
        name={name}
        defaultValue={value}
        className="h-7 w-9 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
      />
      <span dir="ltr" className="min-w-0 grow truncate text-[11px] text-faint">
        {value}
      </span>
    </label>
  );
}


const SELECT =
  "w-full rounded-xl border border-line bg-card px-3 text-[13.5px] text-ink outline-none focus:border-clay";

const KIND_LABEL: Record<string, string> = {
  FRAME: "إطار",
  THEME: "ثيم",
  CHARM: "تشارم",
  BACKGROUND: "خلفية",
  BUNDLE: "حزمة",
  GALLERY: "معرض",
  BOOK: "تصميم كتاب",
};

/**
 * الأصنافُ بأنواعها لا بتصنيفاتها — **بقرار المالك**: كانت التشارمز والإطاراتُ
 * والثيماتُ متداخلةً تحت التصنيفات. فلكلّ نوعٍ قائمة، وفيها مجموعاتُه أقساماً
 * ثمّ «… الأخرى» — كما تُرى في المتجر. والخلفيةُ نوعُ الثيم القديم.
 */
const STORE_KINDS = [
  { key: "CHARM", label: "التشارمز", other: "التشارمز الأخرى", kinds: ["CHARM"] },
  { key: "FRAME", label: "الإطارات", other: "الإطارات الأخرى", kinds: ["FRAME"] },
  { key: "THEME", label: "الثيمات", other: "الثيمات الأخرى", kinds: ["THEME", "BACKGROUND"] },
  { key: "BUNDLE", label: "الحزم", other: "الحزم", kinds: ["BUNDLE"] },
  // ثوبُ قاعة المعرض (القاعدة ٣٤٨): ألوانٌ ومقاساتٌ تُلبَس القاعةَ كلَّها.
  { key: "GALLERY", label: "المعرض", other: "المعرض", kinds: ["GALLERY"] },
  // غلافُ كتاب السنة (القاعدة ٤٠٥): ألوانٌ ونقش، أو صورةٌ تملأ الغلاف.
  { key: "BOOK", label: "الكتاب", other: "الكتاب", kinds: ["BOOK"] },
] as const;

const STORE_VIEWS = [
  { key: "items", label: "الأصناف" },
  { key: "cats", label: "التصنيفات" },
  { key: "collections", label: "المجموعات" },
  { key: "packs", label: "باقات النقاط" },
  { key: "invites", label: "الدعوات" },
] as const;

/** حقلٌ باسمه: الصفّ العاري من الحقول لا يقول ما يُكتب فيه. */
function Field({
  label,
  hint,
  children,
  className = "",
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={`flex min-w-0 grow flex-col gap-1 ${className}`}>
      <span className="px-1 text-[11.5px] font-semibold text-muted">{label}</span>
      {children}
      {hint ? <span className="px-1 text-[10.5px] text-faint">{hint}</span> : null}
    </label>
  );
}

function Check({ name, label, on }: { name: string; label: string; on?: boolean }) {
  return (
    <label className="flex items-center gap-2.5 px-1 text-[12.5px]">
      <input
        name={name}
        type="checkbox"
        defaultChecked={on}
        className="h-4 w-4 accent-[#f6b93b]"
      />
      {label}
    </label>
  );
}

/** شارة صغيرة تصف الصنف بكلمة: نوعه، أو حصريّته، أو محدوديّته. */
/**
 * تصنيفاتُ الدعم (القاعدة ٤٨٠): النوعُ (`?v=`) ثمّ الحال (`?f=open|closed`) — الشكاوى
 * وحدها والاقتراحاتُ وحدها، وفي كلٍّ المفتوحةُ أو المغلقة. وتذكرةٌ فُتحت برابطٍ (`open`)
 * تُعرض أيّاً كان تصنيفُها: زرُّ «افتح اللوحة» في البريد لا يقع على قائمةٍ لا تحملها.
 */
const TICKET_TOPICS = ["complaint", "suggestion", "report", "careers", "beta", "other"] as const;
function ticketWhere(v: string | undefined, f: string | undefined, open: string | undefined) {
  if (open) return { id: open };
  const topic = (TICKET_TOPICS as readonly string[]).includes(v ?? "") ? v : null;
  return {
    ...(topic === "other" ? { OR: [{ topic: null }, { topic: { notIn: ["complaint", "suggestion", "report", "careers", "beta"] } }] } : topic ? { topic } : {}),
    closed: f === "closed",
  };
}

/**
 * «الصندوق» (القاعدة ٤٨٣): الدعمُ والبلاغاتُ قسمٌ واحدٌ بقوائم — بلاغاتُ المحتوى (لحظاتٌ
 * وتعليقاتٌ ورسائلُ وقصص) أوّلاً لأنّها تنتظر حكماً، ثمّ تذاكرُ الدعم بأنواعها — ومفتوحةٌ أو
 * مغلقة. وعددُ ما ينتظر بجانب كلّ قائمة.
 */
function InboxTabs({
  v,
  f,
  open,
  topic,
  count,
  reportsOpen,
  reportsClosed,
}: {
  v?: string;
  f?: string;
  open?: string;
  topic: string;
  count: (topic: string, closed: boolean) => number;
  reportsOpen: number;
  reportsClosed: number;
}) {
  const onReports = v === "reports";
  const closed = f === "closed";
  const lists = [
    { key: "reports", label: "بلاغات المحتوى", waiting: reportsOpen, hot: true },
    { key: "all", label: "كلّ التذاكر", waiting: count("all", false) },
    { key: "complaint", label: "الشكاوى", waiting: count("complaint", false) },
    { key: "suggestion", label: "الاقتراحات", waiting: count("suggestion", false) },
    { key: "report", label: "بلاغات التواصل", waiting: count("report", false) },
    { key: "careers", label: "الوظائف", waiting: count("careers", false) },
    { key: "beta", label: "فريق التجربة", waiting: count("beta", false) },
    { key: "other", label: "أخرى", waiting: count("other", false) },
  ];
  const href = (list: string, isClosed: boolean) =>
    `/admin?s=inbox${list === "all" ? "" : `&v=${list}`}${isClosed ? "&f=closed" : ""}`;
  const current = onReports ? "reports" : topic;
  return (
    <div className="inbox-head mb-4">
      <div className="mb-3 flex items-end gap-3">
        <div className="min-w-0 grow">
          <h2 className="text-[20px] font-extrabold" style={{ fontFamily: "var(--font-display)" }}>
            الصندوق
          </h2>
          <p className="text-[12px] text-muted">
            {onReports
              ? "كلُّ بلاغٍ يُقرأ بيد. «احذف» يمسح المحتوى ويُبقي البلاغ سجلّاً فيبقى تكرارُ المخالفة مرئياً."
              : "الردُّ يصل صاحبَه بريداً من صندوق الدعم وتنبيهاً في التطبيق. «أغلق» يُبقي له أن يعيد فتحها، و«أغلق نهائياً» لا يُكتب فيها بعده."}
          </p>
        </div>
      </div>
      <nav className="no-bar mb-2 flex gap-1.5 overflow-x-auto" aria-label="قوائم الصندوق">
        {lists.map((list) => {
          const on = !open && current === list.key;
          return (
            <Link
              key={list.key}
              href={href(list.key, closed)}
              aria-current={on ? "page" : undefined}
              className="inbox-tab shrink-0 rounded-full border px-3 py-1.5 text-[12px] font-semibold"
            >
              {list.label}
              {list.waiting ? (
                <span className={`inbox-count ms-1.5 ${list.hot ? "hot" : ""}`}>{ar(list.waiting)}</span>
              ) : null}
            </Link>
          );
        })}
      </nav>
      <div className="flex gap-1.5">
        {[
          { label: "مفتوحة", closed: false },
          { label: "مغلقة", closed: true },
        ].map((tab) => {
          const on = !open && closed === tab.closed;
          const n = onReports ? (tab.closed ? reportsClosed : reportsOpen) : count(topic, tab.closed);
          return (
            <Link
              key={tab.label}
              href={href(current, tab.closed)}
              aria-current={on ? "page" : undefined}
              className="inbox-state grow rounded-xl border py-2 text-center text-[12.5px] font-bold"
            >
              {tab.label} ({ar(n)})
            </Link>
          );
        })}
      </div>
    </div>
  );
}

/** سهمُ ما يُطوى: يدور حين يُفتح (`.admin-fold[open]` في `globals.css`). */
function FoldChevron() {
  return (
    <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="fold-chevron shrink-0 text-muted" aria-hidden>
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

function Chip({
  children,
  gold = false,
  live = false,
}: {
  children: React.ReactNode;
  gold?: boolean;
  live?: boolean;
}) {
  return (
    <span
      className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold"
      style={{
        background: gold
          ? "var(--color-gold-soft)"
          : live
            ? "var(--color-live-soft)"
            : "var(--color-chip)",
        color: gold
          ? "var(--color-gold-ink)"
          : live
            ? "var(--color-live)"
            : "var(--color-muted)",
      }}
    >
      {children}
    </span>
  );
}

/** ألوان الثيم الافتراضية = ألوان التطبيق نفسها، فالمشرف يعدّل لا يبدأ من عدم. */
const PALETTE_FIELDS = [
  { key: "paper", label: "الأرضية", fallback: "#eae5d9" },
  { key: "card", label: "البطاقات", fallback: "#fdfcf8" },
  { key: "ink", label: "الحبر", fallback: "#14212b" },
  { key: "accent", label: "اللمسة", fallback: "#f6b93b" },
  { key: "onAccent", label: "فوق اللمسة", fallback: "#0e1a24" },
  { key: "chrome", label: "الشريطان", fallback: "#0e1a24" },
  { key: "chromeInk", label: "حبر الشريطين", fallback: "#f7f5ef" },
] as const;

/**
 * ألوان الثيم في اللوحة.
 *
 * الثيم ليس خلفيةً تتبدّل: من يشتريه يلبس التطبيقُ ألوانَه كلها. وسبعةُ
 * ألوانٍ تكفي — البقية تُشتقّ منها فلا يُسأل المشرف عن درجاتِ لونٍ واحد.
 */
/**
 * النوعُ في نموذج الصنف نوعُ التبويب، يُكتب ولا يُختار — فلا يصير التشارمُ إطاراً
 * بزلّة قائمة. و«خلفية» لا تُنشأ بعد اليوم (القاعدة ٤٨٣)، وما كان منها يبقى بنوعه.
 */
function KindField({ value }: { kinds?: readonly string[]; value: string }) {
  return (
    <Field label="النوع">
      <input type="hidden" name="kind" value={value} />
      <span className="flex items-center text-[13.5px] font-semibold" style={{ height: 46 }}>
        {KIND_LABEL[value] ?? value}
      </span>
    </Field>
  );
}

/**
 * التدرّجُ لا يُكتب باليد بعد اليوم (القاعدة ٤٨٣): الإطارُ والتشارمُ صورة، والثيمُ والمعرضُ
 * والكتابُ يُرسمون من ألوانهم. فيبقى الحقلُ مخفيّاً بقيمته — رسمُ ما لم تُرفع صورتُه.
 */
function SpecField({ value }: { kind?: string; value: string }) {
  return <input type="hidden" name="spec" value={value} />;
}

/**
 * ثوبُ القاعة (القاعدة ٣٤٨) — ألوانُ الجدار والأرضيّة والإطار ولوحاتِ كلّ نوع، وعرضُ الإطار
 * والبطانة. وما لا يُسأل عنه (الحوافّ والدرجاتُ الباهتة) يُشتقّ في `hallSkinOf`. والمعاينةُ
 * في التطبيق: يُلبَس فيُرى في القاعة.
 */
function HallFields({ hall }: { hall: string | null }) {
  let flat: Record<string, string> = {};
  try {
    flat = hall ? (JSON.parse(hall) as Record<string, string>) : {};
  } catch {
    flat = {};
  }
  return (
    <details className="rounded-xl border border-line" open>
      <summary className="flex cursor-pointer list-none items-center justify-between p-3">
        <span className="text-[12.5px] font-semibold">ثوب القاعة</span>
        <span className="text-[11px] text-muted">ألوانٌ ومقاسات</span>
      </summary>
      <div className="flex flex-col gap-2 border-t border-line p-3">
        <div className="flex flex-wrap gap-2">
          {HALL_FIELDS.filter((field) => field.type === "color").map((field) => (
            <Color key={field.key} name={`hall.${field.key}`} label={field.label} value={flat[field.key] ?? field.fallback} />
          ))}
        </div>
        <div className="flex gap-2.5">
          {HALL_FIELDS.filter((field) => field.type === "number").map((field) => (
            <Field key={field.key} label={`${field.label} (${field.min}–${field.max})`}>
              <input
                name={`hall.${field.key}`}
                type="number"
                min={field.type === "number" ? field.min : undefined}
                max={field.type === "number" ? field.max : undefined}
                defaultValue={flat[field.key] ?? field.fallback}
                className={FIELD}
                style={{ height: 46 }}
              />
            </Field>
          ))}
        </div>
        <p className="text-[10.5px] leading-relaxed text-faint">
          يُلبَس من «إكسسواراتي» في التطبيق ويغيّر القاعة كلّها: الجدار وألواحه، والسقف، والأرضيّة،
          وإطار الصور وبطانتها، ولوحات الخاطرة والمكان، والأسطوانة، والحبل، ولون الشهر المختار.
        </p>
      </div>
    </details>
  );
}

/**
 * غلافُ الكتاب (القاعدة ٤٠٥): لونا الأرضية والحبرُ واللمسةُ ونقشٌ يُرسم من الكود — وصورةُ
 * الصنف إن رُفعت تملأ الغلافَ بدل النقش. ويُختار في «تجهيز الكتاب» على الجوّال.
 */
function BookFields({ skin }: { skin: string | null }) {
  const now = bookSkinOf(skin);
  const PARTS = [
    { part: "cover", title: "الغلاف", hint: "الشعار والسنة والعنوان وصورة صاحبه فوق اللون والنقش — أو فوق «صورة الغلاف» إن رُفعت." },
    { part: "paper", title: "الورق", hint: "كلّ صفحةٍ داخل الكتاب: المقدّمة وفواصل الشهور والأيّام والإهداء — ودرجاتُ الخطوط والاقتباس تُشتقّ منها." },
    { part: "end", title: "الخاتمة", hint: "آخر صفحة: «… لحظة تركت أثرها» على هذا اللون أو «صورة الخاتمة»." },
  ] as const;
  return (
    <details className="rounded-xl border border-line" open>
      <summary className="flex cursor-pointer list-none items-center justify-between p-3">
        <span className="text-[12.5px] font-semibold">ثوب الكتاب</span>
        <span className="text-[11px] text-muted">الغلاف والورق والخاتمة</span>
      </summary>
      <div className="flex flex-col gap-3 border-t border-line p-3">
        {PARTS.map(({ part, title, hint }) => (
          <div key={part} className="flex flex-col gap-2">
            <p className="text-[12px] font-semibold">{title}</p>
            <div className="flex flex-wrap gap-2">
              {BOOK_SKIN_FIELDS.filter((field) => field.part === part).map((field) => (
                <Color key={field.key} name={`book.${field.key}`} label={field.label} value={now[field.key]} />
              ))}
            </div>
            {part === "cover" ? (
              <Field label="النقش (اختياريّ)">
                <select name="book.pattern" defaultValue={now.pattern} className={SELECT} style={{ height: 46 }}>
                  {BOOK_PATTERNS.map((one) => (
                    <option key={one} value={one}>
                      {BOOK_PATTERN_LABEL[one]}
                    </option>
                  ))}
                </select>
              </Field>
            ) : null}
            <p className="text-[10.5px] leading-relaxed text-faint">{hint}</p>
          </div>
        ))}
        <p className="text-[10.5px] leading-relaxed text-faint">
          والصور الثلاث (الغلاف والورق والخاتمة) تُرفع من «صور الكتاب» في صفحة الصنف بعد حفظه.
        </p>
      </div>
    </details>
  );
}

function PaletteFields({ palette }: { palette: Record<string, string> | null }) {
  return (
    <details className="rounded-xl border border-line" open={!!palette}>
      <summary className="flex cursor-pointer list-none items-center justify-between p-3">
        <span className="text-[12.5px] font-semibold">ألوان الثيم</span>
        <span className="text-[11px] text-muted">
          {palette ? "مضبوطة" : "الافتراضية"}
        </span>
      </summary>
      <div className="flex flex-col gap-2 border-t border-line p-3">
        <Check
          name="hasPalette"
          label="هذا الثيم يغيّر ألوان التطبيق كلها"
          on={!!palette}
        />
        <div className="flex flex-wrap gap-2">
          {PALETTE_FIELDS.map((field) => (
            <Color
              key={field.key}
              name={`palette.${field.key}`}
              label={field.label}
              value={palette?.[field.key] ?? field.fallback}
            />
          ))}
        </div>
        {/*
          حبرُ الأرضية: ما يُكتب على الأرضية لا على بطاقة — سطورُ الأحداث
          وعناوينُ الأيام والاسمُ والأرقام في الملف. أرضيةٌ داكنة وبطاقاتٌ
          فاتحة تحتاج حبرين، و«تلقائيّ» يختار بالتباين.
        */}
        <div className="flex flex-col gap-2 rounded-xl border border-line p-2">
          <Color
            name="palette.groundInk"
            label="حبر الأرضية"
            value={palette?.groundInk ?? groundInkOf({
              paper: palette?.paper ?? "#eae5d9",
              ink: palette?.ink ?? "#14212b",
            })}
          />
          <Check
            name="palette.groundAuto"
            label="تلقائي: حبر البطاقات إن قُرئ على الأرضية، وإلّا الأوضح"
            on={!palette?.groundInk}
          />
        </div>
        <p className="text-[10.5px] leading-relaxed text-faint">
          بلا تفعيل يبقى الثيم خلفيةً فقط. وما عدا هذه الألوان يُشتقّ منها.
          حبرُ الأرضية لما يُكتب خارج البطاقات: الاسم والأرقام وسطور الأحداث وعناوين الأيام.
        </p>
      </div>
    </details>
  );
}

/** أسماء عربية لما يُخزَّن رموزاً — البلاغ يُقرأ لا يُترجم في الرأس. */
const REPORT_TARGET: Record<string, string> = {
  MOMENT: "لحظة",
  STORY: "قصة",
  MESSAGE: "رسالة",
  COMMENT: "تعليق",
  USER: "حساب",
};

const REPORT_REASON: Record<string, string> = {
  SPAM: "إزعاج أو إعلان",
  HATE: "كراهية أو إساءة",
  SEXUAL: "محتوى جنسي",
  VIOLENCE: "عنف",
  SELF_HARM: "إيذاء النفس",
  IMPERSONATION: "انتحال شخصية",
  UNDERAGE: "دون السن",
  HARASSMENT: "مضايقة أو تحرش",
  BAD_PHOTO: "صورة مخالفة",
  BAD_BIO: "نبذة مخالفة",
  SUSPICIOUS: "نشاط مشبوه",
  OTHER: "شيء آخر",
};

const REPORT_STATE: Record<string, string> = {
  OPEN: "مفتوح",
  KEPT: "لا مخالفة",
  REMOVED: "حُذف",
};

/**
 * شرطُ البحث في الحسابات.
 *
 * رقمُ العضوية أوّلاً وبالمطابقة التامّة: هو ما يُكتب في البلاغ ويُقال،
 * و«١٢» بالتضمين تجلب ١٢٠ و٣١٢ فيضيع المقصود بينهما. وما ليس رقماً
 * يُبحث به في الاسم والبريد.
 *
 * والأرقام العربية-الهندية تُحوَّل: من يقرأ رقمه «٤٢» في اللوحة ينسخه
 * كما رآه، ولو لم يُحوَّل لما طابق شيئاً.
 */
function search(q?: string) {
  const text = (q ?? "").trim();
  if (!text) return undefined;

  const latin = text.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  const number = Number(latin);
  if (Number.isInteger(number) && number > 0 && /^\d+$/.test(latin)) {
    return { memberNo: number };
  }

  // والمعرّف معهما: هو ما يُقال بين الناس حين لا يُحفظ الرقم.
  const handle = text.replace(/^@/, "").toLowerCase();

  return {
    OR: [
      { name: { contains: text, mode: "insensitive" as const } },
      { email: { contains: text, mode: "insensitive" as const } },
      { handle: { equals: handle } },
    ],
  };
}

/**
 * صفُّ صلاحيات: المدى والإشراف في نموذجٍ واحد.
 *
 * والدرجتان **مستقلّتان**: من يدير المتجر لا يحتاج أن يقرأ لحظات
 * الناس، ومن يقرؤها قد لا يدخل المتجر (القاعدة ١٠٩).
 */
function StaffRow({
  person,
}: {
  person: {
    id: string;
    memberNo: number;
    name: string;
    /** فارغٌ لمن دخل بسناب ولم يربط بريداً بعد. */
    email: string | null;
    role: string;
    adminScope: string;
    canModerate: boolean;
    canBlog: boolean;
  };
}) {
  return (
    <form
      action={setAdminScope.bind(null, person.id)}
      className="flex items-center gap-2 rounded-2xl border border-line bg-card p-3"
    >
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[11px] font-bold"
        style={{ background: "var(--color-chip)", color: "var(--color-muted)" }}
      >
        {ar(person.memberNo)}
      </span>
      <div className="min-w-0 grow">
        <p dir="auto" className="flex items-center gap-1.5 truncate text-[13.5px] font-semibold">
          {person.name}
          {person.role === "ADMIN" ? <Chip gold>مالك</Chip> : null}
          {person.adminScope !== "NONE" ? (
            <Chip>
              {person.adminScope === "ALL" ? "اللوحة" : person.adminScope === "REPORTS" ? "البلاغات" : "المتجر"}
            </Chip>
          ) : null}
          {person.canModerate ? <Chip live>إشراف</Chip> : null}
          {person.canBlog ? <Chip>المدونة</Chip> : null}
        </p>
        <p dir="ltr" className="truncate text-right text-[11px] text-faint">
          {person.email}
        </p>
      </div>
      {/*
        الإشراف صلاحيةٌ ثانية في النموذج نفسه: المالك يقرّر الدرجتين
        لشخصٍ واحد في نظرةٍ واحدة.
      */}
      <label className="flex shrink-0 items-center gap-1.5 text-[11.5px] font-semibold text-muted">
        <input
          type="checkbox"
          name="moderate"
          defaultChecked={person.canModerate}
          className="h-4 w-4 accent-[var(--color-clay)]"
        />
        إشراف
      </label>
      {/* و«المدونة» ثالثةٌ مستقلّة (القاعدة ٤٩٠): من يكتب الشروح لا يحتاج اللوحة. */}
      <label className="flex shrink-0 items-center gap-1.5 text-[11.5px] font-semibold text-muted">
        <input
          type="checkbox"
          name="blog"
          defaultChecked={person.canBlog}
          className="h-4 w-4 accent-[var(--color-clay)]"
        />
        المدونة
      </label>
      <select
        name="scope"
        defaultValue={person.adminScope}
        className="h-10 max-w-[130px] shrink-0 rounded-xl border border-line bg-paper px-2 text-[12px] text-ink outline-none"
      >
        <option value="NONE">بلا صلاحية</option>
        <option value="STORE">المتجر فقط</option>
        <option value="REPORTS">البلاغات والدعم فقط</option>
        <option value="ALL">اللوحة كاملة</option>
      </select>
      <button
        type="submit"
        className="h-10 shrink-0 rounded-xl px-3 text-[12px] font-bold"
        style={{ background: "var(--color-clay)", color: "var(--color-on-brand)" }}
      >
        احفظ
      </button>
    </form>
  );
}

/**
 * الحسابات المرتبطة في صفّ الحساب (القاعدة ١٩٤) — ظاهرةٌ دائماً بحالها:
 * كان القسمُ يختفي حين لا ارتباط، فلا يُعرف أهو «لا ارتباط» أم «لا بيانات».
 */
function LinkedRow({ result }: { result: LinkedResult }) {
  const { linked, seen, crowded } = result;
  return (
    <div className="border-t border-line px-3 py-2.5">
      <p className="text-[11.5px] font-semibold text-ink-2">
        الحسابات المرتبطة{linked.length > 0 ? ` (${ar(linked.length)})` : ""}
      </p>
      {seen.ips + seen.devices === 0 ? (
        <p className="mt-0.5 text-[11px] text-faint">
          لا دخولَ مسجَّلاً له بعد — يُسجَّل من أوّل استعمالٍ بعد نشر الميزة.
        </p>
      ) : linked.length === 0 ? (
        <p className="mt-0.5 text-[11px] text-faint">
          لا حسابات مرتبطة — دخل من {ar(seen.ips)} شبكة
          {seen.devices > 0 ? ` و${ar(seen.devices)} جهاز` : " (من الويب أو نسخةٍ قبل معرّف الجهاز)"}
          {crowded > 0 ? ` · تُرك ${ar(crowded)} عنوانٌ مزدحم` : ""}.
        </p>
      ) : (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {linked.map((other) => (
            <Link
              key={other.id}
              href={`/admin?s=users&q=${other.memberNo}`}
              className="flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold"
              style={{
                background: other.device ? "var(--color-live-soft)" : "var(--color-chip)",
                color: other.device ? "var(--color-live)" : "var(--color-ink-2)",
              }}
            >
              <bdi>{other.name}</bdi> ({ar(other.memberNo)}) ·{" "}
              {other.device ? "الجهاز نفسه" : "الشبكة نفسها"}
              {other.suspendedUntil && other.suspendedUntil > new Date() ? " · موقوف" : ""}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/** ما جرى في سجلّ الإشراف — كان كلُّ صفٍّ يُقرأ «حذف لحظةً» أيّاً كان. */
const LOG_ACTION: Record<string, string> = {
  MOMENT_REMOVED: "حذف لحظةً",
  COMMENT_REMOVED: "حذف تعليقاً",
  MESSAGE_REMOVED: "حذف رسالةً",
  PLUS_GRANTED: "منح آثار+",
  PLUS_REVOKED: "أوقف آثار+",
  USER_SUSPENDED: "أوقف حساباً",
  USER_RESTORED: "رفع الإيقاف",
  COINS_GRANTED: "منح نقاطاً",
  COINS_SET: "عدّل رصيد النقاط",
  PLUS_SET: "ضبط نهاية آثار+",
  AVATAR_REMOVED: "استبدل صورة عرض مخالفة",
  COVER_REMOVED: "استبدل غلافاً مخالفاً",
  NAME_CHANGED: "غيّر اسماً",
  HANDLE_CHANGED: "غيّر معرّفاً",
  HANDLE_REMOVED: "أزال معرّفاً",
  BIO_REMOVED: "مسح نبذة",
  DM_DISCLOSED: "فتح محادثةً خاصّة للكشف النظاميّ",
  WORLD_HIDDEN: "أخفى حساباً من اكتشف العالم",
  WORLD_SHOWN: "أعاد حساباً إلى اكتشف العالم",
  WORLD_BANNED: "منع حساباً من اكتشف العالم",
  WORLD_UNBANNED: "رفع منع اكتشف العالم",
  WORLD_LIFT: "غيّر دفعة الظهور في اكتشف العالم",
  AGE_REVIEWED: "راجع عمر حساب",
};

/*
  أقسامُ اللوحة مجموعاتٌ في عمودٍ جانبيّ داكن (غرفةُ المراقبة — القاعدة ٤٨٣): ما ينتظر
  قراراً أوّلاً، ثمّ الناس، ثمّ ما يُعرض فيهم، ثمّ الموقع.
*/
const NAV_GROUPS = [
  { key: "top", label: "" },
  { key: "people", label: "الناس" },
  { key: "content", label: "المحتوى" },
  { key: "site", label: "الموقع" },
] as const;

const SECTIONS = [
  // غرفةُ العمليات أوّلاً: ما ينتظر قراراً قبل الأقسام (القاعدة ٤٧٧).
  { key: "home", label: "الرئيسيّة", store: false, group: "top", icon: "home" },
  { key: "analytics", label: "التحليلات", store: false, group: "top", icon: "chart" },
  // الدعمُ والبلاغاتُ صندوقٌ واحدٌ بقوائم (القاعدة ٤٨٣).
  { key: "inbox", label: "الصندوق", store: false, reports: true, group: "people", icon: "inbox" },
  { key: "users", label: "الحسابات", store: false, group: "people", icon: "users" },
  { key: "tags", label: "الوسوم والشارات", store: false, group: "people", icon: "tag" },
  { key: "world", label: "اكتشف العالم", store: false, group: "people", icon: "globe" },
  { key: "team", label: "الصلاحيات", store: false, owner: true, group: "people", icon: "shield" },
  { key: "vacant", label: "العضويات المحذوفة", store: false, owner: true, group: "people", icon: "badge" },
  { key: "store", label: "المتجر", store: true, group: "content", icon: "store" },
  { key: "stickers", label: "الملصقات", store: true, group: "content", icon: "sticker" },
  { key: "broadcasts", label: "التنبيهات", store: false, group: "content", icon: "bell" },
  { key: "occasions", label: "المناسبات", store: false, group: "content", icon: "calendar" },
  { key: "moods", label: "المودات", store: false, group: "content", icon: "mood" },
  { key: "games", label: "الألعاب", store: false, group: "content", icon: "games" },
  { key: "interests", label: "الاهتمامات", store: false, group: "content", icon: "spark" },
  { key: "words", label: "الكلمات", store: false, group: "content", icon: "words" },
  { key: "site", label: "الموقع", store: false, group: "site", icon: "globe" },
  // المدونةُ لممنوحها وحده أيضاً (القاعدة ٤٩٠) — بلا مدىً في اللوحة.
  { key: "blog", label: "المدونة", store: false, blog: true, group: "site", icon: "pen" },
  { key: "files", label: "الملفات", store: false, owner: true, group: "site", icon: "file" },
] as const;

const NAV_ICON: Record<string, string> = {
  home: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  inbox: "M3 13l3-8h12l3 8v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM3 13h5l1 3h6l1-3h5",
  users: "M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.8-3.6 3.5-5.5 6.5-5.5s5.7 1.9 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18 14.6c2 .7 3.2 2.5 3.6 5.4",
  tag: "M3 12V4h8l10 10-8 8zM7.5 7.2v2.6",
  shield: "M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z",
  badge: "M4 5h16v14H4zM8 10h8M8 14h5",
  store: "M4 9h16l-1 11H5zM8 9V7a4 4 0 0 1 8 0v2",
  sticker: "M20 12a8 8 0 1 1-8-8h8zM20 12h-5a3 3 0 0 1-3-3V4",
  bell: "M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9zM10 20a2 2 0 0 0 4 0",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  games: "M4 7a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3zM8.5 8.5v.5M15.5 8.5v.5M12 12v.5M8.5 15.5v.5M15.5 15.5v.5",
  mood: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8.5 14.5c.9 1.2 2.1 1.8 3.5 1.8s2.6-.6 3.5-1.8M9 9.5v.5M15 9.5v.5",
  spark: "M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z",
  words: "M4 6h16M4 12h10M4 18h7M17 15l4 4M21 15l-4 4",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18",
  file: "M6 3h8l4 4v14H6zM14 3v4h4",
  pen: "M4 20l4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10zM14 7l3 3",
  out: "M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10",
};

function NavIcon({ name }: { name: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={18}
      height={18}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="shrink-0"
    >
      <path d={NAV_ICON[name] ?? NAV_ICON.home} />
    </svg>
  );
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ s?: string; v?: string; q?: string; k?: string; open?: string; m?: string; f?: string; t?: string }>;
}) {
  const { s: raw, v, q, k, open, m, f, t } = await searchParams;
  // «الدعم» و«البلاغات» صارا «الصندوق» (القاعدة ٤٨٣) — والروابطُ القديمة لا تنكسر.
  if (raw === "support" || raw === "reports") {
    const keep = new URLSearchParams({ s: "inbox" });
    if (raw === "reports") keep.set("v", "reports");
    else if (v) keep.set("v", v);
    if (f) keep.set("f", f);
    if (open) keep.set("open", open);
    redirect(`/admin?${keep.toString()}`);
  }
  const view = v === "cats" || v === "packs" || v === "collections" || v === "invites" ? v : "items";
  const user = await currentUser();
  if (!user) redirect("/login");
  // له صلاحيةٌ ولم يتحقّق بعد: التحقّقُ الثنائيّ قبل اللوحة (القاعدة ٤٩٣).
  if (user.panelPending) redirect("/login/verify");

  /*
    اللوحة ثلاث درجات: المالك (`ADMIN`)، وممنوحُ اللوحة كاملةً (`ALL`)،
    وممنوحُ المتجر وحده (`STORE`). الدرجة تُفحص هنا وفي كل إجراء —
    إخفاء القسم ليس حماية.
  */
  const owner = user.role === "ADMIN";
  const scope = owner ? "ALL" : user.adminScope;
  /*
    ولا يُحوّل غيرُ المشرف إلى صفحةٍ أخرى: الويب لوحةٌ لا تطبيق، وتحويله
    إلى `/login` يردّه الدخولُ القائم إلى هنا فتدور الصفحة على نفسها.
  */
  if (scope === "NONE" && !user.canBlog) {
    return (
      <div className="screen">
        <ScreenHeader title="لوحة التحكم" mark />
        <main className="scroll-area flex flex-col items-center justify-center gap-3 px-6">
          <p className="text-[13.5px] text-muted">هذه اللوحة للمشرفين.</p>
          <form action={signOut}>
            <button
              type="submit"
              className="h-11 rounded-xl border border-line px-5 text-[12.5px] font-semibold"
            >
              اخرج
            </button>
          </form>
        </main>
      </div>
    );
  }
  const sections = SECTIONS.filter(
    (item) =>
      (scope === "ALL" ||
        ("blog" in item && item.blog && user.canBlog) ||
        (scope === "STORE" && item.store) ||
        (scope === "REPORTS" && "reports" in item && item.reports)) &&
      (!("owner" in item && item.owner) || owner),
  );
  const section = sections.some((item) => item.key === raw) ? raw! : sections[0].key;

  const [
    items, tags, people, categories, tickets, reports, bannedWords, packs,
    userCount, staff, site, heroMediaId, socials, logs, found, shots,
  ] = await Promise.all([
    prisma.storeItem.findMany({
      orderBy: { sortOrder: "asc" },
      include: {
        _count: { select: { purchases: true } },
        media: { select: { mime: true } },
        // ما تحمله الحزمة — يُقرأ هنا لتُعرض قائمتُه ويُحسب مجموع أسعارها.
        holds: {
          select: {
            item: {
              select: { id: true, name: true, kind: true, spec: true, mediaId: true, priceCoins: true },
            },
          },
        },
      },
    }),
    prisma.tag.findMany({
      orderBy: { sortOrder: "asc" },
      include: { _count: { select: { users: true } } },
    }),
    /*
      الحسابات: بحثٌ أوّلاً، لا قائمةٌ كاملة.

      عند ألفٍ من المستخدمين لا تُتصفَّح القائمة بالعين، ويصير البلاغ
      بلا اسمٍ يُطابَق. فالبحث برقم العضوية — وهو ما يُقال ويُكتب
      (القاعدة ١٥) — أو بجزءٍ من الاسم أو البريد. وبلا بحثٍ تُعرض
      الأحدث خمسون: صفحةٌ تجلب عشرة آلاف صفٍّ لتعرضها كلّها تُسقط
      المتصفّح قبل أن تُقرأ.
    */
    prisma.user.findMany({
      where: search(q),
      orderBy: search(q) ? { memberNo: "asc" } : { memberNo: "desc" },
      take: 50,
      select: {
        id: true,
        memberNo: true,
        name: true,
        email: true,
        isPlus: true,
        isOpen: true,
        plusUntil: true,
        role: true,
        adminScope: true,
        canModerate: true,
        suspendedUntil: true,
        suspendedReason: true,
        tag: { select: { name: true, bg: true, fg: true } },
        tagId: true,
      },
    }),
    prisma.storeCategory.findMany({
      orderBy: { sortOrder: "asc" },
      include: { _count: { select: { items: true } } },
    }),
    // المفتوحة أولاً: ما يحتاج ردّاً قبل ما رُدّ عليه. وممنوحُ البلاغات
    // والدعم (`REPORTS`) يقرؤهما — كان القسمان يظهران له فارغين.
    scope === "ALL" || scope === "REPORTS"
      ? prisma.supportTicket.findMany({
          where: ticketWhere(v, f, open),
          orderBy: [{ closed: "asc" }, { lastAt: "desc" }],
          take: 100,
          include: {
            user: { select: { name: true, memberNo: true, email: true } },
            files: { select: { id: true, name: true, mime: true, size: true } },
            messages: { orderBy: { createdAt: "asc" }, select: { id: true, fromStaff: true, body: true, createdAt: true } },
          },
        })
      : Promise.resolve([]),
    // المفتوحة أولاً كالرسائل: ما ينتظر حكماً قبل ما حُكم فيه.
    scope === "ALL" || scope === "REPORTS"
      ? prisma.report.findMany({
          orderBy: [{ state: "asc" }, { createdAt: "desc" }],
          take: 80,
          include: {
            reporter: { select: { name: true, memberNo: true } },
            reported: { select: { name: true, memberNo: true } },
          },
        })
      : Promise.resolve([]),
    scope === "ALL"
      ? prisma.bannedWord.findMany({ orderBy: { createdAt: "desc" } })
      : Promise.resolve([]),
    prisma.coinPack.findMany({
      orderBy: [{ sortOrder: "asc" }, { coins: "asc" }],
      include: { _count: { select: { topUps: true } } },
    }),
    // عددُ المستخدمين كلّهم: قائمةُ الحسابات مقصوصةٌ بالبحث، وطولُها
    // ليس عددَهم.
    prisma.user.count(),
    /*
      أصحابُ الصلاحيات: قسمُ «الصلاحيات» يُدير من مُنح لا من سُجّل.

      ولا يُقرأ من قائمة الحسابات: تلك مقصوصةٌ بالبحث وبخمسين، فمشرفٌ
      رقمُه ٣ يختفي من صفحته الخاصّة بمجرّد أن يُسجَّل بعده خمسون.
      ومنحُ صلاحيةٍ لمن ليس فيها يجري من صفّه في «الحسابات».
    */
    scope === "ALL"
      ? prisma.user.findMany({
          where: {
            OR: [{ role: "ADMIN" }, { adminScope: { not: "NONE" } }, { canModerate: true }, { canBlog: true }],
          },
          orderBy: { memberNo: "asc" },
          select: {
            id: true, memberNo: true, name: true, email: true,
            role: true, adminScope: true, canModerate: true, canBlog: true,
          },
        })
      : Promise.resolve([]),
    // محتوى الموقع: نصوصُه وصورةُ رأسه وروابطُ تواصله.
    scope === "ALL" ? siteText() : Promise.resolve({} as Record<SiteKey, string>),
    scope === "ALL" ? siteImage("hero") : Promise.resolve(null),
    scope === "ALL"
      ? prisma.socialLink.findMany({ orderBy: { sortOrder: "asc" } })
      : Promise.resolve([]),
    // سجلّ الإشراف: يُقرأ مع البلاغات، فهما بابا التصرّف في المحتوى.
    scope === "ALL"
      ? prisma.moderationLog.findMany({
          // ستّون يوماً ثمّ يُحذف من القاعدة (القاعدة ١٩٩) — والشرطُ هنا يسبق الكنس.
          where: { createdAt: { gte: new Date(Date.now() - 60 * 86_400_000) } },
          orderBy: { createdAt: "desc" },
          take: 60,
          include: {
            admin: { select: { name: true, memberNo: true } },
            owner: { select: { name: true, memberNo: true } },
          },
        })
      : Promise.resolve([]),
    /*
      ومن يُبحث عنه ليُمنح: قسمُ «الصلاحيات» كان يعرض **من مُنح وحده**،
      فلا بابَ فيه لمنح غيره — ومن أراد أن يجعل حساباً مشرفاً لم يجد
      إليه سبيلاً. والبحث هنا كبحث الحسابات: بالرقم أو المعرّف أو جزءٍ
      من الاسم أو البريد (القاعدة ١١٥).
    */
    scope === "ALL" && q
      ? prisma.user.findMany({
          where: search(q),
          orderBy: { memberNo: "asc" },
          take: 10,
          select: {
            id: true,
            memberNo: true,
            name: true,
            email: true,
            role: true,
            adminScope: true,
            canModerate: true,
            canBlog: true,
          },
        })
      : Promise.resolve([]),
    // لقطاتُ «من داخل التطبيق» في صفحة الهبوط.
    scope === "ALL"
      ? prisma.siteShot.findMany({
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
          select: { id: true, label: true, mediaId: true, sortOrder: true, hidden: true },
        })
      : Promise.resolve([]),
  ]);

  // شارةُ الصندوق في العمود: بلاغاتٌ تنتظر حكماً وتذاكرُ مفتوحة.
  const inboxWaiting =
    scope === "ALL" || scope === "REPORTS"
      ? (await prisma.report.count({ where: { state: "OPEN" } })) +
        (await prisma.supportTicket.count({ where: { closed: false } }))
      : 0;

  const collections =
    section === "store"
      ? await prisma.storeCollection.findMany({
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
          select: { id: true, name: true, kind: true },
        })
      : [];
  // عددُ كلّ تصنيفٍ في الدعم بحاله — للشرائح.
  const ticketCounts =
    section === "inbox"
      ? await prisma.supportTicket.groupBy({ by: ["topic", "closed"], _count: { _all: true } })
      : [];
  const ticketTopic = (TICKET_TOPICS as readonly string[]).includes(v ?? "") ? v! : "all";
  const ticketCount = (topic: string, closed: boolean) =>
    ticketCounts
      .filter((row) => row.closed === closed)
      .filter((row) =>
        topic === "all"
          ? true
          : topic === "other"
            ? !row.topic || !["complaint", "suggestion", "report", "careers", "beta"].includes(row.topic)
            : row.topic === topic,
      )
      .reduce((sum, row) => sum + row._count._all, 0);
  // البلاغاتُ في الصندوق بحالها كالتذاكر: المفتوحةُ ما ينتظر حكماً.
  const shownReports = reports.filter((one) => (f === "closed" ? one.state !== "OPEN" : one.state === "OPEN"));
  // صنفٌ فُتح من سطر الأوامر يفتح شريحةَ نوعه وبطاقتَه.
  const openItem = open ? items.find((item) => item.id === open) : undefined;
  const kindTab =
    STORE_KINDS.find((one) => one.key === k) ??
    (openItem ? STORE_KINDS.find((one) => (one.kinds as readonly string[]).includes(openItem.kind)) : undefined) ??
    STORE_KINDS[0];
  const kindItems = items.filter((item) => (kindTab.kinds as readonly string[]).includes(item.kind));
  const kindCount = (tab: (typeof STORE_KINDS)[number]) =>
    items.filter((item) => (tab.kinds as readonly string[]).includes(item.kind)).length;
  // مجموعاتُ النوع وحده تُعرض ولو فارغة، والمختلطةُ حين يكون فيها من أصنافه.
  const ownCollections = collections.filter((one) => one.kind === kindTab.key || one.kind === null);
  const collectionIds = new Set(ownCollections.map((one) => one.id));
  const groups =
    kindTab.key === "BUNDLE"
      ? [{ id: "bundles", name: "الحزم", items: kindItems }]
      : [
          ...ownCollections
            .map((one) => ({
              id: one.id,
              name: one.kind ? one.name : `${one.name} (مختلطة)`,
              items: kindItems.filter((item) => item.collectionId === one.id),
            }))
            .filter((group, index) => group.items.length > 0 || ownCollections[index]!.kind !== null),
          {
            id: "none",
            name: kindTab.other,
            items: kindItems.filter((item) => !item.collectionId || !collectionIds.has(item.collectionId)),
          },
        ]


  return (
    <div className="screen">
      <ScreenHeader
        title="لوحة التحكم"
        mark
        action={
          <form action={signOut}>
            <button type="submit" className="text-[12.5px] font-semibold opacity-80">
              خروج
            </button>
          </form>
        }
      />

      <main className="scroll-area admin-main px-5 py-5">
        {/* على قسم التحليلات أرقامُه تحلّ محلّ هذا الصفّ (القاعدة ٣٠٧). */}
        <div className={`admin-stats mb-6 grid-cols-4 gap-2 ${section === "analytics" || section === "home" || section === "blog" ? "hidden" : "grid"}`}>
          {[
            { value: userCount, label: "مستخدم" },
            { value: items.length, label: "صنف" },
            { value: tags.length, label: "وسم" },
            { value: items.reduce((sum, i) => sum + i._count.purchases, 0), label: "شراء" },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-2xl border border-line bg-card px-1 py-3.5 text-center"
            >
              <p className="text-[22px] font-bold">{ar(stat.value)}</p>
              <p className="text-[10.5px] text-muted">{stat.label}</p>
            </div>
          ))}
        </div>

        {/* غرفةُ المراقبة (القاعدة ٤٨٣): مجموعاتٌ بأيقوناتها، وشارةُ ما ينتظر على الصندوق. */}
        <nav className="admin-nav no-bar mb-5 flex gap-2 overflow-x-auto" aria-label="أقسام اللوحة">
          <span className="admin-logo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/athr-mark.png" alt="" aria-hidden />
            آثار
          </span>
          {NAV_GROUPS.map((group) => {
            const list = sections.filter((item) => item.group === group.key);
            if (list.length === 0) return null;
            return (
              <div key={group.key} className="admin-group">
                {group.label ? <span className="admin-group-label">{group.label}</span> : null}
                {list.map((item) => {
                  const on = section === item.key;
                  const badge = item.key === "inbox" ? inboxWaiting : 0;
                  return (
                    <Link
                      key={item.key}
                      href={`/admin?s=${item.key}`}
                      aria-current={on ? "page" : undefined}
                      className="admin-link"
                    >
                      <NavIcon name={item.icon} />
                      <span className="truncate">{item.label}</span>
                      {badge ? <span className="admin-badge">{ar(badge)}</span> : null}
                    </Link>
                  );
                })}
              </div>
            );
          })}
          <form action={signOut} className="admin-out">
            <button type="submit" className="admin-link">
              <NavIcon name="out" />
              <span>خروج</span>
            </button>
          </form>
        </nav>

        <div className="admin-section min-w-0">
        {scope !== "NONE" ? <CommandBar sections={sections.map((item) => ({ key: item.key, label: item.label }))} /> : null}
        {section === "home" ? <HomeSection /> : null}
        {section === "tags" ? (
        <>
        <h2 className="mb-1 text-[15px] font-bold">الوسوم</h2>
        <p className="mb-3 text-[11.5px] leading-relaxed text-muted">
          الوسم كلمة تظهر بجانب الاسم بلونين تختارهما، ويُمنح من صفّ الحساب. ووسمُ
          «داعم» لمشتركي آثار+ يُرسم من الاشتراك نفسه فلا يُضاف هنا.
        </p>

        <Saver action={createTag} className="mb-4 flex flex-col gap-2.5">
          <div className="flex gap-2.5">
            <input
              name="name"
              required
              maxLength={20}
              placeholder="اسم الوسم (داعم، مؤسّس…)"
              className={`grow ${FIELD}`}
              style={{ height: 48 }}
            />
          </div>
          <div className="flex gap-2.5">
            <Color name="bg" label="خلفية" value="#f6b93b" />
            <Color name="fg" label="نص" value="#3b2a05" />
          </div>
          <button
            type="submit"
            className="brand-gradient rounded-xl text-[14px] font-bold"
            style={{ height: 48, color: "var(--color-on-brand)" }}
          >
            أضف الوسم
          </button>
        </Saver>

        <div className="mb-7 flex flex-col gap-2">
          {tags.length === 0 ? (
            <p className="rounded-2xl border border-line bg-card px-4 py-5 text-center text-[12.5px] text-muted">
              لا وسوم بعد.
            </p>
          ) : null}
          {tags.map((tag) => (
            <details key={tag.id} className="rounded-2xl border border-line bg-card">
              <summary className="flex cursor-pointer list-none items-center gap-3 p-3">
                <TagPill tag={tag} size={12} />
                <span className="grow text-[11.5px] text-muted">
                  {ar(tag._count.users)} حساب
                </span>
                <span className="text-[12px] font-semibold text-clay-ink">تعديل</span>
              </summary>

              <Saver
                action={updateTag.bind(null, tag.id)}
                className="flex flex-col gap-2.5 border-t border-line p-3"
              >
                <input
                  name="name"
                  required
                  maxLength={20}
                  defaultValue={tag.name}
                  className={FIELD}
                  style={{ height: 46 }}
                />
                <div className="flex gap-2.5">
                  <Color name="bg" label="خلفية" value={tag.bg} />
                  <Color name="fg" label="نص" value={tag.fg} />
                </div>
                <div className="flex gap-2.5">
                  <button
                    type="submit"
                    className="grow rounded-xl text-[13.5px] font-bold"
                    style={{ height: 46, background: "var(--color-clay)", color: "var(--color-on-brand)" }}
                  >
                    احفظ
                  </button>
                </div>
              </Saver>

              <form action={deleteTag.bind(null, tag.id)} className="px-3 pb-3">
                <button
                  type="submit"
                  className="w-full rounded-xl border border-line text-[12.5px] font-semibold"
                  style={{ height: 42, color: "var(--color-live)" }}
                >
                  احذف الوسم
                </button>
              </form>
            </details>
          ))}
        </div>

        <BadgesSection />
        </>
        ) : null}

        {section === "users" ? (
        <>
        <h2 className="mb-1 text-[15px] font-bold">الحسابات</h2>

        {/*
          البحث نموذج `GET` لا حقلٌ بجافاسكربت: نتيجتُه في العنوان، فتُحفظ
          وتُشارَك ويُرجَع إليها بزرّ الرجوع. و`s=users` مخفيٌّ معه وإلا
          عاد البحثُ إلى أوّل قسم.
        */}
        <form method="get" className="mb-3 flex gap-2">
          <input type="hidden" name="s" value="users" />
          <input
            name="q"
            defaultValue={q ?? ""}
            placeholder="رقم العضوية، أو المعرّف، أو اسم، أو بريد"
            className="h-11 grow rounded-xl border border-line bg-paper px-3 text-[13px] text-ink outline-none placeholder:text-faint"
          />
          <button
            type="submit"
            className="h-11 shrink-0 rounded-xl px-4 text-[12.5px] font-bold"
            style={{ background: "var(--color-clay)", color: "var(--color-on-brand)" }}
          >
            ابحث
          </button>
          {q ? (
            <Link
              href="/admin?s=users"
              className="flex h-11 shrink-0 items-center px-2 text-[12.5px] font-semibold text-muted"
            >
              امسح
            </Link>
          ) : null}
        </form>

        <p className="mb-3 text-[11.5px] leading-relaxed text-muted">
          {q
            ? `نتائج البحث عن «${q}» — ${ar(people.length)} حساب.`
            : "أحدث خمسين حساباً. ابحث برقم العضوية للوصول إلى غيرهم."}
          {" "}اضغط الحساب لترى رصيده ومشترياته وهداياه وأجهزته ومشاكله، وما تفعله فيه. الرقم على اليمين رقم العضوية.
        </p>
        {/*
          منحُ النقاط لكل من يحمل وسماً (القاعدة ١٩٨) — مكافأةُ المختبرين بعد كل
          اختبارٍ بضغطةٍ واحدة، لا حساباً حساباً.
        */}
        {scope === "ALL" && tags.length > 0 ? (
          <details className="mb-3 rounded-2xl border border-line bg-card">
            <summary className="cursor-pointer px-3.5 py-3 text-[13px] font-semibold">
              امنح نقاطاً لكل من يحمل وسماً
            </summary>
            <Saver action={grantCoinsToTag} className="flex flex-wrap items-end gap-2 border-t border-line p-3.5">
              <label className="flex flex-col gap-1 text-[11px] text-muted">
                الوسم
                <select name="tagId" required className="h-10 rounded-xl border border-line bg-paper px-2 text-[12px] text-ink outline-none">
                  {tags.map((tag) => (
                    <option key={tag.id} value={tag.id}>
                      {tag.name} ({ar(tag._count.users)})
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-muted">
                النقاط
                <input name="coins" inputMode="numeric" required className="h-10 w-[96px] rounded-xl border border-line bg-paper px-2 text-[12px] text-ink outline-none" />
              </label>
              <label className="flex min-w-0 grow flex-col gap-1 text-[11px] text-muted">
                السبب (اختياري)
                <input name="note" maxLength={80} placeholder="مكافأة اختبار النسخة ١٨" className="h-10 w-full rounded-xl border border-line bg-paper px-2 text-[12px] text-ink outline-none" />
              </label>
              <button
                type="submit"
                className="h-10 shrink-0 rounded-xl px-4 text-[12px] font-bold"
                style={{ background: "var(--color-clay)", color: "var(--color-on-brand)" }}
              >
                أودِع للجميع
              </button>
              <p className="w-full text-[11px] leading-relaxed text-muted">
                يصل كلَّ واحدٍ منهم تنبيه «لأنك تستحق — تمّ منحك … نقطة من قبل الإدارة».
              </p>
            </Saver>
          </details>
        ) : null}

        {people.length === 0 ? (
          <p className="mb-7 rounded-2xl border border-line bg-card p-5 text-center text-[12.5px] text-muted">
            لا حساب بهذا البحث.
          </p>
        ) : null}

        {/*
          صفٌّ يُضغط لا بطاقةٌ بأدواتها (القاعدة ٤٢٩): خمسون حساباً تحت كلٍّ منها ستّةُ
          نماذج كانت تُقرأ لوحةَ أزرار. فالحسابُ يُفتح وفيه كلُّ ما يخصّه بأقسامه.
        */}
        <div className="mb-7 flex flex-col gap-1.5">
          {people.map((person) => (
            <Link
              key={person.id}
              href={`/admin/u/${person.id}`}
              className="flex items-center gap-2.5 rounded-2xl border border-line bg-card px-3 py-2.5"
            >
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[11px] font-bold"
                style={{ background: "var(--color-chip)", color: "var(--color-muted)" }}
              >
                {ar(person.memberNo)}
              </span>
              <span className="min-w-0 grow">
                <span className="flex items-center gap-1.5 truncate text-[13.5px] font-semibold">
                  <bdi className="truncate">{person.name}</bdi>
                  <TagPill tag={person.tag} size={10} />
                  {person.suspendedUntil && person.suspendedUntil > new Date() ? (
                    <span className="shrink-0 rounded-full px-1.5 text-[10px] font-semibold" style={{ background: "var(--color-live-soft)", color: "var(--color-live)" }}>
                      موقوف
                    </span>
                  ) : null}
                </span>
                <span dir="ltr" className="block truncate text-right text-[11px] text-faint">
                  {person.email ?? "بلا بريد"}
                </span>
              </span>
              <span aria-hidden className="shrink-0 text-[16px] text-faint">‹</span>
            </Link>
          ))}
        </div>

        </>
        ) : null}

        {section === "store" ? (
        <>
        {/* المتجر بابان: الأصناف والتصنيفات — لا جدارٌ واحد يُمرَّر طويلاً. */}
        {/* أبوابُ المتجر شريطٌ يُمرَّر على الجوّال — كانت تلتفّ سطرين في زرٍّ ضيّق. */}
        <div className="no-bar -mx-1 mb-4 flex gap-2 overflow-x-auto px-1">
          {STORE_VIEWS.map((tab) => {
            const on = view === tab.key;
            return (
              <Link
                key={tab.key}
                href={tab.key === "items" ? "/admin?s=store" : `/admin?s=store&v=${tab.key}`}
                className="shrink-0 grow whitespace-nowrap rounded-xl px-4 py-2.5 text-center text-[12.5px] font-semibold"
                style={{
                  background: on ? "var(--color-night)" : "var(--color-card)",
                  color: on ? "#f7f5ef" : "var(--color-ink-2)",
                  border: `1px solid ${on ? "var(--color-night)" : "var(--color-line)"}`,
                }}
              >
                {tab.label}
                <span className="mr-1.5 text-[11px] opacity-70">
                  {tab.key === "collections" || tab.key === "invites"
                    ? ""
                    : ar(tab.key === "items" ? items.length : tab.key === "cats" ? categories.length : packs.length)}
                </span>
              </Link>
            );
          })}
        </div>

        {view === "collections" ? (
          <CollectionsView />
        ) : view === "invites" ? (
          <InvitesView />
        ) : view === "packs" ? (
          <>
            <p className="mb-3 px-1 text-[11.5px] leading-relaxed text-muted">
              النقاط عملة المتجر: كل ما فيه يُشترى بها. والباقة تُشترى بمالٍ
              حقيقي من App Store أو Google Play — لا نقبض نحن شيئاً، فالسلع
              الرقمية تُباع عبر المتجرين وحدهما. و«معرّف المنتج» هو الرابط
              بينهما وبيننا: به يصل حدث الشراء فنعرف كم نقاط نودع، وباقةٌ بلا
              معرّف تبقى مسوّدةً لا تُعرض.
            </p>

            <details className="mb-4 rounded-2xl border border-line bg-card">
              <summary className="flex cursor-pointer list-none items-center justify-between p-3.5">
                <span className="text-[13.5px] font-bold">أضف باقة</span>
                <span className="text-[12px] font-semibold text-clay-ink">افتح</span>
              </summary>

              <Saver action={createCoinPack} className="flex flex-col gap-3 border-t border-line p-3.5">
                <Field label="الاسم">
                  <input
                    name="name"
                    required
                    maxLength={40}
                    placeholder="١٠٠٠ نقطة"
                    className={FIELD}
                    style={{ height: 46 }}
                  />
                </Field>

                <div className="flex gap-2.5">
                  <Field label="النقاط">
                    <input
                      name="coins"
                      type="number"
                      min={1}
                      required
                      placeholder="1000"
                      className={FIELD}
                      style={{ height: 46 }}
                    />
                  </Field>
                  <Field label="السعر (ر.س)" hint="للعرض — المتجر يقبض بعملة المشتري">
                    <input
                      name="priceHalalasRiyals"
                      type="number"
                      min={0}
                      step="1"
                      required
                      placeholder="30"
                      className={FIELD}
                      style={{ height: 46 }}
                    />
                  </Field>
                </div>

                <Field label="معرّف المنتج" hint="نفسه في App Store وGoogle Play">
                  <input
                    name="sku"
                    dir="ltr"
                    maxLength={120}
                    placeholder="coins_1000"
                    className={FIELD}
                    style={{ height: 46 }}
                  />
                </Field>

                <button
                  type="submit"
                  className="brand-gradient rounded-xl text-[14px] font-bold"
                  style={{ height: 48, color: "var(--color-on-brand)" }}
                >
                  أضف الباقة
                </button>
              </Saver>
            </details>

            <div className="flex flex-col gap-2 pb-4">
              {packs.length === 0 ? (
                <p className="rounded-2xl border border-line bg-card p-5 text-center text-[12.5px] text-muted">
                  لا باقات بعد.
                </p>
              ) : null}

              {packs.map((row) => (
                <details key={row.id} className="rounded-2xl border border-line bg-card">
                  <summary className="flex cursor-pointer list-none items-center gap-3 p-3">
                    <div className="min-w-0 grow">
                      <p className="flex items-center gap-1.5 truncate text-[13.5px] font-semibold">
                        {row.name}
                        {row.hidden ? <Chip>مخفية</Chip> : null}
                        {row.sku ? null : <Chip live>بلا معرّف منتج</Chip>}
                      </p>
                      <p className="truncate text-[11.5px] text-muted">
                        {coinText(row.coins)} · {riyals(row.priceHalalas)}
                        {row._count.topUps > 0 ? ` · ${ar(row._count.topUps)} شحنة` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 text-[12px] font-semibold text-clay-ink">تعديل</span>
                  </summary>

                  <Saver
                    action={updateCoinPack.bind(null, row.id)}
                    className="flex flex-col gap-3 border-t border-line p-3.5"
                  >
                    <Field label="الاسم">
                      <input
                        name="name"
                        required
                        maxLength={40}
                        defaultValue={row.name}
                        className={FIELD}
                        style={{ height: 46 }}
                      />
                    </Field>

                    <div className="flex gap-2.5">
                      <Field label="النقاط">
                        <input
                          name="coins"
                          type="number"
                          min={1}
                          required
                          defaultValue={row.coins}
                          className={FIELD}
                          style={{ height: 46 }}
                        />
                      </Field>
                      <Field label="السعر (ر.س)">
                        <input
                          name="priceHalalasRiyals"
                          type="number"
                          min={0}
                          step="1"
                          required
                          defaultValue={row.priceHalalas / 100}
                          className={FIELD}
                          style={{ height: 46 }}
                        />
                      </Field>
                      <Field label="الترتيب">
                        <input
                          name="sortOrder"
                          type="number"
                          min={0}
                          max={999}
                          defaultValue={row.sortOrder}
                          className={FIELD}
                          style={{ height: 46, width: 82 }}
                        />
                      </Field>
                    </div>

                    <Field label="معرّف المنتج">
                      <input
                        name="sku"
                        dir="ltr"
                        maxLength={120}
                        defaultValue={row.sku}
                        className={FIELD}
                        style={{ height: 46 }}
                      />
                    </Field>

                    <Check name="hidden" label="مخفية عن المتجر" on={row.hidden} />

                    <button
                      type="submit"
                      className="rounded-xl text-[13.5px] font-bold"
                      style={{
                        height: 46,
                        background: "var(--color-clay)",
                        color: "var(--color-on-brand)",
                      }}
                    >
                      احفظ
                    </button>
                  </Saver>

                  <form action={deleteCoinPack.bind(null, row.id)} className="px-3.5 pb-3.5">
                    <button
                      type="submit"
                      className="w-full rounded-xl border border-line text-[12.5px] font-semibold"
                      style={{ height: 42, color: "var(--color-live)" }}
                    >
                      احذف الباقة — يبقى ما شُحن بها
                    </button>
                  </form>
                </details>
              ))}
            </div>
          </>
        ) : view === "items" ? (
          <>
            {/* قائمةٌ لكلّ نوع، وفيها مجموعاتُه أقساماً — كما تُرى في المتجر. */}
            <div className="mb-4 flex gap-1.5 rounded-2xl border border-line bg-card p-1.5">
              {STORE_KINDS.map((tab) => {
                const on = kindTab.key === tab.key;
                return (
                  <Link
                    key={tab.key}
                    href={`/admin?s=store&k=${tab.key}`}
                    aria-current={on ? "page" : undefined}
                    className="grow whitespace-nowrap rounded-xl py-2 text-center text-[12.5px] font-semibold"
                    style={{
                      background: on ? "var(--color-clay)" : "transparent",
                      color: on ? "var(--color-on-brand)" : "var(--color-ink-2)",
                    }}
                  >
                    {tab.label}
                    <span className="mr-1 text-[11px] opacity-70">{ar(kindCount(tab))}</span>
                  </Link>
                );
              })}
            </div>
            <details className="mb-5 rounded-2xl border border-line bg-card">
              <summary className="flex cursor-pointer list-none items-center gap-3 p-3">
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[20px] font-bold leading-none"
                  style={{ background: "var(--color-clay)", color: "var(--color-on-brand)" }}
                >
                  +
                </span>
                <span className="grow">
                  <span className="block text-[13.5px] font-bold">أضف صنفاً</span>
                  <span className="block text-[11px] text-muted">يظهر أوّلاً في المتجر — الأحدثُ قبل غيره</span>
                </span>
              </summary>

              {/*
                النوعُ نوعُ التبويب، وكلُّ حقلٍ لنوعه وحده — **بقرار المالك**: كان النموذجُ
                واحداً للأنواع كلّها، فيرى من يضيف تشارماً ألوانَ الثيم ومجموعاتِ الإطارات.
              */}
              <Saver action={createStoreItem} className="flex flex-col gap-3 border-t border-line p-3.5">
                <KindField kinds={kindTab.kinds} value={kindTab.key} />

                {kindTab.key === "CHARM" && tags.length > 0 ? (
                  <Field
                    label="حصري لوسم"
                    hint="يُختار هنا لا بعد الحفظ: الحصريُّ لا يدخل المتجر ولا يُعلَن عنه بتنبيه"
                  >
                    <select name="exclusiveTagId" defaultValue="" className={SELECT} style={{ height: 46 }}>
                      <option value="">لا — يُباع في المتجر</option>
                      {tags.map((tag) => (
                        <option key={tag.id} value={tag.id}>
                          {tag.name} ({ar(tag._count.users)})
                        </option>
                      ))}
                    </select>
                  </Field>
                ) : null}

                <Field label="الاسم">
                  <input
                    name="name"
                    required
                    maxLength={40}
                    placeholder="كهرمان"
                    className={FIELD}
                    style={{ height: 46 }}
                  />
                </Field>

                <div className="flex gap-2.5">
                  <Field label="السعر (نقاط)">
                    <input
                      name="priceCoins"
                      type="number"
                      min={0}
                      step="1"
                      defaultValue={15}
                      className={FIELD}
                      style={{ height: 46 }}
                    />
                  </Field>
                  {kindTab.key !== "BUNDLE" ? (
                    <Field label="يُكتسب بعد (يوم)" hint="اتركه فارغاً إن كان يُشترى">
                      <input
                        name="earnedAfterDays"
                        type="number"
                        min={0}
                        max={3650}
                        className={FIELD}
                        style={{ height: 46 }}
                      />
                    </Field>
                  ) : null}
                </div>


                {kindTab.key !== "BUNDLE" ? (
                  <Field label="المجموعة" hint={`مجموعات ${kindTab.label} والمختلطة وحدها`}>
                    <select name="collectionId" defaultValue="" className={SELECT} style={{ height: 46 }}>
                      <option value="">بلا مجموعة</option>
                      {ownCollections.map((one) => (
                        <option key={one.id} value={one.id}>
                          {one.name}
                          {one.kind ? "" : " (مختلطة)"}
                        </option>
                      ))}
                    </select>
                  </Field>
                ) : null}

                <SpecField kind={kindTab.key} value="linear-gradient(135deg,#f6b93b,#ff7a5a)" />

                <div className="flex flex-col gap-2">
                  <Check name="plusOnly" label="حصري لمشتركي آثار+" />
                  {kindTab.key === "BUNDLE" ? (
                    <Check name="limited" label="حزمة محدودة — تظهر في صفّ «حزم محدودة»" />
                  ) : null}
                  <Check name="hidden" label="مخفيّ عن المتجر — ومن اشتراه يبقى له" />
                  <Check name="promo" label="بطاقة إعلان — تظهر لكل مستخدم مرّةً عند فتح التطبيق" />
                </div>
                <Field label="سطر بطاقة الإعلان (اختياري)" className="promo-line">
                  <input name="promoText" maxLength={140} placeholder="مثال: إطار رمضان وصل — لفترة محدودة" className={FIELD} style={{ height: 46 }} />
                </Field>

                {kindTab.key === "THEME" ? <PaletteFields palette={null} /> : null}
                {kindTab.key === "GALLERY" ? <HallFields hall={null} /> : null}
                {kindTab.key === "BOOK" ? <BookFields skin={null} /> : null}

                <button
                  type="submit"
                  className="brand-gradient rounded-xl text-[14px] font-bold"
                  style={{ height: 48, color: "var(--color-on-brand)" }}
                >
                  أضف الصنف
                </button>
              </Saver>
            </details>

            {groups.map((group) => (
              /*
                كلُّ مجموعةٍ مطويّةٌ حتى تُفتح — **بقرار المالك**: الأصنافُ كلُّها مفتوحةً جدارٌ
                يُمرَّر طويلاً. وتُفتح وحدها حين يُطلب صنفٌ فيها (`?open=`).
              */
              <details
                key={group.id}
                className="admin-fold mb-3"
                open={group.items.some((item) => item.id === open) || undefined}
              >
                <summary className="mb-2 flex cursor-pointer list-none items-center justify-between gap-3 rounded-2xl border border-line bg-card px-3.5 py-3">
                  <h2 className="flex items-center gap-2 text-[14px] font-bold">
                    <span className="h-4 w-1 rounded-full" style={{ background: "var(--color-clay)" }} />
                    {group.name}
                  </h2>
                  <span className="flex items-center gap-2">
                    <span className="rounded-full bg-paper px-2.5 py-0.5 text-[11px] font-semibold text-muted">
                      {ar(group.items.length)} صنف
                    </span>
                    <FoldChevron />
                  </span>
                </summary>

                {group.items.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-line px-4 py-5 text-center text-[12px] text-muted">
                    لا أصناف في هذه المجموعة بعد — تُضمّ من صفحة الصنف.
                  </p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {group.items.map((item) => (
                      <details
                        key={item.id}
                        id={`item-${item.id}`}
                        open={item.id === open || undefined}
                        className="scroll-mt-20 rounded-2xl border border-line bg-card"
                      >
                        <summary className="flex cursor-pointer list-none items-center gap-3 p-3">
                          <span className="h-11 w-11 shrink-0 rounded-full" style={itemPaint(item)} />
                          <div className="min-w-0 grow">
                            <p className="flex items-center gap-1.5 truncate text-[13.5px] font-semibold">
                              {item.name}
                              {item.kind === "BACKGROUND" ? <Chip>{KIND_LABEL[item.kind]}</Chip> : null}
                              {item.plusOnly ? <Chip gold>آثار+</Chip> : null}
                              {item.limited ? <Chip live>محدودة</Chip> : null}
                              {item.hidden ? <Chip>مخفيّ</Chip> : null}
                              {item.promoAt ? <Chip live>إعلان</Chip> : null}
                              {item.exclusiveTagId ? (
                                <Chip gold>حصري لـ{tags.find((tag) => tag.id === item.exclusiveTagId)?.name ?? "وسم"}</Chip>
                              ) : null}
                            </p>
                            <p className="truncate text-[11.5px] text-muted">
                              {item.earnedAfterDays
                                ? `يُكتسب بعد ${ar(item.earnedAfterDays)} يوم`
                                : coinText(item.priceCoins)}
                              {item.mediaId ? " · بصورة" : ""}
                              {item._count.purchases > 0
                                ? ` · ${ar(item._count.purchases)} شراء`
                                : ""}
                              {item.categoryId
                                ? ` · ${categories.find((row) => row.id === item.categoryId)?.name ?? ""}`
                                : ""}
                            </p>
                          </div>
                          <span className="shrink-0 text-[12px] font-semibold text-clay-ink">تعديل</span>
                        </summary>

                        <div className="border-t border-line p-3.5">
                          {/* غلافُ الكتاب صورُه في «صور الكتاب» تحته: الغلافُ والورقُ والخاتمة (القاعدة ٤٠٦). */}
                          {item.kind === "BOOK" ? null : (
                          <>
                          <p className="mb-2 text-[12px] font-semibold text-muted">الصورة</p>
                          <ItemImage
                            itemId={item.id}
                            mediaId={item.mediaId}
                            kind={item.kind}
                            mime={item.media?.mime ?? null}
                            hole={item.frameHole}
                          />
                          {/* الإطارُ: الضبطُ والألوانُ في معاينةٍ واحدة (القاعدة ٤٧٦)، والتشارمُ ضبطُه وحده. */}
                          {item.kind === "FRAME" ? (
                            <FrameEditor
                              key={item.mediaId ?? "none"}
                              itemId={item.id}
                              item={{ spec: item.spec, mediaId: item.mediaId, frameHole: item.frameHole, fit: item.fit }}
                              me={{ name: user.name, avatarMediaId: user.avatarMediaId }}
                            />
                          ) : null}
                          {item.kind === "CHARM" && item.mediaId ? (
                            <FitEditor
                              itemId={item.id}
                              kind="CHARM"
                              item={{ spec: item.spec, mediaId: item.mediaId, frameHole: item.frameHole, fit: item.fit }}
                              me={{ name: user.name, avatarMediaId: user.avatarMediaId }}
                            />
                          ) : null}
                          </>
                          )}
                          {item.kind === "BOOK" ? (
                            <BookImages
                              itemId={item.id}
                              cover={item.mediaId}
                              paper={item.bookPaperMediaId}
                              end={item.bookEndMediaId}
                            />
                          ) : null}
                          {/* مُدَدُ الشراء — للإطار والتشارم والثيم. والمجموعةُ في النموذج تحت. */}
                          {item.kind !== "BUNDLE" ? <ItemPlans itemId={item.id} /> : null}
                          <ItemHideAt itemId={item.id} />
                          {/* تشارمٌ حصريٌّ لوسم (القاعدة ٤٧٩). */}
                          {item.kind === "CHARM" ? (
                            <Saver
                              action={setItemExclusiveTag.bind(null, item.id)}
                              className="mt-3 flex flex-col gap-2 rounded-2xl border border-line bg-card p-3"
                            >
                              <p className="text-[12px] font-bold">حصري لوسم</p>
                              <p className="text-[11px] leading-relaxed text-faint">
                                الحصريُّ لا يُباع ولا يُهدى ولا يُعرض في المتجر: يلبسه من يحمل الوسم من إكسسواراته،
                                ومن ضغط صورةَ لابسه رأى «هذا التشارم خاص لـ» واسمَ الوسم. ويُنزع ممّن نُزع منه الوسم.
                              </p>
                              <div className="flex flex-wrap items-center gap-2">
                                <select
                                  name="tagId"
                                  defaultValue={item.exclusiveTagId ?? ""}
                                  className="h-10 min-w-0 grow rounded-xl border border-line bg-card px-3 text-[13px]"
                                >
                                  <option value="">لا — يُباع في المتجر</option>
                                  {tags.map((tag) => (
                                    <option key={tag.id} value={tag.id}>
                                      {tag.name} ({ar(tag._count.users)})
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="submit"
                                  className="h-10 rounded-xl px-4 text-[12.5px] font-bold"
                                  style={{ background: "var(--color-clay)", color: "var(--color-on-brand)" }}
                                >
                                  احفظ
                                </button>
                              </div>
                            </Saver>
                          ) : null}
                          <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                            الثيم يُلبَس خلفيةً للتطبيق، والتشارم شعاراً تحت صورة العرض،
                            والإطار حلقةً حولها. التشارم والإطار يُحفظان PNG بشفافيتهما.
                            بلا صورة يُرسم التدرّج.
                          </p>

                          {/*
                            وللثيم غلافٌ ثانٍ — و«الخلفية» نوعُه القديم في
                            القاعدة، فالصنفان واحدٌ في المتجر.
                            والإطار والتشارم لا خلفية لهما تُلبَس.
                          */}
                          {item.kind === "THEME" || item.kind === "BACKGROUND" ? (
                            <>
                              <ItemCover itemId={item.id} mediaId={item.coverMediaId} />
                              <ItemPromo itemId={item.id} mediaId={item.promoMediaId} />
                            </>
                          ) : null}
                          {/* ولثوب المعرض صورُ قاعته: نقشُ الجدار والأرضيّة وإطارُ الصورة (القاعدة ٣٥٠). */}
                          {item.kind === "GALLERY" ? (
                            <HallImages
                              itemId={item.id}
                              wall={item.hallWallMediaId}
                              floor={item.hallFloorMediaId}
                              frame={item.hallFrameMediaId}
                            />
                          ) : null}
                          {/* وللحزمة صورةُ إعلان: بطاقتُها في المتجر وبطاقةُ الإعلان عند الفتح. */}
                          {item.kind === "BUNDLE" ? (
                            <ItemPromo itemId={item.id} mediaId={item.promoMediaId} bundle />
                          ) : null}

                          {/* والحزمة تُملأ من هنا: ما فيها يُرى قبل أن يُشترى. */}
                          {item.kind === "BUNDLE" ? (
                            <BundleItems
                              bundleId={item.id}
                              holds={item.holds.map((row) => row.item)}
                              all={items
                                .filter((one) => one.kind !== "BUNDLE")
                                .map((one) => ({
                                  id: one.id,
                                  name: one.name,
                                  kind: one.kind,
                                  spec: one.spec,
                                  mediaId: one.mediaId,
                                  priceCoins: one.priceCoins,
                                }))}
                            />
                          ) : null}
                        </div>

                        <Saver
                          action={updateStoreItem.bind(null, item.id)}
                          className="flex flex-col gap-3 border-t border-line p-3.5"
                        >
                          <div className="flex gap-2.5">
                            <KindField kinds={kindTab.kinds} value={item.kind} />
                            <Field label="الاسم">
                              <input
                                name="name"
                                required
                                maxLength={40}
                                defaultValue={item.name}
                                className={FIELD}
                                style={{ height: 46 }}
                              />
                            </Field>
                          </div>

                          <div className="flex gap-2.5">
                            <Field label="السعر (نقاط)">
                              <input
                                name="priceCoins"
                                type="number"
                                min={0}
                                step="1"
                                defaultValue={item.priceCoins}
                                className={FIELD}
                                style={{ height: 46 }}
                              />
                            </Field>
                            {item.kind !== "BUNDLE" ? (
                              <Field label="يُكتسب بعد (يوم)">
                                <input
                                  name="earnedAfterDays"
                                  type="number"
                                  min={0}
                                  max={3650}
                                  defaultValue={item.earnedAfterDays ?? undefined}
                                  className={FIELD}
                                  style={{ height: 46 }}
                                />
                              </Field>
                            ) : null}
                          </div>

                          <div className="flex gap-2.5">
                            <Field label="الترتيب">
                              <input
                                name="sortOrder"
                                type="number"
                                min={0}
                                max={9999}
                                defaultValue={item.sortOrder}
                                className={FIELD}
                                style={{ height: 46, width: 88 }}
                              />
                            </Field>
                          </div>

                          {item.kind !== "BUNDLE" ? (
                            <Field label="المجموعة" hint="تُعرض أصنافُ المجموعة معاً في المتجر">
                              <select
                                name="collectionId"
                                defaultValue={item.collectionId ?? ""}
                                className={SELECT}
                                style={{ height: 46 }}
                              >
                                <option value="">بلا مجموعة</option>
                                {collections
                                  .filter((one) => !one.kind || one.kind === (item.kind === "BACKGROUND" ? "THEME" : item.kind))
                                  .map((one) => (
                                    <option key={one.id} value={one.id}>
                                      {one.name}
                                      {one.kind ? "" : " (مختلطة)"}
                                    </option>
                                  ))}
                              </select>
                            </Field>
                          ) : null}

                          <SpecField kind={item.kind} value={item.spec} />

                          <div className="flex flex-col gap-2">
                            <Check name="plusOnly" label="حصري لمشتركي آثار+" on={item.plusOnly} />
                            {item.kind === "BUNDLE" ? (
                              <Check name="limited" label="حزمة محدودة" on={item.limited} />
                            ) : item.limited ? (
                              // علامةٌ قديمةٌ على غير حزمة تبقى كما هي: الحقلُ الغائب كان سيمسحها.
                              <input type="hidden" name="limited" value="on" />
                            ) : null}
                            <Check name="hidden" label="مخفيّ عن المتجر" on={item.hidden} />
                            <Check name="promo" label="بطاقة إعلان عند فتح التطبيق" on={item.promoAt !== null} />
                          </div>
                          <Field label="سطر بطاقة الإعلان (اختياري)" className="promo-line">
                            <input name="promoText" maxLength={140} defaultValue={item.promoText ?? ""} className={FIELD} style={{ height: 46 }} />
                          </Field>

                          {item.kind === "THEME" || item.kind === "BACKGROUND" ? (
                            <PaletteFields palette={parsePalette(item.palette)} />
                          ) : null}
                          {item.kind === "GALLERY" ? <HallFields hall={item.hallSkin} /> : null}
                          {item.kind === "BOOK" ? <BookFields skin={item.bookSkin} /> : null}

                          <button
                            type="submit"
                            className="rounded-xl text-[13.5px] font-bold"
                            style={{
                              height: 46,
                              background: "var(--color-clay)",
                              color: "var(--color-on-brand)",
                            }}
                          >
                            احفظ
                          </button>
                        </Saver>

                        <form action={deleteStoreItem.bind(null, item.id)} className="px-3.5 pb-3.5">
                          <button
                            type="submit"
                            className="w-full rounded-xl border border-line text-[12.5px] font-semibold"
                            style={{ height: 42, color: "var(--color-live)" }}
                          >
                            احذف الصنف
                          </button>
                        </form>
                      </details>
                    ))}
                  </div>
                )}
              </details>
            ))}
          </>
        ) : (
          <>
            <p className="mb-3 px-1 text-[11.5px] leading-relaxed text-muted">
              التصنيف شريحةٌ في أعلى المتجر. «المميز» واجهةٌ ثابتة تُبنى من الأصناف
              نفسها، وما تضيفه هنا يجلس بعدها بالترتيب.
            </p>

            <details className="mb-4 rounded-2xl border border-line bg-card">
              <summary className="flex cursor-pointer list-none items-center justify-between p-3.5">
                <span className="text-[13.5px] font-bold">أضف تصنيفاً</span>
                <span className="text-[12px] font-semibold text-clay-ink">افتح</span>
              </summary>

              <Saver action={createCategory} className="flex flex-col gap-3 border-t border-line p-3.5">
                <Field label="الاسم">
                  <input
                    name="name"
                    required
                    maxLength={30}
                    placeholder="الإطارات"
                    className={FIELD}
                    style={{ height: 46 }}
                  />
                </Field>
                <Field label="المعرّف" hint="إنجليزي صغير — يظهر في رابط المتجر">
                  <input
                    name="slug"
                    required
                    dir="ltr"
                    maxLength={24}
                    placeholder="frames"
                    className={FIELD}
                    style={{ height: 46 }}
                  />
                </Field>
                <button
                  type="submit"
                  className="brand-gradient rounded-xl text-[14px] font-bold"
                  style={{ height: 48, color: "var(--color-on-brand)" }}
                >
                  أضف التصنيف
                </button>
              </Saver>
            </details>

            <div className="flex flex-col gap-2 pb-4">
              {categories.map((row) => (
                <details key={row.id} className="rounded-2xl border border-line bg-card">
                  <summary className="flex cursor-pointer list-none items-center gap-3 p-3">
                    <div className="min-w-0 grow">
                      <p className="flex items-center gap-1.5 truncate text-[13.5px] font-semibold">
                        {row.name}
                        <span dir="ltr" className="text-[11px] font-normal text-faint">
                          {row.slug}
                        </span>
                        {row.active ? null : <Chip>مخفي</Chip>}
                      </p>
                      <p className="text-[11.5px] text-muted">
                        {ar(row._count.items)} صنف · ترتيب {ar(row.sortOrder)}
                      </p>
                    </div>
                    <span className="shrink-0 text-[12px] font-semibold text-clay-ink">تعديل</span>
                  </summary>

                  <Saver
                    action={updateCategory.bind(null, row.id)}
                    className="flex flex-col gap-3 border-t border-line p-3.5"
                  >
                    <div className="flex gap-2.5">
                      <Field label="الاسم">
                        <input
                          name="name"
                          required
                          maxLength={30}
                          defaultValue={row.name}
                          className={FIELD}
                          style={{ height: 46 }}
                        />
                      </Field>
                      <Field label="المعرّف">
                        <input
                          name="slug"
                          required
                          dir="ltr"
                          maxLength={24}
                          defaultValue={row.slug}
                          className={FIELD}
                          style={{ height: 46 }}
                        />
                      </Field>
                      <Field label="الترتيب">
                        <input
                          name="sortOrder"
                          type="number"
                          min={0}
                          max={999}
                          defaultValue={row.sortOrder}
                          className={FIELD}
                          style={{ height: 46, width: 82 }}
                        />
                      </Field>
                    </div>

                    <Check name="active" label="ظاهر في المتجر" on={row.active} />

                    <button
                      type="submit"
                      className="rounded-xl text-[13.5px] font-bold"
                      style={{
                        height: 46,
                        background: "var(--color-clay)",
                        color: "var(--color-on-brand)",
                      }}
                    >
                      احفظ
                    </button>
                  </Saver>

                  <form action={deleteCategory.bind(null, row.id)} className="px-3.5 pb-3.5">
                    <button
                      type="submit"
                      className="w-full rounded-xl border border-line text-[12.5px] font-semibold"
                      style={{ height: 42, color: "var(--color-live)" }}
                    >
                      احذف التصنيف — تبقى أصنافه بلا تصنيف
                    </button>
                  </form>
                </details>
              ))}
            </div>
          </>
        )}
        </>
        ) : null}

        {section === "site" ? (
          <SitePanel
            text={site}
            defaults={SITE_TEXT as unknown as Record<string, string>}
            heroMediaId={heroMediaId}
            devices={section === "site" ? await siteImages(DEVICE_SLOTS.map((slot) => slot.key)) : {}}
            links={socials}
            shots={shots}
          />
        ) : null}

        {section === "team" ? (
          <>
            <h2 className="mb-1 text-[15px] font-bold">الصلاحيات</h2>
            <p className="mb-3 text-[11.5px] leading-relaxed text-muted">
              امنح حساباً صلاحية اللوحة: «المتجر» يفتح الأصناف والتصنيفات وحدها،
              و«اللوحة كاملة» يفتح كل شيء عدا هذه الصفحة — منحُ الصلاحيات لك وحدك.
              وما يُمنح يُسحب بضغطة.
              <br />
              و«إشراف» صلاحيةٌ مستقلّة: من يملكها يقرأ لحظات أيّ حساب بلا صداقة
              ويحذف ما يخالف منها — للتصرّف في البلاغات. تُمنح لمشرفٍ وتُمنع عن
              آخر، وكلُّ حذفٍ يُسجَّل باسم من حذفه.
            </p>

            {/*
              البحث أوّلاً: القسم كان يعرض من مُنح وحده، فلا بابَ فيه
              لمنح غيره. والبحث نموذجُ `GET` كبحث الحسابات — نتيجتُه في
              العنوان فتُحفظ وتُشارَك (القاعدة ١١٥).
            */}
            <form method="get" className="mb-3 flex gap-2">
              <input type="hidden" name="s" value="team" />
              <input
                name="q"
                defaultValue={q ?? ""}
                placeholder="ابحث لتمنح: رقم العضوية، أو المعرّف، أو اسم، أو بريد"
                className="h-11 grow rounded-xl border border-line bg-paper px-3 text-[13px] text-ink outline-none placeholder:text-faint"
              />
              <button
                type="submit"
                className="h-11 shrink-0 rounded-xl px-4 text-[12.5px] font-bold"
                style={{ background: "var(--color-clay)", color: "var(--color-on-brand)" }}
              >
                ابحث
              </button>
              {q ? (
                <Link
                  href="/admin?s=team"
                  className="flex h-11 shrink-0 items-center px-2 text-[12.5px] font-semibold text-muted"
                >
                  امسح
                </Link>
              ) : null}
            </form>

            {q ? (
              <div className="mb-6">
                <p className="mb-2 text-[11.5px] font-semibold text-muted">
                  نتائج البحث عن «{q}» — {ar(found.length)} حساب
                </p>
                {found.length === 0 ? (
                  <p className="rounded-2xl border border-line bg-card p-4 text-center text-[12.5px] text-muted">
                    لا حساب بهذا البحث.
                  </p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {found
                      .filter((person) => person.id !== user.id)
                      .map((person) => (
                        <StaffRow key={person.id} person={person} />
                      ))}
                  </div>
                )}
              </div>
            ) : null}

            <p className="mb-2 text-[11.5px] font-semibold text-muted">
              من يملك صلاحيةً الآن — {ar(staff.filter((person) => person.id !== user.id).length)}
            </p>

            <div className="mb-7 flex flex-col gap-2">
              {staff.filter((person) => person.id !== user.id).length === 0 ? (
                <p className="rounded-2xl border border-line bg-card p-4 text-center text-[12.5px] text-muted">
                  لا أحد بعد. ابحث عن حسابٍ في الأعلى لتمنحه.
                </p>
              ) : null}
              {staff
                .filter((person) => person.id !== user.id)
                .map((person) => (
                  <StaffRow key={person.id} person={person} />
                ))}
            </div>
          </>
        ) : null}

        {section === "files" ? <Files /> : null}
        {section === "vacant" ? <Vacant /> : null}

        {section === "inbox" ? (
          <InboxTabs
            v={v}
            f={f}
            open={open}
            topic={ticketTopic}
            count={ticketCount}
            reportsOpen={reports.filter((one) => one.state === "OPEN").length}
            reportsClosed={reports.filter((one) => one.state !== "OPEN").length}
          />
        ) : null}
        {section === "inbox" && v !== "reports" ? (
          <>
            {open ? (
              <Link href="/admin?s=inbox" className="mb-3 inline-block text-[12px] font-semibold text-clay-ink">
                ← كلّ التذاكر
              </Link>
            ) : null}

            {tickets.length === 0 ? (
              <p className="rounded-2xl border border-line bg-card px-4 py-6 text-center text-[12.5px] text-muted">
                لا تذاكر هنا.
              </p>
            ) : (
              <div className="mb-7 flex flex-col gap-2.5">
                {tickets.map((ticket) => (
                  <details
                    key={ticket.id}
                    id={`ticket-${ticket.id}`}
                    className="rounded-2xl border border-line bg-card"
                    open={open === ticket.id}
                  >
                    <summary className="flex cursor-pointer list-none items-center gap-2 p-3.5">
                      <span className="min-w-0 grow">
                        <span dir="auto" className="flex items-center gap-1.5 truncate text-[13px] font-semibold">
                          <span className="text-faint">#{ar(ticket.number)}</span>
                          {ticket.user?.name ?? ticket.name ?? "زائر"}
                          {ticket.user ? null : <Chip gold>من الموقع</Chip>}
                          {ticket.topic && TOPIC_LABEL[ticket.topic] ? (
                            <Chip gold={ticket.topic !== "complaint" && ticket.topic !== "report"} live={ticket.topic === "report"}>
                              {TOPIC_LABEL[ticket.topic]}
                            </Chip>
                          ) : null}
                          {ticket.files.length ? <Chip>{ar(ticket.files.length)} مرفق</Chip> : null}
                          {ticket.lockedAt ? (
                            <Chip>مغلقة نهائياً</Chip>
                          ) : ticket.closed ? (
                            <Chip>مغلقة</Chip>
                          ) : ticket.messages.at(-1)?.fromStaff ? (
                            <Chip>رُدّ</Chip>
                          ) : ticket.messages.length ? (
                            <Chip live>تعليق جديد</Chip>
                          ) : (
                            <Chip live>جديدة</Chip>
                          )}
                        </span>
                        <span className="mt-0.5 block truncate text-[11.5px] text-muted">
                          {ticket.body}
                        </span>
                      </span>
                      <span className="shrink-0 text-[10.5px] text-faint">
                        {relative(ticket.createdAt)}
                      </span>
                    </summary>

                    <div className="border-t border-line p-3.5">
                      {/*
                        رسالةُ الموقع بلا حساب، فلا مكان يقرأ فيه صاحبها
                        الردّ — بريده هو الطريق الوحيد إليه، فيُعرض هنا.
                      */}
                      {ticket.email ?? ticket.user?.email ? (
                        <p dir="ltr" className="mb-2 text-[11.5px] font-semibold text-clay-ink">
                          {ticket.email ?? ticket.user?.email}
                        </p>
                      ) : (
                        <p className="mb-2 text-[11px] text-faint">بلا بريد — يصله الردُّ تنبيهاً في التطبيق وحده.</p>
                      )}

                      <p dir="auto" className="mb-3 whitespace-pre-wrap text-[12.5px] leading-relaxed text-ink">
                        {ticket.body}
                      </p>

                      {/*
                        المرفقات: الصورُ مصغّرةً تُفتح كاملةً بالضغط، والـPDF
                        سطرٌ باسمه. وكلُّها من بابٍ لا يفتحه إلا المشرف.
                      */}
                      {ticket.files.length ? (
                        <div className="mb-3 flex flex-wrap gap-2">
                          {ticket.files.map((file) => (
                            <a
                              key={file.id}
                              href={`/api/ticket-file/${file.id}`}
                              target="_blank"
                              rel="noreferrer"
                              className="flex items-center gap-2 rounded-xl border border-line bg-paper p-1.5 pe-3 text-[11.5px] font-semibold text-ink"
                            >
                              {file.mime.startsWith("image/") ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={`/api/ticket-file/${file.id}`}
                                  alt=""
                                  className="h-12 w-12 rounded-lg object-cover"
                                />
                              ) : (
                                <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-card text-[10px] font-bold text-clay-ink">
                                  PDF
                                </span>
                              )}
                              <span dir="auto" className="max-w-[160px] truncate">
                                {file.name}
                              </span>
                              <span className="text-[10px] font-normal text-faint">
                                {ar(Math.max(1, Math.round(file.size / 1024)))} ك.ب
                              </span>
                            </a>
                          ))}
                        </div>
                      ) : null}

                      {/* المحادثة بعد الرسالة الأولى (القاعدة ٤٨٠): ردودُ الفريق وتعليقاتُ صاحبها بترتيبها. */}
                      {ticket.messages.length ? (
                        <div className="mb-3 flex flex-col gap-2">
                          {ticket.messages.map((message) => (
                            <div
                              key={message.id}
                              className="rounded-xl border p-3"
                              style={
                                message.fromStaff
                                  ? { background: "var(--color-clay-soft)", borderColor: "var(--color-clay)" }
                                  : { background: "var(--color-paper)", borderColor: "var(--color-line)" }
                              }
                            >
                              <div className="mb-1 flex items-center gap-2">
                                <p className="grow text-[10.5px] font-bold text-muted">
                                  {message.fromStaff ? "ردّ الفريق" : "تعليق صاحبها"} · {relative(message.createdAt)}
                                </p>
                                {message.fromStaff ? (
                                  <ConfirmDelete run={deleteTicketReply.bind(null, message.id)} label="حذف الردّ" />
                                ) : null}
                              </div>
                              <p dir="auto" className="whitespace-pre-wrap text-[12.5px] leading-relaxed text-ink">
                                {message.body}
                              </p>
                              {/* تعديلُ ردّ الفريق: النصُّ يتغيّر في التذكرة، وما خرج بريداً لا يُسحب. */}
                              {message.fromStaff ? (
                                <details className="mt-2">
                                  <summary className="cursor-pointer list-none text-[11.5px] font-semibold text-clay-ink">تعديل</summary>
                                  <Saver action={editTicketReply.bind(null, message.id)} className="mt-2 flex flex-col gap-2">
                                    <textarea
                                      name="body"
                                      rows={3}
                                      maxLength={1200}
                                      defaultValue={message.body}
                                      className={`resize-none py-2.5 ${FIELD}`}
                                    />
                                    <button
                                      type="submit"
                                      className="rounded-xl text-[12.5px] font-bold"
                                      style={{ height: 40, background: "var(--color-ink)", color: "var(--color-card)" }}
                                    >
                                      احفظ التعديل
                                    </button>
                                  </Saver>
                                </details>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      ) : null}

                      {ticket.lockedAt ? null : (
                        <Saver action={replyTicket.bind(null, ticket.id)} className="flex flex-col gap-2">
                          <textarea
                            name="reply"
                            rows={3}
                            maxLength={1200}
                            placeholder="اكتب الردّ… يصل بريدَه وتنبيهاً في التطبيق"
                            className={`resize-none py-2.5 ${FIELD}`}
                          />
                          <button
                            type="submit"
                            className="rounded-xl text-[13px] font-bold"
                            style={{
                              height: 44,
                              background: "var(--color-clay)",
                              color: "var(--color-on-brand)",
                            }}
                          >
                            أرسل الردّ
                          </button>
                        </Saver>
                      )}

                      <div className="flex gap-2 pt-2.5">
                        {ticket.closed ? null : (
                          <form action={setTicketState.bind(null, ticket.id, "close")} className="grow">
                            <button type="submit" className="w-full rounded-xl border border-line text-[12.5px] font-semibold text-muted" style={{ height: 42 }}>
                              أغلق
                            </button>
                          </form>
                        )}
                        {ticket.lockedAt ? null : (
                          <form action={setTicketState.bind(null, ticket.id, "lock")} className="grow">
                            <button type="submit" className="w-full rounded-xl border border-line text-[12.5px] font-semibold" style={{ height: 42, color: "var(--color-live)" }}>
                              أغلق نهائياً
                            </button>
                          </form>
                        )}
                        {ticket.closed || ticket.lockedAt ? (
                          <form action={setTicketState.bind(null, ticket.id, "reopen")} className="grow">
                            <button type="submit" className="w-full rounded-xl border border-line text-[12.5px] font-semibold text-clay-ink" style={{ height: 42 }}>
                              أعد فتحها
                            </button>
                          </form>
                        ) : null}
                      </div>
                      <div className="pt-2">
                        <ConfirmDelete run={deleteTicket.bind(null, ticket.id)} label="حذف التذكرة" wide />
                      </div>
                    </div>
                  </details>
                ))}
              </div>
            )}
          </>
        ) : null}
        {section === "inbox" && v === "reports" ? (
          <>

            {shownReports.length === 0 ? (
              <p className="rounded-2xl border border-line bg-card p-5 text-center text-[12.5px] text-muted">
                لا بلاغات.
              </p>
            ) : (
              <div className="mb-7 flex flex-col gap-2.5">
                {shownReports.map((report) => (
                  <details key={report.id} className="rounded-2xl border border-line bg-card">
                    {/* مطويّةٌ حتى تُفتح — **بقرار المالك**: السطرُ يقول ما هي، والضغطةُ تُري التفاصيلَ والحكم. */}
                    <summary className="cursor-pointer list-none p-3.5">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <Chip live={report.state === "OPEN"} gold={report.state === "REMOVED"}>
                        {REPORT_STATE[report.state] ?? report.state}
                      </Chip>
                      <Chip>{REPORT_TARGET[report.target] ?? report.target}</Chip>
                      <Chip>{REPORT_REASON[report.reason] ?? report.reason}</Chip>
                      <span className="text-[10.5px] text-faint">{relative(report.createdAt)}</span>
                    </div>

                    <p className="text-[11.5px] text-muted">
                      بلّغ {report.reporter.name} ({ar(report.reporter.memberNo)})
                      {report.reported
                        ? ` · على ${report.reported.name} (${ar(report.reported.memberNo)})`
                        : ""}
                    </p>
                    </summary>
                    <div className="border-t border-line px-3.5 pb-3.5">

                    {report.snippet ? (
                      <p className="mt-2 rounded-xl px-3 py-2 text-[12.5px] leading-relaxed" style={{ background: "var(--color-chip)" }}>
                        {report.snippet}
                      </p>
                    ) : null}
                    {report.note ? (
                      <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-2">«{report.note}»</p>
                    ) : null}
                    <ReportContext context={report.context} />
                    {user.canModerate && report.reportedId ? (
                      <Link
                        href={`/admin/u/${report.reportedId}`}
                        className="mt-2 inline-block text-[11.5px] font-semibold text-clay-ink"
                      >
                        افتح حسابه والحسابات المرتبطة به
                      </Link>
                    ) : null}

                    {report.state === "OPEN" ? (
                      <div className="mt-3 flex gap-2">
                        <form action={decideReport.bind(null, report.id)} className="grow">
                          <input type="hidden" name="state" value="REMOVED" />
                          <button
                            type="submit"
                            className="h-10 w-full rounded-xl text-[12.5px] font-bold"
                            style={{ background: "var(--color-live)", color: "#fff" }}
                          >
                            احذف المحتوى
                          </button>
                        </form>
                        <form action={decideReport.bind(null, report.id)} className="grow">
                          <input type="hidden" name="state" value="KEPT" />
                          <button
                            type="submit"
                            className="h-10 w-full rounded-xl border border-line text-[12.5px] font-semibold text-muted"
                          >
                            لا مخالفة
                          </button>
                        </form>
                      </div>
                    ) : (
                      <p className="mt-2 text-[11px] text-faint">
                        حُسم {report.handledAt ? relative(report.handledAt) : ""}
                      </p>
                    )}
                    </div>
                  </details>
                ))}
              </div>
            )}

            {/*
              وسجلّ الإشراف تحتها: البلاغ يُحسم هنا، والحذفُ المباشر يجري
              من صفحة الحساب — ومن مُنح تلك الصلاحية يُعرف ما فعل بها.
              سلطةٌ بلا أثرٍ مكتوب لا يُسأل عنها أحد.
            */}
            <h2 className="mb-1 text-[15px] font-bold">سجلّ الإشراف</h2>
            <p className="mb-3 text-[11.5px] leading-relaxed text-muted">
              كلّ حذفٍ جرى من صفحة حساب: من حذف، ومِن حساب مَن، ومتى، وما كان
              المتن. والصفّ يبقى وإن ذهب المحتوى — ستّين يوماً ثمّ يُحذف.
            </p>
            {logs.length === 0 ? (
              <p className="mb-7 rounded-2xl border border-line bg-card p-5 text-center text-[12.5px] text-muted">
                لا شيء في السجلّ.
              </p>
            ) : (
              <div className="mb-7 flex flex-col gap-2">
                {logs.map((row) => (
                  <div key={row.id} className="rounded-2xl border border-line bg-card p-3">
                    <p className="text-[12px]">
                      <span className="font-semibold">{row.admin.name}</span>{" "}
                      {LOG_ACTION[row.action] ?? row.action}
                      {row.owner ? ` — ${row.owner.name} (${ar(row.owner.memberNo)})` : ""}
                    </p>
                    <p className="text-[10.5px] text-faint">{relative(row.createdAt)}</p>
                    {row.snippet ? (
                      <p
                        dir="auto"
                        className="mt-1.5 rounded-xl px-3 py-2 text-[12px] leading-relaxed"
                        style={{ background: "var(--color-chip)" }}
                      >
                        {row.snippet}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </>
        ) : null}

        {section === "analytics" ? <AnalyticsSection month={m} test={t === "all"} /> : null}
        {section === "stickers" ? <StickersSection /> : null}
        {section === "broadcasts" ? <BroadcastsSection /> : null}
        {section === "occasions" ? <OccasionsSection /> : null}
        {section === "moods" ? <MoodsSection /> : null}
        {section === "games" ? <GamesSection /> : null}
        {section === "world" ? <WorldSection /> : null}
        {section === "blog" ? (
          <BlogSection open={open} />
        ) : null}
        {section === "interests" ? <InterestsSection /> : null}

        {section === "words" ? (
          <>
            <h2 className="mb-1 text-[15px] font-bold">الكلمات الممنوعة</h2>
            <p className="mb-3 text-[11.5px] leading-relaxed text-muted">
              تُفحص اللحظات والتعليقات والرسائل بهذه القائمة. والمطابقة على
              الكلمة كاملةً بعد تسوية الهمزات والتشكيل، فلا تُمنع كلمةٌ بريئة
              تحمل حروفها. «يمنع» يردّ الكتابة في وجه صاحبها، وما دونه يُعلَّم
              للمراجعة وحدها.
            </p>

            <Saver action={addBannedWord} className="mb-4 flex flex-col gap-2.5">
              <div className="flex gap-2.5">
                <input
                  name="word"
                  required
                  maxLength={40}
                  placeholder="الكلمة"
                  className={`grow ${FIELD}`}
                  style={{ height: 48 }}
                />
                <input
                  name="note"
                  maxLength={120}
                  placeholder="ملاحظة (اختيارية)"
                  className={`grow ${FIELD}`}
                  style={{ height: 48 }}
                />
              </div>
              <Check name="hard" label="يمنع النشر (لا يُعلَّم للمراجعة فقط)" on />
              <button
                type="submit"
                className="h-11 rounded-xl px-4 text-[13px] font-bold"
                style={{ background: "var(--color-clay)", color: "var(--color-on-brand)" }}
              >
                أضف الكلمة
              </button>
            </Saver>

            <div className="mb-7 flex flex-col gap-2">
              {bannedWords.length === 0 ? (
                <p className="rounded-2xl border border-line bg-card p-5 text-center text-[12.5px] text-muted">
                  القائمة فارغة.
                </p>
              ) : (
                bannedWords.map((row) => (
                  <div
                    key={row.id}
                    className="flex items-center gap-2.5 rounded-2xl border border-line bg-card px-3.5 py-3"
                  >
                    <span className="min-w-0 grow truncate text-[13px] font-semibold">{row.word}</span>
                    {row.note ? (
                      <span className="shrink-0 text-[11px] text-faint">{row.note}</span>
                    ) : null}
                    <Chip live={row.hard}>{row.hard ? "يمنع" : "يُعلَّم"}</Chip>
                    <form action={dropBannedWord.bind(null, row.id)} className="shrink-0">
                      <button
                        type="submit"
                        aria-label={`احذف ${row.word}`}
                        className="text-[11.5px] font-semibold"
                        style={{ color: "var(--color-live)" }}
                      >
                        احذف
                      </button>
                    </form>
                  </div>
                ))
              )}
            </div>
          </>
        ) : null}
        </div>
      </main>
    </div>
  );
}

/** حجمٌ بالميغابايت بالأرقام العربية — الرقم وحده لا يقول شيئاً. */
function megabytes(bytes: number): string {
  if (bytes <= 0) return "٠";
  return ar((bytes / 1_048_576).toFixed(bytes < 1_048_576 ? 2 : 1));
}

/**
 * الملفات: أين تُخزَّن، وكم بقي منها في القاعدة.
 *
 * الرقمان يقولان حالَ النقل بلا تخمين، والزرّ لمن لا يريد انتظار
 * الكنسة — والنقل يجري وحده معها على كل حال.
 */
/**
 * العضويّات المحذوفة (القاعدة ٢٥٢) — للمالك: رقمٌ ذهب صاحبُه يبقى بلا أحد، ومنها
 * يُنشأ حسابٌ ببريدٍ وكلمة مرور على الرقم نفسه.
 */
async function Vacant() {
  const numbers = await vacantMembers();
  return (
    <>
      <h2 className="mb-1 text-[15px] font-bold">العضويات المحذوفة</h2>
      <p className="mb-3 text-[11.5px] leading-relaxed text-muted">
        أرقامٌ حُذفت حساباتُها فبقيت بلا صاحب — لا تُعطى تلقائياً لمن يسجّل بعدها. افتح رقماً
        واكتب اسماً وبريداً وكلمة مرور فيُنشأ عليه حسابٌ مؤكَّد البريد، يدخل به صاحبُه من
        التطبيق أو الموقع.
      </p>
      {numbers.length === 0 ? (
        <p className="rounded-2xl border border-line bg-card p-4 text-[13px] text-muted">لا عضويات محذوفة.</p>
      ) : (
        <div className="flex flex-col gap-2">
          {numbers.map((no) => (
            <details key={no} className="rounded-2xl border border-line bg-card">
              <summary className="flex cursor-pointer list-none items-center gap-2 p-3.5 text-[13.5px] font-bold">
                <span>عضوية رقم {no}</span>
                <span className="mr-auto text-[11.5px] font-semibold text-muted">أنشئ عليها حساباً</span>
              </summary>
              <Saver action={restoreMember.bind(null, no)} className="flex flex-col gap-2.5 border-t border-line p-3.5">
                <input
                  name="name"
                  required
                  maxLength={40}
                  placeholder="الاسم"
                  className="h-11 rounded-xl border border-line bg-paper px-3 text-[13px] text-ink outline-none placeholder:text-faint"
                />
                <input
                  name="email"
                  type="email"
                  required
                  dir="ltr"
                  placeholder="البريد"
                  className="h-11 rounded-xl border border-line bg-paper px-3 text-[13px] text-ink outline-none placeholder:text-faint"
                />
                <input
                  name="password"
                  type="password"
                  required
                  minLength={8}
                  dir="ltr"
                  autoComplete="new-password"
                  placeholder="كلمة المرور (٨ أحرف على الأقل)"
                  className="h-11 rounded-xl border border-line bg-paper px-3 text-[13px] text-ink outline-none placeholder:text-faint"
                />
                <button
                  type="submit"
                  className="h-11 rounded-xl text-[13px] font-bold"
                  style={{ background: "var(--color-clay)", color: "var(--color-on-brand)" }}
                >
                  أنشئ الحساب على العضوية {no}
                </button>
              </Saver>
            </details>
          ))}
        </div>
      )}
    </>
  );
}

async function Files() {
  const state = await storageState();

  return (
    <>
      <h2 className="mb-1 text-[15px] font-bold">الملفات</h2>
      <p className="mb-3 text-[11.5px] leading-relaxed text-muted">
        الصور والأصوات ومقاطع الفيديو تُخزَّن في Cloudflare R2. وما رُفع قبل
        الربط بقي في القاعدة، ويُنقل دفعةً دفعة — والقاعدة تخفّ من نفسها.
      </p>

      <div className="mb-4 rounded-2xl border border-line bg-card p-4">
        <p className="mb-3 flex items-center gap-2 text-[13.5px] font-semibold">
          {state.cloud ? (
            <>
              <Chip gold>مربوطة</Chip>
              <span dir="ltr" className="text-[12px] text-faint">
                {state.bucket}
              </span>
            </>
          ) : (
            <Chip>غير مربوطة — المفاتيح ناقصة</Chip>
          )}
        </p>

        <dl className="flex flex-wrap gap-x-6 gap-y-2 text-[12.5px]">
          <div>
            <dt className="text-[11px] text-faint">في السحابة</dt>
            <dd className="font-bold">{ar(state.inCloud)}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-faint">باقٍ في القاعدة</dt>
            <dd className="font-bold">{ar(state.inDb)}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-faint">حجمها</dt>
            <dd className="font-bold">{megabytes(state.dbBytes)} م.ب</dd>
          </div>
        </dl>
      </div>

      <Saver action={testStorage} className="mb-3 flex flex-col gap-2">
        <button
          type="submit"
          className="h-11 rounded-xl border border-line text-[13px] font-semibold"
        >
          افحص الاتصال بالدلو
        </button>
      </Saver>

      {state.cloud && state.inDb > 0 ? (
        <Saver action={moveMediaToCloud} className="mb-7 flex flex-col gap-2">
          <button
            type="submit"
            className="h-11 rounded-xl px-4 text-[13px] font-bold"
            style={{ background: "var(--color-clay)", color: "var(--color-on-brand)" }}
          >
            انقل دفعةً الآن
          </button>
        </Saver>
      ) : null}
    </>
  );
}
