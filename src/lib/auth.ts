import "server-only";
import { cache } from "react";
import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies, headers } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { prisma } from "@/lib/db";
import { deliverTo } from "@/lib/dm";
import { clientIp } from "@/lib/rate-limit";
import { riyadhDay } from "@/lib/riyadh-day";
import { apiAs } from "@/lib/api-bridge";

const scrypt = promisify(scryptCallback) as (
  password: string,
  salt: Buffer,
  keylen: number,
) => Promise<Buffer>;

const SESSION_COOKIE = "athar_session";
const SESSION_DAYS = 30;

function secret(): Uint8Array {
  const value = process.env.AUTH_SECRET;
  if (!value) throw new Error("AUTH_SECRET مطلوب لتوقيع الجلسات");
  return new TextEncoder().encode(value);
}

/**
 * تجزئة كلمة المرور بـ scrypt من مكتبة Node القياسية.
 *
 * scrypt بدل bcrypt عمداً: لا اعتمادية إضافية، ومقاومته للعتاد المتخصص أفضل.
 * الملح يُخزَّن مع الناتج في نفس السلسلة بالشكل `salt:hash`.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = await scrypt(password, salt, 64);
  return `${salt.toString("hex")}:${derived.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [saltHex, hashHex] = stored.split(":");
  if (!saltHex || !hashHex) return false;

  const derived = await scrypt(password, Buffer.from(saltHex, "hex"), 64);
  const expected = Buffer.from(hashHex, "hex");

  // الطولان لازم يتطابقان قبل المقارنة، وإلا رمى timingSafeEqual.
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

/**
 * بصمةُ كلمة المرور في الجلسة: ضبطُها من «نسيت كلمتي» — أو تغييرُها — يُبطل
 * كلَّ كوكي صدر قبلها. كان الكوكي يعيش ثلاثين يوماً مهما جرى، فإعادةُ
 * الضبط تُخرج أجهزة الجوّال (توكن التجديد) وتترك المتصفّح المسروق داخلاً.
 * والبصمةُ مقطعٌ من تجزئة التجزئة: لا تُعيد شيئاً من الكلمة ولا من ملحها.
 * ومن لا كلمةَ له (دخل بمزوّد) بصمتُه ثابتة حتى يضعها.
 */
export function passwordMark(hash: string | null): string {
  return createHash("sha256").update(hash ?? "none").digest("base64url").slice(0, 16);
}

const DEVICE_COOKIE = "athar_dev";

/**
 * بصمةُ هذا المتصفّح (القاعدة ٥٤٠): عشوائيّةٌ تُولد مرّةً في كوكي httpOnly، فيُعرف
 * دخولُه الثاني أنّه هو لا «جهازٌ جديد». لا تخرج إلى طرفٍ ثالث ولا يقرؤها سكربت.
 */
async function deviceCookie(): Promise<string> {
  const store = await cookies();
  const have = store.get(DEVICE_COOKIE)?.value;
  if (have && /^[A-Za-z0-9_-]{16,64}$/.test(have)) return have;
  const fresh = randomBytes(24).toString("base64url");
  store.set(DEVICE_COOKIE, fresh, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 2 * 365 * 24 * 60 * 60,
  });
  return fresh;
}

export type LoginMethod = "PASSWORD" | "GOOGLE" | "APPLE" | "SNAP" | "TIKTOK" | "LINK";

/**
 * الجلسة. وبـ`method` هي دخول: يُكتب لها صفٌّ في الخادم بعائلةٍ (`fam`) تحملها
 * الكوكي — بها تُرى في «الأجهزة» وتُخرَج — ويُقرع جرسُ الجهاز الجديد (القاعدة ٥٤٠).
 * وبلاه (تغييرُ الكلمة) تُعاد الجلسةُ بعائلتها نفسها.
 */
export async function createSession(userId: string, method: LoginMethod | null = "PASSWORD"): Promise<void> {
  // الدخولُ يُرجع الحسابَ الموقوف كما كان (القاعدة ٥٤٨) — كباب الخادم.
  if (method) {
    await prisma.user
      .updateMany({ where: { id: userId, deactivatedAt: { not: null } }, data: { deactivatedAt: null, deleteAfter: null, deactivateWarnedAt: null } })
      .catch(() => undefined);
  }
  const row = await prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });

  let fam: string | null = null;
  if (method) {
    try {
      const head = await headers();
      const got = await apiAs<{ family: string }>(userId, "/v1/security/web-login", {
        method: "POST",
        body: { method },
        headers: {
          "user-agent": (head.get("user-agent") ?? "").slice(0, 300),
          "x-device-id": await deviceCookie(),
          "x-platform": "web",
        },
      });
      fam = got.family;
    } catch {
      // الخادمُ لا يردّ: جلسةٌ بلا عائلة تعمل، ولا يُمنع أحدٌ من الدخول لأنّ سطراً لم يُكتب.
    }
  } else {
    fam = await sessionFamily();
  }

  const token = await new SignJWT({ sub: userId, pv: passwordMark(row?.passwordHash ?? null), ...(fam ? { fam } : {}) })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(secret());

  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

/** عائلةُ جلسة هذا المتصفّح — لـ«هذا الجهاز» في القائمة ولإخراجه بالخروج. */
export async function sessionFamily(): Promise<string | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    return typeof payload.fam === "string" ? payload.fam : null;
  } catch {
    return null;
  }
}

export async function destroySession(): Promise<void> {
  const id = await currentUserId();
  const fam = await sessionFamily();
  if (id && fam) {
    await apiAs(id, "/v1/security/web-logout", { method: "POST", headers: { "x-session-family": fam } }).catch(() => undefined);
  }
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

/**
 * معرّف المستخدم من الجلسة، أو null إن لم توجد جلسة صالحة.
 *
 * وصالحةٌ تعني ثلاثاً: توقيعٌ سليم، وحسابٌ قائم، وبصمةُ كلمةٍ تطابق ما في
 * صفّه الآن — فالتحقّق يسأل القاعدة، ومرّةً لكل طلب (`cache`).
 */
export const currentUserId = cache(async function currentUserId(): Promise<string | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  let id: string;
  let pv: string | null;
  let fam: string | null;
  let iat: number;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    if (typeof payload.sub !== "string") return null;
    id = payload.sub;
    pv = typeof payload.pv === "string" ? payload.pv : null;
    fam = typeof payload.fam === "string" ? payload.fam : null;
    iat = typeof payload.iat === "number" ? payload.iat * 1000 : 0;
  } catch {
    // توقيع فاسد أو جلسة منتهية — يُعامَل كعدم تسجيل دخول.
    return null;
  }

  const row = await prisma.user.findUnique({ where: { id }, select: { passwordHash: true, sessionsResetAt: true } });
  // كوكي بلا بصمةٍ أو ببصمةٍ قديمة صدر قبل تغيير الكلمة، فلا يُقبل.
  if (!row || pv !== passwordMark(row.passwordHash)) return null;
  /*
    وجلسةٌ أُخرجت (القاعدة ٥٤٠): بعائلتها إن حملتها — صفُّها في الخادم أُبطل من
    «الأجهزة» — وإلّا بختم «أخرج الكل» و«أمّن حسابي» لما صدر قبله.
  */
  if (fam) {
    const live = await prisma.refreshToken.findFirst({
      where: { userId: id, family: fam, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true },
    });
    if (!live) return null;
  } else if (row.sessionsResetAt && iat < row.sessionsResetAt.getTime()) {
    return null;
  }
  return id;
});

/**
 * ختم الحضور.
 *
 * كتابةٌ عند كل طلب تُثقل القاعدة بلا فائدة — دقيقة واحدة تكفي لتمييز
 * «متصل الآن» عن «آخر ظهور». والفشل يُبتلع: الحضور زينة لا تُعطّل الصفحة.
 */
async function touch(id: string, lastSeenAt: Date | null) {
  if (lastSeenAt && Date.now() - lastSeenAt.getTime() < 60_000) return;
  try {
    await prisma.user.update({ where: { id }, data: { lastSeenAt: new Date() } });
  } catch {}
  // يومُ النشاط للوحة التحليلات (القاعدة ٣٠٧) — والقيدُ الفريد يجعل تكرارَه لا شيء.
  try {
    const day = riyadhDay();
    await prisma.dailyActive.createMany({
      data: [{ day: new Date(Date.UTC(day.y, day.m - 1, day.d)), userId: id, source: "web" }],
      skipDuplicates: true,
    });
  } catch {}
  /*
    ومن أين دخل — لكشف الحسابات المرتبطة في اللوحة (القاعدة ١٩٤). على الويب
    العنوانُ وحده: لا معرّفَ جهازٍ في المتصفّح إلا بتتبّعٍ لا نريده.
  */
  try {
    const ip = (await clientIp()).slice(0, 64);
    if (ip && ip !== "local") {
      await prisma.accessEvent.upsert({
        where: { userId_ip_device: { userId: id, ip, device: "" } },
        create: { userId: id, ip },
        update: { lastAt: new Date(), hits: { increment: 1 } },
      });
    }
  } catch {}
  // حضوره يعني أنّ ما أُرسل إليه قد وصله، فيرى المرسل الصحّين.
  await deliverTo(id);
}

export type SessionUser = {
  id: string;
  memberNo: number;
  name: string;
  handle: string | null;
  email: string | null;
  /// متى أُكّد البريد — `null` يعني لم يُؤكَّد، ولا يُمنع به شيء
  /// (القاعدة ١١٩ب). يُقرأ هنا ليُعرض التنبيه في الخطّ الزمنيّ.
  emailVerifiedAt: Date | null;
  city: string | null;
  bio: string | null;
  /** صيغةُ خطاب الكتاب (القاعدة ٢٦٠). */
  gender: "MALE" | "FEMALE" | "UNSPECIFIED" | null;
  isPlus: boolean;
  /** «آثار لايت» (القاعدة ٥٨٣). */
  isLite: boolean;
  liteUntil: Date | null;
  coins: number;
  createdAt: Date;
  role: "USER" | "ADMIN";
  /// مدى صلاحية اللوحة الممنوح لغير المالك.
  adminScope: "NONE" | "STORE" | "REPORTS" | "ALL";
  /// صلاحية الإشراف على المحتوى — مستقلّةٌ عن اللوحة، والمالك يملكها دائماً.
  canModerate: boolean;
  /// إيقافٌ مؤقّت قائم — `null` يشمل إيقافاً انقضى.
  suspendedUntil: Date | null;
  suspendedReason: string | null;
  avatarMediaId: string | null;
  coverMediaId: string | null;
  coverY: number;
  coverX: number;
  coverZoom: number;
  /** الملبوس الآن: المعرّفان ليُعرف أيّ صنفٍ عليه علامة «ملبوس». */
  frameId: string | null;
  backgroundId: string | null;
  charmId: string | null;
  frame: { spec: string; mediaId: string | null; frameHole: number | null } | null;
  /** الثيم الملبوس: صورته إن رُفعت، وتدرّجه إن لم تُرفع. */
  background: { spec: string; mediaId: string | null; palette: string | null; coverMediaId: string | null } | null;
  charm: { spec: string; mediaId: string | null } | null;
  tag: { name: string; bg: string; fg: string } | null;
};

/**
 * تُقرأ مرّة واحدة لكل طلب: التخطيط يقرأها ليلبس الثيم، والصفحة تقرأها
 * لمحتواها — بلا `cache` لصار الاستعلامان اثنين وختمُ الحضور مرّتين.
 */
export const currentUser = cache(async function currentUser(): Promise<SessionUser | null> {
  const id = await currentUserId();
  if (!id) return null;

  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      memberNo: true,
      name: true,
      handle: true,
      email: true,
      emailVerifiedAt: true,
      city: true,
      bio: true,
      gender: true,
      isPlus: true,
      plusUntil: true,
      // «آثار لايت» (القاعدة ٥٨٣).
      isLite: true,
      liteUntil: true,
      coins: true,
      createdAt: true,
      role: true,
      adminScope: true,
      canModerate: true,
      suspendedUntil: true,
      suspendedReason: true,
      avatarMediaId: true,
      coverMediaId: true,
      coverY: true,
      coverX: true,
      coverZoom: true,
      lastSeenAt: true,
      frameId: true,
      backgroundId: true,
      charmId: true,
      frame: { select: { spec: true, mediaId: true, frameHole: true, fit: true } },
      background: { select: { spec: true, mediaId: true, palette: true, coverMediaId: true } },
      charm: { select: { spec: true, mediaId: true, fit: true } },
      tag: { select: { name: true, bg: true, fg: true } },
    },
  });
  if (!user) return null;

  await touch(user.id, user.lastSeenAt);

  // الاشتراك المنتهي يُقرأ كغير مشترك دون انتظار مهمة تنظيف.
  const active = user.isPlus && (!user.plusUntil || user.plusUntil > new Date());

  return {
    id: user.id,
    memberNo: user.memberNo,
    name: user.name,
    handle: user.handle,
    email: user.email,
    emailVerifiedAt: user.emailVerifiedAt,
    city: user.city,
    bio: user.bio,
    gender: user.gender,
    isPlus: active,
    isLite: Boolean(user.isLite && user.liteUntil && user.liteUntil > new Date()),
    liteUntil: user.liteUntil,
    coins: user.coins,
    createdAt: user.createdAt,
    role: user.role,
    adminScope: user.adminScope,
    canModerate: user.role === "ADMIN" || user.canModerate,
    // انقضى = غير موقوف: التاريخ يبقى في الصفّ ولا يُقرأ حظراً.
    suspendedUntil:
      user.suspendedUntil && user.suspendedUntil > new Date() ? user.suspendedUntil : null,
    suspendedReason: user.suspendedReason,
    avatarMediaId: user.avatarMediaId,
    coverMediaId: user.coverMediaId,
    coverY: user.coverY,
    coverX: user.coverX,
    coverZoom: user.coverZoom,
    frameId: user.frameId,
    backgroundId: user.backgroundId,
    charmId: user.charmId,
    frame: user.frame,
    background: user.background,
    charm: user.charm,
    tag: user.tag,
  };
});

/** يستخدمها كل إجراء خادم يحتاج مستخدماً مسجَّلاً. */
export async function requireUser(): Promise<SessionUser> {
  const user = await currentUser();
  if (!user) throw new Error("غير مصرح");
  /*
    والموقوف مؤقّتاً يُمنع من الكتابة: `requireUser` بوّابةُ كل إجراءٍ
    يكتب، فشرطٌ واحد هنا أوثق من شرطٍ في كل إجراء يُنسى في واحد.
    والقراءة تبقى — `currentUser()` لا تمنع أحداً.
  */
  if (user.suspendedUntil) {
    throw new Error(
      `حسابك موقوف حتى ${new Intl.DateTimeFormat("ar-SA-u-ca-gregory", {
        dateStyle: "full",
        timeStyle: "short",
      }).format(user.suspendedUntil)}${user.suspendedReason ? ` — ${user.suspendedReason}` : ""}`,
    );
  }
  return user;
}
