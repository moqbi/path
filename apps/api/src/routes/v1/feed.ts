import { Hono } from "hono";
import {
  commentEditInput,
  commentInput,
  cuid,
  momentEditInput,
  momentInput,
  pageQuery,
  pollVoteInput,
  reactionInput,
} from "@athar/shared";
import { z } from "zod";
import { unknownKinds } from "../../lib/client-kinds";
import { zValidator } from "../../lib/validate";
import { requireActive, requireAuth, me } from "../../middleware/auth";
import { rateLimitUser } from "../../middleware/rate-limit";
import * as feed from "../../services/feed";
import * as moments from "../../services/moments";
import { placeVisitors } from "../../services/place-visitors";
import * as dm from "../../services/dm";
import { pushBoth } from "../../lib/hub";

const byId = z.object({ id: cuid });

/** الخط الزمني واللحظة. كلّها خلف التوكن — لا قراءة بلا حساب. */
export const feedRoutes = new Hono()
  .use("*", requireAuth)

  .get("/", zValidator("query", pageQuery), async (c) =>
    c.json(await feed.timeline(me(c), c.req.valid("query"), unknownKinds(c))),
  )

  .get("/private", zValidator("query", pageQuery), async (c) =>
    c.json(await feed.privateTimeline(me(c), c.req.valid("query"), unknownKinds(c))),
  )

  /** المفضّلة (القاعدة ٥٢٥): ما حفظه القارئ من لحظاته ولحظات أصدقائه — بشرط الرؤية. */
  .get("/saved", zValidator("query", pageQuery), async (c) =>
    c.json(await feed.savedTimeline(me(c), c.req.valid("query"), unknownKinds(c))),
  )

  /** «آثارنا»: ما يجمعك بصديقٍ بعينه — ومن ليس في دائرتك لا أثرَ معه. */
  .get("/together/:id", zValidator("param", byId), async (c) =>
    c.json(await feed.togetherTimeline(me(c), c.req.valid("param").id)),
  );

/**
 * اللحظة: قراءةً ونشراً وحذفاً وتفاعلاً.
 *
 * الترتيب مقصود: `/mark` قبل `/:id` — وإلا ابتلعه المعامل وصار «mark»
 * معرّفَ لحظة.
 */
export const momentRoutes = new Hono()
  /*
    والكتابة تُغلق في وجه الموقوف مؤقّتاً (`requireActive`) — والقراءة
    تبقى: من مُنع من النشر لا يُمنع من رؤية ما قاله له الناس، ولا من
    قراءة سبب وقفه.
  */
  .use("*", requireAuth, requireActive)
  /*
     وحدٌّ على الكتابة بمفتاح صاحبها: حسابٌ واحد يستطيع أن يُغرق القاعدة
     بلحظاتٍ أو تعليقاتٍ في ثوانٍ. والأرقام سخيّةٌ على الإنسان ضيّقةٌ على
     السكربت: ثلاثون لحظةً وستّون تعليقاً ومئةُ تفاعلٍ في الساعة.
  */
  .use("/", rateLimitUser(30, 3600))
  .use("/mark", rateLimitUser(30, 3600))
  .use("/:id/comments", rateLimitUser(60, 3600))
  .use("/:id/react", rateLimitUser(100, 3600))

  .post("/", zValidator("json", momentInput), async (c) =>
    c.json(await moments.createMoment(me(c), c.req.valid("json")), 201),
  )

  /** ما مرّ على الشاشة من الخطّ الزمنيّ، دفعةً واحدة. */
  .post("/seen", zValidator("json", z.object({ ids: z.array(cuid).max(50) })), async (c) =>
    c.json(await moments.markSeenMany(me(c), c.req.valid("json").ids)),
  )

  /** كلُّ من لمس اللحظة لنافذة الوجوه (القاعدة ٥٢٦). */
  .get("/:id/people", zValidator("param", byId), async (c) =>
    c.json(await feed.momentPeople(me(c), c.req.valid("param").id)),
  )

  /** المفضّلةُ وكتمُ التنبيه وحالُهما لقائمة «…» (القاعدة ٥٢٥). */
  .get("/:id/flags", zValidator("param", byId), async (c) =>
    c.json(await moments.momentFlags(me(c), c.req.valid("param").id)),
  )
  .put("/:id/save", zValidator("param", byId), zValidator("json", z.object({ on: z.boolean() })), async (c) =>
    c.json(await moments.saveMoment(me(c), c.req.valid("param").id, c.req.valid("json").on)),
  )
  .put("/:id/mute", zValidator("param", byId), zValidator("json", z.object({ on: z.boolean() })), async (c) =>
    c.json(await moments.muteMoment(me(c), c.req.valid("param").id, c.req.valid("json").on)),
  )

  /**
   * «أرسل اللحظة لصديق» (القاعدة ٥٤٦): رسالةٌ خاصّة تحمل اللحظة إلى كلّ مختار — بشروط المحادثة
   * نفسها (الدائرة، والحظر، والخاصّ المقفل) وبشرط أن يراها المستلم. والفشلُ لكلّ صديقٍ وحده:
   * من قفل خاصّه لا يُفشل الإرسالَ لغيره، والردُّ يقول من وصلته ومن لا ولماذا.
   */
  .post(
    "/:id/share",
    requireActive,
    rateLimitUser(60, 3600),
    zValidator("param", byId),
    zValidator("json", z.object({ to: z.array(cuid).min(1).max(10), note: z.string().trim().max(500).optional() })),
    async (c) => {
      const momentId = c.req.valid("param").id;
      const { to, note } = c.req.valid("json");
      const sent: string[] = [];
      const failed: { id: string; error: string }[] = [];
      for (const friendId of [...new Set(to)]) {
        try {
          const conversation = await dm.open(me(c), friendId);
          const out = await dm.send(me(c), conversation.id, { kind: "TEXT", momentId, body: note });
          pushBoth(me(c), out.to, "message", { conversationId: out.conversationId, message: out.message });
          sent.push(friendId);
        } catch (error) {
          failed.push({ id: friendId, error: error instanceof Error ? error.message : "تعذّر" });
        }
      }
      return c.json({ sent, failed });
    },
  )

  .get("/:id/audience", zValidator("param", byId), async (c) =>
    c.json(await moments.audience(me(c), c.req.valid("param").id)),
  )

  /** «من كان هنا» لصاحب لحظة المكان (القاعدة ٢٣٠): أصدقاؤه، وعددُ غيرهم. */
  .get("/:id/visitors", zValidator("param", byId), async (c) =>
    c.json(await placeVisitors(me(c), c.req.valid("param").id)),
  )

  .post(
    "/:id/comments-lock",
    zValidator("param", byId),
    zValidator("json", z.object({ locked: z.boolean() })),
    async (c) =>
      c.json(await moments.lockComments(me(c), c.req.valid("param").id, c.req.valid("json").locked)),
  )

  // أفضلُ إجابة (القاعدة ٥٣٧): لصاحب السؤال وحده، و`null` يرفعها.
  .post(
    "/:id/best",
    zValidator("param", byId),
    zValidator("json", z.object({ commentId: z.string().min(1).max(40).nullable() })),
    async (c) =>
      c.json(await moments.setBestAnswer(me(c), c.req.valid("param").id, c.req.valid("json").commentId)),
  )

  .get("/:id", zValidator("param", byId), async (c) =>
    c.json({ moment: await feed.momentById(me(c), c.req.valid("param").id) }),
  )

  .delete("/:id", zValidator("param", byId), async (c) =>
    c.json(await moments.deleteMoment(me(c), c.req.valid("param").id)),
  )

  /** تعديلُ النصّ لصاحبها (القاعدة ٣١٩). */
  .patch("/:id", zValidator("param", byId), zValidator("json", momentEditInput), async (c) =>
    c.json(await moments.editMoment(me(c), c.req.valid("param").id, c.req.valid("json").text)),
  )

  .post("/:id/seen", zValidator("param", byId), async (c) =>
    c.json(await moments.markSeen(me(c), c.req.valid("param").id)),
  )

  /* الاستطلاع (القاعدة ٢٨٩): النتيجةُ، والتصويتُ بخيارٍ واحد يُبدَّل. */
  .get("/:id/poll", zValidator("param", byId), async (c) =>
    c.json(await moments.pollState(me(c), c.req.valid("param").id)),
  )

  .post(
    "/:id/poll",
    zValidator("param", byId),
    zValidator("json", pollVoteInput),
    async (c) => c.json(await moments.votePoll(me(c), c.req.valid("param").id, c.req.valid("json").choice)),
  )

  .post(
    "/:id/react",
    zValidator("param", byId),
    zValidator("json", reactionInput),
    async (c) => c.json(await moments.react(me(c), c.req.valid("param").id, c.req.valid("json"))),
  )

  .post(
    "/:id/comments",
    zValidator("param", byId),
    zValidator("json", commentInput),
    async (c) =>
      c.json(
        {
          comment: await moments.addComment(
            me(c),
            c.req.valid("param").id,
            c.req.valid("json").body,
            c.req.valid("json").stickerId,
            c.req.valid("json").mentions,
            c.req.valid("json").replyTo,
          ),
        },
        201,
      ),
  );

/** التعليق يُحذف بمعرّفه لا بمعرّف لحظته: كاتبه أو صاحب اللحظة. */
export const commentRoutes = new Hono()
  .use("*", requireAuth, requireActive)
  .use("/:id/react", rateLimitUser(200, 3600))

  /** التفاعلُ على التعليق ومن تفاعل معه (القاعدة ٥٢٤). */
  .post("/:id/react", zValidator("param", byId), zValidator("json", reactionInput), async (c) =>
    c.json(await moments.reactComment(me(c), c.req.valid("param").id, c.req.valid("json"))),
  )
  .get("/:id/reactions", zValidator("param", byId), async (c) =>
    c.json(await moments.commentReactors(me(c), c.req.valid("param").id)),
  )

  .delete("/:id", zValidator("param", byId), async (c) =>
    c.json(await moments.deleteComment(me(c), c.req.valid("param").id)),
  )

  /** تعديلُه لكاتبه وحده (القاعدة ٣١٩). */
  .patch("/:id", zValidator("param", byId), zValidator("json", commentEditInput), async (c) =>
    c.json(await moments.editComment(me(c), c.req.valid("param").id, c.req.valid("json").body)),
  );
