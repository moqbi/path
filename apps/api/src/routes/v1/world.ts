import { Hono } from "hono";
import { z } from "zod";
import { cuid } from "@athar/shared";
import { zValidator } from "../../lib/validate";
import { requireAuth, me } from "../../middleware/auth";
import { rateLimitUser } from "../../middleware/rate-limit";
import * as world from "../../services/world";

/**
 * «اكتشف العالم» (القاعدة ٥٠١). كلُّ بابٍ يفحص الأهليّة في الخدمة نفسها — لا إخفاءٌ في الشاشة.
 * والصفحاتُ محدودةٌ لكلّ حساب: مئةٌ وعشرون في عشر دقائق — كشطُ الصور بابٌ يُغلق.
 */
export const worldRoutes = new Hono()
  .use("*", requireAuth)
  .get("/state", async (c) => c.json(await world.state(me(c))))
  .get(
    "/",
    rateLimitUser(120, 600),
    zValidator("query", z.object({ offset: z.coerce.number().int().min(0).max(5000).default(0), seed: z.string().max(20).default("0") })),
    async (c) => {
      const { offset, seed } = c.req.valid("query");
      return c.json(await world.list(me(c), offset, seed));
    },
  )
  .post(
    "/consent",
    rateLimitUser(20, 600),
    zValidator("json", z.object({ on: z.boolean(), via: z.string().max(20).default("app") })),
    async (c) => {
      const { on, via } = c.req.valid("json");
      return c.json(await world.consent(me(c), on, via));
    },
  )
  .post("/:id/add", rateLimitUser(60, 600), zValidator("param", z.object({ id: cuid })), async (c) =>
    c.json(await world.add(me(c), c.req.valid("param").id)),
  );
