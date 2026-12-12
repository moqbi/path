import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { BASE } from "@/lib/base";
import { IncognitoBox } from "./incognito";
import { prisma } from "@/lib/db";
import { createGroup, deleteGroup, savePrivacy, signOut } from "@/app/actions";
import { ScreenHeader } from "@/components/ui";
import { BookIcon, ExitIcon, LifeIcon, ShieldIcon, SparkIcon } from "@/components/icons";
import { DeleteAccount } from "@/app/me/delete";
import { DeactivateAccount } from "@/app/me/deactivate";
import { ChangeEmail } from "@/app/settings/email";
import { ChangePassword } from "@/app/settings/password";
import { Notifications } from "@/app/settings/notifications";
import { VerifyEmail } from "@/app/settings/verify-email";
import { ar } from "@/lib/format";
import { visitorsOpen } from "@/lib/place-visitors";

/**
 * الإعدادات والخصوصية: شاشةٌ واحدة بأقسامٍ تُفتح.
 *
 * ثلاثةُ أقسامٍ تُطوى — الحساب والتنبيهات والخصوصية — وبابان يخرجان
 * منها: سياسةُ الخصوصية والدعم. وأقسامٌ تُطوى لا صفحاتٌ متسلسلة:
 * الإعداد يُقرأ مرّةً ويُغيَّر نادراً، وصفحةٌ لكل بندٍ تجعل تغييرَ
 * مفتاحٍ رحلةً من ثلاث ضغطات.
 */
export default async function SettingsPage() {
  const user = await currentUser();
  if (!user) redirect("/login");

  const visitorsOn = await visitorsOpen();
  const [groups, settings, blocked] = await Promise.all([
    prisma.friendGroup.findMany({
      where: { ownerId: user.id },
      orderBy: { sortOrder: "asc" },
      include: { _count: { select: { members: true } } },
    }),
    prisma.user.findUnique({
      where: { id: user.id },
      select: {
        emailVerifiedAt: true,
        passwordHash: true,
        viewGroupId: true,
        interactGroupId: true,
        shareLocation: true,
        hideOnline: true,
        showInVisitors: true,
        findByCity: true,
        dmOpen: true,
        dmGroupId: true,
        notifyOnTag: true,
        notifyDm: true,
        notifyFriend: true,
        notifyReaction: true,
        notifyComment: true,
        notifyReplies: true,
        notifyStoreNew: true,
        notifyStoreDeals: true,
        notifyMemories: true,
        notifyNearby: true,
        quietFrom: true,
        quietTo: true,
      },
    }),
    prisma.block.count({ where: { blockerId: user.id } }),
  ]);

  const select =
    "h-11 w-full rounded-xl border border-line bg-paper px-3 text-[13px] text-ink outline-none";

  // من دخل بمزوّدٍ لا كلمةَ له: يضعها بلا قديمة، ويربط بريده بلا كلمة.
  const hasPassword = Boolean(settings?.passwordHash);

  return (
    <div className="screen">
      <ScreenHeader title="الإعدادات والخصوصية" back="/me" />

      <main className="scroll-area px-5 py-4">
        {/* ── الحساب ── */}
        <Section title="الحساب" note="بريدك وكلمتك، ومن منعتَه، وبابُ الخروج الأخير">
          <div className="flex flex-col gap-3">
            <VerifyEmail
              verified={Boolean(settings?.emailVerifiedAt)}
              hasEmail={Boolean(user.email)}
            />
            <ChangePassword hasPassword={hasPassword} />
            <ChangeEmail current={user.email} hasPassword={hasPassword} />

            <Link
              href="/settings/blocked"
              className="flex items-center justify-between rounded-2xl border border-line bg-card p-4"
            >
              <span className="text-[13.5px] font-semibold">قائمة الحظر</span>
              <span className="text-[12px] text-muted">{ar(blocked)} محظور</span>
            </Link>

            {/* الأجهزة وسجلّ الدخول (القاعدة ٥٤٠). */}
            <Link
              href="/settings/security"
              className="flex items-center justify-between rounded-2xl border border-line bg-card p-4"
            >
              <span className="text-[13.5px] font-semibold">الأجهزة وسجل الدخول</span>
              <span className="text-[12px] text-muted">من دخل حسابك ومتى</span>
            </Link>

            {/* الخروجُ هنا — صار «أنا» أقراصاً بجانب الاسم (القاعدة ٣٢٢). */}
            <form action={signOut}>
              <button
                type="submit"
                className="flex w-full items-center justify-between rounded-2xl border border-line bg-card p-4 text-right"
              >
                <span className="text-[13.5px] font-semibold">تسجيل الخروج</span>
                <ExitIcon size={18} />
              </button>
            </form>

            {/* حذف الحساب هنا يُبحث عنه، لا في أسفل الملف. */}
            <DeactivateAccount hasPassword={hasPassword} answer={user.email ?? user.name} hasEmail={Boolean(user.email)} />
            <DeleteAccount hasPassword={hasPassword} answer={user.email ?? user.name} hasEmail={Boolean(user.email)} />
          </div>
        </Section>

        {/* ── التنبيهات ── */}
        <Section title="التنبيهات" note="ما يصل جهازك، ومتى يسكت">
          <Notifications
            prefs={{
              on: {
                notifyDm: settings?.notifyDm !== false,
                notifyFriend: settings?.notifyFriend !== false,
                notifyOnTag: settings?.notifyOnTag !== false,
                notifyReaction: settings?.notifyReaction !== false,
                notifyComment: settings?.notifyComment !== false,
                notifyReplies: settings?.notifyReplies !== false,
                notifyStoreNew: settings?.notifyStoreNew !== false,
                notifyStoreDeals: settings?.notifyStoreDeals !== false,
                notifyMemories: settings?.notifyMemories !== false,
                // مطفأٌ حتى يُفعَّل (القاعدة ٢٨٢).
                notifyNearby: settings?.notifyNearby === true,
              },
              quietFrom: settings?.quietFrom ?? null,
              quietTo: settings?.quietTo ?? null,
            }}
          />
        </Section>

        {/* ── الخصوصية ── */}
        <Section title="الخصوصية" note="من يرى، ومن يتفاعل، وأين أنت">
          <form action={savePrivacy} className="mb-4 flex flex-col gap-3">
            <div className="rounded-2xl border border-line bg-card p-4">
              <label className="mb-2 block text-[13.5px] font-semibold">
                من يمكنه رؤية لحظاتي؟
              </label>
              <p className="mb-2.5 text-[11.5px] leading-relaxed text-muted">
                الافتراضي لكل لحظة جديدة. تقدر تغيّره لكل لحظة عند نشرها.
              </p>
              <select
                name="viewGroupId"
                defaultValue={settings?.viewGroupId ?? ""}
                className={select}
              >
                <option value="">كل أصدقائي</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name} ({ar(group._count.members)})
                  </option>
                ))}
              </select>
            </div>

            <div className="rounded-2xl border border-line bg-card p-4">
              <label className="mb-2 block text-[13.5px] font-semibold">
                من يمكنه التفاعل معك؟
              </label>
              <p className="mb-2.5 text-[11.5px] leading-relaxed text-muted">
                التفاعل والتعليق على لحظاتك. الخادم يفحصه، لا إخفاء الأزرار.
              </p>
              <select
                name="interactGroupId"
                defaultValue={settings?.interactGroupId ?? ""}
                className={select}
              >
                <option value="">كل أصدقائي</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name} ({ar(group._count.members)})
                  </option>
                ))}
              </select>
            </div>

            {/* من يراسلني على الخاص (القاعدة ٣٨٥). */}
            <div className="rounded-2xl border border-line bg-card p-4">
              <label className="mb-1.5 block text-[13.5px] font-semibold" htmlFor="dmChoice">
                من يمكنه مراسلتي على الخاص؟
              </label>
              <p className="mb-2.5 text-[11.5px] leading-relaxed text-muted">
                «لا أحد» يقفل خاصّك، ومن يحاول يُقال له إنّه مقفل.
              </p>
              <select
                id="dmChoice"
                name="dmChoice"
                defaultValue={settings?.dmOpen === false ? "off" : settings?.dmGroupId ?? ""}
                className={select}
              >
                <option value="">كل أصدقائي</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name} ({ar(group._count.members)})
                  </option>
                ))}
                <option value="off">لا أحد — الخاص مقفل</option>
              </select>
            </div>

            <label className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-card p-4">
              <span className="min-w-0">
                <span className="block text-[13.5px] font-semibold">إظهار موقعي</span>
                <span className="block text-[11.5px] text-muted">
                  مطفأً تُنشر المدينة وحدها بلا اسم المكان ولا إحداثياته
                </span>
              </span>
              <input
                name="shareLocation"
                type="checkbox"
                defaultChecked={settings?.shareLocation !== false}
                className="h-6 w-6 shrink-0 accent-[#f6b93b]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-card p-4">
              <span className="min-w-0 grow">
                <span className="block text-[13.5px] font-semibold">وضع التخفي — آثار+</span>
                <span className="mt-0.5 block text-[11.5px] text-muted">
                  لا يظهر لأصدقائك إن كنت متصلاً ولا آخر ظهورك
                </span>
              </span>
              <IncognitoBox initial={settings?.hideOnline === true} isPlus={user.isPlus || user.isLite} />
            </label>

            {/* «يلقاني أهل مدينتي» (القاعدة ٥٣٣): «من حولك» في التطبيق يُري من في المدينة وفعّله. */}
            <label className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-card p-4">
              <input type="hidden" name="findByCityField" value="1" />
              <span className="min-w-0 grow">
                <span className="block text-[13.5px] font-semibold">يلقاني أهل مدينتي</span>
                <span className="mt-0.5 block text-[11.5px] text-muted">
                  تظهر في «من حولك» لمن في مدينتك وفعّل هذا الخيار — المدينةُ من موقع جهازك، بلا موضعك
                </span>
              </span>
              <input name="findByCity" type="checkbox" defaultChecked={settings?.findByCity === true} className="h-6 w-6 shrink-0 accent-[#f6b93b]" />
            </label>

            {/* «إظهاري في من زار الموقع» (القاعدة ٤٨٥) — يظهر ما دامت الخاصيّةُ مفتوحةً من اللوحة. */}
            {visitorsOn ? (
              <label className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-card p-4">
                <input type="hidden" name="showInVisitorsField" value="1" />
                <span className="min-w-0 grow">
                  <span className="block text-[13.5px] font-semibold">إظهاري في من زار الموقع</span>
                  <span className="mt-0.5 block text-[11.5px] text-muted">
                    من يفتح مكاناً زرته اليوم يرى وجهك واسمك
                  </span>
                </span>
                <input
                  name="showInVisitors"
                  type="checkbox"
                  defaultChecked={settings?.showInVisitors !== false}
                  className="h-6 w-6 shrink-0 accent-[#f6b93b]"
                />
              </label>
            ) : null}

            <button
              type="submit"
              className="brand-gradient rounded-xl text-[14.5px] font-bold"
              style={{ height: 50, color: "var(--color-on-brand)" }}
            >
              احفظ
            </button>
          </form>

          <h3 className="mb-2 text-[13.5px] font-bold">تصنيفات أصدقائك</h3>
          <p className="mb-3 text-[11.5px] leading-relaxed text-muted">
            التصنيف لك وحدك: من صنّفته «عائلة» لا يرى تصنيفك ولا يراه غيرك.
          </p>

          {/* إنشاءُ التصنيف لآثار+ (القاعدة ٥٧٩) — وما بُني قبلُ يبقى يعمل. */}
          {user.isPlus ? (
          <form action={createGroup} className="mb-3 flex gap-2">
              <input
                name="name"
                required
                maxLength={20}
                placeholder="اسم التصنيف (العائلة، الزملاء…)"
                className="h-11 min-w-0 grow rounded-xl border border-line bg-card px-3.5 text-[13px] text-ink outline-none focus:border-clay"
              />
              <button
                type="submit"
                className="h-11 shrink-0 rounded-xl px-4 text-[13px] font-bold"
                style={{ background: "var(--color-clay)", color: "var(--color-on-brand)" }}
              >
                أضف
              </button>
            </form>
          ) : (
            <a href={`${BASE}/subscribe`} className="mb-3 block rounded-xl px-3.5 py-3 text-[12.5px] leading-relaxed" style={{ background: "var(--color-clay-soft)" }}>
              إنشاء التصنيفات وإضافة الأصدقاء إليها لمشتركي آثار+ — تصنيفاتك الحالية تبقى تشتغل.
            </a>
          )}

          <div className="flex flex-col gap-2">
            {groups.length === 0 ? (
              <p className="rounded-2xl border border-line bg-card px-4 py-5 text-center text-[12.5px] text-muted">
                لا تصنيفات بعد.
              </p>
            ) : null}
            {groups.map((group) => (
              <div
                key={group.id}
                className="flex items-center gap-3 rounded-2xl border border-line bg-card p-3"
              >
                <span className="min-w-0 grow">
                  <span className="block text-[13.5px] font-semibold">{group.name}</span>
                  <span className="block text-[11.5px] text-muted">
                    {ar(group._count.members)} من أصدقائك
                  </span>
                </span>
                <form action={deleteGroup.bind(null, group.id)}>
                  <button
                    type="submit"
                    className="h-10 rounded-xl border border-line px-3 text-[12px] font-semibold"
                    style={{ color: "var(--color-live)" }}
                  >
                    حذف
                  </button>
                </form>
              </div>
            ))}
          </div>
        </Section>

        {/* ── بابان يخرجان من الإعدادات ── */}
        {/*
           الوثيقتان صفحتان في التطبيق نفسه لا رابطٌ إلى نطاقٍ خارجيّ:
           بلا بيئةٍ مضبوطة كان الصفّان يختفيان تماماً — والمتجران
           يشترطان أن يجدهما المستخدم.
        */}
        <Link
          href="/legal/privacy"
          className="mb-3 flex items-center justify-between rounded-2xl border border-line bg-card p-4"
        >
          <span>
            <span className="block text-[13.5px] font-semibold">سياسة الخصوصية</span>
            <span className="block text-[11.5px] text-muted">ما نجمعه وما لا نجمعه</span>
          </span>
          <span className="shrink-0 text-clay-ink">
            <BookIcon size={18} />
          </span>
        </Link>

        <Link
          href="/legal/terms"
          className="mb-3 flex items-center justify-between rounded-2xl border border-line bg-card p-4"
        >
          <span>
            <span className="block text-[13.5px] font-semibold">شروط الاستخدام</span>
            <span className="block text-[11.5px] text-muted">ما لك وما عليك في آثار</span>
          </span>
          <span className="shrink-0 text-clay-ink">
            <BookIcon size={18} />
          </span>
        </Link>

        <Link
          href="/settings/support"
          className="mb-6 flex items-center justify-between rounded-2xl border border-line bg-card p-4"
        >
          <span>
            <span className="block text-[13.5px] font-semibold">الدعم الفني — تواصل معنا</span>
            <span className="block text-[11.5px] text-muted">
              مشكلة أو اقتراح أو بلاغ — نردّ عليك داخل التطبيق
            </span>
          </span>
          <span className="shrink-0 text-clay-ink">
            <LifeIcon size={18} />
          </span>
        </Link>

        {/* فريقُ التجربة — نموذجُ `/beta` في الموقع نفسه، من داخل التطبيق. */}
        <Link
          href="/settings/beta"
          className="-mt-3 mb-6 flex items-center justify-between rounded-2xl border border-line bg-card p-4"
        >
          <span>
            <span className="block text-[13.5px] font-semibold">انضم إلى فريق التجارب</span>
            <span className="block text-[11.5px] text-muted">
              جرّب النسخ الجديدة قبل الجميع عبر TestFlight أو Google Play
            </span>
          </span>
          <span className="shrink-0 text-clay-ink">
            <SparkIcon size={18} />
          </span>
        </Link>

        <p className="flex items-center justify-center gap-2 pb-4 text-[11.5px] text-ground-ink">
          <ShieldIcon size={15} />
          ما يُنشر لأصدقائك لا يخرج عنهم.
        </p>

        {/* رقمُ البناء للدعم، يُكتب وقت البناء (القاعدة ٣٠٨). */}
        <p dir="ltr" className="latin select-text pb-4 text-center text-[11px] text-ground-ink">
          ATHAR Moments · web {process.env.NEXT_PUBLIC_BUILD}
        </p>
      </main>
    </div>
  );
}

/** قسمٌ يُطوى: عنوانه وسطرُ وصفٍ تحته، وما فيه يُفتح بضغطة. */
function Section({
  title,
  note,
  children,
}: {
  title: string;
  note: string;
  children: React.ReactNode;
}) {
  return (
    <details className="mb-3 overflow-hidden rounded-2xl border border-line bg-paper">
      <summary className="flex cursor-pointer list-none items-center justify-between p-4">
        <span className="min-w-0">
          <span className="block text-[14.5px] font-bold">{title}</span>
          <span className="block text-[11.5px] text-muted">{note}</span>
        </span>
        <span className="shrink-0 text-[11.5px] text-clay-ink">افتح</span>
      </summary>
      <div className="border-t border-line p-4">{children}</div>
    </details>
  );
}
