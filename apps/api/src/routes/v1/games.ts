import { Hono, type Context } from "hono";
import { z } from "zod";
import { cuid } from "@athar/shared";
import { zValidator } from "../../lib/validate";
import { requireActive, requireAuth, me } from "../../middleware/auth";
import { rateLimitUser } from "../../middleware/rate-limit";
import * as games from "../../services/games";
import { announceGame } from "../../services/game-live";
import { gameStats } from "../../services/game-stats";
import { designOf } from "../../services/game-design";
import { notFound } from "../../lib/errors";

const byId = z.object({ id: cuid });
const KINDS = ["XO", "CONNECT4", "DOTS", "LETTERS", "JACKAROO", "LUDO", "BALOOT"] as const;

function knownGames(c: Context): (typeof KINDS)[number][] {
  const raw = (c.req.header("x-game-kinds") ?? "XO").split(",").map((one) => one.trim());
  return KINDS.filter((kind) => raw.includes(kind));
}

/**
 * الألعابُ داخل اللحظة (القاعدة ٥٤١). `:id` معرّفُ اللحظة، والإتاحةُ ورؤيةُ اللحظة
 * في الخدمة. والكتابةُ تُغلق في وجه الموقوف.
 */
export const gameRoutes = new Hono()
  .use("*", requireAuth)

  // كلُّ فعلٍ نجح يُخبَر به لاعبو اللعبة على الخطّ الحيّ (القاعدة ٥٤٥) — بعد الردّ لا قبله.
  .use("/:id/*", async (c, next) => {
    await next();
    if (c.req.method !== "POST" || c.res.status >= 300) return;
    const id = c.req.param("id");
    if (id) void announceGame(id);
  })

  // `x-game-kinds`: ما يرسمه الجوّال من الألعاب — نسخةٌ قبله لا تعرف إلا اكس او (القاعدة ٥٤٣).
  .get("/access", async (c) => c.json(await games.gameAccess(me(c), knownGames(c))))

  .post("/", requireActive, rateLimitUser(30, 3600), zValidator("json", z.object({ kind: z.enum(KINDS) })), async (c) =>
    c.json(await games.startGame(me(c), c.req.valid("json").kind), 201),
  )

  // إحصاءاتُ الألعاب (القاعدة ٥٥١) — لصاحبها ولأصدقائه، و`me` للقارئ نفسه. قبل `/:id`.
  .get("/stats/:userId", async (c) => {
    const raw = c.req.param("userId");
    const target = raw === "me" ? me(c) : cuid.safeParse(raw).success ? raw : null;
    if (!target) throw notFound();
    return c.json(await gameStats(me(c), target));
  })

  // تصميمُ اللعبة من اللوحة (القاعدة ٥٥٩): معرّفاتُ صور الطاولة والأحجار وظهر الورق. قبل `/:id`.
  .get("/design/:kind", zValidator("param", z.object({ kind: z.enum(KINDS) })), async (c) => c.json(await designOf(c.req.valid("param").kind)))

  .get("/:id", zValidator("param", byId), async (c) => c.json(await games.getGame(me(c), c.req.valid("param").id)))

  .post("/:id/join", requireActive, zValidator("param", byId), async (c) =>
    c.json(await games.joinGame(me(c), c.req.valid("param").id)),
  )

  .post(
    "/:id/move",
    requireActive,
    rateLimitUser(600, 3600),
    zValidator("param", byId),
    zValidator("json", z.object({ cell: z.number().int().min(0).max(39) })),
    async (c) => c.json(await games.playMove(me(c), c.req.valid("param").id, c.req.valid("json").cell)),
  )

  .post("/:id/begin", requireActive, zValidator("param", byId), async (c) =>
    c.json(await games.beginGame(me(c), c.req.valid("param").id)),
  )

  .post("/:id/reveal", requireActive, zValidator("param", byId), async (c) =>
    c.json(await games.revealLetter(me(c), c.req.valid("param").id)),
  )

  .post(
    "/:id/answers",
    requireActive,
    rateLimitUser(120, 3600),
    zValidator("param", byId),
    zValidator("json", z.object({ words: z.array(z.string().max(60)).max(5) })),
    async (c) => c.json(await games.submitAnswers(me(c), c.req.valid("param").id, c.req.valid("json").words)),
  )

  .post("/:id/rematch", requireActive, zValidator("param", byId), async (c) =>
    c.json(await games.rematch(me(c), c.req.valid("param").id)),
  )

  // «إنهاء ونشر النتيجة» (القاعدة ٥٤٤).
  .post("/:id/finish", requireActive, zValidator("param", byId), async (c) =>
    c.json(await games.finishGame(me(c), c.req.valid("param").id)),
  )

  // جاكارو: ورقةٌ وحركتُها من قائمة الخادم، و`move: -1` حرق (القاعدة ٥٤٤).
  .post(
    "/:id/jack",
    requireActive,
    rateLimitUser(900, 3600),
    zValidator("param", byId),
    zValidator(
      "json",
      z.object({ card: z.number().int().min(0).max(8), move: z.number().int().min(-1).max(200), v: z.string().max(12) }),
    ),
    async (c) => {
      const { card, move, v } = c.req.valid("json");
      return c.json(await games.jackMove(me(c), c.req.valid("param").id, card, move, v));
    },
  )

  // لودو: رميةٌ على الخادم أو حركةُ حجر (القاعدة ٥٥٢).
  .post(
    "/:id/ludo",
    requireActive,
    rateLimitUser(1500, 3600),
    zValidator("param", byId),
    zValidator(
      "json",
      z.object({ action: z.enum(["roll", "move"]), token: z.number().int().min(0).max(3).optional(), v: z.string().max(12) }),
    ),
    async (c) => {
      const { action, token, v } = c.req.valid("json");
      return c.json(await games.ludoAction(me(c), c.req.valid("param").id, action, token, v));
    },
  )

  // رسالةٌ جاهزة عند صورة مرسلها (القاعدة ٥٥٧).
  .post("/:id/say", requireActive, zValidator("param", byId), zValidator("json", z.object({ phrase: z.number().int().min(0).max(20) })), async (c) =>
    c.json(await games.sayInGame(me(c), c.req.valid("param").id, c.req.valid("json").phrase)),
  )

  // البلوت: كلامُ الشراء أو ورقة (القاعدة ٥٥٣).
  .post(
    "/:id/baloot",
    requireActive,
    rateLimitUser(1500, 3600),
    zValidator("param", byId),
    zValidator(
      "json",
      z.discriminatedUnion("action", [
        z.object({ action: z.literal("bid"), bid: z.enum(["pass", "hokm", "sun"]), suit: z.enum(["S", "H", "D", "C"]).optional(), v: z.string().max(12) }),
        z.object({ action: z.literal("play"), card: z.number().int().min(0).max(7), v: z.string().max(12) }),
      ]),
    ),
    async (c) => c.json(await games.balootAction(me(c), c.req.valid("param").id, c.req.valid("json"))),
  );
