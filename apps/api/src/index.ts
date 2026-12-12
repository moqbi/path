import { serve } from "@hono/node-server";
import { pushMediaRoutes } from "./routes/v1/push-media";
import { createNodeWebSocket } from "@hono/node-ws";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { logger } from "hono/logger";
import { corsOrigins, env, isProd } from "./env";
import { secureHeaders } from "./middleware/secure";
import { bodyLimit } from "hono/body-limit";
import { authRoutes } from "./routes/v1/auth";
import { circleRoutes, userRoutes } from "./routes/v1/circle";
import { worldRoutes } from "./routes/v1/world";
import { commentRoutes, feedRoutes, momentRoutes } from "./routes/v1/feed";
import { mediaRoutes } from "./routes/v1/media";
import { notificationRoutes } from "./routes/v1/notifications";
import { profileRoutes } from "./routes/v1/profile";
import { dmRoutes, messageRoutes } from "./routes/v1/dm";
import { mountWs } from "./routes/v1/ws";
import { sweepOrphans, sweepPending } from "./services/upload";
import { sweepOld } from "./services/dm";
import { sweepOld as sweepGroups } from "./services/groups";
import { groupRoutes } from "./routes/v1/groups";
import { coinRoutes, plusRoutes, storeRoutes } from "./routes/v1/store";
import { contentRoutes, moderationRoutes, reportRoutes } from "./routes/v1/reports";
import { webhookRoutes } from "./routes/v1/webhooks";
import { dripPlusCredit } from "./services/billing";
import { sweepHuaweiSubs } from "./services/huawei";
import { billingRoutes } from "./routes/v1/billing";
import { expirePlus } from "./services/plus";
import { expireLite } from "./services/lite";
import { sweepModerationLog } from "./services/reports";
import { bellCapReset, sweepConsents } from "./services/world";
import { pushCoinGrants } from "./services/coin-grants";
import { announceInvites, rewardInvites } from "./services/invites";
import { announcePacks, announceStore } from "./services/store-news";
import { expireListings, expireRentals } from "./services/store";
import { sweepDeactivated } from "./services/deactivate";
import { sweepAccess } from "./services/access";
import { sweepLogins } from "./services/logins";
import { securityRoutes } from "./routes/v1/security";
import { gameRoutes } from "./routes/v1/games";
import { storyRoutes } from "./routes/v1/stories";
import { siteRoutes } from "./routes/v1/site";
import { placeRoutes } from "./routes/v1/places";
import { sweep as sweepStories } from "./services/stories";
import { sweepAbandoned } from "./services/games";
import { morningBell } from "./services/morning";
import { memoryRoutes, recapRoutes } from "./routes/v1/memories";
import { inviteRoutes } from "./routes/v1/invites";
import { archiveRoutes } from "./routes/v1/archive";
import { gifRoutes, musicRoutes, noteRoutes } from "./routes/v1/notes";
import { stickerRoutes } from "./routes/v1/stickers";
import { calendarRoutes } from "./routes/v1/calendar";
import { searchRoutes } from "./routes/v1/search";
import { broadcastRoutes } from "./routes/v1/broadcasts";
import { linkRoutes } from "./routes/v1/links";
import { sendBroadcasts } from "./services/broadcasts";
import { pushTicketReplies } from "./services/ticket-replies";
import { sweep as sweepNotes } from "./services/notes";
import { sweepPendingSignups } from "./services/auth";
import { UNVERIFIED_MINUTES } from "@athar/shared";

/**
 * خادم آثار.
 *
 * Hono على Node: صغيرٌ وسريع ويعمل داخل حاوية بلا تخصيصٍ لمزوّد — وهو
 * المقصود، فالوجهة VPS لا منصّةٌ بعينها.
 *
 * الترتيب مقصود: رؤوس الأمان أولاً، ثم CORS بقائمةٍ محدّدة، ثم السجلّ،
 * ثم المسارات. ومعالج الخطأ في الآخر يمنع تسرّب الأثر إلى المستخدم.
 */
const app = new Hono();

/**
 * الخطّ الحيّ يشارك الخادم نفسه ومنفذه.
 *
 * خادمٌ ثانٍ للـWebSocket يعني منفذاً ثانياً في الجدار وشهادةً ثانية —
 * والترقية تجري على الاتصال نفسه، فلا داعي لأيّهما.
 */
const { injectWebSocket, upgradeWebSocket } = createNodeWebSocket({ app });

app.use("*", secureHeaders);
/*
  سقفٌ لكلّ جسمِ طلب (تدقيق نوفمبر، AUDIT.md): لا بابَ هنا يستقبل أكثر من مرفقات الدعم
  (ثلاثُ صورٍ بخمسة ميغا) — الصورُ والمقاطعُ تُرفع إلى R2 مباشرةً. وبلا سقفٍ كان طلبٌ
  بلا `Content-Length` (مجزّأ) يُقرأ كلُّه في الذاكرة قبل أن يُفحص حجمُه.
*/
app.use("*", bodyLimit({ maxSize: 20 * 1024 * 1024, onError: (c) => c.json({ error: "الطلب كبير" }, 413) }));
app.use(
  "*",
  cors({
    origin: (origin) => {
      if (!origin) return undefined;
      // الموبايل يرسل بلا أصل، والويب يرسل أصله — والقائمة محدّدة في الإنتاج.
      return corsOrigins.includes(origin) ? origin : undefined;
    },
    // وPUT معها: البريد والخصوصية والغلاف وصورة العرض كلّها `PUT`،
    // فكان المتصفّح يردّ طلبها في الفحص المبدئي قبل أن يصل الخادم.
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    // ومعرّفُ الجهاز (القاعدة ١٩٤): بدونه يردّ المتصفّح كلَّ طلبٍ من معاينة
    // الويب في الفحص المبدئي — الجوّالُ الأصليّ لا يمرّ بـCORS فلا يُرى فيه.
    // ودرجةُ أنواع اللحظات (القاعدة ٢٢٦) كذلك.
    allowHeaders: ["Authorization", "Content-Type", "X-Device-Id", "X-Moment-Kinds"],
    maxAge: 600,
    credentials: false,
  }),
);
if (!isProd) app.use("*", logger());

/*
   ردودُ الواجهة لا تُخبّأ: بلا ترويسةٍ تقول ذلك قد يحتفظ مخبأُ النظام في
   آبل (`NSURLCache`) بجوابٍ قديم ويعيده، فيُسحب الخطّ الزمنيّ ويُسمع
   التحديث ولا يتغيّر شيء حتى يُغلق التطبيق. والملفّاتُ وحدها تُخبّأ —
   وترويستُها تُكتب في بابها فتعلو هذه.
*/
app.use("/v1/*", async (c, next) => {
  await next();
  if (!c.res.headers.has("Cache-Control")) c.header("Cache-Control", "no-store");
});

app.get("/health", (c) => c.json({ ok: true, at: new Date().toISOString() }));

/**
 * كنسٌ دوريّ لما لم يُعتمد.
 *
 * كل رابط رفعٍ يُعطى ولا يُستعمل يترك صفّاً معلّقاً ومفتاحاً محجوزاً.
 * الخادم يعيش طويلاً هنا — بخلاف دوالّ الويب — فالكنس مؤقّتٌ على البوت
 * لا عملٌ يُعلَّق على وصول طلب. و`unref` كي لا يمنع المؤقّتُ الخروج.
 */
const SWEEP_MINUTES = 30;
setInterval(
  () => {
    void sweepPending().catch((error) => console.error("✗ كنس المعلّقة", error));
    void sweepOrphans()
      .then((count) => (count > 0 ? console.log(`[media] كُنس ${count} ملفاً بلا صاحب`) : undefined))
      .catch((error) => console.error("✗ كنس الملفات اليتيمة", error));
    void sweepOld().catch((error) => console.error("✗ كنس المحادثات", error));
    void sweepGroups().catch((error) => console.error("✗ كنس المجموعات", error));
    void sweepStories().catch((error) => console.error("✗ كنس القصص", error));
    void sweepNotes().catch((error) => console.error("✗ كنس النوت", error));
    void dripPlusCredit().catch((error) => console.error("✗ رصيد آثار+", error));
  },
  SWEEP_MINUTES * 60_000,
).unref();

/*
   وتنبيهاتُ المشرف كلَّ دقيقة لا مع كنس الخمس (القاعدة ٣٦٣): من ضغط «أرسل»
   ينتظر أن يرى التنبيه على جواله، وخمسُ دقائق تُقرأ «ما وصل».
*/
setInterval(() => void sendBroadcasts().catch((error) => console.error("✗ تنبيه المشرف", error)), 60_000).unref();
// ردودُ الدعم من اللوحة جرسٌ لأصحابها (القاعدة ٤٨٠) — كلَّ دقيقة.
setInterval(() => void pushTicketReplies().catch((error) => console.error("✗ جرس ردّ الدعم", error)), 60_000).unref();

/*
   وانتهاءُ آثار+ كل خمس دقائق: منحُ اللوحة ونزعُها لا يصلهما حدثٌ من
   RevenueCat، فالكنسُ هو من يُنهيهما — وربعُ ساعةٍ يتحرّك فيها وجهٌ
   بعد انتهاء اشتراك صاحبه طويلة. والاستعلامُ سطرٌ واحد.
*/
setInterval(
  () => {
    void expirePlus().catch((error) => console.error("✗ انتهاء آثار+", error));
    void expireLite().catch((error) => console.error("✗ انتهاء لايت", error));
    // واشتراكاتُ هواوي يُسأل عن تجديدها (القاعدة ٤٤٦) — لا حدثَ يصلنا منها.
    void sweepHuaweiSubs().catch((error) => console.error("✗ اشتراكات هواوي", error));
    // وما اشتُري بمدّةٍ وانتهت يُنزع ممّن يلبسه.
    void expireRentals().catch((error) => console.error("✗ انتهاء المدد", error));
    // ولعبةٌ ما انضمّ لها أحد في ربع ساعة تُحذف لحظتُها (القاعدة ٥٧٦).
    void sweepAbandoned().catch((error) => console.error("✗ كنس الألعاب المهجورة", error));
    // إيقافُ الحساب (القاعدة ٥٤٨): بريدُ الأسبوع الأخير، ثمّ الحذفُ في موعده.
    void sweepDeactivated().catch((error) => console.error("✗ كنس الموقوفين", error));
    // وما انتهت مدّةُ عرضه في المتجر يُخفى (`hideAt`).
    void expireListings().catch((error) => console.error("✗ مدّة العرض", error));
    // وجديدُ المتجر: ما رُفع من اللوحة يُقرع به جرسٌ مرّةً واحدة.
    void announceStore().catch((error) => console.error("✗ إعلان المتجر", error));
    // ومجموعاتُ الملصقات الجديدة (القاعدة ٣٣٥).
    void announcePacks().catch((error) => console.error("✗ إعلان الملصقات", error));
    // وسجلُّ الدخول الأقدم من تسعين يوماً يُكنس (القاعدة ١٩٤).
    void sweepAccess().catch((error) => console.error("✗ كنس سجلّ الدخول", error));
    void sweepLogins().catch((error) => console.error("✗ كنس سجلّ الدخول والخروج", error));
    // وسجلُّ الإشراف بعد ستّين يوماً (القاعدة ١٩٩).
    void sweepModerationLog().catch((error) => console.error("✗ كنس سجلّ الإشراف", error));
    // وموافقاتُ «اكتشف العالم» لمن حُذف حسابُه بعد سنة (القاعدة ٥٠٦).
    void sweepConsents().catch((error) => console.error("✗ كنس الموافقات", error));
    // و«تقدر ترسل طلبات من جديد» لمن بلغ حدَّ اكتشف العالم أمس (القاعدة ٥١٣).
    void bellCapReset().catch((error) => console.error("✗ جرس حدّ الاكتشاف", error));
    // ونقاطُ الإدارة الممنوحة: جرسٌ لكل منح (القاعدة ١٩٨).
    // ومكافآتُ الدعوات قبل جرس النقاط فيُقرع لها في الدورة نفسها (القاعدة ٢٤٣).
    void rewardInvites()
      .catch((error) => console.error("✗ مكافأة الدعوات", error))
      .finally(() => void pushCoinGrants().catch((error) => console.error("✗ تنبيه النقاط الممنوحة", error)));
    // وإعلانُ برنامج الدعوات للجميع مرّةً لكل تفعيل.
    void announceInvites().catch((error) => console.error("✗ إعلان الدعوات", error));
    // وجرسُ الصباح: ذكرى أو مناسبةُ صداقة أو «آثرك جاهز» (القاعدة ٢٣٥).
    void morningBell().catch((error) => console.error("✗ جرس الصباح", error));
  },
  5 * 60_000,
).unref();

/*
   وكنسُ طلبات التسجيل على مؤقّتٍ أقصر: مهلتُها عشرُ دقائق
   (`UNVERIFIED_MINUTES`)، ومؤقّتٌ كلَّ نصف ساعة يُبقي الطلب أربعين
   دقيقةً — أربعةَ أضعاف ما قُرّر. والثلثُ يجعل أطولَ ما يعيشه ثلاثَ
   عشرةَ دقيقة، والاستعلامُ سطرٌ واحد على فهرسٍ لا يُثقل.
*/
setInterval(
  () => {
    void sweepPendingSignups().catch((error) => console.error("✗ كنس طلبات التسجيل", error));
  },
  Math.max(1, Math.round(UNVERIFIED_MINUTES / 3)) * 60_000,
).unref();

app.route("/v1/auth", authRoutes);
app.route("/v1/feed", feedRoutes);
app.route("/v1/moments", momentRoutes);
app.route("/v1/comments", commentRoutes);
app.route("/v1/circle", circleRoutes);
app.route("/v1/world", worldRoutes);
app.route("/v1/users", userRoutes);
app.route("/v1/me", profileRoutes);
app.route("/v1/security", securityRoutes);
app.route("/v1/games", gameRoutes);
app.route("/v1/store", storeRoutes);
app.route("/v1/plus", plusRoutes);
app.route("/v1/coins", coinRoutes);
app.route("/v1/billing", billingRoutes);
app.route("/v1/stories", storyRoutes);
app.route("/v1/media", mediaRoutes);
app.route("/v1/push-media", pushMediaRoutes);
app.route("/v1/notifications", notificationRoutes);
app.route("/v1/dm", dmRoutes);
app.route("/v1/messages", messageRoutes);
app.route("/v1/groups", groupRoutes);
app.route("/v1/reports", reportRoutes);
app.route("/v1/site", siteRoutes);
app.route("/v1/places", placeRoutes);
app.route("/v1/memories", memoryRoutes);
app.route("/v1/invites", inviteRoutes);
app.route("/v1/archive", archiveRoutes);
app.route("/v1/notes", noteRoutes);
app.route("/v1/music", musicRoutes);
app.route("/v1/gifs", gifRoutes);
app.route("/v1/stickers", stickerRoutes);
app.route("/v1/calendar", calendarRoutes);
app.route("/v1/search", searchRoutes);
app.route("/v1/broadcasts", broadcastRoutes);
app.route("/v1/links", linkRoutes);
app.route("/v1/recap", recapRoutes);
app.route("/v1/webhooks", webhookRoutes);
/** بابُ اللوحة — الدور يُفحص فيه لا في العرض. */
app.route("/v1/admin", moderationRoutes);
app.route("/v1/moderation", contentRoutes);

mountWs(app, upgradeWebSocket);

app.notFound((c) => c.json({ error: "المسار غير موجود" }, 404));

app.onError((error, c) => {
  if (error instanceof HTTPException) {
    return c.json({ error: error.message }, error.status);
  }
  // الأثر إلى السجلّ لا إلى المستخدم: رسائل النظام تصف الداخل.
  console.error("✗", error);
  return c.json({ error: "حدث خطأ غير متوقّع" }, 500);
});

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  console.log(`آثار · الخادم على ${info.port} · ${env.NODE_ENV}`);
});
injectWebSocket(server);

export type AppType = typeof app;
