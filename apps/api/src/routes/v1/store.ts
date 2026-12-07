import { intent, giftInfo } from "../../services/plus-gift";
import { Hono } from "hono";
import { z } from "zod";
import { cuid } from "@athar/shared";
import { zValidator } from "../../lib/validate";
import { requireAuth, me } from "../../middleware/auth";
import * as store from "../../services/store";

const byId = z.object({ id: cuid });

/** الجوّالُ الذي يعرف «المعرض» (القاعدة ٣٤٨) و«أغلفة الكتاب» (القاعدة ٤٠٥) يقولهما — وما سواه لا يراهما. */
const knowsGallery = (c: { req: { header: (name: string) => string | undefined } }): store.Known => {
  const said = (c.req.header("x-store-kinds") ?? "").split(",");
  return { gallery: said.includes("gallery"), book: said.includes("book") };
};

/**
 * المتجر.
 *
 * كل ثمنٍ يُحسب على الخادم: سعرٌ يأتي من الجهاز ليس سعراً. والخصم
 * والتمليك في معاملةٍ واحدة — الرصيد لا ينقص بلا صنف ولا العكس.
 */
export const storeRoutes = new Hono()
  .use("*", requireAuth)

  .get("/", async (c) => c.json(await store.storefront(me(c), knowsGallery(c))))
  .get("/mine", async (c) => c.json({ items: await store.myItems(me(c), knowsGallery(c)) }))
  // سجلّ الإكسسوارات: الفعّالُ والمنتهي، ومن أهدى، والمدّة.
  .get("/history", async (c) => c.json({ items: await store.history(me(c), knowsGallery(c)) }))
  // بطاقةُ الإعلان عند فتح التطبيق (القاعدة ٢٦٧): الأحدثُ ممّا لم يُرَ، ثمّ «رأيتُه».
  // ومجموعةُ الملصقات لمن يسأل عنها (`?packs=1` — القاعدة ٣٣٥): نسخةُ المتجر لا تراها.
  .get("/promo", async (c) => c.json(await store.promoFor(me(c), c.req.query("packs") === "1", knowsGallery(c))))
  .post("/promo/seen", async (c) => c.json(await store.promoSeen(me(c))))

  // والمدّةُ اختياريّةٌ في الطلب: صنفٌ بلا مُددٍ يُشترى بلا `plan`.
  // والجسمُ يُقرأ بيدنا لا بمدقّق: نسخُ التطبيق القديمة ترسل الطلب بلا جسمٍ
  // أصلاً، ومدقّقُ JSON يردّها بـ٤٠٠ قبل أن يصل الشراء.
  .post("/:id/buy", zValidator("param", byId), async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const plan = z.object({ plan: cuid.optional() }).safeParse(body);
    return c.json(
      await store.buy(me(c), c.req.valid("param").id, plan.success ? plan.data.plan : undefined),
    );
  })

  .post(
    "/:id/gift",
    zValidator("param", byId),
    zValidator("json", z.object({ to: cuid, plan: cuid.optional() })),
    async (c) => {
      const body = c.req.valid("json");
      return c.json(await store.gift(me(c), c.req.valid("param").id, body.to, body.plan));
    },
  )

  .post("/:id/equip", zValidator("param", byId), async (c) =>
    c.json(await store.equip(me(c), c.req.valid("param").id)),
  )

  .post(
    "/unequip",
    zValidator("json", z.object({ kind: z.enum(["FRAME", "BACKGROUND", "CHARM", "GALLERY"]) })),
    async (c) => c.json(await store.unequip(me(c), c.req.valid("json").kind)),
  );

/**
 * باقات النقاط.
 *
 * قراءةٌ فقط: الشراء نفسه لا يمرّ بنا — السلع الرقمية تُباع عبر متجر
 * المنصّة وحده، والإيداع يجري حين يصل حدثُ RevenueCat إلى
 * `/v1/webhooks/revenuecat`. فلا باب «اشترِ نقاط» هنا، ولو وُجد لكان
 * بابَ منحٍ مجّانيّ لمن يعرف كيف يرسل طلباً.
 */
export const coinRoutes = new Hono()
  .use("*", requireAuth)
  .get("/packs", async (c) => c.json(await store.coinPacks()));

/** الاشتراك — بابُه منفصلٌ عن المتجر: «آثار+» ليس صنفاً يُشترى. */
export const plusRoutes = new Hono()
  .use("*", requireAuth)

  .post(
    "/",
    zValidator("json", z.object({ plan: z.enum(["MONTHLY", "YEARLY"]) })),
    async (c) => c.json(await store.subscribe(me(c), c.req.valid("json").plan)),
  )

  .delete("/", async (c) => c.json(await store.cancelPlus(me(c))))

  // إهداءُ آثار+ لصديق (القاعدة ٢٣٤): المُدَدُ المتاحة، ثمّ الطلبُ المعلّق قبل نافذة الشراء.
  /** `?to=` يقول إن كانت الهديّةُ تبدأ بعد اشتراكه القائم من المتجر. */
  .get("/gift", async (c) => c.json(await giftInfo(me(c), c.req.query("to") || undefined)))

  .post(
    "/gift",
    zValidator("json", z.object({ to: z.string().min(1).max(40), plan: z.enum(["month", "year"]) })),
    async (c) => {
      const { to, plan } = c.req.valid("json");
      return c.json(await intent(me(c), to, plan));
    },
  );
