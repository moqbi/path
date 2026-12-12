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
import { guard } from "../lib/moderation";
import { blockedWith } from "./visibility";
import { requestFriend } from "./circle";
import { push } from "./push";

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
    select: { ...AGE_SELECT, discoverOn: true, discoverHidden: true, isPlus: true, plusUntil: true },
  });
  if (!row) throw notFound("لا يوجد هذا الحساب");
  return {
    access: accessFrom(row),
    plus: plusNow(row),
    on: row.discoverOn,
    hidden: row.discoverHidden,
    hasBirth: Boolean(row.birthDate),
    correction: await latestCorrection(userId),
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

/**
 * نطاقُ آبل (Declared Age Range — القاعدة ٥١١): حدّان يشاركهما صاحبُ الحساب من نافذة النظام.
 *
 * **لا توقيعَ عليه يُفحص**، فالجهازُ قد يرسل ما يشاء — والقاعدةُ أنّه لا يفتح شيئاً: نطاقٌ بالغٌ لا
 * يُغني عن تاريخ الميلاد، والقاصرُ يُغلق. **ونطاقٌ قاصرٌ لا يُرفع بتقريرٍ لاحق**: من قالت آبل
 * إنّه دون ١٨ ثمّ وصل «١٨ فأكثر» يُعلَّم للمراجعة ولا يُكتب فوقه — وإلّا رفعه بطلبٍ بيده.
 * ودون ١٣ يُعلَّم للمراجعة كتاريخ الميلاد (القاعدة ٥٠١).
 */
export async function setAppleRange(
  userId: string,
  input: { low: number | null; high: number | null; declaration: string },
) {
  const { low, high } = input;
  if (low == null && high == null) throw badRequest("نطاق العمر غير صحيح");
  if (low != null && high != null && low > high) throw badRequest("نطاق العمر غير صحيح");

  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: { appleAgeHigh: true, appleAgeLow: true, discoverOn: true, ageReview: true },
  });
  if (!row) throw notFound("لا يوجد هذا الحساب");

  const minor = high != null && high < ADULT_AGE;
  const child = high != null && high < MIN_AGE;
  const wasMinor = row.appleAgeHigh != null && row.appleAgeHigh < ADULT_AGE;
  const raised = wasMinor && !minor;

  const data: Prisma.UserUpdateInput = { ageCheckedAt: new Date() };
  if (raised) {
    data.ageReview = true;
  } else {
    data.appleAgeLow = low;
    data.appleAgeHigh = high;
    data.ageSource = "APPLE";
    if (child) data.ageReview = true;
  }
  const close = (minor || raised || child) && row.discoverOn;
  if (close) data.discoverOn = false;

  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data }),
    ...(close
      ? [
          prisma.discoverConsent.create({
            data: {
              userId,
              action: "REVOKED",
              version: DISCOVER_CONSENT_VERSION,
              text: "سقطت الأهليّة: نطاق العمر من آبل",
              via: "apple",
            },
          }),
        ]
      : []),
  ]);
  return state(userId);
}

const CORRECTION_NOTE_MIN = 5;
const CORRECTION_NOTE_MAX = 300;
/** بعد رفض طلبٍ لا يُقدَّم غيرُه قبل أسبوع — لا يُجرَّب تاريخٌ بعد تاريخ. */
const CORRECTION_RETRY_DAYS = 7;

async function latestCorrection(userId: string) {
  const row = await prisma.ageCorrection.findFirst({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: { state: true, reason: true, createdAt: true, decidedAt: true },
  });
  if (!row) return null;
  const retryAt =
    row.state === "REJECTED" && row.decidedAt
      ? new Date(row.decidedAt.getTime() + CORRECTION_RETRY_DAYS * 86_400_000)
      : null;
  return {
    state: row.state as "PENDING" | "APPROVED" | "REJECTED",
    // سببُ الرفض يُقال لصاحبه، وسببُ القبول سجلٌّ للإدارة.
    reason: row.state === "REJECTED" ? row.reason : null,
    createdAt: row.createdAt.toISOString(),
    retryAt: retryAt && retryAt > new Date() ? retryAt.toISOString() : null,
  };
}

/**
 * طلبُ تصحيح تاريخ الميلاد (القاعدة ٥٠٣): لمن كتب تاريخه أو عُلّم للمراجعة. التاريخُ المطلوب لا
 * يُكتب على الحساب — يحسمه المشرفُ من اللوحة. وطلبٌ معلّقٌ واحد، وبعد الرفض أسبوعٌ قبل غيره.
 */
export async function requestCorrection(userId: string, value: string, note: string) {
  const birth = parseBirth(value);
  if (!birth || birth > new Date()) throw badRequest("تاريخ الميلاد غير صحيح");
  const text = note.trim();
  if (text.length < CORRECTION_NOTE_MIN) throw badRequest("اكتب سبب التصحيح");
  if (text.length > CORRECTION_NOTE_MAX) throw badRequest("السبب أطول من المسموح");

  const row = await prisma.user.findUnique({ where: { id: userId }, select: { birthDate: true, ageReview: true } });
  if (!row) throw notFound("لا يوجد هذا الحساب");
  if (!row.birthDate && !row.ageReview) throw badRequest("لم تكتب تاريخ ميلادك بعد — اكتبه مباشرةً");

  const last = await latestCorrection(userId);
  if (last?.state === "PENDING") throw badRequest("لديك طلب تصحيح قيد المراجعة");
  if (last?.retryAt) throw badRequest("رُفض طلبك الأخير — يمكنك تقديم طلب جديد بعد أسبوع من الرفض");

  try {
    await prisma.ageCorrection.create({ data: { userId, requested: birth, note: text } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw badRequest("لديك طلب تصحيح قيد المراجعة");
    }
    throw error;
  }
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

/**
 * أصدقاءُ صاحب الطلب — **يظهرون في النتائج** (القاعدة ٥٢٢) — **بقرار المالك**، ونقضاً لاستثنائهم في
 * ٥٠٦ — وعلى بطاقتهم «صديقك» لا «إضافة». والمتابَعُ ليس صديقاً (القاعدة ٢٦٣).
 */
async function friendIds(userId: string): Promise<string[]> {
  const rows = await prisma.friendship.findMany({
    where: { status: "ACCEPTED", follow: false, OR: [{ requesterId: userId }, { addresseeId: userId }] },
    select: { requesterId: true, addresseeId: true },
  });
  return rows.map((row) => (row.requesterId === userId ? row.addresseeId : row.requesterId));
}

/** موافقاتُ من حُذف حسابُه تبقى سنةً ثمّ تُكنس (القاعدة ٥٠٦). */
export async function sweepConsents(): Promise<void> {
  await prisma.discoverConsent.deleteMany({
    where: { userId: null, orphanedAt: { lt: new Date(Date.now() - 365 * 86_400_000) } },
  });
}

/** شرطُ الظاهر في النتائج — بالغٌ وافق ولم يُخفَ ولا يُراجَع ولا موقوف. */
function shownWhere(now: Date) {
  const adultBy = new Date(Date.UTC(now.getUTCFullYear() - ADULT_AGE, now.getUTCMonth(), now.getUTCDate()));
  return Prisma.sql`u."discoverOn" = true AND u."discoverHidden" = false AND u."discoverBanned" = false
    AND u."ageReview" = false AND u."birthDate" IS NOT NULL AND u."birthDate" <= ${adultBy}
    AND (u."appleAgeHigh" IS NULL OR u."appleAgeHigh" >= ${ADULT_AGE})
    AND (u."suspendedUntil" IS NULL OR u."suspendedUntil" < ${now})
    AND u."deactivatedAt" IS NULL`;
}

const PAGE = 20;

/** اشتراكٌ ساري الآن — ما مضى `plusUntil` منتهٍ ولو لم يمرّ الكنس. */
function plusNow(row: { isPlus: boolean; plusUntil: Date | null }, now = new Date()): boolean {
  return Boolean(row.isPlus && (!row.plusUntil || row.plusUntil > now));
}

async function requirePlus(userId: string, what: string) {
  const row = await prisma.user.findUnique({ where: { id: userId }, select: { isPlus: true, plusUntil: true } });
  if (!row || !plusNow(row)) throw forbidden(`${what} لمشتركي آثار+`);
}

const CARD_SELECT = {
  id: true,
  name: true,
  bio: true,
  avatarMediaId: true,
  coverMediaId: true,
  coverX: true,
  coverY: true,
  coverZoom: true,
  isPlus: true,
  isLite: true,
  plusUntil: true,
  tag: { select: { name: true, bg: true, fg: true } },
  frame: { select: { spec: true, mediaId: true, frameHole: true, fit: true } },
  charm: { select: { spec: true, mediaId: true, fit: true } },
  discoverBoost: true,
} as const;

/** البطاقاتُ بترتيب معرّفاتها، ومعها حالُ الطلب والحفظ لصاحب الطلب. */
async function cards(userId: string, ids: string[]) {
  if (ids.length === 0) return [];
  const [people, pending, saves, friends] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: ids } }, select: CARD_SELECT }),
    prisma.friendship.findMany({
      where: { status: "PENDING", requesterId: userId, addresseeId: { in: ids } },
      select: { addresseeId: true },
    }),
    prisma.discoverSave.findMany({ where: { userId, targetId: { in: ids } }, select: { targetId: true } }),
    friendIds(userId),
  ]);
  const friend = new Set(friends);
  const sent = new Set(pending.map((p) => p.addresseeId));
  const saved = new Set(saves.map((p) => p.targetId));
  const byId = new Map(people.map((p) => [p.id, p]));
  const now = new Date();
  return ids.flatMap((id) => {
    const person = byId.get(id);
    if (!person) return [];
    const { isPlus, plusUntil, discoverBoost, ...rest } = person;
    // `rank` المركزُ اليدويّ (١ الأعلى، ٠ لا مركز) — للتاج الذهبيّ/الفضّيّ/النحاسيّ للمراكز ١/٢/٣.
    // و`pinned` يبقى لبناء المتجر القائم الذي يرسم «مثبّت» (القاعدة ٥١٣): جوّالٌ قديمٌ لا يعرف `rank`.
    return [{ ...rest, isPlus: plusNow({ isPlus, plusUntil }, now), rank: discoverBoost, pinned: discoverBoost > 0, sent: sent.has(id), saved: saved.has(id), friend: friend.has(id) }];
  });
}

/** بعد رفض طلبٍ من الاكتشاف لا يُرسل مرسلُه ثانيةً ولا يرى صاحبَه في النتائج هذه المدّة (القاعدة ٥٠٤). */
const DECLINE_DAYS = 30;

async function declinedBy(userId: string, now = new Date()): Promise<string[]> {
  const rows = await prisma.discoverDecline.findMany({
    where: { requesterId: userId, createdAt: { gte: new Date(now.getTime() - DECLINE_DAYS * 86_400_000) } },
    select: { addresseeId: true },
  });
  return rows.map((row) => row.addresseeId);
}

/** ما يُعدّ نشراً في نقاط النشاط: ما كتبه صاحبُه بيده لا أسطرُ النظام. */
const OWN_KINDS = ["PHOTO", "PLACE", "THOUGHT", "MUSIC", "MOOD", "QUESTION"];

/**
 * الصفحةُ (القاعدة ٥٠٤/٥١٣): **المرتَّبون يدوياً من اللوحة أوّلاً بمركزهم** (`discoverBoost` = المركز، ١ الأعلى،
 * ثابتٌ للجميع لأنّه مفتاحُ الترتيب الأوّل غيرُ المخلوط)، ثمّ **نقاطُ النشاط** — الحاضرُ في التطبيق ومن ينشر
 * ويتفاعل مع أصدقائه يرتفع وحده:
 * - الحضور: ٣ لمن ظهر اليوم، و٢ في أسبوع، و١ في شهر.
 * - النشر: ٠٫٣ لكلّ لحظةٍ كتبها في أسبوعين، حتى عشر.
 * - التفاعل: ٠٫١ لكلّ تفاعلٍ أو تعليقٍ كتبه في أسبوعين، حتى ثلاثين.
 * والنقاطُ تُضرب في عاملٍ مخلوطٍ ثابتٍ ليومه ولبذرته (٠٫٦–١) فلا تتجمّد القائمةُ على الأنشط وحدهم،
 * و«حدّث» يبدّل البذرة؛ **ومشتركُ آثار+ في ١٫٤** (القاعدة ٥٠٢) — فرصٌ أكبر لا ترتيبٌ مضمون.
 * ولا موقعَ في الترتيب. **والتصفيةُ بالاهتمامات لمشتركي آثار+**: الأكثرُ اشتراكاً أوّلاً ثمّ النقاط.
 */
export async function list(userId: string, offset: number, seed: string, interests: string[] = []) {
  await requireAccess(userId);
  const filter = [...new Set(interests)].slice(0, 25);
  if (filter.length) await requirePlus(userId, "التصفية بالاهتمامات");
  const now = new Date();
  const [blocked, declined] = await Promise.all([blockedWith(userId), declinedBy(userId, now)]);
  const skip = [userId, ...blocked, ...declined];
  const key = `${userId}:${seed}:${now.toISOString().slice(0, 10)}`;
  const day = new Date(now.getTime() - 86_400_000);
  const week = new Date(now.getTime() - 7 * 86_400_000);
  const fortnight = new Date(now.getTime() - 14 * 86_400_000);
  const month = new Date(now.getTime() - 30 * 86_400_000);
  const rank = Prisma.sql`(1
      + CASE WHEN u."lastSeenAt" >= ${day} THEN 3 WHEN u."lastSeenAt" >= ${week} THEN 2 WHEN u."lastSeenAt" >= ${month} THEN 1 ELSE 0 END
      + 0.3 * LEAST(10, (SELECT COUNT(*) FROM "Moment" m WHERE m."authorId" = u.id AND m."createdAt" >= ${fortnight}
          AND m."kind"::text IN (${Prisma.join(OWN_KINDS)})))
      + 0.1 * LEAST(30, (SELECT COUNT(*) FROM "Reaction" r WHERE r."userId" = u.id AND r."createdAt" >= ${fortnight})
          + (SELECT COUNT(*) FROM "Comment" c WHERE c."userId" = u.id AND c."createdAt" >= ${fortnight})))
    * (0.6 + 0.4 * (('x' || substr(md5(u.id || ${key}), 1, 8))::bit(32)::bigint / 4294967296.0))
    * CASE WHEN u."isPlus" = true AND (u."plusUntil" IS NULL OR u."plusUntil" > ${now}) THEN 1.4 ELSE 1 END`;

  const rows = filter.length
    ? await prisma.$queryRaw<{ id: string }[]>`
        SELECT u.id FROM "User" u
        WHERE ${shownWhere(now)} AND u.id NOT IN (${Prisma.join(skip)})
          AND u."interests" && ${filter}::text[]
        ORDER BY (CASE WHEN u."discoverBoost" > 0 THEN u."discoverBoost" ELSE 2147483647 END) ASC,
          cardinality(ARRAY(SELECT unnest(u."interests") INTERSECT SELECT unnest(${filter}::text[]))) DESC,
          ${rank} DESC, u.id
        OFFSET ${offset} LIMIT ${PAGE + 1}`
    : await prisma.$queryRaw<{ id: string }[]>`
        SELECT u.id FROM "User" u
        WHERE ${shownWhere(now)} AND u.id NOT IN (${Prisma.join(skip)})
        ORDER BY (CASE WHEN u."discoverBoost" > 0 THEN u."discoverBoost" ELSE 2147483647 END) ASC, ${rank} DESC, u.id
        OFFSET ${offset} LIMIT ${PAGE + 1}`;
  const ids = rows.slice(0, PAGE).map((r) => r.id);
  return { people: await cards(userId, ids), next: rows.length > PAGE ? offset + PAGE : null };
}

/**
 * المحفوظون (القاعدة ٥٠٢): لمشتركي آثار+، الأحدثُ حفظاً أوّلاً. **ومن سحب موافقتَه أو لم يعد
 * مؤهّلاً لا يُعرض** — الحفظُ لا يتجاوز الظهور — ولا المحجوب.
 */
export async function saved(userId: string) {
  await requireAccess(userId);
  await requirePlus(userId, "الحسابات المحفوظة");
  const blocked = await blockedWith(userId);
  const skip = [userId, ...blocked];
  const now = new Date();
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT u.id FROM "DiscoverSave" s JOIN "User" u ON u.id = s."targetId"
    WHERE s."userId" = ${userId} AND ${shownWhere(now)} AND u.id NOT IN (${Prisma.join(skip)})
    ORDER BY s."createdAt" DESC LIMIT 200`;
  return { people: await cards(userId, rows.map((r) => r.id)), next: null };
}

/** حفظُ حسابٍ ظاهرٍ أو نزعُه — لمشتركي آثار+. والنزعُ متاحٌ ولو انتهى الاشتراك. */
export async function save(userId: string, targetId: string, on: boolean) {
  if (!on) {
    await prisma.discoverSave.deleteMany({ where: { userId, targetId } });
    return { saved: false };
  }
  await requireAccess(userId);
  await requirePlus(userId, "حفظ الحسابات");
  const shown = await prisma.$queryRaw<{ id: string }[]>`
    SELECT u.id FROM "User" u WHERE u.id = ${targetId} AND ${shownWhere(new Date())}`;
  if (shown.length === 0 || targetId === userId) throw notFound("لا يوجد هذا الحساب");
  if ((await blockedWith(userId)).includes(targetId)) throw notFound("لا يوجد هذا الحساب");
  await prisma.discoverSave.upsert({
    where: { userId_targetId: { userId, targetId } },
    create: { userId, targetId },
    update: {},
  });
  return { saved: true };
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

export const NOTE_MAX = 120;

/** يُختم يومُ بلوغ الحدّ مرّةً — ختمٌ قائمٌ من اليوم نفسه لا يُكتب فوقه. */
async function stampCap(userId: string, now: Date) {
  await prisma.user
    .updateMany({
      where: { id: userId, OR: [{ discoverCapAt: null }, { discoverCapAt: { lt: riyadhDayStart(now) } }] },
      data: { discoverCapAt: now },
    })
    .catch(() => {});
}

/**
 * جرسُ «تقدر ترسل طلبات من جديد» (القاعدة ٥١٣): من بلغ حدَّ أمسٍ يُقرع له بعد منتصف ليل الرياض —
 * مشتركاً في آثار+ أو لا. والختمُ يُمحى **قبل** الإرسال بشرط «ما زال كما قرأتُه» فلا يُقرع مرّتين،
 * ومن في وضعه الهادئ يُعاد ختمُه فيُقرع له بعده. ومن لم يعد مؤهّلاً يُمحى ختمُه بلا جرس.
 */
export async function bellCapReset(now = new Date()) {
  const start = riyadhDayStart(now);
  const rows = await prisma.user.findMany({
    where: { discoverCapAt: { lt: start } },
    select: { id: true, discoverCapAt: true, discoverBanned: true, suspendedUntil: true },
    take: 500,
  });
  for (const row of rows) {
    const claimed = await prisma.user.updateMany({
      where: { id: row.id, discoverCapAt: row.discoverCapAt },
      data: { discoverCapAt: null },
    });
    if (claimed.count === 0) continue;
    if (row.discoverBanned || (row.suspendedUntil && row.suspendedUntil > now)) continue;
    const outcome = await push({
      userId: row.id,
      kind: "NEWS",
      title: "اكتشف العالم",
      body: "تقدر الحين ترسل طلبات صداقة من جديد في «اكتشف العالم»",
      path: "/world",
    });
    if (outcome === "quiet") {
      await prisma.user.updateMany({ where: { id: row.id, discoverCapAt: null }, data: { discoverCapAt: new Date(start.getTime() - 1) } });
    }
    console.log(`[اكتشف العالم] جرس الحدّ ← ${row.id}: ${outcome}`);
  }
}

/**
 * الإضافةُ من البطاقة: الطرفان مؤهّلان، والآخرُ ما زال ظاهراً، وفي الحدّ اليوميّ.
 * **ورسالةُ التعريف لمشتركي آثار+** (القاعدة ٥٠٢): ١٢٠ حرفاً تمرّ بقائمة الكلمات، وتُكتب على
 * الطلب نفسه فيقرؤها صاحبُه في طلبات الصداقة.
 */
export async function add(userId: string, targetId: string, note?: string) {
  await requireAccess(userId);
  const now = new Date();
  const shown = await prisma.$queryRaw<{ id: string }[]>`
    SELECT u.id FROM "User" u WHERE u.id = ${targetId} AND ${shownWhere(now)}`;
  if (shown.length === 0) throw notFound("لا يوجد هذا الحساب");
  if ((await declinedBy(userId, now)).includes(targetId)) throw forbidden("لا يمكن إرسال طلب لهذا الحساب الآن");

  const me = await prisma.user.findUnique({ where: { id: userId }, select: { isPlus: true, plusUntil: true } });
  const plus = Boolean(me && plusNow(me, now));
  const text = note?.trim().slice(0, NOTE_MAX) || null;
  if (text && !plus) throw forbidden("رسالة التعريف لمشتركي آثار+");
  if (text) await guard(text);
  const [limit, used] = await Promise.all([
    dailyLimit(plus),
    prisma.friendship.count({
      where: { requesterId: userId, source: "DISCOVER", createdAt: { gte: riyadhDayStart(now) } },
    }),
  ]);
  if (used >= limit) {
    await stampCap(userId, now);
    throw forbidden(plus ? "بلغت حدّ طلبات اليوم — جرّب غداً" : "بلغت حدّ طلبات اليوم — مشتركو آثار+ لهم حدٌّ أعلى");
  }
  const result = await requestFriend(userId, targetId, "DISCOVER");
  if (used + 1 >= limit) await stampCap(userId, now);
  if (text && result.status === "PENDING") {
    await prisma.friendship.updateMany({
      where: { requesterId: userId, addresseeId: targetId, status: "PENDING" },
      data: { note: text },
    });
  }
  return result;
}
