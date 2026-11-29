import { prisma, Prisma } from "@athar/db";
import {
  ADULT_AGE,
  DISCOVER_CONSENT_TEXT,
  DISCOVER_CONSENT_VERSION,
  MIN_AGE,
  ageOn,
  parseBirth,
  type DiscoverAccess,
} from "@athar/shared";
import { badRequest, forbidden, notFound } from "../lib/errors";
import { blockedWith, circleIds } from "./visibility";
import { requestFriend } from "./circle";

/**
 * «اكتشف العالم» (القاعدة ٥٠١): بطاقاتُ البالغين الذين وافقوا على الظهور — صورةٌ وغلافٌ واسمٌ
 * ونبذة، والملفُّ يبقى مغلقاً. **والأهليّةُ تُفحص هنا في كلّ باب** لا في الشاشة: من دون الثامنة
 * عشرة لا يدخل ولا يُرى، مهما أرسل من طلبٍ بيده.
 */

type AgeRow = {
  birthDate: Date | null;
  appleAgeHigh: number | null;
  ageReview: boolean;
  discoverBanned: boolean;
  suspendedUntil: Date | null;
};

const AGE_SELECT = {
  birthDate: true,
  appleAgeHigh: true,
  ageReview: true,
  discoverBanned: true,
  suspendedUntil: true,
} as const;

export function accessFrom(row: AgeRow, now = new Date()): DiscoverAccess {
  if (row.suspendedUntil && row.suspendedUntil > now) return "suspended";
  if (row.discoverBanned) return "banned";
  if (row.ageReview) return "review";
  if (!row.birthDate) return "needBirth";
  // آبل إن قالت إنّه دون الثامنة عشرة فقولُها يسبق تاريخاً كتبه بيده.
  if (row.appleAgeHigh != null && row.appleAgeHigh < ADULT_AGE) return "minor";
  if (ageOn(row.birthDate, now) < ADULT_AGE) return "minor";
  return "ok";
}

export async function accessOf(userId: string): Promise<DiscoverAccess> {
  const row = await prisma.user.findUnique({ where: { id: userId }, select: AGE_SELECT });
  if (!row) throw notFound("لا يوجد هذا الحساب");
  return accessFrom(row);
}

const DENIED: Record<Exclude<DiscoverAccess, "ok">, string> = {
  needBirth: "أضف تاريخ ميلادك أولاً",
  minor: "«اكتشف العالم» متاح لمن بلغ ١٨ سنة فأكثر",
  review: "عمر حسابك قيد المراجعة",
  suspended: "حسابك موقوف",
  banned: "«اكتشف العالم» غير متاح لحسابك",
};

async function requireAccess(userId: string) {
  const access = await accessOf(userId);
  if (access !== "ok") throw forbidden(DENIED[access]);
}

/** أهليّتُه وحالُ ظهوره — لبابِ الشاشة وزرِّها. */
export async function state(userId: string) {
  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: { ...AGE_SELECT, discoverOn: true, discoverHidden: true },
  });
  if (!row) throw notFound("لا يوجد هذا الحساب");
  return {
    access: accessFrom(row),
    on: row.discoverOn,
    hidden: row.discoverHidden,
    hasBirth: Boolean(row.birthDate),
    consent: { version: DISCOVER_CONSENT_VERSION, text: DISCOVER_CONSENT_TEXT },
  };
}

/**
 * تاريخُ الميلاد يُكتب **مرّةً** (القاعدة ٥٠١): تصحيحُه من اللوحة بعد مراجعة. ودون الثالثة عشرة
 * لا يُحفظ التاريخ، ويُعلَّم الحسابُ للمراجعة — فلا يُعاد المحاولةُ بتاريخٍ آخر حتى يحسمها المشرف.
 */
export async function setBirth(userId: string, value: string) {
  const birth = parseBirth(value);
  if (!birth || birth > new Date()) throw badRequest("تاريخ الميلاد غير صحيح");

  const row = await prisma.user.findUnique({ where: { id: userId }, select: { birthDate: true, ageReview: true } });
  if (!row) throw notFound("لا يوجد هذا الحساب");
  if (row.birthDate) throw badRequest("تاريخ ميلادك مسجّل — لتصحيحه تواصل مع الدعم");
  if (row.ageReview) throw badRequest("عمر حسابك قيد المراجعة — تواصل مع الدعم");

  if (ageOn(birth) < MIN_AGE) {
    await prisma.user.update({ where: { id: userId }, data: { ageReview: true, discoverOn: false } });
    throw badRequest("وفق سياسة الاستخدام في آثار، يشترط أن يكون عمر المستخدم ١٣ سنة على الأقل لاستخدام التطبيق.");
  }

  await prisma.user.update({
    where: { id: userId },
    data: { birthDate: birth, ageSource: "SELF", ageCheckedAt: new Date() },
  });
  return state(userId);
}

/** الموافقةُ وسحبُها: كلٌّ صفٌّ في السجلّ بنصّه ونسختِه وطريقِه. */
export async function consent(userId: string, on: boolean, via: string) {
  if (on) await requireAccess(userId);
  const current = await prisma.user.findUnique({ where: { id: userId }, select: { discoverOn: true } });
  if (!current) throw notFound("لا يوجد هذا الحساب");
  if (current.discoverOn !== on) {
    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: on ? { discoverOn: true, discoverAt: new Date() } : { discoverOn: false },
      }),
      prisma.discoverConsent.create({
        data: {
          userId,
          action: on ? "GRANT" : "WITHDRAW",
          version: DISCOVER_CONSENT_VERSION,
          text: on ? DISCOVER_CONSENT_TEXT : "سحب الموافقة على الظهور",
          via: via.slice(0, 20),
        },
      }),
    ]);
  }
  return state(userId);
}

/** شرطُ الظاهر في النتائج — بالغٌ وافق ولم يُخفَ ولا يُراجَع ولا موقوف. */
function shownWhere(now: Date) {
  const adultBy = new Date(Date.UTC(now.getUTCFullYear() - ADULT_AGE, now.getUTCMonth(), now.getUTCDate()));
  return Prisma.sql`u."discoverOn" = true AND u."discoverHidden" = false AND u."discoverBanned" = false
    AND u."ageReview" = false AND u."birthDate" IS NOT NULL AND u."birthDate" <= ${adultBy}
    AND (u."appleAgeHigh" IS NULL OR u."appleAgeHigh" >= ${ADULT_AGE})
    AND (u."suspendedUntil" IS NULL OR u."suspendedUntil" < ${now})`;
}

const PAGE = 20;

/**
 * الصفحةُ: الرفعُ من اللوحة أوّلاً، ثمّ ترتيبٌ مخلوطٌ ثابتٌ ليومه ولبذرته — فلا يتكرّر الحسابُ في
 * الصفحات، و«حدّث» يبدّل البذرةَ فيُري غيرهم. ولا موقعَ في الترتيب.
 */
export async function list(userId: string, offset: number, seed: string) {
  await requireAccess(userId);
  const [blocked, friends] = await Promise.all([blockedWith(userId), circleIds(userId)]);
  const skip = [userId, ...blocked, ...friends];
  const now = new Date();
  const key = `${userId}:${seed}:${now.toISOString().slice(0, 10)}`;

  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT u.id FROM "User" u
    WHERE ${shownWhere(now)} AND u.id NOT IN (${Prisma.join(skip)})
    ORDER BY u."discoverBoost" DESC, md5(u.id || ${key})
    OFFSET ${offset} LIMIT ${PAGE + 1}`;
  const ids = rows.slice(0, PAGE).map((r) => r.id);

  const people = await prisma.user.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      name: true,
      bio: true,
      avatarMediaId: true,
      coverMediaId: true,
      coverX: true,
      coverY: true,
      coverZoom: true,
    },
  });
  const pending = await prisma.friendship.findMany({
    where: { status: "PENDING", requesterId: userId, addresseeId: { in: ids } },
    select: { addresseeId: true },
  });
  const sent = new Set(pending.map((p) => p.addresseeId));
  const byId = new Map(people.map((p) => [p.id, p]));
  return {
    people: ids.flatMap((id) => {
      const person = byId.get(id);
      return person ? [{ ...person, sent: sent.has(id) }] : [];
    }),
    next: rows.length > PAGE ? offset + PAGE : null,
  };
}

/** حدُّ الطلبات اليوميّ من «اكتشف العالم» — من اللوحة («discover.limit.free» و«discover.limit.plus»). */
async function dailyLimit(plus: boolean): Promise<number> {
  const key = plus ? "discover.limit.plus" : "discover.limit.free";
  const row = await prisma.siteText.findUnique({ where: { key } }).catch(() => null);
  const value = Number(row?.value);
  if (Number.isInteger(value) && value >= 0) return value;
  return plus ? 30 : 10;
}

/** بدايةُ يوم الرياض بتوقيت UTC. */
function riyadhDayStart(now = new Date()): Date {
  const shifted = new Date(now.getTime() + 3 * 3600_000);
  return new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - 3 * 3600_000);
}

/** الإضافةُ من البطاقة: الطرفان مؤهّلان، والآخرُ ما زال ظاهراً، وفي الحدّ اليوميّ. */
export async function add(userId: string, targetId: string) {
  await requireAccess(userId);
  const now = new Date();
  const shown = await prisma.$queryRaw<{ id: string }[]>`
    SELECT u.id FROM "User" u WHERE u.id = ${targetId} AND ${shownWhere(now)}`;
  if (shown.length === 0) throw notFound("لا يوجد هذا الحساب");

  const me = await prisma.user.findUnique({ where: { id: userId }, select: { isPlus: true, plusUntil: true } });
  const plus = Boolean(me?.isPlus && (!me.plusUntil || me.plusUntil > now));
  const [limit, used] = await Promise.all([
    dailyLimit(plus),
    prisma.friendship.count({
      where: { requesterId: userId, source: "DISCOVER", createdAt: { gte: riyadhDayStart(now) } },
    }),
  ]);
  if (used >= limit) {
    throw forbidden(plus ? "بلغت حدّ طلبات اليوم — جرّب غداً" : "بلغت حدّ طلبات اليوم — مشتركو آثار+ لهم حدٌّ أعلى");
  }
  return requestFriend(userId, targetId, "DISCOVER");
}
