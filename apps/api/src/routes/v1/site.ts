import { Hono } from "hono";
import { prisma } from "@athar/db";
import { requireAuth } from "../../middleware/auth";
import { supportAccount } from "../../services/support-account";
import { interestCatalog } from "../../services/interests";
import { appVersion } from "../../lib/app-version";

/**
 * محتوى الموقع كما يقرؤه التطبيق.
 *
 * اليوم روابطُ التواصل وحدها: «تابعنا» في شاشة الخصوصية. وهي الصفوفُ
 * نفسها التي يعرضها ذيلُ الموقع — مكانٌ واحد يُدار منه الاثنان، فحسابٌ
 * جديد يظهر فيهما بلا نشر نسخةٍ من أيّهما.
 *
 * وخلف `requireAuth` كبقية الأبواب: لا شيء سرّيّ هنا، لكن باباً مفتوحاً
 * بلا حساب بابٌ يُنادى بلا حدّ.
 */
export const siteRoutes = new Hono()
  .use("*", requireAuth)

  .get("/social", async (c) => {
    const links = await prisma.socialLink.findMany({
      where: { hidden: false },
      orderBy: { sortOrder: "asc" },
      select: { id: true, platform: true, url: true },
    });
    return c.json({ links });
  })

  /** حسابُ الدعم الذي تحيل إليه شاشةُ «الدعم الفني» (القاعدة ٢٢١). */
  .get("/support", async (c) => {
    const account = await supportAccount();
    return c.json({ account });
  })

  /** آخرُ إصدارٍ في المتجر وأدنى ما يُقبل — لنافذة التحديث (القاعدة ٤٣٢). */
  .get("/app-version", async (c) => c.json(await appVersion()))

  /** قائمةُ الاهتمامات كما ضُبطت في اللوحة (القاعدة ٣٧٥). */
  /** مودات «وش مودك؟» الظاهرة بترتيبها (القاعدة ٤٨٤) — تُدار من اللوحة. */
  .get("/moods", async (c) => {
    const moods = await prisma.mood.findMany({
      where: { hidden: false },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: { id: true, emoji: true, name: true, color: true, mediaId: true },
    });
    return c.json({ moods });
  })
  /**
   * الشاراتُ وحاملوها (القاعدة ٥٢٣): خريطةٌ واحدة صغيرة — الشاراتُ يمنحها المشرفُ لقلّة — فيرسمها
   * `NameTag` بجانب أيّ اسمٍ بمعرّفه، ولا يحمل كلُّ بابٍ يُرجع شخصاً حقلاً جديداً. نصف دقيقةٍ في الذاكرة.
   */
  .get("/badges", async (c) => c.json(await badgeMap()))
  /**
   * ما يُضبط من اللوحة ويظهر لكلّ مستخدم: شريطُ التنبيه تحت الرأس، وبطاقةُ التقييم
   * (القاعدة ٥٣٢). نصف دقيقةٍ في الذاكرة — اللوحةُ مشروعٌ آخر لا يمسح خبيئتنا.
   */
  .get("/notices", async (c) => c.json(await notices()))
  .get("/interests", async (c) => {
    const { groups } = await interestCatalog();
    return c.json({ groups });
  });

type BadgeMap = {
  badges: { id: string; name: string; description: string; note: string; color: string; mediaId: string | null }[];
  holders: Record<string, string[]>;
};
let badgeCache: { at: number; value: BadgeMap } | null = null;

async function badgeMap(): Promise<BadgeMap> {
  if (badgeCache && Date.now() - badgeCache.at < 30_000) return badgeCache.value;
  const badges = await prisma.badge.findMany({
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { id: true, name: true, description: true, note: true, color: true, mediaId: true, holders: { select: { userId: true } } },
  });
  const holders: Record<string, string[]> = {};
  for (const badge of badges) for (const { userId } of badge.holders) (holders[userId] ??= []).push(badge.id);
  const value = { badges: badges.map(({ holders: _, ...rest }) => rest), holders };
  badgeCache = { at: Date.now(), value };
  return value;
}

type Notices = {
  banner: { text: string; bg: string; fg: string } | null;
  rate: { title: string; text: string; button: string; mediaId: string | null } | null;
};
let noticeCache: { at: number; value: Notices } | null = null;

async function notices(): Promise<Notices> {
  if (noticeCache && Date.now() - noticeCache.at < 30_000) return noticeCache.value;
  const rows = await prisma.siteText.findMany({
    where: { OR: [{ key: { startsWith: "banner." } }, { key: { startsWith: "rate." } }] },
    select: { key: true, value: true },
  });
  const v = (key: string) => rows.find((row) => row.key === key)?.value ?? "";
  const image = v("rate.on") === "1"
    ? await prisma.siteImage.findUnique({ where: { key: "rate" }, select: { mediaId: true } }).catch(() => null)
    : null;
  const value: Notices = {
    banner: v("banner.on") === "1" && v("banner.text").trim()
      ? { text: v("banner.text"), bg: v("banner.bg") || "#F6B93B", fg: v("banner.fg") || "#0E1A24" }
      : null,
    rate: v("rate.on") === "1"
      ? {
          title: v("rate.title") || "أعجبك آثار؟",
          text: v("rate.text") || "تقييمك في المتجر يساعد غيرك يلقانا.",
          button: v("rate.button") || "قيّم التطبيق",
          mediaId: image?.mediaId ?? null,
        }
      : null,
  };
  noticeCache = { at: Date.now(), value };
  return value;
}
