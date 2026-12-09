import { createHash, randomBytes } from "node:crypto";
import type { Context } from "hono";
import { prisma } from "@athar/db";
import { SITE_URL, appUrl } from "@athar/shared";
import { clientIp, deviceOf } from "./access";
import { escapeHtml, letterHtml, sendMail } from "./mail";
import { push } from "./push";

/**
 * الأجهزة وسجلّ الدخول وتنبيهُ الجهاز الجديد (القاعدة ٥٤٠).
 *
 * **الجلسةُ عائلةُ توكن التجديد** (`RefreshToken.family`): خيطٌ واحدٌ من أوّل
 * دخولٍ إلى آخر تجديد، فالجهازُ الحاضر هو العائلةُ التي فيها توكنٌ حيّ، وإخراجُه
 * إبطالُ عائلته كلّها. وما يقرؤه صاحبُها اسمُ الجهاز كما قاله (`x-device-name`)
 * لا سطرُ المتصفّح الخام.
 *
 * **والجديدُ يُعرف ببصمة التثبيت** (`x-device-id` مجزَّأً — القاعدة ١٩٤)
 * لا بالعنوان: العنوانُ يتبدّل مع كلّ شبكة، والبصمةُ تبقى للجهاز. ولا يُنبَّه
 * حسابٌ عمرُه دقائق ولا حسابٌ بلا جهازٍ سابقٍ يُقاس عليه.
 */
export type Client = {
  /** سطرُ المتصفّح كما جاء — للسجلّ القديم (`RefreshToken.device`). */
  ua: string;
  /** بصمةُ الجهاز مجزَّأة، وفارغةٌ حين لا تُرسل. */
  key: string;
  /** ما يقرؤه صاحبُ الحساب: «iPhone 15 Pro · iOS 26.1». */
  label: string;
  platform: string;
  ip: string;
};

export type LoginMethod = "PASSWORD" | "GOOGLE" | "APPLE" | "SNAP" | "TIKTOK" | "LINK";

/** ما يرسله الجوّال، وإلّا ما يُقرأ من سطر المتصفّح. */
export function clientOf(c: Context): Client {
  const ua = (c.req.header("user-agent") ?? "").slice(0, 300);
  const named = clean(c.req.header("x-device-name"));
  const said = clean(c.req.header("x-platform"))?.toLowerCase();
  const read = labelOf(ua);
  return {
    ua,
    key: deviceOf(c),
    label: named || read.label,
    platform: said === "ios" || said === "android" || said === "web" ? said : read.platform,
    ip: clientIp(c),
  };
}

function clean(value: string | undefined): string {
  // ترويسةٌ يكتبها العميل: تُقصّ وتُنزع منها المحارف الخفيّة — تُعرض لصاحبها في قائمةٍ وبريد.
  return (value ?? "").replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, 60);
}

/** «Safari على Mac» من سطر المتصفّح — تقريبٌ يُقرأ، لا بصمة. */
export function labelOf(ua: string): { label: string; platform: string } {
  const u = ua.toLowerCase();
  const os = /iphone/.test(u)
    ? "iPhone"
    : /ipad/.test(u)
      ? "iPad"
      : /android/.test(u)
        ? "Android"
        : /mac os x|macintosh/.test(u)
          ? "Mac"
          : /windows/.test(u)
            ? "Windows"
            : /linux/.test(u)
              ? "Linux"
              : "";
  const browser = /edg\//.test(u)
    ? "Edge"
    : /opr\/|opera/.test(u)
      ? "Opera"
      : /firefox|fxios/.test(u)
        ? "Firefox"
        : /chrome|crios/.test(u)
          ? "Chrome"
          : /safari/.test(u)
            ? "Safari"
            : "";
  // تطبيقُنا بلا ترويسة الاسم (نسخةٌ قديمة): Expo يكتب «okhttp» أو «Darwin» أو اسمَ الحزمة.
  const app = /okhttp|darwin|cfnetwork|expo|athar/.test(u);
  const platform = app ? (/android|okhttp/.test(u) ? "android" : "ios") : "web";
  if (app) return { label: platform === "android" ? "تطبيق آثار على أندرويد" : "تطبيق آثار على iPhone", platform };
  if (browser && os) return { label: `${browser} على ${os}`, platform };
  return { label: browser || os || "جهاز غير معروف", platform };
}

const FRESH_ACCOUNT_MS = 10 * 60_000;

/**
 * يكتب سطرَ الدخول ويقرع الجرسَ إن كان الجهازُ جديداً.
 *
 * لا يرمي: دخولٌ لا يفشل لأنّ سطراً لم يُكتب أو رسالةً لم تخرج.
 */
export async function recordLogin(
  userId: string,
  client: Client,
  method: LoginMethod,
  family: string | null,
): Promise<void> {
  try {
    const newDevice = await isNewDevice(userId, client, family);
    await prisma.loginEvent.create({
      data: {
        userId,
        kind: "LOGIN",
        method,
        platform: client.platform,
        label: client.label,
        device: client.key,
        family,
        newDevice,
      },
    });
    if (newDevice) void alertNewDevice(userId, client, method);
  } catch (problem) {
    console.error("[سجل الدخول]", problem instanceof Error ? problem.message : problem);
  }
}

async function isNewDevice(userId: string, client: Client, family: string | null): Promise<boolean> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { createdAt: true } });
  if (!user || Date.now() - user.createdAt.getTime() < FRESH_ACCOUNT_MS) return false;

  if (client.key) {
    const [login, access, token] = await Promise.all([
      prisma.loginEvent.findFirst({ where: { userId, device: client.key }, select: { id: true } }),
      prisma.accessEvent.findFirst({ where: { userId, device: client.key }, select: { id: true } }),
      // وصفُّ هذه الجلسة نفسها كُتب قبل السؤال — لا يُقاس الجهازُ بنفسه.
      prisma.refreshToken.findFirst({
        where: { userId, deviceKey: client.key, ...(family ? { family: { not: family } } : null) },
        select: { id: true },
      }),
    ]);
    if (login || access || token) return false;
  } else {
    // بلا بصمة (متصفّحٌ مُسح كوكيه أو نسخةٌ قديمة): يُقاس بالاسم، فلا يُنبَّه على كلّ دخولٍ منه.
    const same = await prisma.loginEvent.findFirst({
      where: { userId, label: client.label },
      select: { id: true },
    });
    if (same) return false;
  }

  // وحسابٌ بلا أثرٍ سابقٍ يُقاس عليه لا يُنبَّه: أوّلُ دخولٍ بعد الميزة ليس «جهازاً جديداً».
  const [anyLogin, anyAccess] = await Promise.all([
    prisma.loginEvent.findFirst({ where: { userId }, select: { id: true } }),
    prisma.accessEvent.findFirst({ where: { userId, device: { not: "" } }, select: { id: true } }),
  ]);
  return Boolean(anyLogin || anyAccess);
}

const METHOD_NAME: Record<LoginMethod, string> = {
  PASSWORD: "البريد وكلمة المرور",
  GOOGLE: "Google",
  APPLE: "Apple",
  SNAP: "Snapchat",
  TIKTOK: "TikTok",
  LINK: "رابط الدخول",
};

function riyadhTime(date: Date): string {
  return new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-arab", {
    timeZone: "Asia/Riyadh",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

async function alertNewDevice(userId: string, client: Client, method: LoginMethod): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { name: true, email: true },
  });
  if (!user) return;
  const when = riyadhTime(new Date());

  void push({
    userId,
    kind: "SECURITY",
    title: "دخول من جهاز جديد",
    body: `${client.label} — إن لم تكن أنت، أخرجه من «الأجهزة وسجل الدخول»`,
    path: "/settings/security",
  });

  if (!user.email || !SITE_URL) return;
  const token = randomBytes(32).toString("base64url");
  await prisma.emailToken.create({
    data: {
      userId,
      kind: "SECURE",
      tokenHash: createHash("sha256").update(token).digest("hex"),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  });
  const url = appUrl(`/secure?token=${token}`);
  await sendMail({
    to: user.email,
    subject: "دخول جديد إلى حسابك في آثار",
    text: `${user.name} — دخل أحدٌ حسابك من ${client.label} (${METHOD_NAME[method]}) ${when}. إن لم تكن أنت، أمّن حسابك: ${url}`,
    html: letterHtml({
      title: "دخول من جهاز جديد",
      intro: `${escapeHtml(user.name)}، دخل أحدٌ حسابك من <b>${escapeHtml(client.label)}</b> عبر ${METHOD_NAME[method]}، ${escapeHtml(when)} بتوقيت الرياض. إن كنت أنت فلا تفعل شيئاً.`,
      button: "ما كنت أنا؟ أمّن حسابي",
      url,
      note: "الزرّ يُخرج كلَّ الأجهزة من حسابك ويرسل لك رابطاً لتغيير كلمة المرور. يعمل يوماً واحداً ومرّةً واحدة.",
    }),
  }).catch(() => undefined);
}

/** سطرٌ بلا جرس: خروجٌ أو إخراجُ جهاز أو «أمّن حسابي». */
export async function recordEvent(
  userId: string,
  kind: "LOGOUT" | "REVOKED" | "SECURED",
  info: { label?: string; platform?: string; device?: string; family?: string | null },
): Promise<void> {
  await prisma.loginEvent
    .create({
      data: {
        userId,
        kind,
        label: info.label ?? "",
        platform: info.platform ?? "",
        device: info.device ?? "",
        family: info.family ?? null,
      },
    })
    .catch(() => undefined);
}

/** الأجهزةُ الحاضرة: عائلةٌ فيها توكنٌ حيّ — بآخر تجديدٍ فيها. */
export async function sessions(userId: string, currentFamily: string | null) {
  const live = await prisma.refreshToken.findMany({
    where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
    select: { family: true, label: true, device: true, createdAt: true },
  });
  const seen = new Set<string>();
  const families = live.filter((row) => (seen.has(row.family) ? false : (seen.add(row.family), true)));
  const firsts = await prisma.loginEvent.findMany({
    where: { userId, kind: "LOGIN", family: { in: families.map((f) => f.family) } },
    select: { family: true, createdAt: true, method: true, platform: true },
  });
  const start = new Map(firsts.map((f) => [f.family, f]));
  return families.map((row) => {
    const first = start.get(row.family);
    const read = labelOf(row.device ?? "");
    return {
      id: row.family,
      label: row.label || read.label,
      platform: first?.platform || read.platform,
      method: first?.method ?? "",
      since: first?.createdAt ?? null,
      lastAt: row.createdAt,
      current: row.family === currentFamily,
    };
  });
}

/** إخراجُ جهازٍ واحد — بعائلته، ولصاحب الحساب وحده. */
export async function revokeSession(userId: string, family: string): Promise<boolean> {
  const row = await prisma.refreshToken.findFirst({
    where: { userId, family },
    orderBy: { createdAt: "desc" },
    select: { label: true, device: true, deviceKey: true },
  });
  if (!row) return false;
  await prisma.refreshToken.updateMany({
    where: { userId, family, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  await recordEvent(userId, "REVOKED", {
    label: row.label || labelOf(row.device ?? "").label,
    device: row.deviceKey ?? "",
    family,
  });
  return true;
}

/** «أخرج كلّ الأجهزة الأخرى» — إلّا العائلةَ التي طلبت. */
export async function revokeOthers(userId: string, keep: string | null): Promise<number> {
  const { count } = await prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null, ...(keep ? { family: { not: keep } } : null) },
    data: { revokedAt: new Date() },
  });
  // وجلساتُ الويب: كوكي لا عائلةَ لها، فتُبطَل بالختم (القاعدة ٥٤٠).
  await prisma.user.update({ where: { id: userId }, data: { sessionsResetAt: new Date() } });
  if (count) await recordEvent(userId, "REVOKED", { label: "كل الأجهزة الأخرى" });
  return count;
}

/** السجلّ: آخرُ مئةِ سطرٍ في تسعين يوماً. */
export async function loginHistory(userId: string) {
  const rows = await prisma.loginEvent.findMany({
    where: { userId, createdAt: { gt: new Date(Date.now() - 90 * 86_400_000) } },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: { id: true, kind: true, method: true, platform: true, label: true, newDevice: true, createdAt: true },
  });
  return rows;
}

/** ما مضى عليه تسعون يوماً يُكنس كسجلّ الوصول (القاعدة ١٩٤). */
export async function sweepLogins(): Promise<void> {
  await prisma.loginEvent.deleteMany({
    where: { createdAt: { lt: new Date(Date.now() - 90 * 86_400_000) } },
  });
}
