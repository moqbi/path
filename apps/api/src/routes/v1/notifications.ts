import { Hono } from "hono";
import { z } from "zod";
import { zValidator } from "../../lib/validate";
import { requireAuth, me } from "../../middleware/auth";
import * as notes from "../../services/notifications";

/**
 * الإشعارات — تُشتقّ ولا تُخزَّن، فلا مؤشّر لها ولا صفحات.
 *
 * والعدّ منفصلٌ لأنّ الشريط السفلي يسأل عنه وحده: نقطةٌ فوق أيقونة لا
 * تحتاج أربعين صفاً لتُرسم.
 */
export const notificationRoutes = new Hono()
  .use("*", requireAuth)

  .get(
    "/",
    zValidator(
      "query",
      z.object({ limit: z.coerce.number().int().min(1).max(60).default(40), grouped: z.enum(["1"]).optional() }),
    ),
    async (c) => {
      const { limit, grouped } = c.req.valid("query");
      // `grouped=1`: صفوفٌ مجمّعة (القاعدة ٥٦٥) — نسخةٌ قبلها لا تطلبها فتبقى على الصفوف المفردة.
      if (grouped) return c.json(await notes.groupedNotifications(me(c), limit));
      return c.json({ notes: await notes.notifications(me(c), limit) });
    },
  )

  // حذفُ صفٍّ مجمّع: معرّفاتُه كلُّها معاً.
  .post(
    "/dismiss",
    zValidator("json", z.object({ ids: z.array(z.string().min(1).max(80)).min(1).max(150) })),
    async (c) => {
      await notes.dismissMany(me(c), c.req.valid("json").ids);
      return c.json({ ok: true });
    },
  )

  .get("/count", async (c) => c.json({ unseen: await notes.unseenCount(me(c)) }))

  .post("/seen", async (c) => {
    await notes.markSeen(me(c));
    return c.json({ ok: true });
  })

  // الحذفُ من كل مكان: الخادمُ والويبُ يستثنيان ما حُذف من الاشتقاق نفسه.
  .delete("/", async (c) => {
    await notes.clearAll(me(c));
    return c.json({ ok: true });
  })

  .delete(
    "/:id",
    zValidator("param", z.object({ id: z.string().min(1).max(80) })),
    async (c) => {
      await notes.dismiss(me(c), c.req.valid("param").id);
      return c.json({ ok: true });
    },
  );
