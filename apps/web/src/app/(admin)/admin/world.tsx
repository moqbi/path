import Link from "next/link";
import { prisma } from "@/lib/db";
import { clearWorldRank, decideAgeCorrection, setWorldFlag, setWorldLimits, setWorldRank } from "@/app/actions";
import { ageOn } from "@athar/shared";
import { ar } from "@/lib/format";
import { Saver } from "./saver";

const FIELD = "rounded-xl border border-line bg-card px-4 text-[13.5px] text-ink outline-none focus:border-clay";
const SOLID = { background: "var(--color-clay)", color: "var(--color-on-brand)" } as const;

function Stat({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-card px-4 py-3">
      <div className="text-[20px] font-extrabold">{ar(value)}</div>
      <div className="text-[11.5px] text-muted">{label}</div>
      {hint ? <div className="mt-0.5 text-[10.5px] text-faint">{hint}</div> : null}
    </div>
  );
}

const CONSENT_LABEL: Record<string, string> = { GRANT: "وافق", WITHDRAW: "سحب موافقته", REVOKED: "سقطت (النظام)" };
const VIA_LABEL: Record<string, string> = { app: "اكتشف العالم", settings: "الإعدادات", web: "الويب", admin: "اللوحة" };

/** التاريخُ والساعةُ بتوقيت الرياض، ميلاديّاً (القاعدة ١١٨). */
/** لماذا لا يظهر حسابٌ وافق — شروطُ `shownWhere` في الخادم بالترتيب نفسه. */
function hiddenWhy(
  person: {
    discoverHidden: boolean;
    discoverBanned: boolean;
    ageReview: boolean;
    birthDate: Date | null;
    appleAgeHigh: number | null;
    suspendedUntil: Date | null;
  },
  minor: boolean,
): string | null {
  if (person.discoverBanned) return "ممنوع";
  if (person.discoverHidden) return "مخفي";
  if (person.ageReview) return "قيد مراجعة العمر";
  if (!person.birthDate) return "بلا تاريخ ميلاد";
  if (minor) return "دون ١٨";
  if (person.appleAgeHigh !== null && person.appleAgeHigh < 18) return "آبل تقول دون ١٨";
  if (person.suspendedUntil && person.suspendedUntil > new Date()) return "موقوف";
  return null;
}

function stamp(date: Date): string {
  return new Intl.DateTimeFormat("ar-SA-u-ca-gregory", {
    timeZone: "Asia/Riyadh",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

/** بدايةُ يوم الرياض قبل `days` يوماً. */
function since(days: number): Date {
  const now = new Date(Date.now() + 3 * 3600_000);
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - days) - 3 * 3600_000);
}

/**
 * «اكتشف العالم» في اللوحة (القاعدة ٥٠١): الأرقام، وحدّا الطلبات، والظاهرون بترتيبهم يُرفعون
 * ويُنزلون ويُخفون، ومراجعاتُ العمر المعلّقة. وتاريخُ الميلاد لا يُعرض هنا — في صفحة الحساب
 * للمخوّل وحده.
 */
export async function WorldSection() {
  const adultBy = new Date();
  adultBy.setUTCFullYear(adultBy.getUTCFullYear() - 18);
  const week = since(7);
  const month = since(30);

  const [adults, minors, noBirth, shown, hidden, banned, review, grants, withdraws, requests, reports, limits, people, reviews, corrections, decided, consents] =
    await Promise.all([
      prisma.user.count({ where: { birthDate: { lte: adultBy } } }),
      prisma.user.count({ where: { birthDate: { gt: adultBy } } }),
      prisma.user.count({ where: { birthDate: null } }),
      prisma.user.count({ where: { discoverOn: true, discoverHidden: false, discoverBanned: false, ageReview: false, birthDate: { lte: adultBy } } }),
      prisma.user.count({ where: { discoverHidden: true } }),
      prisma.user.count({ where: { discoverBanned: true } }),
      prisma.user.count({ where: { ageReview: true } }),
      prisma.discoverConsent.count({ where: { action: "GRANT", createdAt: { gte: month } } }),
      prisma.discoverConsent.count({ where: { action: { in: ["WITHDRAW", "REVOKED"] }, createdAt: { gte: month } } }),
      prisma.friendship.groupBy({ by: ["status"], where: { source: "DISCOVER", createdAt: { gte: week } }, _count: { _all: true } }),
      prisma.report.count({ where: { target: "USER", state: "OPEN" } }),
      prisma.siteText.findMany({ where: { key: { in: ["discover.limit.free", "discover.limit.plus"] } } }),
      // المرتَّبون يدوياً أوّلاً بمركزهم (١..ك)، ثمّ أحدثُ من وافق — فيُرى الترتيبُ كما في الاكتشاف.
      (async () => {
        const sel = { id: true, name: true, memberNo: true, discoverBoost: true, discoverHidden: true, discoverBanned: true, ageReview: true, birthDate: true, appleAgeHigh: true, suspendedUntil: true } as const;
        const [placed, rest] = await Promise.all([
          prisma.user.findMany({ where: { discoverOn: true, discoverBoost: { gt: 0 } }, orderBy: { discoverBoost: "asc" }, take: 100, select: sel }),
          prisma.user.findMany({ where: { discoverOn: true, discoverBoost: 0 }, orderBy: { discoverAt: "desc" }, take: 100, select: sel }),
        ]);
        return [...placed, ...rest].slice(0, 100);
      })(),
      prisma.user.findMany({
        where: { ageReview: true },
        orderBy: { memberNo: "desc" },
        take: 50,
        select: { id: true, name: true, memberNo: true },
      }),
      prisma.ageCorrection.findMany({
        where: { state: "PENDING" },
        orderBy: { createdAt: "asc" },
        take: 50,
        select: { id: true, requested: true, note: true, createdAt: true, user: { select: { id: true, name: true, memberNo: true, birthDate: true } } },
      }),
      prisma.ageCorrection.groupBy({ by: ["state"], where: { decidedAt: { gte: month } }, _count: { _all: true } }),
      prisma.discoverConsent.findMany({
        orderBy: { createdAt: "desc" },
        take: 50,
        select: { id: true, action: true, version: true, via: true, createdAt: true, memberNo: true, orphanedAt: true, user: { select: { id: true, name: true, memberNo: true } } },
      }),
    ]);

  const limit = (key: string, fallback: number) => limits.find((row) => row.key === key)?.value ?? String(fallback);
  const sent = requests.reduce((sum, row) => sum + row._count._all, 0);
  const accepted = requests.find((row) => row.status === "ACCEPTED")?._count._all ?? 0;

  return (
    <div className="flex flex-col gap-5">
      <section>
        <h2 className="mb-2 text-[15px] font-bold">الأرقام</h2>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <Stat label="ظاهرون الآن" value={shown} />
          <Stat label="بالغون (١٨+)" value={adults} />
          <Stat label="دون ١٨ — غير مؤهّلين" value={minors} />
          <Stat label="بلا تاريخ ميلاد" value={noBirth} hint="لا يدخلون حتى يكتبوه" />
          <Stat label="موافقات جديدة" value={grants} hint="آخر ٣٠ يوماً" />
          <Stat label="موافقات مسحوبة" value={withdraws} hint="آخر ٣٠ يوماً" />
          <Stat label="طلبات صداقة من الاكتشاف" value={sent} hint={`آخر ٧ أيام · قُبل ${ar(accepted)}`} />
          <Stat label="بلاغات على حسابات مفتوحة" value={reports} />
          <Stat label="مراجعات عمر معلّقة" value={review} />
          <Stat
            label="طلبات تصحيح الميلاد"
            value={corrections.length}
            hint={`حُسم في ٣٠ يوماً: قُبل ${ar(decided.find((d) => d.state === "APPROVED")?._count._all ?? 0)} · رُفض ${ar(decided.find((d) => d.state === "REJECTED")?._count._all ?? 0)}`}
          />
          <Stat label="مخفيّون من النتائج" value={hidden} />
          <Stat label="ممنوعون من الميزة" value={banned} />
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-card p-4">
        <h2 className="text-[15px] font-bold">حدّ طلبات الصداقة اليوميّ</h2>
        <p className="mt-1 text-[12px] text-muted">من «اكتشف العالم» وحده، بيوم الرياض. ويصل التطبيقَ بلا نشر نسخة.</p>
        <Saver action={setWorldLimits} className="mt-3 flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-[12px] font-semibold">
            المجانيّ
            <input name="free" inputMode="numeric" defaultValue={limit("discover.limit.free", 10)} className={`${FIELD} h-11 w-28`} />
          </label>
          <label className="flex flex-col gap-1 text-[12px] font-semibold">
            آثار+
            <input name="plus" inputMode="numeric" defaultValue={limit("discover.limit.plus", 30)} className={`${FIELD} h-11 w-28`} />
          </label>
          <button type="submit" className="h-11 rounded-xl px-5 text-[13px] font-bold" style={SOLID}>
            احفظ
          </button>
        </Saver>
      </section>

      <section className="rounded-2xl border border-line bg-card p-4">
        <h2 className="text-[15px] font-bold">طلبات تصحيح تاريخ الميلاد ({ar(corrections.length)})</h2>
        <p className="mt-1 text-[12px] text-muted">
          يكتبها صاحبُ الحساب من «اكتشف العالم». القبولُ يكتب التاريخ المطلوب، والرفضُ يُقال له بسببه ولا يطلب غيره قبل أسبوع. والسببُ في السجلّ بلا التاريخ.
        </p>
        {corrections.length ? (
          <ul className="mt-3 flex flex-col gap-3">
            {corrections.map((row) => {
              const now = row.user.birthDate ? ageOn(row.user.birthDate) : null;
              const asked = ageOn(row.requested);
              return (
                <li key={row.id} className="rounded-xl border border-line p-3">
                  <div className="flex flex-wrap items-center gap-2 text-[13px]">
                    <Link href={`/admin/u/${row.user.id}`} className="font-bold text-clay-ink">
                      <bdi>{row.user.name}</bdi> · {ar(row.user.memberNo)}
                    </Link>
                    <span className="text-muted">
                      {row.user.birthDate ? `الحاليّ ${row.user.birthDate.toISOString().slice(0, 10)} (${ar(now ?? 0)} سنة)` : "بلا تاريخ — قيد المراجعة"}
                      {" ← "}
                      المطلوب {row.requested.toISOString().slice(0, 10)} ({ar(asked)} سنة)
                    </span>
                    {asked < 13 ? <span style={{ color: "var(--color-live)" }}>دون ١٣</span> : asked < 18 ? <span className="text-muted">دون ١٨</span> : null}
                  </div>
                  <p className="mt-1.5 whitespace-pre-wrap text-[13px]">«{row.note}»</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Saver action={decideAgeCorrection.bind(null, row.id, true)} className="flex flex-1 flex-wrap items-center gap-2">
                      <input name="reason" required minLength={3} maxLength={200} placeholder="سبب القبول (للسجلّ)" className={`${FIELD} h-10 min-w-0 flex-1`} />
                      <button type="submit" className="h-10 rounded-xl px-4 text-[13px] font-bold" style={SOLID}>اقبل</button>
                    </Saver>
                    <Saver action={decideAgeCorrection.bind(null, row.id, false)} className="flex flex-1 flex-wrap items-center gap-2">
                      <input name="reason" required minLength={3} maxLength={200} placeholder="سبب الرفض (يصل صاحبه)" className={`${FIELD} h-10 min-w-0 flex-1`} />
                      <button type="submit" className="h-10 rounded-xl border border-line px-4 text-[13px] font-bold" style={{ color: "var(--color-live)" }}>ارفض</button>
                    </Saver>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-3 text-[13px] text-muted">لا طلبات معلّقة.</p>
        )}
      </section>

      <section className="rounded-2xl border border-line bg-card p-4">
        <h2 className="text-[15px] font-bold">سجلّ الموافقات</h2>
        <p className="mt-1 text-[12px] text-muted">
          كلُّ منحٍ وسحبٍ للظهور صفٌّ بنصّ الموافقة ونسختها وطريقها ووقتها — المرجعُ إن اعترض أحدٌ أنّه ظهر بلا إذنه. أحدثُ خمسين، والكاملُ لكلّ حسابٍ في صفحته.
        </p>
        {consents.length ? (
          <ul className="mt-3 flex flex-col divide-y divide-line">
            {consents.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center gap-2 py-2 text-[13px]">
                {row.user ? (
                  <Link href={`/admin/u/${row.user.id}`} className="min-w-0 flex-1 truncate text-clay-ink">
                    <bdi>{row.user.name}</bdi> · {ar(row.user.memberNo)}
                  </Link>
                ) : (
                  <span className="min-w-0 flex-1 truncate text-muted">
                    حساب محذوف{row.memberNo ? ` · ${ar(row.memberNo)}` : ""}
                    {row.orphanedAt ? ` — يُكنس ${stamp(new Date(row.orphanedAt.getTime() + 365 * 86_400_000))}` : ""}
                  </span>
                )}
                <span
                  className="rounded-full px-2 py-0.5 text-[11.5px] font-bold"
                  style={
                    row.action === "GRANT"
                      ? { background: "color-mix(in srgb, #2FB36B 18%, transparent)", color: "#2FB36B" }
                      : { background: "color-mix(in srgb, var(--color-live) 18%, transparent)", color: "var(--color-live)" }
                  }
                >
                  {CONSENT_LABEL[row.action] ?? row.action}
                </span>
                <span className="text-[11.5px] text-muted">
                  نسخة {row.version} · {VIA_LABEL[row.via] ?? row.via} · {stamp(row.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-[13px] text-muted">لا موافقات بعد.</p>
        )}
      </section>

      {reviews.length ? (
        <section className="rounded-2xl border border-line bg-card p-4">
          <h2 className="text-[15px] font-bold">مراجعات العمر</h2>
          <p className="mt-1 text-[12px] text-muted">تُحسم من صفحة الحساب — هناك التاريخ لمن يحقّ له.</p>
          <ul className="mt-2 flex flex-col gap-1">
            {reviews.map((person) => (
              <li key={person.id}>
                <Link href={`/admin/u/${person.id}`} className="text-[13px] text-clay-ink">
                  <bdi>{person.name}</bdi> · {ar(person.memberNo)}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="rounded-2xl border border-line bg-card p-4">
        <h2 className="text-[15px] font-bold">من وافق على الظهور ({ar(people.length)})</h2>
        <p className="mt-1 text-[12px] text-muted">
          الترتيبُ: المرتَّبون يدوياً أوّلاً بمركزهم — اكتب رقم المركز فيقفز إليه (١ الأعلى)، ويُزاح الباقون وتبقى المراكزُ متتابعة — ثمّ
          البقيّةُ بنقاط النشاط (الحضور والنشر والتفاعل). والمراكزُ ١ و٢ و٣ تلبس تاجاً ذهبياً وفضياً ونحاسياً في البطاقة. والأصدقاءُ ومن رُفض
          طلبُه لا يرون بعضَهم، ولا يرى أحدٌ نفسَه. «إخفاء» يزيله من النتائج ويبقى يتصفّح، و«منع» يغلق الميزة عليه ويُسقط موافقتَه.
        </p>
        <ul className="mt-3 flex flex-col divide-y divide-line">
          {people.map((person) => {
            const minor = !person.birthDate || person.birthDate > adultBy;
            return (
              <li key={person.id} className="flex flex-wrap items-center gap-2 py-2 text-[13px]">
                <Link href={`/admin/u/${person.id}`} className="min-w-0 flex-1 truncate text-clay-ink">
                  <bdi>{person.name}</bdi> · {ar(person.memberNo)}
                </Link>
                {(() => {
                  const why = hiddenWhy(person, minor);
                  return why ? (
                    <span className="text-[11.5px]" style={{ color: "var(--color-live)" }}>لا يظهر — {why}</span>
                  ) : (
                    <span className="text-[11.5px]" style={{ color: "#2FB36B" }}>ظاهر</span>
                  );
                })()}
                {person.discoverBoost > 0 ? (
                  <span className="rounded-md px-1.5 py-0.5 text-[11px] font-bold" style={SOLID}>المركز {ar(person.discoverBoost)}</span>
                ) : null}
                <Saver action={setWorldRank.bind(null, person.id)} className="flex items-center gap-1">
                  <input
                    name="pos"
                    inputMode="numeric"
                    defaultValue={person.discoverBoost || ""}
                    placeholder="المركز"
                    className="h-8 w-16 rounded-lg border border-line bg-card px-2 text-[12px] text-ink outline-none focus:border-clay"
                  />
                  <button type="submit" className="h-8 rounded-lg border border-line px-2.5 text-[12px] font-bold">عيّن</button>
                </Saver>
                {person.discoverBoost > 0 ? (
                  <form action={clearWorldRank.bind(null, person.id)}>
                    <button className="rounded-lg border border-line px-2 py-1 text-[12px]">أزل الترتيب</button>
                  </form>
                ) : null}
                <form action={setWorldFlag.bind(null, person.id, "hidden", !person.discoverHidden)}>
                  <button className="rounded-lg border border-line px-2 py-1 text-[12px]">{person.discoverHidden ? "أظهر" : "إخفاء"}</button>
                </form>
                <form action={setWorldFlag.bind(null, person.id, "banned", !person.discoverBanned)}>
                  <button className="rounded-lg border border-line px-2 py-1 text-[12px]" style={person.discoverBanned ? undefined : { color: "var(--color-live)" }}>
                    {person.discoverBanned ? "ارفع المنع" : "منع"}
                  </button>
                </form>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
