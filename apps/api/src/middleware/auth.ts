import type { Context, MiddlewareHandler } from "hono";
import { prisma } from "@athar/db";
import { readAccess, type Claims } from "../lib/tokens";
import { forbidden, unauthorized } from "../lib/errors";
import { recordAccess } from "../services/access";
import { passed } from "../lib/throttle";
import { dayKey, riyadhDay } from "../lib/riyadh-day";

/**
 * الهوية من التوكن وحده.
 *
 * لا `userId` من الجسد ولا من الاستعلام مهما بدا مريحاً: من يكتب معرّفه
 * في الطلب يكتب معرّف غيره. كل استعلام Prisma بعد هذا يُقيَّد بما هنا.
 */
declare module "hono" {
  interface ContextVariableMap {
    user: Claims;
  }
}

export const requireAuth: MiddlewareHandler = async (c, next) => {
  const header = c.req.header("authorization") ?? "";
  const [scheme, token] = header.split(" ");
  if (scheme?.toLowerCase() !== "bearer" || !token) throw unauthorized();

  try {
    c.set("user", await readAccess(token));
  } catch {
    throw unauthorized("انتهت الجلسة — جدّدها");
  }
  // من أين دخل — لكشف الحسابات المرتبطة (القاعدة ١٩٤).
  recordAccess(c, c.get("user").sub);
  markSeen(c.get("user").sub);
  markDelivered(c.get("user").sub);
  await next();
};

/**
 * الحضورُ يُختم من كل طلبٍ موثَّق، مرّةً كل دقيقة لكل حساب.
 *
 * كان يُختم في وصلة `/v1/live` وحدها — والجوّالُ لا يفتحها — فبقي «آخر ظهور»
 * لمن يستعمل التطبيق على آخر مرّةٍ فتح فيها الموقع: «قبل ١١ يوماً» لمن كان
 * هنا اليوم، و«متصل» لا يظهر لمتصل. والتطبيقُ المفتوح يسأل الخادمَ كل دقيقة
 * (عدّادا الشارة)، فيبقى الختمُ طازجاً ما دام مفتوحاً. والمفتاحُ مفتاحُ الوصلة
 * نفسه فلا يُكتبان معاً، والفشلُ يُبتلع: الحضورُ زينةٌ لا تُسقط طلباً.
 */
function markSeen(userId: string): void {
  if (!passed(`seen:${userId}`, 60_000)) return;
  void prisma.user
    .update({ where: { id: userId }, data: { lastSeenAt: new Date() } })
    .catch(() => undefined);
  markActive(userId);
}

/**
 * «وصلت» من أيّ طلبٍ موثَّق (القاعدة ٤٣٠): التطبيقُ المفتوح يسأل الخادمَ كلَّ دقيقة
 * وأكثر، فوصولُ أيّ طلبٍ منه دليلُ أنّ جهازه حيٌّ ومتصل. كان يُكتب عند فتح المحادثات
 * وحدها، فيبقى الصحُّ واحداً ساعاتٍ والمستلمُ في التطبيق. كلَّ عشر ثوانٍ على الأكثر.
 */
function markDelivered(userId: string): void {
  if (!passed(`delivered:${userId}`, 10_000)) return;
  void prisma.message
    .updateMany({
      where: { senderId: { not: userId }, deliveredAt: null, conversation: { OR: [{ aId: userId }, { bId: userId }] } },
      data: { deliveredAt: new Date() },
    })
    .catch(() => undefined);
}

/**
 * يومُ النشاط للوحة التحليلات (القاعدة ٣٠٧): صفٌّ لكل حسابٍ في يومه بتوقيت
 * الرياض، يُكتب مرّةً في اليوم لا مع كل ختمٍ — والبوّابةُ في الذاكرة، والقيدُ
 * الفريد يحرس ما بعد إعادة التشغيل.
 */
function markActive(userId: string): void {
  const day = riyadhDay();
  if (!passed(`active:${userId}:${dayKey(day)}`, 26 * 3_600_000)) return;
  void prisma.dailyActive
    .createMany({
      data: [{ day: new Date(Date.UTC(day.y, day.m - 1, day.d)), userId, source: "app" }],
      skipDuplicates: true,
    })
    .catch(() => undefined);
}

/**
 * المشرف يُقرأ من صفّه لا من توكنه.
 *
 * الدور في التوكن ختمٌ عمره خمس عشرة دقيقة: من سُحبت صلاحيته يبقى
 * مشرفاً حتى ينتهي توكنه، وهذه الأبواب تحذف لحظات الناس وتحسم بلاغاتهم.
 * وقراءةُ صفٍّ واحد لكل طلب مشرفٍ لا تُحسّ — حركةُ اللوحة قطرة.
 */
export const requireAdmin: MiddlewareHandler = async (c, next) => {
  const claims = c.get("user");
  if (!claims) throw forbidden("هذه الصفحة للمشرفين");

  const row = await prisma.user.findUnique({
    where: { id: claims.sub },
    select: { role: true },
  });
  if (row?.role !== "ADMIN") throw forbidden("هذه الصفحة للمشرفين");
  await next();
};

/**
 * الإشراف على المحتوى: المالك، أو مشرفٌ مُنح `canModerate`.
 *
 * صلاحيةٌ مستقلّة عن اللوحة قصداً: من يدير المتجر لا يحتاج أن يقرأ
 * لحظات الناس، ومشرفٌ يملكها وآخر لا. والمالك يملكها بدوره.
 *
 * وتُقرأ من الصفّ لا من التوكن — للسبب نفسه في `requireAdmin`: من سُحبت
 * صلاحيته يبقى بختمٍ صالح خمس عشرة دقيقة، وهذا الباب يفتح لحظات الناس.
 */
export const requireModerator: MiddlewareHandler = async (c, next) => {
  const claims = c.get("user");
  if (!claims) throw forbidden("هذا للمشرفين");
  if (!(await isModerator(claims.sub))) throw forbidden("هذا للمشرفين");
  await next();
};

/** هل يملك هذا الحساب صلاحية الإشراف؟ يُقرأ في الحرّاس وفي العرض معاً. */
export async function isModerator(userId: string): Promise<boolean> {
  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, canModerate: true },
  });
  return row?.role === "ADMIN" || row?.canModerate === true;
}

/**
 * قراءةُ لحظات أيّ حساب بلا صداقة (القاعدة ٥٧٩) — **بقرار المالك**: حسابُ الإدارة (المالك)، ومن له
 * صلاحيةُ الإشراف، ومن مُنح اللوحة كلّها (`adminScope = ALL`). **قراءةٌ لا غير**: لا يفتح حذفاً ولا
 * حكماً في بلاغ — تلك بـ`requireModerator` وحده. ويُقرأ من الصفّ لا من التوكن كالحارسين قبله.
 */
export async function isStaffReader(userId: string): Promise<boolean> {
  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, canModerate: true, adminScope: true },
  });
  return row?.role === "ADMIN" || row?.canModerate === true || row?.adminScope === "ALL";
}

export const requireStaffReader: MiddlewareHandler = async (c, next) => {
  const claims = c.get("user");
  if (!claims) throw forbidden("هذا للمشرفين");
  if (!(await isStaffReader(claims.sub))) throw forbidden("هذا للمشرفين");
  await next();
};

/**
 * الحظر المؤقّت: يُقرأ من الصفّ، ويُردّ نصّاً يُقال لصاحبه.
 *
 * `null` يعني «غير محظور» — ويشمل حظراً انقضى: التاريخ يبقى في الصفّ
 * ليُقرأ عند البلاغ التالي، ولا يُمحى فيضيع أنّه حُظر يوماً.
 */
export async function suspensionOf(
  userId: string,
): Promise<{ until: Date; reason: string | null } | null> {
  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: { suspendedUntil: true, suspendedReason: true },
  });
  if (!row?.suspendedUntil || row.suspendedUntil <= new Date()) return null;
  return { until: row.suspendedUntil, reason: row.suspendedReason };
}

/**
 * «الأحد ٢١ سبتمبر ٢٠٢٦، ١٠:٣٠ م» — تاريخٌ يُقرأ لا طابعُ ISO.
 *
 * والتقويم ميلاديّ بالعربية كبقية التطبيق: `ar-SA` وحدها تُخرجه هجرياً
 * فتختلف الرسالةُ عن كل تاريخٍ آخر يراه المستخدم. و`Asia/Riyadh` لأنّ
 * الخادم بتوقيت UTC والقارئ ليس كذلك.
 */
export function untilText(until: Date): string {
  return new Intl.DateTimeFormat("ar-SA-u-ca-gregory", {
    dateStyle: "full",
    timeStyle: "short",
    timeZone: "Asia/Riyadh",
  }).format(until);
}

/**
 * الأبواب التي **تكتب** تُغلق في وجه المحظور مؤقّتاً.
 *
 * والقراءة تبقى مفتوحة: من مُنع من النشر لا يُمنع من رؤية ما قاله له
 * الناس، ولا من قراءة سبب حظره. ومنعُ الكتابة وحده يكفي — حظرٌ يمحو
 * التطبيق من يد صاحبه يُقرأ عطلاً لا عقوبة.
 *
 * وصفٌّ واحد يُقرأ في مسارات الكتابة وحدها: فحصُه في `requireAuth` يعني
 * استعلاماً زائداً مع كل تمريرة خطٍّ زمنيّ، وهو أكثر ما يجري.
 */
export const requireActive: MiddlewareHandler = async (c, next) => {
  const claims = c.get("user");
  if (!claims) throw unauthorized();

  const held = await suspensionOf(claims.sub);
  if (held) {
    throw forbidden(
      `حسابك موقوف حتى ${untilText(held.until)}${held.reason ? ` — ${held.reason}` : ""}`,
    );
  }
  await next();
};

/** المعرّف من التوكن — الدالّة الوحيدة التي يُقرأ منها. */
export const me = (c: Context): string => c.get("user").sub;
