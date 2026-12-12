import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { prisma } from "@athar/db";
import { consume, sendReset, sendVerify } from "./email-tokens";
import { letterHtml, sendMail } from "./mail";
import { reactivateOnLogin } from "./deactivate";
import { exchangeTikTok, readIdentity, upsertIdentity } from "./oauth";
import { MIN_AGE, TOKEN, UNVERIFIED_MINUTES, ageOn, appUrl, parseBirth } from "@athar/shared";
import { hashToken, newFamily, readRefresh, signAccess, signRefresh } from "../lib/tokens";
import { badRequest, forbidden, unauthorized } from "../lib/errors";
import { suspensionOf, untilText } from "../middleware/auth";
import { type Client, type LoginMethod, labelOf, recordEvent, recordLogin } from "./logins";

const scrypt = promisify(scryptCb) as (
  password: string,
  salt: Buffer,
  keylen: number,
) => Promise<Buffer>;

/**
 * كلمة المرور: scrypt بملحٍ لكل حساب.
 *
 * الملح يُمرَّر بايتاتٍ لا نصّاً سداسياً — بحرفيّة ما يفعله الويب الحالي:
 * تمريره نصّاً يشتقّ مفتاحاً مختلفاً، فتُغلق الحسابات القائمة في وجه
 * أصحابها. الصيغة `salt:hash` بالسداسي في الحالتين.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 64);
  return `${salt.toString("hex")}:${key.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [saltHex, keyHex] = stored.split(":");
  if (!saltHex || !keyHex) return false;
  const got = await scrypt(password, Buffer.from(saltHex, "hex"), 64);
  const want = Buffer.from(keyHex, "hex");
  // مقارنةٌ ثابتة الزمن: المقارنة العادية تُسرّب طول التطابق.
  return got.length === want.length && timingSafeEqual(got, want);
}

const PUBLIC_USER = {
  id: true,
  name: true,
  email: true,
  handle: true,
  memberNo: true,
  role: true,
  isPlus: true,
  isLite: true,
  avatarMediaId: true,
} as const;

/**
 * ما يُعطى للعميل: توكنان ومعلومات الحساب — بلا كلمة مرور ولا ملخّصها.
 *
 * العائلة تُورَّث عند التجديد ولا تُستأنف: هي خيط الجلسة الواحدة من أول
 * دخولٍ إلى آخر تجديد. عائلةٌ جديدة مع كل تجديد تقطع الخيط، فتُصبح
 * إعادةُ استعمال توكنٍ قديم لا تُسقط إلا نفسها — ويبقى ما في يد السارق
 * صالحاً. وهذا ما كشفه الفحص.
 */
async function issue(
  user: { id: string; role: "USER" | "ADMIN" },
  client?: Client,
  inherited?: string,
  carried?: { deviceKey: string | null; label: string | null },
) {
  const family = inherited ?? newFamily();
  const [access, refresh] = await Promise.all([
    signAccess(user.id, user.role),
    signRefresh(user.id, family),
  ]);

  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      hash: hashToken(refresh),
      family,
      device: client?.ua.slice(0, 120) || null,
      // بصمةُ الجهاز واسمُه يُنسخان مع كلّ تدوير (القاعدة ٥٤٠): تجديدٌ من نسخةٍ لا ترسلهما
      // لا يمحو ما قاله الدخول.
      deviceKey: client?.key || carried?.deviceKey || null,
      label: (client?.key ? client.label : null) || carried?.label || client?.label || null,
      expiresAt: new Date(Date.now() + TOKEN.refreshDays * 86_400_000),
    },
  });

  return { accessToken: access, refreshToken: refresh, family };
}

/** جلسةٌ جديدة من دخول: تُصدَر ثمّ يُكتب سطرُها ويُقرع الجرسُ للجهاز الجديد. */
async function openSession(
  user: { id: string; role: "USER" | "ADMIN" },
  client: Client | undefined,
  method: LoginMethod,
) {
  const { family, ...tokens } = await issue(user, client);
  if (client) void recordLogin(user.id, client, method, family);
  // الدخولُ يُرجع الحسابَ الموقوف كما كان (القاعدة ٥٤٨).
  await reactivateOnLogin(user.id).catch(() => false);
  return tokens;
}

/**
 * طلبُ التسجيل بالبريد — **ولا يُنشأ حساب**.
 *
 * حسابٌ يُنشأ قبل التأكيد يأخذ رقمَ عضويّةٍ من المتسلسلة، فإذا حُذف
 * لأنّ صاحبه لم يؤكّد بقيت فجوةٌ لا صاحب لها — والرقمُ لا يُعاد
 * استعماله ولا يصحّ أن يُعاد (القاعدة ١٥): رابطُ المشاركة
 * `/u/<الرقم>` يصير حينئذٍ لشخصٍ آخر.
 *
 * فيُحفظ الطلبُ في `PendingSignup`، ويُولَد `User` عند فتح الرابط.
 * والرابطُ يفتح صفحةَ الويب (`SITE_URL/app/verify`) لا التطبيق: بابٌ
 * واحدٌ يُصان، ومن فُتح حسابه يدخل من شاشة الدخول بكلمته.
 *
 * **ولا توكنَ يُردّ هنا**: لا حساب بعدُ فلا جلسة.
 */
export async function register(input: { email: string; password: string; name: string; inviterNo?: number; birthDate?: string }) {
  // تاريخُ الميلاد (القاعدة ٥٠١): دون الثالثة عشرة لا يُنشأ حساب، ولا يُحفظ شيء.
  const birth = input.birthDate ? parseBirth(input.birthDate) : null;
  if (input.birthDate && !birth) throw badRequest("تاريخ الميلاد غير صحيح");
  if (birth && ageOn(birth) < MIN_AGE)
    throw badRequest("وفق سياسة الاستخدام في آثار، يشترط أن يكون عمر المستخدم ١٣ سنة على الأقل لاستخدام التطبيق.");
  const taken = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
  if (taken) throw badRequest("هذا البريد مسجّل — سجّل الدخول به");

  const token = randomBytes(32).toString("base64url");
  const data = {
    name: input.name,
    passwordHash: await hashPassword(input.password),
    tokenHash: createHash("sha256").update(token).digest("hex"),
    expiresAt: new Date(Date.now() + UNVERIFIED_MINUTES * 60_000),
    inviterNo: input.inviterNo ?? null,
    birthDate: birth,
  };

  // وطلبٌ ثانٍ بالبريد نفسه يحلّ محلّ الأوّل: من لم تصله الرسالة يعيد،
  // ولا يُردّ بـ«مسجّل» على طلبٍ لم يكتمل.
  await prisma.pendingSignup.upsert({
    where: { email: input.email },
    create: { email: input.email, ...data },
    update: data,
  });

  const sent = await sendSignupLink(input.email, input.name, token);
  // وفشلُ الإرسال يُقال: هذه هي البابُ الوحيد، ومن ظنّ أنّ حسابه فُتح
  // وينتظر رسالةً لن تأتي ينتظر أبداً.
  if (!sent) throw badRequest("تعذّر إرسال الرسالة — حاول بعد قليل");

  return { ok: true, sent: true as const };
}

/** يكنس الطلبات التي انقضت مهلتُها — لا حساب لها فلا شيء يُحذف معها. */
export async function sweepPendingSignups(): Promise<number> {
  const { count } = await prisma.pendingSignup.deleteMany({
    where: { expiresAt: { lt: new Date() } },
  });
  return count;
}

/**
 * «نسيت كلمة المرور»: رسالةٌ برابطٍ لساعة.
 *
 * والجواب واحدٌ وُجد الحساب أو لم يوجد — وإلّا صار البابُ وسيلةً لمعرفة
 * من عندنا حساب.
 */
export async function forgot(email: string) {
  const user = await prisma.user.findUnique({
    where: { email: email.trim().toLowerCase() },
    select: { id: true, email: true, name: true },
  });
  // ومن لا بريدَ له (دخل بسناب) لا يصله شيء — ولا يُقال ذلك للسائل.
  if (user?.email) await sendReset(user.id, user.email, user.name);
  return { ok: true };
}

/**
 * ضبطُ كلمة المرور بالرمز.
 *
 * والجلساتُ القائمة تُبطَل: من نسي كلمته قد يكون فقد جهازه، وهذا بابُه
 * الوحيد لإخراج من فيه. ومن وصلته الرسالة يملك البريد، فهو تأكيدُه.
 */
export async function resetPassword(input: { token: string; password: string }) {
  const read = await consume(input.token, "RESET");
  if ("error" in read) throw badRequest(read.error);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: read.userId },
      data: {
        passwordHash: await hashPassword(input.password),
        emailVerifiedAt: new Date(),
      },
    }),
    prisma.refreshToken.deleteMany({ where: { userId: read.userId } }),
  ]);
  return { ok: true };
}

/** تأكيدُ البريد بالرمز — من الرابط أو من داخل التطبيق. */
export async function verifyEmail(token: string) {
  const read = await consume(token, "VERIFY");
  if ("error" in read) throw badRequest(read.error);

  await prisma.user.update({
    where: { id: read.userId },
    data: { emailVerifiedAt: new Date() },
  });
  return { ok: true };
}

/** إعادةُ إرسال رسالة التأكيد لصاحب الجلسة. */
export async function resendVerify(userId: string) {
  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, name: true, emailVerifiedAt: true },
  });
  if (!row) throw badRequest("لا يوجد هذا الحساب");
  if (!row.email) throw badRequest("اربط بريدك أوّلاً");
  if (row.emailVerifiedAt) return { ok: true, already: true };

  const sent = await sendVerify(userId, row.email, row.name);
  if (!sent) throw badRequest("تعذّر الإرسال الآن — جرّب بعد دقيقة");
  return { ok: true };
}

/**
 * الدخول بمزوّد: يتحقّق الخادمُ من الرمز، ثمّ يجد الحساب أو ينشئه،
 * ثمّ يُصدر جلستنا نحن — لا جلسةَ المزوّد.
 *
 * والموقوفُ مؤقّتاً لا تُصدَر له جلسة من هنا كما لا تُصدَر من الدخول
 * بالبريد: بابٌ ثانٍ يتجاوز الإيقاف ليس إيقافاً.
 */
export async function oauth(input: {
  provider: "GOOGLE" | "APPLE" | "SNAP" | "TIKTOK";
  idToken: string;
  name?: string | null;
  client?: Client;
}) {
  /*
     تيك توك يأتي بشيفرةٍ لا برمز: تُبادَل هنا بسرّ العميل (`exchangeTikTok`)،
     وبعنوان العودة الذي طلبها به الجوّال حرفاً بحرف — وهو عنوانُ الويب نفسه
     (`/api/tiktok/finish` يرتدّ بالجوّال إليه): عنوانٌ واحدٌ يُسجَّل عندها.
  */
  let token = input.idToken;
  if (input.provider === "TIKTOK") {
    try {
      token = await exchangeTikTok(input.idToken, appUrl("/api/tiktok/finish"));
    } catch (problem) {
      if (problem instanceof Error && problem.message.includes("غير مفعّل")) throw problem;
      throw unauthorized("تعذّر التحقّق من الرمز");
    }
  }
  const identity = await readIdentity(input.provider, token, input.name ?? null);
  const { userId } = await upsertIdentity(identity);

  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: PUBLIC_USER,
  });
  if (!row) throw unauthorized("تعذّر الدخول");

  const held = await suspensionOf(userId);
  if (held) {
    throw forbidden(
      `حسابك موقوف حتى ${untilText(held.until)}${held.reason ? ` — ${held.reason}` : ""}`,
    );
  }

  return { user: row, ...(await openSession(row, input.client, input.provider)) };
}

export async function login(input: { email: string; password: string; client?: Client }) {
  const row = await prisma.user.findUnique({
    where: { email: input.email },
    select: { ...PUBLIC_USER, passwordHash: true },
  });

  // رسالةٌ واحدة للحالتين: «لا يوجد حساب» تقول للمهاجم أيّ بريدٍ مسجّل.
  // ومن دخل بمزوّدٍ ولم يضع كلمةً بعد لا كلمةَ له تُطابَق.
  if (!row || !row.passwordHash || !(await verifyPassword(input.password, row.passwordHash))) {
    throw unauthorized("البريد أو كلمة المرور غير صحيحة");
  }

  /*
    والموقوف مؤقّتاً لا تُصدَر له جلسة.

    ولا يُقال «البريد أو كلمة المرور غير صحيحة»: هو أدخلهما صحيحين،
    وإخفاءُ السبب يجعله يظنّ حسابه سُرق فيغيّر كلمته مراراً بلا فائدة.
    وقد عرفنا أنّه هو بعد فحص كلمته، فلا شيء يُسرَّب بإخباره.
  */
  const held = await suspensionOf(row.id);
  if (held) {
    throw forbidden(
      `حسابك موقوف حتى ${untilText(held.until)}${held.reason ? ` — ${held.reason}` : ""}`,
    );
  }

  const { passwordHash: _ignored, ...user } = row;
  return { user, ...(await openSession(user, input.client, "PASSWORD")) };
}

/**
 * التجديد بتدوير التوكن.
 *
 * كل تجديدٍ يُبطل القديم ويصدر جديداً. وإن عاد توكنٌ مُبطَل فهذه سرقةٌ
 * ظاهرة: تُلغى عائلة الجلسة كلها ويُطالَب صاحبها بالدخول من جديد.
 */
export async function refresh(token: string, client?: Client) {
  let claims: { sub: string; family: string };
  try {
    claims = await readRefresh(token);
  } catch {
    throw unauthorized("انتهت الجلسة — سجّل الدخول");
  }

  const row = await prisma.refreshToken.findUnique({ where: { hash: hashToken(token) } });

  if (!row || row.userId !== claims.sub) throw unauthorized("جلسة غير معروفة");

  /*
    مهلةُ التدوير (القاعدة ٤٢٨): الجوّالُ يرسل التجديد فيُدوَّر هنا، ثمّ يضيع الردُّ في
    شبكةٍ ضعيفة أو يُغلق التطبيقُ قبل أن يحفظه — فيعود بالقديم بعد لحظة. كان ذلك يُقرأ
    سرقةً فتُلغى العائلةُ كلُّها ويخرج صاحبُها بلا سبب. فالقديمُ المُدوَّر في دقيقتين،
    وله خلَفٌ حيٌّ صدر معه في العائلة نفسها، يُجدَّد ثانيةً ولا يُلغي شيئاً. والخروجُ
    يُبطل بلا خلَف، فتوكنُ من خرج لا يمرّ بهذا الباب.
  */
  if (row.revokedAt && row.expiresAt > new Date() && Date.now() - row.revokedAt.getTime() < 120_000) {
    const successor = await prisma.refreshToken.findFirst({
      where: {
        family: row.family,
        revokedAt: null,
        createdAt: { gte: new Date(row.revokedAt.getTime() - 5_000), lte: new Date(row.revokedAt.getTime() + 5_000) },
      },
      select: { id: true },
    });
    if (successor) {
      const user = await prisma.user.findUnique({ where: { id: row.userId }, select: PUBLIC_USER });
      if (!user) throw unauthorized();
      const { family: _f, ...tokens } = await issue(user, client, row.family, row);
      return { user, ...tokens };
    }
  }

  if (row.revokedAt || row.expiresAt <= new Date()) {
    await prisma.refreshToken.updateMany({
      where: { family: row.family, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    throw unauthorized("جلسة منتهية — سجّل الدخول");
  }

  const user = await prisma.user.findUnique({ where: { id: row.userId }, select: PUBLIC_USER });
  if (!user) throw unauthorized();

  await prisma.refreshToken.update({
    where: { id: row.id },
    data: { revokedAt: new Date() },
  });

  const { family: _f, ...tokens } = await issue(user, client, row.family, row);
  return { user, ...tokens };
}

/** الخروج: يُبطل جلسةً واحدة. والخروج من كل الأجهزة يُبطل ما لصاحبها. */
export async function logout(token: string): Promise<void> {
  const row = await prisma.refreshToken.findUnique({
    where: { hash: hashToken(token) },
    select: { userId: true, family: true, revokedAt: true, label: true, device: true, deviceKey: true },
  });
  await prisma.refreshToken.updateMany({
    where: { hash: hashToken(token), revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (row && !row.revokedAt) {
    await recordEvent(row.userId, "LOGOUT", {
      label: row.label || labelOf(row.device ?? "").label,
      device: row.deviceKey ?? "",
      family: row.family,
    });
  }
}

export async function logoutAll(userId: string): Promise<void> {
  await prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  // وجلساتُ الويب معها (القاعدة ٥٤٠): «من كل الأجهزة» يعني المتصفّحَ أيضاً.
  await prisma.user.update({ where: { id: userId }, data: { sessionsResetAt: new Date() } });
  await recordEvent(userId, "LOGOUT", { label: "كل الأجهزة" });
}

export async function profile(userId: string) {
  return prisma.user.findUnique({ where: { id: userId }, select: PUBLIC_USER });
}


/**
 * رسالةُ «افتح حسابك»: رابطٌ إلى صفحة الويب التي تُولّد الحساب.
 *
 * وهي لا تمرّ بـ`sendVerify`: تلك تحتاج `userId`، ولا حساب بعد.
 */
async function sendSignupLink(email: string, name: string, token: string): Promise<boolean> {
  const url = appUrl(`/verify?token=${token}`);
  if (!url) return false;
  return sendMail({
    to: email,
    subject: "أكّد بريدك لتفتح حسابك في آثار",
    text: `أهلاً ${name} — افتح هذا الرابط لتفتح حسابك: ${url}`,
    html: letterHtml({
      title: `أهلاً ${name}`,
      intro:
        "لم يُفتح حسابك بعد. افتح الرابط ليُفتح — ولا يعمل إلا لدقائق، فإن تأخّرتَ أعِد التسجيل.",
      button: "افتح حسابي",
      url,
      note: "إن لم تكن أنت من طلب هذا، تجاهل الرسالة ولا يحدث شيء.",
    }),
  });
}
