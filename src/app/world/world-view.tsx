"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Portal } from "@/components/sheet";
import { Avatar, NameTag } from "@/components/ui";
import { ReportSheet } from "@/components/comment-swipe";
import { useGoBack } from "@/components/nav";
import {
  BackIcon,
  BookmarkIcon,
  CheckIcon,
  FlagIcon,
  LockIcon,
  RefreshIcon,
  SparkIcon,
  UserIcon,
  UserPlusIcon,
} from "@/components/icons";
import { BASE } from "@/lib/base";
import {
  interestGroups,
  worldAdd,
  worldBirth,
  worldConsent,
  worldCorrection,
  worldPage,
  worldReport,
  worldSave,
  worldSaved,
  worldState,
  type InterestGroup,
  type WorldCorrection,
  type WorldPerson,
  type WorldState,
} from "@/app/world-actions";

/**
 * «اكتشف العالم» في الويب — نسخةُ `apps/mobile/app/world.tsx` (القواعد ٥٠١–٥٠٧ و٥١٣ و٥١٦ و٥٢٢):
 * بطاقاتُ البالغين الذين وافقوا بعمودين فأكثر، و«إضافة» و«المزيد» تحت النبذة، والمزيدُ يقلبها إلى
 * عرض الملف والحفظ والبلاغ والرجوع. والرأسُ ثابت والبطاقاتُ تمرّ تحت «أظهرني». وألوانُها ثابتةٌ
 * لا تتبع الثيم: مشهدٌ له سماؤه كشاشة الدخول. والأهليّةُ يحكم بها الخادم في كلّ باب.
 */

const AMBER = "#F6B93B";
const CREAM = "#FBF1DC";
const CARD = "#F7F4EE";
const INK = "#16212B";
const MUTED = "#5E6670";
const GLASS = "rgba(255,255,255,.08)";
const GLASS_LINE = "rgba(255,255,255,.14)";
const GOLD = "#E0B04A";
const LIVE = "#FF7A5A";
const NOTE_MAX = 120;
const RANK_METAL: Record<number, string> = { 1: "#EAB12E", 2: "#AEB4BB", 3: "#C8824E" };

const BLOCKED: Record<string, { title: string; body: string }> = {
  minor: { title: "«اكتشف العالم» للبالغين", body: "هذه الميزة متاحة لمن بلغ ١٨ سنة فأكثر. وبقية آثار مفتوحة لك كما هي." },
  review: { title: "عمر حسابك قيد المراجعة", body: "لا يمكن استخدام «اكتشف العالم» حتى تنتهي المراجعة. للاستفسار تواصل مع الدعم من الإعدادات." },
  suspended: { title: "حسابك موقوف", body: "لا يمكن استخدام «اكتشف العالم» ما دام حسابك موقوفاً." },
  banned: { title: "غير متاح لحسابك", body: "أوقفت الإدارة استخدام «اكتشف العالم» لحسابك. للاستفسار تواصل مع الدعم." },
};

const USER_REASONS = [
  { key: "IMPERSONATION", label: "ينتحل شخصية شخص آخر" },
  { key: "UNDERAGE", label: "مشتبه بأنه دون السن المسموح" },
  { key: "HARASSMENT", label: "مضايقة أو تحرش" },
  { key: "BAD_PHOTO", label: "صورة شخصية مخالفة" },
  { key: "BAD_BIO", label: "نبذة تعريفية مخالفة" },
  { key: "SUSPICIOUS", label: "نشاط مشبوه" },
  { key: "OTHER", label: "سبب آخر" },
];

const newSeed = () => String(Math.floor(Math.random() * 1e6));

export function WorldView({ initial, mine }: { initial: WorldState | null; mine: string[] }) {
  const router = useRouter();
  const goBack = useGoBack("/");
  const [state, setState] = useState<WorldState | null>(initial);
  const [seed, setSeed] = useState(newSeed);
  const [people, setPeople] = useState<WorldPerson[]>([]);
  const [next, setNext] = useState<number | null>(0);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [savedView, setSavedView] = useState(false);
  const [filter, setFilter] = useState<string[]>([]);
  const [flipped, setFlipped] = useState<string | null>(null);
  const [consenting, setConsenting] = useState(false);
  const [managing, setManaging] = useState(false);
  const [filtering, setFiltering] = useState(false);
  const [plusAsk, setPlusAsk] = useState<string | null>(null);
  const [reporting, setReporting] = useState<WorldPerson | null>(null);
  const [busy, start] = useTransition();
  const ok = state?.access === "ok";
  const plus = Boolean(state?.plus);
  const shown = Boolean(state?.on);
  const run = useRef(0);

  // كلُّ تبديلٍ (بذرة، تصفية، محفوظون) يبدأ القائمةَ من أوّلها، وما يصل متأخّراً عن أحدث منه يُرمى.
  const load = useCallback(
    async (from: number, reset: boolean) => {
      const ticket = reset ? ++run.current : run.current;
      setLoading(true);
      const res = savedView ? await worldSaved() : await worldPage(from, seed, filter);
      if (ticket !== run.current) return;
      setLoading(false);
      if ("error" in res) {
        setProblem(res.error);
        setNext(null);
        return;
      }
      setProblem(null);
      setPeople((was) => {
        const all = reset ? res.people : [...was, ...res.people];
        const seen = new Set<string>();
        return all.filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)));
      });
      setNext(res.next);
    },
    [savedView, seed, filter],
  );

  useEffect(() => {
    if (!ok) return;
    setPeople([]);
    setFlipped(null);
    void load(0, true);
  }, [ok, load]);

  // الصفحةُ التالية حين يقترب آخرُ القائمة.
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = end.current;
    if (!node || next === null || next === 0) return;
    const watch = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting) && !loading) void load(next, false);
    }, { rootMargin: "400px" });
    watch.observe(node);
    return () => watch.disconnect();
  }, [next, loading, load]);

  // ما لمشتركي آثار+ يُضغط من الجميع، وغيرُ المشترك يُقال له لمن هو (القاعدة ٥٠٢).
  // وقبلها يُسأل الخادمُ مرّةً: منحٌ من اللوحة قد سبق آخرَ جلب.
  const plusOnly = (what: string, go: () => void) => {
    if (plus) return go();
    void worldState().then((fresh) => {
      if (!("error" in fresh)) setState(fresh);
      if (!("error" in fresh) && fresh.plus) go();
      else setPlusAsk(what);
    });
  };

  const consent = (on: boolean) =>
    start(async () => {
      const res = await worldConsent(on);
      if ("error" in res) return setProblem(res.error);
      setState(res);
      setConsenting(false);
      setManaging(false);
    });

  return (
    <div className="screen world-scene">
      <div className="ls-ground" aria-hidden="true" />

      <div className="relative flex h-14 shrink-0 items-center justify-between px-4">
        <button type="button" aria-label="رجوع" onClick={goBack} className="flex h-10 w-10 items-center justify-center text-white">
          <BackIcon size={22} className="-scale-x-100" />
        </button>
        <p className="text-[17px] font-extrabold text-white">{ok ? "" : "اكتشف العالم"}</p>
        {ok ? (
          <div className="flex items-center gap-1">
            <TopButton label="حدّث" onClick={() => setSeed(newSeed())}>
              <RefreshIcon size={19} />
            </TopButton>
            <TopButton label="المحفوظون" active={savedView} onClick={() => plusOnly("الحسابات المحفوظة", () => setSavedView((was) => !was))}>
              <BookmarkIcon size={20} filled={savedView} />
            </TopButton>
            <TopButton label="تصفية بالاهتمامات" active={filter.length > 0} onClick={() => plusOnly("تصفية الاكتشاف بالاهتمامات", () => setFiltering(true))}>
              <SlidersIcon size={20} />
            </TopButton>
          </div>
        ) : (
          <span className="w-10" />
        )}
      </div>

      {!state ? (
        <Gate title="تعذّر التحميل" body="تحقّق من اتصالك وحاول مرّة أخرى." />
      ) : state.access === "needBirth" ? (
        <BirthGate onDone={setState} />
      ) : state.access !== "ok" ? (
        <Gate {...BLOCKED[state.access]}>
          {state.access === "minor" || state.access === "review" ? (
            <CorrectionBox correction={state.correction ?? null} onDone={setState} />
          ) : null}
        </Gate>
      ) : (
        <>
          {/* الرأسُ ثابتٌ كلُّه — العنوانُ والكرةُ والشريطُ و«أظهرني» — والبطاقاتُ تمرّ تحت الزرّ (القاعدة ٥١٣). */}
          <div className="relative shrink-0 px-4">
            <div className="mx-auto flex max-w-[920px] items-center gap-3.5">
              <div className="min-w-0 grow">
                <h1 className="text-[24px] font-extrabold leading-8 text-white">اكتشف العالم</h1>
                <p className="mt-1 text-[13.5px] leading-[21px] text-white/80">تعرّف على أشخاص جدد من حول العالم</p>
                <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-white/60">
                  <LockIcon size={12} />
                  ظهورك اختياري، وملفك يظل مغلقاً
                </p>
              </div>
              <WorldGlobe size={100} />
            </div>
            <div className="mx-auto max-w-[920px]">
              <PlusBanner plus={plus} />
              <button
                type="button"
                onClick={() => (shown ? setManaging(true) : setConsenting(true))}
                className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-full text-[15px] font-extrabold"
                style={shown ? { background: GLASS, border: `1px solid ${GLASS_LINE}`, color: "#fff" } : { background: CREAM, color: INK }}
              >
                {shown ? <span style={{ color: AMBER }}><CheckIcon size={16} /></span> : <UserPlusIcon size={18} />}
                {shown ? (state.hidden ? "ظهورك موقوف من الإدارة" : "ظهورك مفعّل") : "أظهرني في اكتشف العالم"}
              </button>
              {savedView || filter.length ? (
                <button
                  type="button"
                  onClick={() => {
                    setSavedView(false);
                    setFilter([]);
                  }}
                  className="mx-auto mt-2.5 flex h-[30px] items-center gap-1.5 rounded-full px-3 text-[12px] font-bold text-white"
                  style={{ background: GLASS, border: `1px solid ${GLASS_LINE}` }}
                >
                  {savedView ? "المحفوظون" : `تصفية بـ${filter.length} اهتمام`}
                  <span style={{ color: AMBER }}>· عرض الكل</span>
                </button>
              ) : null}
            </div>
            <div className="h-3.5" />
          </div>

          <div className="scroll-area relative min-h-0 grow overflow-y-auto px-4 pb-10 pt-1">
            <div className="world-grid mx-auto max-w-[920px]">
              {people.map((person) => (
                <FlipCard
                  key={person.id}
                  person={person}
                  plus={plus}
                  flipped={flipped === person.id}
                  onFlip={(on) => setFlipped(on ? person.id : null)}
                  onReport={() => setReporting(person)}
                  onPlusOnly={setPlusAsk}
                />
              ))}
            </div>
            {people.length === 0 && !loading ? (
              <p className="px-8 pt-5 text-center text-[13.5px] text-white/70">
                {problem ??
                  (savedView
                    ? "لم تحفظ أحداً بعد — اضغط «المزيد» ثم «حفظ»."
                    : filter.length
                      ? "لا أحد بهذه الاهتمامات الآن — جرّب غيرها."
                      : "لا أحد هنا بعد — كن أوّل من يظهر.")}
              </p>
            ) : null}
            {loading ? <p className="pt-6 text-center text-[13px] text-white/60">…</p> : null}
            <div ref={end} className="h-1" />
          </div>
        </>
      )}

      {consenting ? (
        <Panel onClose={() => setConsenting(false)}>
          <span className="flex h-[66px] w-[66px] items-center justify-center rounded-full text-[36px]" style={{ background: "#FCEFD2", border: "2px solid #F3DDA6" }}>
            🌍
          </span>
          <h2 className="mt-3 text-[20px] font-extrabold" style={{ color: INK }}>الظهور في اكتشف العالم</h2>
          <p className="mt-2.5 text-center text-[14px] leading-[23px]" style={{ color: INK }}>
            عند تفعيل الظهور، ستتمكّن حسابات آثار البالغة والمؤهّلة من مشاهدة صورة العرض وصورة الغلاف والاسم والنبذة التعريفية.
          </p>
          <p className="mt-2 text-center text-[14px] leading-[23px]" style={{ color: INK }}>
            سيظلّ ملفك الشخصي مغلقاً، ولن تظهر لحظاتك أو تفاصيل حسابك الخاصة للآخرين.
          </p>
          <p className="mt-2 text-center text-[13px] leading-[21px]" style={{ color: MUTED }}>
            يمكنك إيقاف الظهور في أي وقت من إعدادات الخصوصية، دون التأثير على أصدقائك الحاليين.
          </p>
          {problem ? <p className="mt-2 text-center text-[12.5px]" style={{ color: LIVE }}>{problem}</p> : null}
          <DarkButton busy={busy} onClick={() => consent(true)}>موافق، أريد الظهور</DarkButton>
          <LineButton onClick={() => setConsenting(false)}>ليس الآن</LineButton>
        </Panel>
      ) : null}

      {managing ? (
        <Panel onClose={() => setManaging(false)}>
          <h2 className="text-[19px] font-extrabold" style={{ color: INK }}>
            {state?.hidden ? "ظهورك موقوف من الإدارة" : "ظهورك مفعّل"}
          </h2>
          <p className="mt-2 text-center text-[13.5px] leading-[22px]" style={{ color: MUTED }}>
            {state?.hidden
              ? "لا يظهر حسابك في «اكتشف العالم» الآن، وتستطيع مواصلة تصفّح الآخرين. للاستفسار تواصل مع الدعم."
              : "يرى البالغون المؤهّلون صورتك وغلافك واسمك ونبذتك. إيقافُ الظهور يزيلك من النتائج فوراً، ولا يمسّ أصدقاءك ولا محادثاتك."}
          </p>
          <DarkButton busy={busy} light onClick={() => consent(false)}>إيقاف الظهور</DarkButton>
          <LineButton onClick={() => setManaging(false)}>إغلاق</LineButton>
        </Panel>
      ) : null}

      {plusAsk !== null ? (
        <Panel onClose={() => setPlusAsk(null)}>
          <span className="flex h-[62px] w-[62px] items-center justify-center rounded-full" style={{ background: "#FCEFD2", border: "2px solid #F3DDA6", color: "#C98A12" }}>
            <SparkIcon size={28} />
          </span>
          <h2 className="mt-3 text-center text-[19px] font-extrabold" style={{ color: INK }}>حصرياً لمشتركي آثار+</h2>
          <p className="mt-2 text-center text-[14px] leading-[23px]" style={{ color: MUTED }}>
            «{plusAsk}» ميزةٌ لمشتركي آثار+. اشترك لتظهر لأشخاص أكثر، وتصفّي الاكتشاف باهتماماتك، وتحفظ من لفت انتباهك، وترفق رسالة تعريف مع طلبك.
          </p>
          <DarkButton onClick={() => router.push("/subscribe")}>زيارة صفحة الاشتراك</DarkButton>
          <LineButton onClick={() => setPlusAsk(null)}>ليس الآن</LineButton>
        </Panel>
      ) : null}

      {filtering ? (
        <FilterPanel
          initial={filter}
          mine={mine}
          onClose={() => setFiltering(false)}
          onApply={(ids) => {
            setFiltering(false);
            setSavedView(false);
            setFilter(ids);
          }}
        />
      ) : null}

      {reporting ? (
        <ReportSheet
          title={`الإبلاغ عن ${reporting.name}`}
          reasons={USER_REASONS}
          send={(reason, note) => worldReport(reporting.id, reason, note)}
          onClose={() => setReporting(null)}
        />
      ) : null}
    </div>
  );
}

function TopButton({ label, active = false, onClick, children }: { label: string; active?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      onClick={onClick}
      className="flex h-10 w-9 items-center justify-center"
      style={{ color: active ? AMBER : "#fff" }}
    >
      {children}
    </button>
  );
}

const SlidersIcon = ({ size = 20 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round">
    <path d="M4 6h16M4 12h16M4 18h16" />
    <circle cx="9" cy="6" r="2.2" fill="#09151c" />
    <circle cx="15" cy="12" r="2.2" fill="#09151c" />
    <circle cx="8" cy="18" r="2.2" fill="#09151c" />
  </svg>
);

/** تاجُ المراكز ١/٢/٣ (القاعدة ٥١٦) — معادنُ ثابتةٌ لا تتبع الثيم. */
function RankCrown({ size = 38, metal }: { size?: number; metal: string }) {
  const body = "M4 15 L13 24 L26 6 L39 24 L48 15 L44 35 L8 35 Z";
  const ink = "#0E1A24";
  return (
    <svg width={size} height={Math.round((size * 44) / 52)} viewBox="0 0 52 44" aria-hidden="true">
      <path d={body} fill="none" stroke="#fff" strokeWidth={5} strokeLinejoin="round" />
      <rect x={8} y={33} width={36} height={6} rx={2} fill="none" stroke="#fff" strokeWidth={5} />
      <path d={body} fill={metal} stroke={ink} strokeWidth={1.8} strokeLinejoin="round" />
      <rect x={8} y={33} width={36} height={6} rx={2} fill={metal} stroke={ink} strokeWidth={1.8} />
      <circle cx={26} cy={6} r={3.3} fill="#fff" stroke={ink} strokeWidth={1.1} />
      <circle cx={4} cy={15} r={2.6} fill="#fff" stroke={ink} strokeWidth={1.1} />
      <circle cx={48} cy={15} r={2.6} fill="#fff" stroke={ink} strokeWidth={1.1} />
    </svg>
  );
}

/** الكرةُ (القاعدة ٥٠٤): قرصٌ مائل يعبره شريطُ قارّاتٍ منقّط — حركةٌ بـCSS تقف لمن طلب «قلّل الحركة». */
function WorldGlobe({ size }: { size: number }) {
  return (
    <span className="world-globe shrink-0" style={{ width: size, height: size }} aria-hidden="true">
      <span className="world-globe-land" />
      <span className="world-globe-shine" />
    </span>
  );
}

/** الشريطُ الذهبيّ (القاعدة ٥٠٤) — بابُ مزايا آثار+ في الاكتشاف. */
function PlusBanner({ plus }: { plus: boolean }) {
  return (
    <Link href="/subscribe" className="world-plus mt-4 flex items-center gap-2.5 rounded-[28px] px-4 py-3">
      <span className="shrink-0" style={{ color: AMBER }}>
        <SparkIcon size={18} />
      </span>
      {/* سطرٌ واحد (القاعدة ٥٠٥): يصغر الخطُّ بعرض الشاشة ولا يلتفّ. */}
      <span className="min-w-0 grow truncate font-bold text-white" style={{ fontSize: "clamp(10px, 3vw, 12.5px)" }}>
        {plus ? (
          <>مزايا آثار+ <span style={{ color: "#F6C766" }}>مفعّلة لك</span> في اكتشف العالم</>
        ) : (
          <>مشترك آثار+ <span style={{ color: "#F6C766" }}>يتمتع بميزات إضافية</span> في اكتشف العالم</>
        )}
      </span>
      <span className="shrink-0 text-[11.5px] font-bold text-white">معرفة المزيد ‹</span>
    </Link>
  );
}

/**
 * البطاقةُ (القاعدة ٥٢٢): الوجهُ للتعريف وتحت نبذته «إضافة» و«المزيد»، والمزيدُ يقلبها إلى عرض
 * الملف والحفظ والبلاغ والرجوع. ومشتركُ آثار+ بإطارٍ ذهبيّ، والمراكزُ ١/٢/٣ بتاجٍ على الركن.
 */
function FlipCard({
  person,
  plus,
  flipped,
  onFlip,
  onReport,
  onPlusOnly,
}: {
  person: WorldPerson;
  plus: boolean;
  flipped: boolean;
  onFlip: (on: boolean) => void;
  onReport: () => void;
  onPlusOnly: (what: string) => void;
}) {
  const [sent, setSent] = useState(person.sent);
  const [saved, setSaved] = useState(Boolean(person.saved));
  const [problem, setProblem] = useState<string | null>(null);
  const [noting, setNoting] = useState(false);
  const [busy, start] = useTransition();
  const gold = Boolean(person.isPlus);
  const profile = `/u/${person.id}`;

  const add = (note?: string) =>
    start(async () => {
      setProblem(null);
      const res = await worldAdd(person.id, note);
      if ("error" in res) return setProblem(res.error);
      setSent(true);
      setNoting(false);
    });
  const onAdd = () => {
    if (sent || busy) return;
    setProblem(null);
    if (plus) setNoting(true);
    else add();
  };
  const toggleSave = () =>
    start(async () => {
      setProblem(null);
      if (!plus && !saved) return onPlusOnly("حفظ الحسابات");
      const res = await worldSave(person.id, !saved);
      if ("error" in res) return setProblem(res.error);
      setSaved(res.saved);
    });

  const coverStyle = person.coverMediaId
    ? {
        backgroundImage: `url(${BASE}/api/media/${person.coverMediaId})`,
        backgroundSize: "cover",
        backgroundPosition: `${person.coverX ?? 50}% ${person.coverY ?? 50}%`,
      }
    : undefined;

  return (
    <div className="world-card relative" data-flipped={flipped ? "1" : undefined}>
      <div className="world-card-inner">
        <div
          className="world-face"
          aria-hidden={flipped}
          style={{ background: CARD, border: gold ? `2.5px solid ${GOLD}` : "1px solid rgba(255,255,255,.5)" }}
        >
          <div className="h-[38%] shrink-0" style={{ background: "#2a3a46", ...coverStyle }} />
          <div className="-mt-[22%] flex flex-col items-center px-2">
            <div className="rounded-full" style={person.frame?.mediaId || person.frame?.spec ? undefined : { border: `3px solid ${gold ? GOLD : CARD}` }}>
              <Avatar name={person.name} size={72} mediaId={person.avatarMediaId} frame={person.frame ?? undefined} charm={person.charm ?? undefined} />
            </div>
            <p className="mt-1.5 flex max-w-full items-center justify-center gap-1">
              <span dir="auto" className="min-w-0 truncate text-[15px] font-extrabold" style={{ color: INK }}>
                {person.name}
              </span>
              <NameTag isPlus={person.isPlus} tag={person.tag ?? undefined} size={10} userId={person.id} />
            </p>
            {person.bio ? (
              <p dir="auto" className="mt-1 line-clamp-2 text-center text-[12px] leading-[18px]" style={{ color: MUTED }}>
                {person.bio}
              </p>
            ) : null}
          </div>
          {/* «إضافة» و«المزيد» في أسفل الوجه — مكانُهما واحدٌ مهما طالت النبذة. */}
          <div className="absolute inset-x-2 bottom-2 flex gap-1.5">
            {person.friend ? (
              <Link href={profile} className="world-pill" style={{ color: INK }}>
                <span style={{ color: "#B7791F" }}><CheckIcon size={14} /></span>
                صديقك
              </Link>
            ) : (
              <button type="button" onClick={onAdd} disabled={busy} className="world-pill" data-strong={sent ? undefined : "1"}>
                {sent ? <span style={{ color: "#B7791F" }}><CheckIcon size={14} /></span> : <UserPlusIcon size={14} />}
                {busy && !sent ? "…" : sent ? "أُرسل" : "إضافة"}
              </button>
            )}
            <button type="button" onClick={() => onFlip(true)} className="world-pill" style={{ color: INK }}>
              المزيد
            </button>
          </div>
        </div>

        <div
          className="world-face world-back"
          aria-hidden={!flipped}
          style={{ background: "#13222D", border: gold ? `2.5px solid ${GOLD}` : `1px solid ${GLASS_LINE}` }}
        >
          <div className="flex h-full flex-col justify-center gap-2 p-2.5">
            <p dir="auto" className="truncate text-center text-[15px] font-extrabold text-white">{person.name}</p>
            <div className="flex gap-2">
              <Link href={profile} className="world-action">
                <UserIcon size={20} />
                عرض الملف
              </Link>
              <button type="button" onClick={toggleSave} disabled={busy} className="world-action">
                <span style={{ color: saved ? AMBER : "#fff" }}><BookmarkIcon size={20} filled={saved} /></span>
                {saved ? "محفوظ" : "حفظ"}
              </button>
            </div>
            <button type="button" onClick={onReport} className="world-action">
              <span style={{ color: "#FF9D84" }}><FlagIcon size={19} /></span>
              بلاغ
            </button>
            <button
              type="button"
              onClick={() => onFlip(false)}
              className="flex h-10 items-center justify-center gap-1.5 rounded-[14px] text-[12.5px] font-bold text-white"
              style={{ background: GLASS, border: `1px solid ${GLASS_LINE}` }}
            >
              <BackIcon size={16} className="-scale-x-100" />
              رجوع
            </button>
            {problem ? <p className="text-center text-[11px]" style={{ color: "#FF9D84" }}>{problem}</p> : null}
          </div>
        </div>
      </div>

      {!flipped && person.rank && person.rank <= 3 ? (
        // خارج الوجه المقصوص فلا يُقصّ: أكثرُه فوق الحافّة، ومائلٌ كأنّه ملبوسٌ على ركن البطاقة.
        <span className="pointer-events-none absolute z-10" style={{ top: -18, right: 10, transform: "rotate(16deg)" }}>
          <RankCrown metal={RANK_METAL[person.rank]} />
        </span>
      ) : null}
      {!flipped && problem ? (
        <p className="absolute inset-x-2 -bottom-5 truncate text-center text-[11px]" style={{ color: "#FF9D84" }}>{problem}</p>
      ) : null}

      {noting ? (
        <NotePanel name={person.name} busy={busy} error={problem} onClose={() => setNoting(false)} onSend={(note) => add(note || undefined)} />
      ) : null}
    </div>
  );
}

function Panel({ onClose, children, wide = false }: { onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    const key = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <Portal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-5" style={{ background: "rgba(6,12,18,.6)" }}>
        <button type="button" aria-label="إغلاق" onClick={onClose} className="absolute inset-0" />
        <div
          role="dialog"
          className="relative flex max-h-[84vh] w-full flex-col items-center overflow-y-auto rounded-[26px] p-[22px]"
          style={{ background: "#FBF8F2", maxWidth: wide ? 520 : 420 }}
        >
          {children}
        </div>
      </div>
    </Portal>
  );
}

function DarkButton({ onClick, busy = false, light = false, children }: { onClick: () => void; busy?: boolean; light?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      disabled={busy}
      onClick={onClick}
      className="mt-4 flex h-[50px] w-full items-center justify-center rounded-full text-[15.5px] font-extrabold disabled:opacity-60"
      style={{ background: "#1E2328", color: light ? "#fff" : AMBER }}
    >
      {busy ? "…" : children}
    </button>
  );
}

function LineButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mt-2.5 flex h-[50px] w-full items-center justify-center rounded-full text-[15.5px] font-extrabold"
      style={{ border: "1.5px solid #C9A15A", color: INK }}
    >
      {children}
    </button>
  );
}

/** رسالةُ التعريف مع الطلب (القاعدة ٥٠٢) — اختياريّة، و«أرسل بلا رسالة» بابٌ ظاهر. */
function NotePanel({ name, busy, error, onClose, onSend }: { name: string; busy: boolean; error: string | null; onClose: () => void; onSend: (note: string) => void }) {
  const [note, setNote] = useState("");
  return (
    <Panel onClose={onClose}>
      <h2 dir="auto" className="text-center text-[18px] font-extrabold" style={{ color: INK }}>رسالة تعريف إلى {name}</h2>
      <p className="mt-1 text-center text-[12.5px]" style={{ color: MUTED }}>تصل مع طلب الصداقة — اختيارية</p>
      <textarea
        value={note}
        onChange={(event) => setNote(event.target.value.slice(0, NOTE_MAX))}
        placeholder="مرحباً! لفتتني نبذتك…"
        maxLength={NOTE_MAX}
        dir="auto"
        className="mt-3 min-h-[90px] w-full rounded-[14px] p-3 text-[14.5px] outline-none"
        style={{ background: "#EFE9DD", color: INK }}
      />
      <p className="mt-1 w-full text-[11px]" style={{ color: MUTED }}>{NOTE_MAX - note.length}</p>
      {error ? <p className="mt-1.5 text-center text-[12.5px]" style={{ color: LIVE }}>{error}</p> : null}
      <DarkButton busy={busy} onClick={() => onSend(note.trim())}>
        {note.trim() ? "أرسل الطلب مع الرسالة" : "أرسل الطلب بلا رسالة"}
      </DarkButton>
      <button type="button" onClick={onClose} className="mt-2.5 h-[46px] w-full text-[14.5px] font-bold" style={{ color: MUTED }}>
        إلغاء
      </button>
    </Panel>
  );
}

/** التصفيةُ بالاهتمامات (القاعدة ٥٠٢): قائمةُ اللوحة بتصنيفاتها، و«مقاربة لاهتماماتي» تختار ما اختاره صاحبُها. */
function FilterPanel({ initial, mine, onClose, onApply }: { initial: string[]; mine: string[]; onClose: () => void; onApply: (ids: string[]) => void }) {
  const [groups, setGroups] = useState<InterestGroup[] | null>(null);
  const [picked, setPicked] = useState<string[]>(initial);
  useEffect(() => {
    void interestGroups().then(setGroups);
  }, []);
  const known = useMemo(() => {
    const ids = new Set((groups ?? []).flatMap((g) => g.items.map((i) => i.id)));
    return mine.filter((id) => ids.has(id));
  }, [groups, mine]);
  const toggle = (id: string) => setPicked((was) => (was.includes(id) ? was.filter((v) => v !== id) : was.length >= 25 ? was : [...was, id]));

  return (
    <Panel onClose={onClose} wide>
      <h2 className="text-[18px] font-extrabold" style={{ color: INK }}>تصفية بالاهتمامات</h2>
      <p className="mt-1 text-center text-[12.5px]" style={{ color: MUTED }}>يظهر من يشاركك واحداً منها على الأقل، والأقرب أولاً</p>
      {known.length ? (
        <button
          type="button"
          onClick={() => setPicked(known.slice(0, 25))}
          className="mt-2.5 h-[34px] rounded-full px-3.5 text-[13px] font-extrabold"
          style={{ background: "#FCEFD2", color: "#8A5A00" }}
        >
          مقاربة لاهتماماتي
        </button>
      ) : null}
      <div className="mt-3 flex w-full flex-col gap-3">
        {groups === null ? <p className="text-center text-[13px]" style={{ color: MUTED }}>…</p> : null}
        {(groups ?? []).map((group) => (
          <div key={group.id} className="flex flex-col gap-1.5">
            <p className="text-[13px] font-extrabold" style={{ color: INK }}>
              {group.emoji} {group.label}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {group.items.map((item) => {
                const on = picked.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(item.id)}
                    className="h-8 rounded-full px-3 text-[12.5px]"
                    style={{ background: on ? INK : "#EFE9DD", color: on ? AMBER : INK, fontWeight: on ? 800 : 600 }}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3.5 flex w-full gap-2">
        <button
          type="button"
          onClick={() => onApply(picked)}
          className="h-12 grow rounded-full text-[15px] font-extrabold"
          style={{ background: "#1E2328", color: AMBER }}
        >
          {picked.length ? "طبّق التصفية" : "عرض الكل"}
        </button>
        {picked.length ? (
          <button type="button" onClick={() => setPicked([])} className="h-12 rounded-full px-4 text-[14px] font-extrabold" style={{ border: "1.5px solid #C9A15A", color: INK }}>
            مسح
          </button>
        ) : null}
      </div>
    </Panel>
  );
}

function Gate({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) {
  return (
    <div className="relative flex grow flex-col items-center overflow-y-auto px-8 pt-4">
      <WorldGlobe size={124} />
      <h1 className="mt-4 text-center text-[20px] font-extrabold text-white">{title}</h1>
      <p className="mt-2 max-w-[420px] text-center text-[14px] leading-[23px] text-white/75">{body}</p>
      {children}
    </div>
  );
}

/** تاريخُ الميلاد يُكتب هنا مرّةً لمن أنشأ حسابه قبل الميزة (القاعدة ٥٠١). */
function BirthGate({ onDone }: { onDone: (state: WorldState) => void }) {
  const [birth, setBirth] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const save = () =>
    start(async () => {
      const res = await worldBirth(birth);
      if ("error" in res) return setProblem(res.error);
      onDone(res);
    });
  return (
    <div className="relative flex grow flex-col overflow-y-auto px-6 pt-2">
      <div className="mx-auto flex w-full max-w-[440px] flex-col items-center">
        <WorldGlobe size={124} />
        <h1 className="mt-3 text-[21px] font-extrabold text-white">تاريخ ميلادك</h1>
        <p className="mt-1.5 text-center text-[13.5px] leading-[22px] text-white/75">
          نحتاج تاريخ ميلادك للتأكد من أهليتك. «اكتشف العالم» لمن بلغ ١٨ سنة فأكثر، والتاريخ خاص لا يظهر لأحد ولا يُغيَّر بعد حفظه إلا عبر الدعم.
        </p>
        <div className="mt-5 w-full rounded-[22px] p-4" style={{ background: GLASS, border: `1px solid ${GLASS_LINE}` }}>
          <label className="block text-[12.5px] text-white/70">
            تاريخ الميلاد
            <input
              type="date"
              value={birth}
              max={new Date().toISOString().slice(0, 10)}
              onChange={(event) => setBirth(event.target.value)}
              className="mt-1.5 block h-[50px] w-full rounded-xl px-3 text-[16px] text-white outline-none"
              style={{ background: "rgba(255,255,255,.08)", border: `1px solid ${GLASS_LINE}`, colorScheme: "dark" }}
            />
          </label>
        </div>
        {problem ? <p className="mt-2.5 text-[13px]" style={{ color: LIVE }}>{problem}</p> : null}
        <button
          type="button"
          disabled={!birth || busy}
          onClick={save}
          className="mt-4 h-[52px] w-full rounded-full text-[16px] font-extrabold disabled:opacity-50"
          style={{ background: CREAM, color: INK }}
        >
          {busy ? "…" : "حفظ"}
        </button>
      </div>
    </div>
  );
}

/** طلبُ تصحيح تاريخ الميلاد (القاعدة ٥٠٣): التاريخُ الصحيح وسببُه، ويحسمه المشرف من اللوحة. */
function CorrectionBox({ correction, onDone }: { correction: WorldCorrection | null; onDone: (state: WorldState) => void }) {
  const [open, setOpen] = useState(false);
  const [birth, setBirth] = useState("");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const pending = correction?.state === "PENDING";
  const waiting = Boolean(correction?.retryAt);
  const send = () =>
    start(async () => {
      const res = await worldCorrection(birth, note.trim());
      if ("error" in res) return setProblem(res.error);
      setOpen(false);
      onDone(res);
    });

  return (
    <div className="mt-5 flex w-full max-w-[420px] flex-col items-center gap-2">
      {pending ? (
        <div className="w-full rounded-[18px] p-3.5 text-center" style={{ background: GLASS, border: `1px solid ${GLASS_LINE}` }}>
          <p className="text-[14.5px] font-extrabold" style={{ color: AMBER }}>طلب التصحيح قيد المراجعة</p>
          <p className="mt-1 text-[12.5px] leading-5 text-white/70">ستراجعه الإدارة، ويتغيّر هذا الباب حين يُحسم.</p>
        </div>
      ) : (
        <>
          {correction?.state === "REJECTED" ? (
            <p className="text-center text-[12.5px] leading-5 text-white/75">
              رُفض طلبك الأخير{correction.reason ? `: ${correction.reason}` : ""}
              {waiting ? " — يمكنك تقديم طلب جديد بعد أسبوع من الرفض." : ""}
            </p>
          ) : null}
          <button
            type="button"
            disabled={waiting}
            onClick={() => setOpen(true)}
            className="h-[46px] rounded-full px-5 text-[14.5px] font-extrabold text-white disabled:opacity-45"
            style={{ border: `1.5px solid ${GLASS_LINE}` }}
          >
            تاريخ ميلادي خطأ؟ اطلب تصحيحه
          </button>
        </>
      )}

      {open ? (
        <Panel onClose={() => setOpen(false)}>
          <h2 className="text-[19px] font-extrabold" style={{ color: INK }}>تصحيح تاريخ الميلاد</h2>
          <p className="mt-1.5 text-center text-[13px] leading-[21px]" style={{ color: MUTED }}>
            تراجعه الإدارة قبل أن يُعتمد، وقد تطلب منك ما يثبته عبر الدعم. والتاريخ لا يظهر لأحد.
          </p>
          <input
            type="date"
            value={birth}
            max={new Date().toISOString().slice(0, 10)}
            onChange={(event) => setBirth(event.target.value)}
            className="mt-3 h-12 w-full rounded-xl px-2.5 text-[15.5px] outline-none"
            style={{ background: "#EFE9DD", color: INK }}
          />
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="ما الخطأ؟ مثلاً: اخترت السنة خطأً"
            maxLength={300}
            dir="auto"
            className="mt-2.5 min-h-[76px] w-full rounded-xl p-3 text-[15px] outline-none"
            style={{ background: "#EFE9DD", color: INK }}
          />
          {problem ? <p className="mt-2 text-center text-[12.5px]" style={{ color: LIVE }}>{problem}</p> : null}
          <button
            type="button"
            disabled={!birth || note.trim().length < 5 || busy}
            onClick={send}
            className="mt-3 h-[50px] w-full rounded-full text-[15.5px] font-extrabold disabled:opacity-45"
            style={{ background: "#1E2328", color: AMBER }}
          >
            {busy ? "…" : "أرسل الطلب"}
          </button>
        </Panel>
      ) : null}
    </div>
  );
}
