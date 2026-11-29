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
    zValidator(
      "query",
      z.object({
        offset: z.coerce.number().int().min(0).max(5000).default(0),
        seed: z.string().max(20).default("0"),
        // معرّفاتُ اهتماماتٍ بفاصلة — لمشتركي آثار+ (القاعدة ٥٠٢).
        interests: z.string().max(1200).optional(),
      }),
    ),
    async (c) => {
      const { offset, seed, interests } = c.req.valid("query");
      const ids = (interests ?? "").split(",").map((v) => v.trim()).filter((v) => /^[a-z0-9._-]{1,60}$/i.test(v));
      return c.json(await world.list(me(c), offset, seed, ids));
    },
  )
  .get("/saved", rateLimitUser(60, 600), async (c) => c.json(await world.saved(me(c))))
  .put(
    "/:id/save",
    rateLimitUser(120, 600),
    zValidator("param", z.object({ id: cuid })),
    zValidator("json", z.object({ on: z.boolean() })),
    async (c) => c.json(await world.save(me(c), c.req.valid("param").id, c.req.valid("json").on)),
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
  .post(
    "/:id/add",
    rateLimitUser(60, 600),
    zValidator("param", z.object({ id: cuid })),
    async (c) => {
      // نسخةُ الأمس ترسل الطلبَ بلا جسد ومعه ترويسةُ JSON — فلا يُفحص بـ`zValidator`.
      const body = (await c.req.json().catch(() => ({}))) as { note?: unknown };
      const note = typeof body?.note === "string" ? body.note.slice(0, 400) : undefined;
      return c.json(await world.add(me(c), c.req.valid("param").id, note));
    },
  );
