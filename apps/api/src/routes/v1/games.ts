import { Hono } from "hono";
import { z } from "zod";
import { cuid } from "@athar/shared";
import { zValidator } from "../../lib/validate";
import { requireActive, requireAuth, me } from "../../middleware/auth";
import { rateLimitUser } from "../../middleware/rate-limit";
import * as games from "../../services/games";

const byId = z.object({ id: cuid });

/**
 * الألعابُ داخل اللحظة (القاعدة ٥٤١). `:id` معرّفُ اللحظة، والإتاحةُ ورؤيةُ اللحظة
 * في الخدمة. والكتابةُ تُغلق في وجه الموقوف.
 */
export const gameRoutes = new Hono()
  .use("*", requireAuth)

  .get("/access", async (c) => c.json(await games.gameAccess(me(c))))

  .post("/", requireActive, rateLimitUser(30, 3600), zValidator("json", z.object({ kind: z.enum(["XO"]) })), async (c) =>
    c.json(await games.startGame(me(c), c.req.valid("json").kind), 201),
  )

  .get("/:id", zValidator("param", byId), async (c) => c.json(await games.getGame(me(c), c.req.valid("param").id)))

  .post("/:id/join", requireActive, zValidator("param", byId), async (c) =>
    c.json(await games.joinGame(me(c), c.req.valid("param").id)),
  )

  .post(
    "/:id/move",
    requireActive,
    rateLimitUser(600, 3600),
    zValidator("param", byId),
    zValidator("json", z.object({ cell: z.number().int().min(0).max(8) })),
    async (c) => c.json(await games.playMove(me(c), c.req.valid("param").id, c.req.valid("json").cell)),
  )

  .post("/:id/rematch", requireActive, zValidator("param", byId), async (c) =>
    c.json(await games.rematch(me(c), c.req.valid("param").id)),
  );
