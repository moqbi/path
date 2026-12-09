import { Hono } from "hono";
import { randomBytes } from "node:crypto";
import { prisma } from "@athar/db";
import { TOKEN } from "@athar/shared";
import { me, requireAuth } from "../../middleware/auth";
import { rateLimit } from "../../middleware/rate-limit";
import { badRequest, notFound } from "../../lib/errors";
import { hashToken, newFamily } from "../../lib/tokens";
import {
  type LoginMethod,
  clientOf,
  loginHistory,
  recordEvent,
  recordLogin,
  revokeOthers,
  revokeSession,
  sessions,
} from "../../services/logins";

/**
 * الأجهزة وسجلّ الدخول (القاعدة ٥٤٠) — لصاحب الحساب وحده.
 *
 * «هذا الجهاز» يُعرف بالبصمة (`x-device-id`) على الجوّال، وبعائلة كوكي
 * الويب (`x-session-family`) حين يسأل المتصفّحُ من خلال `apiAs`.
 */
const WEB_METHODS = new Set<LoginMethod>(["PASSWORD", "GOOGLE", "APPLE", "SNAP", "TIKTOK", "LINK"]);

async function currentFamily(c: Parameters<typeof clientOf>[0], userId: string): Promise<string | null> {
  const told = c.req.header("x-session-family")?.trim();
  if (told) return told.slice(0, 80);
  const key = clientOf(c).key;
  if (!key) return null;
  const row = await prisma.refreshToken.findFirst({
    // وعائلاتُ الويب (`w…`) لا تُحسب: متصفّحٌ على الجهاز نفسه ليس جلسةَ التطبيق.
    where: { userId, deviceKey: key, revokedAt: null, expiresAt: { gt: new Date() }, NOT: { family: { startsWith: "w" } } },
    orderBy: { createdAt: "desc" },
    select: { family: true },
  });
  return row?.family ?? null;
}

export const securityRoutes = new Hono()
  .use("*", requireAuth)
  .use("/sessions/*", rateLimit(30, 60))

  .get("/sessions", async (c) => {
    const userId = me(c);
    return c.json({ sessions: await sessions(userId, await currentFamily(c, userId)) });
  })

  .delete("/sessions/:id", async (c) => {
    const userId = me(c);
    const family = c.req.param("id");
    if (family === (await currentFamily(c, userId))) throw badRequest("هذا جهازك الحالي — اخرج منه من الإعدادات");
    if (!(await revokeSession(userId, family))) throw notFound("غير موجود");
    return c.json({ ok: true });
  })

  .post("/sessions/others", async (c) => {
    const userId = me(c);
    const count = await revokeOthers(userId, await currentFamily(c, userId));
    return c.json({ ok: true, count });
  })

  .get("/logins", async (c) => c.json({ logins: await loginHistory(me(c)) }))

  /*
     دخولُ الويب: المتصفّحُ لا توكنَ تجديدٍ له، فتُكتب له عائلةٌ بصفٍّ لا يُسلَّم توكنُه
     لأحد — بها يُرى في «الأجهزة» ويُخرَج، والكوكي يحملها ويُفحص بها مع كلّ طلب.
  */
  .post("/web-login", rateLimit(20, 60), async (c) => {
    const userId = me(c);
    const body = (await c.req.json().catch(() => ({}))) as { method?: string };
    const method = WEB_METHODS.has(body.method as LoginMethod) ? (body.method as LoginMethod) : "PASSWORD";
    const client = { ...clientOf(c), platform: "web" };
    const family = `w${newFamily()}`;
    await prisma.refreshToken.create({
      data: {
        userId,
        hash: hashToken(randomBytes(32).toString("base64url")),
        family,
        device: client.ua.slice(0, 120) || null,
        deviceKey: client.key || null,
        label: client.label,
        expiresAt: new Date(Date.now() + TOKEN.refreshDays * 86_400_000),
      },
    });
    await recordLogin(userId, client, method, family);
    return c.json({ family });
  })

  .post("/web-logout", async (c) => {
    const userId = me(c);
    const family = c.req.header("x-session-family")?.trim();
    if (!family) return c.json({ ok: true });
    const row = await prisma.refreshToken.findFirst({
      where: { userId, family, revokedAt: null },
      select: { label: true, deviceKey: true },
    });
    if (row) {
      await prisma.refreshToken.updateMany({ where: { userId, family }, data: { revokedAt: new Date() } });
      await recordEvent(userId, "LOGOUT", { label: row.label ?? "", device: row.deviceKey ?? "", family, platform: "web" });
    }
    return c.json({ ok: true });
  });
