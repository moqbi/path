import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { ScreenHeader } from "@/components/ui";
import { ar, relative, timeOfDay } from "@/lib/format";
import { linkedAccounts } from "@/lib/linked";
import { resetTotp, reviewAge, setOpenAccount, setUserTag, toggleUserBadge } from "@/app/actions";
import { ageOn } from "@athar/shared";
import { Saver } from "../../saver";
import { TagPill } from "@/components/ui";
import { coinText } from "@/lib/format";
import { Suspend } from "../../suspend";
import { PlusGrant } from "../../plus";
import { CoinsGrant } from "../../coins";
import { AdminEmail } from "../../email";
import { FixButton } from "./fix";
import { ProfileTools } from "./profile-tools";
import { SITE_URL } from "@/lib/site-url";

export const metadata: Metadata = { title: "حساب · لوحة التحكم" };

/** قسمٌ بعنوانه — بطاقةٌ واحدة لكلّ شأن، لا جدارٌ واحد يُمرَّر (القاعدة ٤٢٩). */
function Section({ title, hint, children, open = true }: { title: string; hint?: string; children: React.ReactNode; open?: boolean }) {
  return (
    <details open={open} className="mb-3 rounded-2xl border border-line bg-card">
      <summary className="cursor-pointer px-4 py-3 text-[13.5px] font-bold">{title}</summary>
      <div className="border-t border-line px-4 py-3">
        {hint ? <p className="mb-2 text-[11px] leading-relaxed text-faint">{hint}</p> : null}
        {children}
      </div>
    </details>
  );
}

function Row({ label, value }: { label: React.ReactNode; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1 text-[12.5px]">
      <span className="shrink-0 text-muted">{label}</span>
      <span className="min-w-0 truncate text-left font-semibold">{value}</span>
    </div>
  );
}

const when = (date: Date | null | undefined) =>
  date ? `${date.toLocaleDateString("ar-SA-u-ca-gregory")} · ${timeOfDay(date)}` : "—";

export default async function ModeratedProfile({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const viewer = await currentUser();
  if (!viewer) redirect("/login");
  // له صلاحيةٌ ولم يتحقّق بعد: التحقّقُ الثنائيّ قبل اللوحة (القاعدة ٤٩٣).
  if (viewer.panelPending) redirect("/login/verify");
  /*
    صفحةُ الحساب لمن يدير الحسابات (المالك وممنوحُ اللوحة كلّها) ولمن يملك الإشراف.
    ولا لحظاتَ فيها (القاعدة ٤٥٤): الإشرافُ على المحتوى يجري حيث يُقرأ (القاعدة ١١٤).
  */
  const owner = viewer.role === "ADMIN";
  const manager = owner || viewer.adminScope === "ALL";
  if (!manager && !viewer.canModerate) notFound();

  const person = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      memberNo: true,
      name: true,
      handle: true,
      email: true,
      emailVerifiedAt: true,
      passwordHash: true,
      totpSecret: true,
      city: true,
      lastCity: true,
      bio: true,
      role: true,
      birthDate: true,
      ageSource: true,
      ageReview: true,
      appleAgeLow: true,
      appleAgeHigh: true,
      discoverOn: true,
      discoverAt: true,
      discoverHidden: true,
      discoverBanned: true,
      discoverConsents: { orderBy: { createdAt: "desc" }, take: 10, select: { id: true, action: true, version: true, via: true, createdAt: true } },
      avatarMediaId: true,
      coverMediaId: true,
      createdAt: true,
      lastSeenAt: true,
      coins: true,
      isPlus: true,
      plusUntil: true,
      plusGiftUntil: true,
      plusEndedAt: true,
      isOpen: true,
      tagId: true,
      tag: true,
      suspendedUntil: true,
      suspendedReason: true,
      notifyDm: true,
      notifyComment: true,
      notifyReplies: true,
      notifyReaction: true,
      invitedBy: { select: { id: true, name: true, memberNo: true } },
      identities: { select: { provider: true } },
      devices: { select: { platform: true, createdAt: true, seenAt: true }, orderBy: { seenAt: "desc" } },
      _count: {
        select: {
          moments: true,
          comments: true,
          stories: true,
          friendshipsSent: { where: { status: "ACCEPTED" } },
          friendshipsReceived: { where: { status: "ACCEPTED" } },
          invitees: true,
          reportsAgainst: true,
          blocksGot: true,
        },
      },
    },
  });
  if (!person) notFound();

  const now = new Date();
  const [badges, held] = await Promise.all([
    prisma.badge.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true, name: true, mediaId: true, color: true } }),
    prisma.userBadge.findMany({ where: { userId: id }, select: { badgeId: true } }),
  ]);
  const holds = new Set(held.map((row) => row.badgeId));
  const [tags, purchases, stickerBuys, topUps, grants, plusSent, plusGot, giftsSent, sessions, access, tickets, billing, blocked, blockers, friendRows] =
    await Promise.all([
      prisma.tag.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
      prisma.purchase.findMany({
        where: { userId: id },
        orderBy: { createdAt: "desc" },
        take: 40,
        select: {
          id: true, paidCoins: true, createdAt: true, expiresAt: true,
          item: { select: { name: true, kind: true } },
          giftedBy: { select: { id: true, name: true, memberNo: true } },
        },
      }),
      prisma.stickerPurchase.findMany({
        where: { userId: id },
        orderBy: { createdAt: "desc" },
        select: { id: true, paidCoins: true, createdAt: true, pack: { select: { name: true } }, giftedBy: { select: { name: true, memberNo: true } } },
      }),
      prisma.coinTopUp.findMany({ where: { userId: id }, orderBy: { createdAt: "desc" }, take: 20, select: { id: true, coins: true, paidHalalas: true, source: true, createdAt: true } }),
      prisma.coinGrant.findMany({ where: { userId: id }, orderBy: { createdAt: "desc" }, take: 20, select: { id: true, coins: true, note: true, invites: true, createdAt: true } }),
      prisma.plusGift.findMany({ where: { giverId: id }, orderBy: { createdAt: "desc" }, take: 20, select: { id: true, plan: true, status: true, createdAt: true, recipient: { select: { id: true, name: true, memberNo: true } } } }),
      prisma.plusGift.findMany({ where: { recipientId: id }, orderBy: { createdAt: "desc" }, take: 20, select: { id: true, plan: true, status: true, createdAt: true, giver: { select: { id: true, name: true, memberNo: true } } } }),
      prisma.purchase.findMany({
        where: { giftedById: id },
        orderBy: { createdAt: "desc" },
        take: 20,
        select: { id: true, paidCoins: true, createdAt: true, item: { select: { name: true } }, user: { select: { id: true, name: true, memberNo: true } } },
      }),
      prisma.refreshToken.findMany({
        where: { userId: id },
        orderBy: { createdAt: "desc" },
        take: 200,
        select: { family: true, device: true, createdAt: true, revokedAt: true, expiresAt: true },
      }),
      prisma.accessEvent.findMany({ where: { userId: id }, orderBy: { lastAt: "desc" }, take: 8, select: { ip: true, device: true, firstAt: true, lastAt: true, hits: true } }),
      prisma.supportTicket.findMany({ where: { userId: id }, orderBy: { createdAt: "desc" }, take: 5, select: { id: true, body: true, createdAt: true, reply: true } }).catch(() => [] as { id: string; body: string; createdAt: Date; reply: string | null }[]),
      prisma.billingEvent.findMany({ where: { appUserId: id }, orderBy: { at: "desc" }, take: 10, select: { type: true, at: true } }).catch(() => [] as { type: string; at: Date }[]),
      /* الحظرُ في الاتجاهين (القاعدة ٢٤): من حظرهم هو، ومن حظروه — بأسمائهم وروابط صفحاتهم. */
      prisma.block.findMany({
        where: { blockerId: id },
        orderBy: { createdAt: "desc" },
        take: 100,
        select: { createdAt: true, blocked: { select: { id: true, name: true, memberNo: true } } },
      }),
      prisma.block.findMany({
        where: { blockedId: id },
        orderBy: { createdAt: "desc" },
        take: 100,
        select: { createdAt: true, blocker: { select: { id: true, name: true, memberNo: true } } },
      }),
      /* أصدقاؤه (القاعدة ٤٨٣): من يستعيد حسابَه بلا بريدٍ يُثبت ملكيّتَه بذكر أسماءٍ في دائرته —
         والمشرفُ يقابلها هنا. الصداقةُ المقبولة وحدها، لا المتابعةُ (القاعدة ٢٦٣). */
      prisma.friendship.findMany({
        where: { status: "ACCEPTED", follow: false, OR: [{ requesterId: id }, { addresseeId: id }] },
        select: {
          requesterId: true, acceptedAt: true, createdAt: true,
          requester: { select: { id: true, name: true, handle: true, memberNo: true } },
          addressee: { select: { id: true, name: true, handle: true, memberNo: true } },
        },
      }),
    ]);
  /* المحادثاتُ الخاصّة (القاعدة ٥٠٠): أطرافٌ وأعدادٌ للمالك وحده — لا نصَّ هنا. */
  const conversations = owner
    ? (
        await prisma.conversation.findMany({
          where: { OR: [{ aId: id }, { bId: id }] },
          orderBy: { updatedAt: "desc" },
          take: 100,
          select: {
            id: true,
            aId: true,
            updatedAt: true,
            a: { select: { id: true, name: true, memberNo: true } },
            b: { select: { id: true, name: true, memberNo: true } },
            _count: { select: { messages: true } },
          },
        })
      )
        .filter((row) => row._count.messages > 0)
        .map((row) => ({ id: row.id, updatedAt: row.updatedAt, count: row._count.messages, other: row.aId === id ? row.b : row.a }))
    : [];

  const friends = friendRows
    .map((row) => ({ who: row.requesterId === id ? row.addressee : row.requester, since: row.acceptedAt ?? row.createdAt }))
    .sort((a, b) => a.who.name.localeCompare(b.who.name, "ar"));

  /*
    الجلساتُ عائلات (القاعدة ٤٢٨): كلُّ دخولٍ عائلةٌ تُدوَّر توكناتُها. الحيّةُ ما فيها توكنٌ
    غيرُ مُبطَل ولا منتهٍ، والمنتهيةُ تقول متى انتهت — خروجٌ بيده، أو إلغاءٌ من الخادم.
  */
  const families = new Map<string, { device: string | null; started: Date; last: Date; alive: boolean; endedAt: Date | null }>();
  for (const token of sessions) {
    const row = families.get(token.family) ?? { device: token.device, started: token.createdAt, last: token.createdAt, alive: false, endedAt: null };
    if (token.createdAt < row.started) row.started = token.createdAt;
    if (token.createdAt > row.last) row.last = token.createdAt;
    if (!token.revokedAt && token.expiresAt > now) row.alive = true;
    if (token.revokedAt && (!row.endedAt || token.revokedAt > row.endedAt)) row.endedAt = token.revokedAt;
    families.set(token.family, row);
  }
  const familyRows = [...families.values()].sort((a, b) => b.last.getTime() - a.last.getTime()).slice(0, 8);

  /*
    المشاكلُ تُقرأ من الصفوف لا تُخمَّن: ما يمنع التنبيه، وما يمنع الدخول، وما أخرجه.
  */
  /*
    وكلُّ مشكلةٍ معها حلُّها (القاعدة ٤٣٦): زرٌّ يفعل ما يُفعل من هنا، وما لا يُحلّ إلا عند صاحبه
    يُقال ما يفعله هو، ومعه «راسله» من حساب الإدارة (القاعدة ٣١٧) ليُقال له.
  */
  type Fix = { act: string; label: string };
  type Problem = { text: string; fixes?: Fix[]; tell?: string; link?: { href: string; label: string } };
  const problems: Problem[] = [];
  if (person.suspendedUntil && person.suspendedUntil > now)
    problems.push({ text: `موقوف حتى ${when(person.suspendedUntil)}${person.suspendedReason ? ` — ${person.suspendedReason}` : ""}`, fixes: [{ act: "unsuspend", label: "ارفع الإيقاف" }] });
  if (person.devices.length === 0)
    problems.push({ text: "لا جهاز مسجّل للتنبيهات — لم يسمح بالتنبيهات أو لم يدخل من الجوّال", tell: "يفتح إعدادات الجهاز ← آثار ← الإشعارات ويُفعّلها، ثمّ يفتح التطبيق مرّة" });
  if (person.email && !person.emailVerifiedAt)
    problems.push({ text: "البريد غير مؤكَّد — لا يستعيد حسابه به", fixes: [{ act: "sendVerify", label: "أرسل رابط التأكيد" }, { act: "verify", label: "اعتبره مؤكَّداً" }] });
  if (!person.email && !person.passwordHash && person.identities.length <= 1)
    problems.push({ text: "لا بريد ولا كلمة مرور — بابُه الوحيد مزوّدُه، فإن فقده فقد الحساب", tell: "يربط بريداً من الإعدادات ← الحساب، أو يضع كلمة مرور" });
  if (![...families.values()].some((row) => row.alive))
    problems.push({ text: "لا جلسة حيّة على أيّ جهاز — خرج أو أُخرج، فيحتاج أن يدخل من جديد", fixes: person.email ? [{ act: "sendReset", label: "أرسل رابط ضبط كلمة المرور" }] : undefined, tell: "يدخل من جديد بالطريقة التي سجّل بها" });
  const lostRecently = familyRows.filter((row) => !row.alive && row.endedAt && now.getTime() - row.endedAt.getTime() < 14 * 86_400_000);
  if (lostRecently.length > 0)
    problems.push({ text: `انتهت ${ar(lostRecently.length)} جلسة في أسبوعين — آخرها ${when(lostRecently[0].endedAt)}`, fixes: [{ act: "endSessions", label: "أبطل كلّ جلساته" }], tell: "إن كان يخرج وحده: يحدّث التطبيق من المتجر" });
  if (!person.lastSeenAt || now.getTime() - person.lastSeenAt.getTime() > 14 * 86_400_000)
    problems.push({ text: `لم يظهر منذ ${person.lastSeenAt ? relative(person.lastSeenAt) : "التسجيل"}` });
  if (access.length === 0)
    problems.push({ text: "لم يصل إلى الخادم طلبٌ موثَّقٌ منه بعد — إن قال «network request failed» فالطلبُ لا يخرج من جهازه أو شبكته", tell: "يجرّب شبكةً أخرى (واي فاي/بيانات)، ويطفئ VPN أو حاجب الإعلانات، ويحدّث التطبيق" });
  if (person._count.reportsAgainst > 0)
    problems.push({ text: `بلاغات عليه: ${ar(person._count.reportsAgainst)}`, link: { href: "/admin?s=inbox&v=reports", label: "افتح البلاغات" } });
  const chatHref = SITE_URL ? `${SITE_URL}/app/u/${person.id}` : null;

  const plusLive = person.isPlus && person.plusUntil && person.plusUntil > now;

  const { linked, crowded } = await linkedAccounts(id);

  return (
    <div className="screen">
      <ScreenHeader title="حساب" back="/admin?s=users" />

      <main className="scroll-area admin-narrow px-5 pb-10 pt-4">
        <div className="mb-3 rounded-2xl border border-line bg-card p-4">
          <p className="flex items-center gap-2 text-[16px] font-bold">
            <bdi>{person.name}</bdi>
            <TagPill tag={person.tag} size={11} />
          </p>
          <p className="mt-0.5 text-[12px] text-muted">
            عضو رقم {ar(person.memberNo)}
            {person.handle ? <> · <bdi dir="ltr">@{person.handle}</bdi></> : null}
          </p>
          <p dir="ltr" className="text-right text-[11.5px] text-faint">{person.email ?? "بلا بريد"}</p>
          {person.bio ? <p dir="auto" className="mt-2 text-[12.5px] leading-relaxed text-ink-2">{person.bio}</p> : null}
          <div className="mt-3 grid grid-cols-4 gap-1.5 text-center">
            {[
              ["الرصيد", coinText(person.coins)],
              ["لحظات", ar(person._count.moments)],
              ["أصدقاء", ar(friends.length)],
              ["دعا", ar(person._count.invitees)],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl py-2" style={{ background: "var(--color-chip)" }}>
                <div className="text-[13.5px] font-bold">{value}</div>
                <div className="text-[10.5px] text-muted">{label}</div>
              </div>
            ))}
          </div>
        </div>

        <Section title={problems.length ? `مشاكل (${ar(problems.length)})` : "مشاكل"} hint="ما يُقرأ من صفوفه: التنبيه والدخول والجلسات. بدايةُ مساعدته من هنا.">
          {problems.length === 0 ? (
            <p className="text-[12.5px] text-muted">لا شيء ظاهر.</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {problems.map((problem) => (
                <li key={problem.text} className="rounded-xl px-3 py-2 text-[12.5px] leading-relaxed" style={{ background: "var(--color-live-soft)", color: "var(--color-ink)" }}>
                  <p>{problem.text}</p>
                  {problem.tell ? <p className="mt-1 text-[11.5px] text-ink-2">الحلّ عنده: {problem.tell}</p> : null}
                  {problem.fixes?.length || problem.link || (problem.tell && chatHref) ? (
                    <div className="mt-2 flex flex-wrap items-start gap-1.5">
                      {problem.fixes?.map((fix) => <FixButton key={fix.act} userId={person.id} act={fix.act} label={fix.label} />)}
                      {problem.link ? (
                        <Link href={problem.link.href} className="rounded-full border border-line px-3 py-1 text-[11.5px] font-bold">
                          {problem.link.label}
                        </Link>
                      ) : null}
                      {problem.tell && chatHref ? (
                        <a href={chatHref} target="_blank" rel="noreferrer" className="rounded-full border border-line px-3 py-1 text-[11.5px] font-bold">
                          راسله من حساب الإدارة
                        </a>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="الحساب">
          <Row label="سجّل" value={when(person.createdAt)} />
          <Row label="آخر ظهور" value={person.lastSeenAt ? `${relative(person.lastSeenAt)} — ${when(person.lastSeenAt)}` : "لم يفتح التطبيق"} />
          <Row label="المدينة" value={person.city ?? person.lastCity ?? "—"} />
          <Row label="الدخول" value={[person.passwordHash ? "كلمة مرور" : null, ...person.identities.map((row) => row.provider)].filter(Boolean).join(" · ") || "—"} />
          <Row label="البريد" value={person.email ? (person.emailVerifiedAt ? "مؤكَّد" : "غير مؤكَّد") : "لا بريد"} />
          <Row label="آثار+" value={plusLive ? `مشترك حتى ${when(person.plusUntil)}${person.plusGiftUntil && person.plusGiftUntil > now ? " (بهدية)" : ""}` : person.plusEndedAt ? `انتهى ${when(person.plusEndedAt)}` : "غير مشترك"} />
          <Row label="الحساب" value={person.isOpen ? "مفتوح" : "عادي"} />
          <Row label="دعاه" value={person.invitedBy ? <Link href={`/admin/u/${person.invitedBy.id}`} className="text-clay-ink"><bdi>{person.invitedBy.name}</bdi> · {ar(person.invitedBy.memberNo)}</Link> : "—"} />
          <Row label="تعليقات · قصص" value={`${ar(person._count.comments)} · ${ar(person._count.stories)}`} />
          <Row label="حظرهم · حظروه" value={`${ar(blocked.length)} · ${ar(person._count.blocksGot)}`} />
        </Section>

        {person.role !== "ADMIN" || owner ? (
          <Section
            title="الصورة والاسم"
            hint="لصورةٍ أو اسمٍ مخالف: الصورةُ والغلافُ يُستبدلان بصورةٍ تقول لصاحبها إنّها أُزيلت لمخالفتها، والاسمُ والمعرّفُ يُكتبان من جديد. كلُّ تغييرٍ سطرٌ في سجلّ الإشراف بما كان قبله."
            open={false}
          >
            <ProfileTools
              userId={person.id}
              memberNo={person.memberNo}
              name={person.name}
              handle={person.handle}
              bio={person.bio}
              avatarId={person.avatarMediaId}
              coverId={person.coverMediaId}
            />
          </Section>
        ) : null}

        <Section title={`الحظر (${ar(blocked.length)} · ${ar(blockers.length)})`} open={false} hint="من حظرهم هذا الحساب، ومن حظره. والحظرُ في الاتجاهين يقطع الرؤية والتفاعل والمحادثة.">
          <p className="mb-1 text-[12px] font-semibold">حظرهم</p>
          {blocked.length === 0 ? <p className="mb-2 text-[12px] text-muted">لا أحد.</p> : blocked.map((row) => (
            <Row
              key={row.blocked.id}
              label={<Link href={`/admin/u/${row.blocked.id}`} className="text-clay-ink"><bdi>{row.blocked.name}</bdi> · {ar(row.blocked.memberNo)}</Link>}
              value={when(row.createdAt)}
            />
          ))}
          <p className="mb-1 mt-2 text-[12px] font-semibold">حظروه</p>
          {blockers.length === 0 ? <p className="text-[12px] text-muted">لا أحد.</p> : blockers.map((row) => (
            <Row
              key={row.blocker.id}
              label={<Link href={`/admin/u/${row.blocker.id}`} className="text-clay-ink"><bdi>{row.blocker.name}</bdi> · {ar(row.blocker.memberNo)}</Link>}
              value={when(row.createdAt)}
            />
          ))}
        </Section>

        <Section title="العمر واكتشف العالم" open={false} hint="القاعدة ٥٠١: تاريخُ الميلاد يُكتب مرّةً ولا يظهر لأحد. تصحيحُه ومراجعتُه هنا بسببٍ يُكتب في السجلّ بلا التاريخ.">
          <Row label="تاريخ الميلاد" value={manager ? (person.birthDate ? person.birthDate.toISOString().slice(0, 10) : "لم يُكتب") : person.birthDate ? "مسجّل" : "لم يُكتب"} />
          {manager && person.birthDate ? <Row label="العمر" value={ar(ageOn(person.birthDate))} /> : null}
          <Row label="المصدر" value={{ SELF: "تصريحه", APPLE: "آبل", ADMIN: "الإدارة" }[person.ageSource ?? ""] ?? "—"} />
          {person.appleAgeLow != null || person.appleAgeHigh != null ? (
            <Row label="نطاق آبل" value={`${person.appleAgeLow ?? "؟"} – ${person.appleAgeHigh ?? "؟"}`} />
          ) : null}
          <Row label="مراجعة عمر" value={person.ageReview ? "معلّقة" : "لا"} />
          <Row label="الظهور" value={person.discoverOn ? `مفعّل منذ ${when(person.discoverAt)}` : "مطفأ"} />
          <Row label="إدارياً" value={[person.discoverHidden ? "مخفيّ" : null, person.discoverBanned ? "ممنوع" : null].filter(Boolean).join(" · ") || "—"} />
          {person.discoverConsents.length ? (
            <>
              <p className="mb-1 mt-2 text-[12px] font-semibold">سجلّ الموافقات</p>
              {person.discoverConsents.map((row) => (
                <Row key={row.id} label={`${{ GRANT: "منح", WITHDRAW: "سحب", REVOKED: "سقطت" }[row.action] ?? row.action} · ${row.version} · ${row.via}`} value={when(row.createdAt)} />
              ))}
            </>
          ) : null}
          {manager ? (
            <Saver action={reviewAge.bind(null, person.id)} className="mt-3 flex flex-col gap-2">
              <label className="flex flex-col gap-1 text-[12px] font-semibold">
                تصحيح تاريخ الميلاد (اختياري)
                <input name="birth" type="date" className="h-10 rounded-xl border border-line bg-card px-3 text-[13px]" />
              </label>
              <input name="reason" required minLength={3} maxLength={200} placeholder="السبب — مثل: طلب تصحيح برقم تذكرة" className="h-10 rounded-xl border border-line bg-card px-3 text-[13px]" />
              <label className="flex items-center gap-2 text-[12px]">
                <input type="checkbox" name="keep" defaultChecked={person.ageReview} /> إبقاء المراجعة معلّقة (يغلق الاكتشاف)
              </label>
              <button type="submit" className="h-10 rounded-xl bg-ink text-[13px] font-bold text-paper">احفظ المراجعة</button>
            </Saver>
          ) : null}
        </Section>

        <Section
          title={`الأصدقاء (${ar(friends.length)})`}
          open={false}
          hint="للتحقّق من ملكيّة الحساب: من فقد بريدَه يذكر أسماءً في دائرته، فتُقابَل هنا. بالترتيب الأبجديّ، ومعها الرقمُ والمعرّف ومنذ متى."
        >
          {friends.length === 0 ? <p className="text-[12px] text-muted">لا أصدقاء.</p> : friends.map(({ who, since }) => (
            <Row
              key={who.id}
              label={
                <Link href={`/admin/u/${who.id}`} className="text-clay-ink">
                  <bdi>{who.name}</bdi> · {ar(who.memberNo)}
                  {who.handle ? <span className="text-muted"> · <bdi dir="ltr">@{who.handle}</bdi></span> : null}
                </Link>
              }
              value={when(since)}
            />
          ))}
        </Section>

        {owner ? (
          <Section
            title={`المحادثات الخاصة (${ar(conversations.length)})`}
            open={false}
            hint="للمالك وحده، وللكشف النظاميّ وحده: طلبٌ قضائيّ أو من جهةٍ حكوميّة مختصّة (القاعدة ٥٠٠). القائمةُ أطرافٌ وأعدادٌ بلا نصّ، وفتحُ محادثةٍ يطلب سببَه ومرجعَه ويُكتب في سجلّ الإشراف. والمحادثاتُ تُكنس بعد ثلاثين يوماً، فما قبلها لا يُستعاد."
          >
            {conversations.length === 0 ? <p className="text-[12px] text-muted">لا محادثات.</p> : conversations.map((row) => (
              <Row
                key={row.id}
                label={
                  <Link href={`/admin/u/${person.id}/dm/${row.id}`} className="text-clay-ink">
                    <bdi>{row.other.name}</bdi> · {ar(row.other.memberNo)} · {ar(row.count)} رسالة
                  </Link>
                }
                value={when(row.updatedAt)}
              />
            ))}
          </Section>
        ) : null}

        <Section title="الأجهزة والجلسات" hint="الجلسة دخولٌ على جهاز. «انتهت» = خرج بيده أو أُبطلت. والتنبيهات تصل إلى الأجهزة المسجّلة وحدها.">
          <p className="mb-1 text-[12px] font-semibold">أجهزة التنبيهات</p>
          {person.devices.length === 0 ? <p className="mb-2 text-[12px] text-muted">لا شيء.</p> : person.devices.map((device, index) => (
            <Row key={index} label={device.platform} value={`مسجّل ${when(device.createdAt)} · آخر تأكيد ${relative(device.seenAt)}`} />
          ))}
          <p className="mb-1 mt-2 text-[12px] font-semibold">الجلسات</p>
          {familyRows.length === 0 ? <p className="text-[12px] text-muted">لا جلسات.</p> : familyRows.map((row, index) => (
            <Row
              key={index}
              label={row.device ?? "جهاز"}
              value={row.alive ? `حيّة · آخر تجديد ${relative(row.last)}` : `انتهت ${when(row.endedAt)}`}
            />
          ))}
          <p className="mb-1 mt-2 text-[12px] font-semibold">آخر الوصول</p>
          {access.length === 0 ? <p className="text-[12px] text-muted">لا شيء.</p> : access.map((row, index) => (
            <Row key={index} label={<bdi dir="ltr">{row.ip || "—"}</bdi> as unknown as string} value={`${row.device ? "جوّال" : "ويب"} · ${ar(row.hits)} مرّة · آخرها ${relative(row.lastAt)}`} />
          ))}
        </Section>

        <Section title={`المشتريات (${ar(purchases.length + stickerBuys.length)})`} open={false}>
          {purchases.length + stickerBuys.length === 0 ? <p className="text-[12px] text-muted">لا شيء.</p> : null}
          {purchases.map((row) => (
            <Row
              key={row.id}
              label={row.item.name}
              value={`${row.giftedBy ? `هدية من ${row.giftedBy.name}` : coinText(row.paidCoins)} · ${when(row.createdAt)}${row.expiresAt ? (row.expiresAt > now ? ` · حتى ${when(row.expiresAt)}` : " · انتهت") : ""}`}
            />
          ))}
          {stickerBuys.map((row) => (
            <Row key={row.id} label={`ملصقات: ${row.pack.name}`} value={`${row.giftedBy ? `هدية من ${row.giftedBy.name}` : coinText(row.paidCoins)} · ${when(row.createdAt)}`} />
          ))}
        </Section>

        <Section title="النقاط والفوترة" open={false}>
          <p className="mb-1 text-[12px] font-semibold">شحن</p>
          {topUps.length === 0 ? <p className="text-[12px] text-muted">لا شيء.</p> : topUps.map((row) => (
            <Row key={row.id} label={`${coinText(row.coins)} · ${row.source}`} value={when(row.createdAt)} />
          ))}
          <p className="mb-1 mt-2 text-[12px] font-semibold">منح</p>
          {grants.length === 0 ? <p className="text-[12px] text-muted">لا شيء.</p> : grants.map((row) => (
            <Row key={row.id} label={`${coinText(row.coins)}${row.invites ? " · دعوات" : ""}`} value={`${row.note ?? ""} ${when(row.createdAt)}`} />
          ))}
          <p className="mb-1 mt-2 text-[12px] font-semibold">أحداث المتجر</p>
          {billing.length === 0 ? <p className="text-[12px] text-muted">لا شيء.</p> : billing.map((row, index) => (
            <Row key={index} label={row.type} value={when(row.at)} />
          ))}
        </Section>

        <Section title="الهدايا" open={false}>
          <p className="mb-1 text-[12px] font-semibold">أهدى</p>
          {giftsSent.length + plusSent.length === 0 ? <p className="text-[12px] text-muted">لا شيء.</p> : null}
          {giftsSent.map((row) => (
            <Row key={row.id} label={`${row.item.name} ← ${row.user.name}`} value={`${coinText(row.paidCoins)} · ${when(row.createdAt)}`} />
          ))}
          {plusSent.map((row) => (
            <Row key={row.id} label={`آثار+ ${row.plan === "year" ? "سنة" : "شهر"} ← ${row.recipient.name}`} value={`${row.status === "DONE" ? "تمّ" : "معلّق"} · ${when(row.createdAt)}`} />
          ))}
          <p className="mb-1 mt-2 text-[12px] font-semibold">وصله</p>
          {purchases.filter((row) => row.giftedBy).length + plusGot.length === 0 ? <p className="text-[12px] text-muted">لا شيء.</p> : null}
          {purchases.filter((row) => row.giftedBy).map((row) => (
            <Row key={row.id} label={`${row.item.name} من ${row.giftedBy!.name}`} value={when(row.createdAt)} />
          ))}
          {plusGot.map((row) => (
            <Row key={row.id} label={`آثار+ ${row.plan === "year" ? "سنة" : "شهر"} من ${row.giver.name}`} value={`${row.status === "DONE" ? "تمّ" : "معلّق"} · ${when(row.createdAt)}`} />
          ))}
        </Section>

        {tickets.length > 0 ? (
          <Section title={`رسائل الدعم (${ar(tickets.length)})`} open={false}>
            {tickets.map((row) => (
              <div key={row.id} className="mb-2 rounded-xl px-3 py-2 text-[12px]" style={{ background: "var(--color-chip)" }}>
                <p dir="auto" className="line-clamp-3">{row.body}</p>
                <p className="mt-1 text-[11px] text-faint">{when(row.createdAt)} · {row.reply ? "رُدّ عليها" : "بلا ردّ"}</p>
              </div>
            ))}
          </Section>
        ) : null}

        {manager ? (
          <Section title="الإجراءات" hint="كلُّ إجراءٍ يفحص الصلاحية في الخادم — إخفاؤه هنا ليس حماية (القاعدة ١٣).">
            <form action={setUserTag.bind(null, person.id)} className="mb-2 flex items-center gap-2">
              <span className="shrink-0 text-[12px] text-muted">الوسم</span>
              <select name="tagId" defaultValue={person.tagId ?? ""} className="h-10 min-w-0 grow rounded-xl border border-line bg-paper px-2 text-[12px] text-ink outline-none">
                <option value="">بلا وسم</option>
                {tags.map((tag) => (
                  <option key={tag.id} value={tag.id}>{tag.name}</option>
                ))}
              </select>
              <button type="submit" className="h-10 shrink-0 rounded-xl px-3 text-[12px] font-bold" style={{ background: "var(--color-clay)", color: "var(--color-on-brand)" }}>
                احفظ
              </button>
            </form>
            {/* الشاراتُ (القاعدة ٥٢٣): ضغطةٌ تمنح أو تسحب، وما يحمله مضاء. */}
            {badges.length ? (
              <div className="mb-3 flex flex-wrap items-center gap-1.5">
                <span className="text-[12px] text-muted">الشارات</span>
                {badges.map((badge) => (
                  <form key={badge.id} action={toggleUserBadge.bind(null, person.id, badge.id)}>
                    <button
                      type="submit"
                      title={holds.has(badge.id) ? "اسحبها" : "امنحها"}
                      className="flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-semibold"
                      style={holds.has(badge.id) ? { borderColor: badge.color, background: `${badge.color}22` } : { borderColor: "var(--color-line)", opacity: 0.7 }}
                    >
                      {badge.mediaId ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={`/api/media/${badge.mediaId}`} alt="" className="h-4 w-4 object-contain" />
                      ) : (
                        <span className="block h-3 w-3 rounded-full" style={{ background: badge.color }} />
                      )}
                      {badge.name}
                    </button>
                  </form>
                ))}
              </div>
            ) : null}
            <div className="-mx-4 flex flex-col">
              {viewer.canModerate ? <Suspend userId={person.id} until={person.suspendedUntil} reason={person.suspendedReason} /> : null}
              <PlusGrant userId={person.id} until={person.plusUntil} />
              <CoinsGrant userId={person.id} balance={person.coins} />
              {owner ? <AdminEmail userId={person.id} current={person.email} /> : null}
              {owner ? (
                <form action={setOpenAccount.bind(null, person.id, !person.isOpen)} className="flex items-center gap-2 border-t border-line px-4 py-2.5">
                  <button type="submit" className="text-[12px] font-semibold text-clay-ink">
                    {person.isOpen ? "أغلقه" : "افتحه للجميع"}
                  </button>
                  <span className="text-[11px] text-faint">{person.isOpen ? "مفتوح — يُضيفه الجميع" : "حسابٌ عاديّ"}</span>
                </form>
              ) : null}
              {owner && person.totpSecret && person.role !== "ADMIN" ? (
                <form action={resetTotp.bind(null, person.id)} className="flex items-center gap-2 border-t border-line px-4 py-2.5">
                  <button type="submit" className="text-[12px] font-semibold" style={{ color: "var(--color-live)" }}>
                    أعد ضبط التحقّق الثنائيّ
                  </button>
                  <span className="text-[11px] text-faint">لمن فقد جوّاله — يُخرجه من اللوحة ويضبطه مع دخوله التالي</span>
                </form>
              ) : null}
            </div>
          </Section>
        ) : viewer.canModerate ? (
          <Section title="الإجراءات">
            <div className="-mx-4 flex flex-col">
              <Suspend userId={person.id} until={person.suspendedUntil} reason={person.suspendedReason} />
            </div>
          </Section>
        ) : null}

        {/*
          الحسابات المرتبطة (القاعدة ١٩٤): من يتهرّب من إيقافٍ بحسابٍ ثانٍ
          يُعرف بجهازه. قرينةٌ تُقرأ قبل الحكم لا حكمٌ بنفسها.
        */}
        <section className="mb-4 rounded-2xl border border-line bg-card p-4">
          <p className="text-[13.5px] font-bold">الحسابات المرتبطة</p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-faint">
            من دخل من الجهاز نفسه أو الشبكة نفسها في آخر ٩٠ يوماً. الجهاز قرينةٌ
            قويّة، والشبكة ضعيفة — بيتٌ أو مقهى أو شبكةُ جوّال.
          </p>
          {linked.length === 0 ? (
            <p className="mt-3 text-[12.5px] text-muted">لا حسابات مرتبطة.</p>
          ) : (
            <div className="mt-3 flex flex-col gap-1.5">
              {linked.map((other) => (
                <Link
                  key={other.id}
                  href={`/admin/u/${other.id}`}
                  className="flex items-center justify-between gap-3 rounded-xl px-3 py-2"
                  style={{ background: "var(--color-chip)" }}
                >
                  <span className="min-w-0">
                    <span dir="auto" className="block truncate text-[13px] font-semibold">
                      {other.name}
                    </span>
                    <span className="block text-[11px] text-muted">
                      عضو رقم {ar(other.memberNo)} · آخر ظهور {relative(other.lastAt)}
                      {other.suspendedUntil && other.suspendedUntil > new Date() ? " · موقوف" : ""}
                    </span>
                  </span>
                  <span className="flex shrink-0 gap-1">
                    {other.device ? (
                      <span
                        className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                        style={{ background: "var(--color-live-soft)", color: "var(--color-live)" }}
                      >
                        الجهاز نفسه
                      </span>
                    ) : null}
                    {other.ips > 0 ? (
                      <span
                        className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                        style={{ background: "var(--color-card)", color: "var(--color-muted)" }}
                      >
                        {other.ips === 1 ? "الشبكة نفسها" : `${ar(other.ips)} شبكات مشتركة`}
                      </span>
                    ) : null}
                  </span>
                </Link>
              ))}
            </div>
          )}
          {crowded > 0 ? (
            <p className="mt-2 text-[10.5px] text-faint">
              تُرك {ar(crowded)} {crowded === 1 ? "عنوانٌ مزدحم" : "عناوين مزدحمة"} — يدخل منها
              أكثرُ من ١٢ حساباً فلا تقول شيئاً.
            </p>
          ) : null}
        </section>

        <Link
          href="/admin?s=inbox&v=reports"
          className="mt-6 block text-center text-[12.5px] font-semibold text-clay-ink"
        >
          إلى البلاغات
        </Link>
      </main>
    </div>
  );
}
