import { maskPresence } from "../../lib/presence";
import { Hono } from "hono";
import { z } from "zod";
import { cuid, friendGroupInput, groupInput, pageQuery } from "@athar/shared";
import { unknownKinds } from "../../lib/client-kinds";
import { zValidator } from "../../lib/validate";
import { requireAuth, me } from "../../middleware/auth";
import * as circle from "../../services/circle";
import * as feed from "../../services/feed";
import * as discover from "../../services/discover";
import * as alerts from "../../services/story-alerts";
import { rateLimitUser } from "../../middleware/rate-limit";

const byId = z.object({ id: cuid });

/**
 * الدائرة.
 *
 * المسارات الثابتة قبل المعامِلة: `/suggestions` و`/groups` و`/blocked`
 * تسبق `/:id` وإلا ابتلعها.
 */
export const circleRoutes = new Hono()
  .use("*", requireAuth)

  .get("/", async (c) => c.json(maskPresence(await circle.circle(me(c)))))
  .get("/suggestions", async (c) => c.json(maskPresence({ people: await circle.suggestions(me(c)) })))
  .get("/blocked", async (c) => c.json(maskPresence({ people: await circle.blockedList(me(c)) })))

  /** البحثُ بالمعرّف أو الاسم الكامل — مطابقةٌ تامّة وحدها (القاعدة ٢٨٠). */
  .post(
    "/find",
    rateLimitUser(30, 600),
    zValidator("json", z.object({ q: z.string().max(60) })),
    async (c) => c.json({ people: await discover.findPeople(me(c), c.req.valid("json").q) }),
  )

  /**
   * جهاتُ الاتصال (القاعدة ٥٣٤): تجزئاتُ البريد لا العناوين، ألفٌ في الطلب وثلاثةُ طلباتٍ
   * في اليوم — فلا يُخمَّن بها من مسجّلٌ عندنا.
   */
  .post(
    "/contacts",
    rateLimitUser(3, 86_400),
    zValidator(
      "json",
      z.object({ hashes: z.array(z.string().regex(/^[0-9a-fA-F]{64}$/)).max(discover.CONTACT_BATCH) }),
    ),
    async (c) => c.json(maskPresence({ people: await discover.contactMatches(me(c), c.req.valid("json").hashes) })),
  )

  /** وجهاً لوجه: منارةٌ تعيش دقيقةً ومن حولك على كيلومتر، وتنبيهُ من فعّله (القاعدتان ٢٨٠ و٢٨٢). */
  .post(
    "/nearby",
    // نبضةٌ كل أربع ثوانٍ = ٧٥ في خمس دقائق؛ والحدُّ فوقها بهامش، وإلّا رُدّ من
    // أبقى الشاشةَ مفتوحةً أربع دقائق بـ٤٢٩.
    rateLimitUser(150, 300),
    zValidator("json", z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })),
    async (c) => c.json(await discover.nearby(me(c), c.req.valid("json"))),
  )
  /** بالبلوتوث (القاعدة ٢٨٢): رمزٌ يُبثّ بدل المعرّف، وما التُقط يُحلّ إلى بطاقات. */
  .post("/nearby/token", rateLimitUser(40, 600), async (c) =>
    c.json({ ...discover.beaconToken(me(c)), autoOn: await discover.autoNotify(me(c)) }),
  )
  .post(
    "/nearby/seen",
    rateLimitUser(150, 300),
    zValidator(
      "json",
      z.object({
        seen: z
          .array(z.object({ token: z.string().regex(/^[A-Za-z0-9]{8}$/), rssi: z.number().int().min(-127).max(20) }))
          .max(50),
      }),
    ),
    async (c) => c.json({ people: await discover.beaconSeen(me(c), c.req.valid("json").seen) }),
  )
  .delete("/nearby", (c) => {
    discover.leaveNearby(me(c));
    return c.json({ ok: true });
  })

  /** التصنيفات: يملكها صاحبها ولا يراها من صُنّف فيها. */
  .post("/groups", zValidator("json", groupInput), async (c) =>
    c.json({ group: await circle.createGroup(me(c), c.req.valid("json").name) }, 201),
  )

  .delete("/groups/:id", zValidator("param", byId), async (c) =>
    c.json(await circle.deleteGroup(me(c), c.req.valid("param").id)),
  )

  /** طلبٌ يُقبل أو يُهمَل — والإهمال حذفٌ لا حالة. */
  .post("/requests/:id/accept", zValidator("param", byId), async (c) =>
    c.json(await circle.acceptFriend(me(c), c.req.valid("param").id)),
  )

  .post("/requests/:id/ignore", zValidator("param", byId), async (c) =>
    c.json(await circle.ignoreFriend(me(c), c.req.valid("param").id)),
  )

  /** طلب صداقة إلى من يجمعك به صديقٌ مشترك. */
  .post("/:id/request", zValidator("param", byId), async (c) =>
    c.json(await circle.requestFriend(me(c), c.req.valid("param").id)),
  )

  .delete("/:id", zValidator("param", byId), async (c) =>
    c.json(await circle.removeFriend(me(c), c.req.valid("param").id)),
  )

  .put(
    "/:id/group",
    zValidator("param", byId),
    zValidator("json", friendGroupInput),
    async (c) =>
      c.json(
        await circle.setFriendGroup(
          me(c),
          c.req.valid("param").id,
          c.req.valid("json").groupId ?? null,
        ),
      ),
  )

  .post("/:id/block", zValidator("param", byId), async (c) =>
    c.json(await circle.blockUser(me(c), c.req.valid("param").id)),
  )

  .delete("/:id/block", zValidator("param", byId), async (c) =>
    c.json(await circle.unblockUser(me(c), c.req.valid("param").id)),
  )

  /** «نبّهني بقصصه ونوته» على صديقٍ بعينه (القاعدة ٣١٩). */
  .get("/:id/alert", zValidator("param", byId), async (c) =>
    c.json(await alerts.alertOf(me(c), c.req.valid("param").id)),
  )
  .put(
    "/:id/alert",
    zValidator("param", byId),
    zValidator("json", z.object({ on: z.boolean() })),
    async (c) => c.json(await alerts.setAlert(me(c), c.req.valid("param").id, c.req.valid("json").on)),
  );

export const userRoutes = new Hono()
  .use("*", requireAuth)

  // رابطُ المشاركة يحمل رقمَ العضويّة، والتطبيقُ يحتاج المعرّف (القاعدة ٢٢٥).
  .get("/no/:memberNo", async (c) => {
    const memberNo = Number(c.req.param("memberNo"));
    if (!Number.isInteger(memberNo) || memberNo < 1 || memberNo > 2_000_000_000) {
      return c.json({ error: "لا يوجد هذا الحساب" }, 404);
    }
    return c.json(await circle.idByMemberNo(me(c), memberNo));
  })

  .get("/:id", zValidator("param", byId), async (c) =>
    c.json(maskPresence(await circle.userProfile(me(c), c.req.valid("param").id))),
  )

  .get(
    "/:id/moments",
    zValidator("param", byId),
    zValidator("query", pageQuery),
    async (c) => {
      const { id } = c.req.valid("param");
      // الملفّ يُفتح أولاً: من لا يُسمح له برؤيته لا يُعطى لحظاته.
      await circle.userProfile(me(c), id);
      return c.json(await feed.momentsOf(me(c), id, c.req.valid("query"), unknownKinds(c)));
    },
  );
