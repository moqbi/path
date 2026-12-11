import { prisma } from "@athar/db";
import { appUrl, DISCOVER_CONSENT_VERSION } from "@athar/shared";
import { forbidden, notFound } from "../lib/errors";
import { dropMedia } from "./media";
import { letterHtml, sendMail } from "./mail";

/**
 * إيقافُ الحساب (القاعدة ٥٤٨) — **بقرار المالك**: صاحبُه يوقفه، فيُخرَج من كلّ جهاز ويختفي
 * عن الجميع (لا يظهر في دائرة أحد ولا ملفُّه ولا لحظاتُه ولا بحثٌ يجده) **ويرجع كما كان بدخوله
 * من جديد**. وإن لم يدخل في شهرين يُحذف نهائياً — حذفاً حقيقيّاً كحذف الحساب (القاعدة ٢١).
 * وقبل الحذف بأسبوعٍ بريدٌ لمن له بريد. وحذفُ الحساب الفوريّ باقٍ: شرطُ آبل (القاعدة ٢١).
 *
 * والتأكيدُ كالحذف بلا بابه الثالث: كلمةُ المرور لمن له كلمة، وإلّا بريدُه أو اسمُه — شيءٌ
 * يعرفه صاحبُه لا من التقط جهازه المفتوح. الإيقافُ يُرجَع منه، فلا يُسأل آبل من جديد.
 */
export const DEACTIVATE_DAYS = 60;
const WARN_DAYS = 7;

export async function deactivateAccount(userId: string, input: { password?: string }) {
  const { verifyPassword, logoutAll } = await import("./auth");
  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, name: true, passwordHash: true, role: true, discoverOn: true },
  });
  if (!row) throw notFound("لا يوجد هذا الحساب");
  if (row.role === "ADMIN") throw forbidden("حساب المالك لا يوقَف");

  const confirmed = row.passwordHash
    ? await verifyPassword(input.password ?? "", row.passwordHash)
    : (input.password ?? "").trim().toLowerCase() === (row.email ?? row.name).toLowerCase();
  if (!confirmed) {
    throw forbidden(row.passwordHash ? "كلمة المرور غير صحيحة" : row.email ? "اكتب بريدك كما هو للتأكيد" : "اكتب اسمك كما هو للتأكيد");
  }

  const now = new Date();
  const deleteAfter = new Date(now.getTime() + DEACTIVATE_DAYS * 86_400_000);
  // وظهورُه في «اكتشف العالم» يُطفأ — وكلُّ سحبٍ صفٌّ في السجلّ (القاعدة ٥٠١)، ويعيده بيده.
  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { deactivatedAt: now, deleteAfter, deactivateWarnedAt: null, discoverOn: false },
    }),
    ...(row.discoverOn
      ? [
          prisma.discoverConsent.create({
            data: {
              userId,
              action: "REVOKED",
              version: DISCOVER_CONSENT_VERSION,
              text: "سقطت بإيقاف الحساب",
              via: "deactivate",
            },
          }),
        ]
      : []),
  ]);
  // يُخرَج من كلّ جهاز: الإيقافُ يعني ألّا يبقى داخلاً — والدخولُ من جديد هو الرجوع.
  await logoutAll(userId);
  return { ok: true, deleteAfter };
}

/**
 * الرجوعُ بالدخول: كلُّ جلسةٍ جديدة تمرّ هنا (`openSession` في الخادم، وجلسةُ الويب) — حسابٌ
 * موقوف يُفعَّل في الحال، ويقول الردُّ إنّه رجع.
 */
export async function reactivateOnLogin(userId: string): Promise<boolean> {
  const done = await prisma.user.updateMany({
    where: { id: userId, deactivatedAt: { not: null } },
    data: { deactivatedAt: null, deleteAfter: null, deactivateWarnedAt: null },
  });
  return done.count > 0;
}

/**
 * كنسُ الموقوفين (مع كنس الخمس دقائق): من بقي أسبوعٌ على حذفه يصله بريدٌ مرّةً، ومن حلّ موعدُه
 * يُحذف — ملفّاته ببكسلاتها ثمّ صفُّه وكلُّ ما يشير إليه بالتتالي (القاعدة ١٠٤). والشرطُ «ما زال
 * موقوفاً» في الحذف نفسه: من دخل في اللحظة الأخيرة لا يُحذف.
 */
export async function sweepDeactivated(): Promise<number> {
  const now = new Date();
  const warnBy = new Date(now.getTime() + WARN_DAYS * 86_400_000);
  const toWarn = await prisma.user.findMany({
    where: { deactivatedAt: { not: null }, deactivateWarnedAt: null, deleteAfter: { lte: warnBy, gt: now }, email: { not: null } },
    select: { id: true, email: true, name: true, deleteAfter: true },
    take: 50,
  });
  for (const user of toWarn) {
    const stamped = await prisma.user.updateMany({ where: { id: user.id, deactivateWarnedAt: null }, data: { deactivateWarnedAt: now } });
    if (!stamped.count || !user.email) continue;
    const url = appUrl("/login") ?? "";
    void sendMail({
      to: user.email,
      subject: "حسابك في آثار يُحذف بعد أسبوع",
      text: `أهلاً ${user.name} — حسابك موقوف ويُحذف نهائياً بعد أسبوع. ادخل من جديد إن أردت أن يرجع كما كان.${url ? ` ${url}` : ""}`,
      html: letterHtml({
        title: `أهلاً ${user.name}`,
        intro: "حسابك في آثار موقوفٌ منذ قرابة شهرين، ويُحذف نهائياً بعد أسبوع بكلّ لحظاته وصوره. إن أردته أن يرجع كما كان، ادخل من جديد بأيّ طريقةٍ كنت تدخل بها.",
        button: "ادخل إلى حسابي",
        url,
        note: "إن تركته، يُحذف في موعده ولا يبقى منه شيء.",
      }),
    }).catch(() => undefined);
  }

  const due = await prisma.user.findMany({
    where: { deactivatedAt: { not: null }, deleteAfter: { lte: now } },
    select: { id: true },
    take: 10,
  });
  let gone = 0;
  for (const user of due) {
    const files = await prisma.media.findMany({ where: { ownerId: user.id }, select: { id: true } });
    const still = await prisma.user.count({ where: { id: user.id, deactivatedAt: { not: null }, deleteAfter: { lte: now } } });
    if (!still) continue;
    await dropMedia(files.map((file) => file.id));
    await prisma.user.deleteMany({ where: { id: user.id, deactivatedAt: { not: null } } });
    gone += 1;
  }
  if (gone) console.log(`[إيقاف الحساب] حُذف ${gone} حساباً انقضت مهلتُه`);
  return gone;
}
