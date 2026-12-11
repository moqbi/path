import { z } from "zod";
import {
  MOMENT_PHOTOS_MAX,
  STATUS_COMMENT_MAX,
  MOMENT_TEXT_MAX,
  POLL_DAYS,
  POLL_OPTION_MAX,
  SOUND_SOURCE,
  STORY_SECONDS,
  STORY_STICKERS,
  STORY_TEXT_COLORS,
  STORY_TIME_STYLES,
  STORY_TEXT_MAX,
  STORY_TEXTS,
  VOICE_SECONDS,
} from "./constants";

/**
 * مخطّطات الإدخال.
 *
 * كل ما يدخل الخادم يمرّ من هنا: الجسد والاستعلام والمعاملات. والمخطّط
 * مشتركٌ مع الموبايل، فما يرفضه الخادم يُمنع في الشاشة قبل أن يُرسل.
 */

export const email = z.string().trim().toLowerCase().email("بريد غير صالح");
export const password = z.string().min(8, "كلمة المرور ٨ أحرف فأكثر").max(200);
export const cuid = z.string().min(20).max(40).regex(/^[a-z0-9]+$/i, "معرّف غير صالح");

export const registerInput = z.object({
  email,
  password,
  name: z.string().trim().min(2, "اكتب اسمك").max(40),
  /** رقمُ عضويّةِ من دعاه (القاعدة ٢٤٣) — اختياريّ. */
  inviterNo: z.coerce.number().int().positive().max(100_000_000).optional(),
  /** تاريخُ الميلاد «YYYY-MM-DD» (القاعدة ٥٠١) — اختياريٌّ لنسخٍ قديمة لا ترسله. */
  birthDate: z.string().max(10).optional(),
});

export const loginInput = z.object({ email, password });

export const refreshInput = z.object({
  refreshToken: z.string().min(20).max(500),
});

export const momentInput = z.object({
  kind: z.enum(["PHOTO", "THOUGHT", "PLACE", "MUSIC", "MOOD", "QUESTION"]),
  text: z.string().trim().max(MOMENT_TEXT_MAX).optional(),
  /** المودُ لـ`MOOD` (القاعدة ٤٨٤) — من `Mood` لا نصٌّ يُكتب. */
  moodId: z.string().trim().min(1).max(40).optional(),
  /** «الإجاباتُ لي وحدي» لـ`QUESTION`. */
  answersPrivate: z.boolean().optional(),
  mediaId: cuid.optional(),
  /** موضعُ الصورة في إطار البطاقة، بالمئة — يُضبط بالسحب قبل النشر. */
  photoX: z.number().int().min(0).max(100).optional(),
  photoY: z.number().int().min(0).max(100).optional(),
  /**
   * تُقصّ الصورُ مربّعاً بموضعها في الملفّ نفسه (القاعدة ٣٦٤) — ونسخةٌ لا ترسله
   * تبقى على إطار ٥:٤ بموضعٍ يُقصّ عند العرض.
   */
  square: z.boolean().optional(),
  /** مع `square`: يُقصّ ٣:٤ قائماً لا مربّعاً (القاعدة ٥٣٨). */
  portrait: z.boolean().optional(),
  /** الصورُ بعد الأولى (القاعدة ٣٤٣): خمسٌ مع `mediaId` على الأكثر. */
  photos: z.array(cuid).max(MOMENT_PHOTOS_MAX - 1).optional(),
  /** مقطعُ اللحظة (القاعدة ٤٣٤) بدل الصور — والخادمُ يصنع غلافَه ويكتبه `mediaId`. */
  videoId: cuid.optional(),
  /**
   * صورٌ ومقاطع معاً بترتيبها (القاعدة ٥٤٢) — خمسٌ على الأكثر، كلٌّ صورةٌ أو مقطع، ومعها
   * موضعُ الصورة. يحلّ محلّ `mediaId` و`photos` و`videoId` حين يُرسل؛ ونسخةٌ قبله ترسلها.
   */
  items: z
    .array(
      z
        .object({
          photo: cuid.optional(),
          video: cuid.optional(),
          x: z.number().int().min(0).max(100).optional(),
          y: z.number().int().min(0).max(100).optional(),
        })
        .refine((item) => Boolean(item.photo) !== Boolean(item.video), "صورة أو مقطع"),
    )
    .min(1)
    .max(MOMENT_PHOTOS_MAX)
    .optional(),
  /** موضعُ كلّ صورةٍ بعد الأولى بترتيبها (القاعدة ٣٤٨) — ونسخةٌ لا ترسله تأخذ الوسط. */
  photoPositions: z
    .array(z.object({ x: z.number().int().min(0).max(100), y: z.number().int().min(0).max(100) }))
    .max(MOMENT_PHOTOS_MAX - 1)
    .optional(),
  with: z.array(cuid).max(20).optional(),
  audience: z.enum(["CIRCLE", "GROUP", "PICKED", "EXCEPT"]).default("CIRCLE"),
  audienceGroupId: cuid.optional(),
  viewers: z.array(cuid).max(350).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  place: z.string().trim().max(80).optional(),
  /* موضعُ الجهاز لـ«خريطتي» وحدها (القاعدة ٣٨١): لا مكانَ ولا مدينة، ولا يراه أحد. */
  here: z
    .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
    .optional(),
  /* لحظة الأغنية: رابطٌ يُلصق من يوتيوب أو ساوندكلاود أو سبوتيفاي. */
  musicUrl: z.string().trim().url().max(500).optional(),
  /* ملصقٌ على الخاطرة (القاعدة ٥٦٧) — بشروط الملصق في التعليق. */
  stickerId: z.string().trim().min(1).max(40).optional(),
  /* استطلاعٌ على خاطرة — للجميع (القاعدة ٥٦٧، وكان للمشرف — ٢٨٩): السؤالُ في `text`. */
  poll: z.array(z.string().trim().min(1).max(POLL_OPTION_MAX)).min(2).max(4).optional(),
  pollDays: z
    .number()
    .int()
    .refine((days) => (POLL_DAYS as readonly number[]).includes(days))
    .optional(),
});

export const pollVoteInput = z.object({ choice: z.number().int().min(0).max(3) });

/** نصٌّ أو ملصق (القاعدة ٢٩١) — نسخةٌ قديمة ترسل النصَّ وحده كما كانت. */
export const commentInput = z
  .object({
    body: z.string().trim().max(500).default(""),
    stickerId: cuid.optional(),
    /** من أُشير إليه بـ@ (القاعدة ٣٨٧) — الخادمُ يُسقط من ليس معلّقاً على اللحظة ولا صاحبَها. */
    mentions: z.array(cuid).max(10).optional(),
    /** الردُّ المقتبِس تحت تعليق من أُشير إليه (القاعدة ٥٢٤). */
    replyTo: cuid.optional(),
  })
  .refine((input) => input.body.length > 0 || input.stickerId, { message: "اكتب شيئاً" });

/** تعديلُ نصّ اللحظة والتعليق (القاعدة ٣١٩) — حدّاهما حدّا النشر. */
export const momentEditInput = z.object({ text: z.string().trim().max(MOMENT_TEXT_MAX) });
export const commentEditInput = z.object({ body: z.string().trim().min(1).max(500) });

export const reactionInput = z.object({
  kind: z.enum(["SMILE", "LAUGH", "GASP", "SAD", "LOVE", "CAMERA", "CHAT", "PIN", "CUSTOM"]),
  emoji: z.string().max(8).optional(),
});

export const messageInput = z.object({ body: z.string().trim().min(1).max(2000) });

export const voiceInput = z.object({
  mediaId: cuid,
  seconds: z.coerce.number().int().min(1).max(VOICE_SECONDS.plus),
});

/**
 * نصٌّ على القصة: موضعُه نسبةٌ من لوحتها (٠–١) لا بكسلات، ومقاسُه بنقاطِ
 * شاشةٍ عرضُها ٣٩٠ (`STORY_TEXT_BASE`) — فيقع في المكان نفسه بالمقاس نفسه
 * على أيّ جهاز. واللونُ من لوحةٍ مغلقة: حقلٌ حرّ يقبل أيّ شيء.
 */
export const storyText = z.object({
  t: z.string().trim().min(1).max(STORY_TEXT_MAX),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  size: z.number().min(14).max(72),
  color: z.enum(STORY_TEXT_COLORS),
  /** شريطٌ داكن خلف النصّ — يُقرأ فوق صورةٍ فاتحة. */
  bg: z.boolean().optional(),
});

/**
 * ملصقُ القصة (القاعدة ٢٣٨): موضعٌ نسبيّ ومقاسٌ كالنصّ، ولكلّ نوعٍ ما يحمله.
 * الموقعُ اسمٌ ومدينة وإحداثيّاتٌ اختياريّة، والوقتُ شكلٌ وحده، والموسيقى عنوان.
 */
const stickerBase = {
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  scale: z.number().min(0.5).max(2.5),
};
export const storySticker = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("place"),
    ...stickerBase,
    name: z.string().trim().min(1).max(80),
    city: z.string().trim().max(60).optional(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
  }),
  z.object({ kind: z.literal("time"), ...stickerBase, style: z.enum(STORY_TIME_STYLES) }),
  z.object({ kind: z.literal("music"), ...stickerBase, label: z.string().trim().max(40).optional() }),
]);

export const storyInput = z.object({
  mediaId: cuid,
  filter: z.string().max(20).optional(),
  seconds: z.coerce.number().int().min(1).max(STORY_SECONDS).optional(),
  texts: z.array(storyText).max(STORY_TEXTS).optional(),
  /** قصّةٌ خاصّة لمن اختارهم صاحبُها وحدهم (القاعدة ٢١٩) — فارغٌ أو غائبٌ: دائرتُه كلّها. */
  audience: z.array(cuid).max(350).optional(),
  stickers: z.array(storySticker).max(STORY_STICKERS).optional(),
  /** صوتُ القصة: ملفٌّ رُفع بغرض `SOUND`، ومنه ما بين البداية والنهاية بالثواني. */
  audio: z
    .object({ mediaId: cuid, start: z.number().min(0).max(SOUND_SOURCE.seconds), end: z.number().min(0).max(SOUND_SOURCE.seconds) })
    .refine((a) => a.end - a.start >= 1 && a.end - a.start <= STORY_SECONDS + 0.5, "طول المقطع غير مقبول")
    .optional(),
  /** أو أغنيةٌ من دِيزر (القاعدة ٣٠٣): كاملةً بثلاثينها، أو من البداية إلى النهاية بطولها. */
  track: z
    .object({
      id: z.string().regex(/^(am:)?\d{1,15}$/),
      start: z.number().int().min(0).max(30).optional(),
      seconds: z.number().int().min(1).max(30).optional(),
      full: z.boolean().optional(),
    })
    .optional(),
  /** صوتُ المقطع مكتوم — للفيديو وحده. */
  muted: z.boolean().optional(),
  /** تقريبُ الصورة وإزاحتُها بنسبة الشاشة (القاعدة ٢٩٦)، و`a` نسبةُ الصورة نفسها (القاعدة ٣٠٢). */
  frame: z
    .object({
      z: z.number().min(0.2).max(4),
      x: z.number().min(-1).max(1),
      y: z.number().min(-1).max(1),
      a: z.number().min(0.1).max(10).optional(),
    })
    .optional(),
});

/** تفاعلُ مشاهد القصة: أحدُ الوجوه الخمسة، أو `null` يرفعه. */
/** تعليقٌ يطفو على قصّةٍ أو نوت بلا اسم (القاعدة ٣٤٤). */
export const statusCommentInput = z.object({ body: z.string().trim().min(1).max(STATUS_COMMENT_MAX) });

export const storyReactInput = z.object({
  kind: z.enum(["SMILE", "LAUGH", "GASP", "SAD", "LOVE"]).nullable(),
});

/** طلب رفع ملف: النوع والحجم يُفحصان قبل أن يُعطى رابطٌ مؤقّت. */
export const presignInput = z.object({
  mime: z.string().min(3).max(60),
  bytes: z.coerce.number().int().min(1),
  width: z.coerce.number().int().min(0).max(8000).default(0),
  height: z.coerce.number().int().min(0).max(8000).default(0),
  purpose: z.enum(["AVATAR", "COVER", "MOMENT", "STORY", "MESSAGE", "VOICE", "SOUND"]),
});

export const pageQuery = z.object({
  cursor: cuid.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type RegisterInput = z.infer<typeof registerInput>;
export type LoginInput = z.infer<typeof loginInput>;
export type MomentInput = z.infer<typeof momentInput>;
export type PresignInput = z.infer<typeof presignInput>;
export type StorySticker = z.infer<typeof storySticker>;

export const profileInput = z.object({
  name: z.string().trim().min(1, "الاسم مطلوب").max(40),
  handle: z.string().trim().max(21).optional(),
  bio: z.string().trim().max(160).optional(),
  city: z.string().trim().max(40).optional(),
  /** صيغةُ خطاب الكتاب (القاعدة ٢٦٠) — اختياريٌّ لنسخٍ قديمة لا ترسله، و`null` يمسحه. */
  gender: z.enum(["MALE", "FEMALE", "UNSPECIFIED"]).nullable().optional(),
});

export const privacyInput = z.object({
  viewGroupId: cuid.nullish(),
  interactGroupId: cuid.nullish(),
  shareLocation: z.boolean(),
  /**
   * إشعارُ الإشارة انتقل إلى «التنبيهات»، فصار اختيارياً هنا:
   * نسخةُ تطبيقٍ قديمة ما زالت ترسله، وأخرى جديدة لا ترسله — ولو كان
   * مطلوباً لسقط طلبُ الجديدة، ولو كُتب افتراضاً لأطفأه في كل حفظ.
   */
  notifyOnTag: z.boolean().optional(),
  /**
   * وضعُ التخفّي لمشتركي آثار+ (القاعدة ٢٥١) — اختياريٌّ لنسخٍ قديمة لا ترسله،
   * ولا يُكتب إلا إن أُرسل.
   */
  hideOnline: z.boolean().optional(),
  /** «أظهرني في من زار الموقع» (القاعدة ٤٨٥) — اختياريٌّ لنسخٍ لا ترسله. */
  showInVisitors: z.boolean().optional(),
  /** «يلقاني أهل مدينتي» في «من حولك» (القاعدة ٥٣٣). */
  findByCity: z.boolean().optional(),
  /**
   * من يراسلني على الخاص (القاعدة ٣٨٥): `dmOpen` مطفأً لا أحد، ومفتوحاً الدائرةُ كلّها أو
   * `dmGroupId`. اختياريّان لنسخٍ قديمة لا ترسلهما، ولا يُكتبان إلا إن أُرسل `dmOpen`.
   */
  dmOpen: z.boolean().optional(),
  dmGroupId: cuid.nullish(),
});

/**
 * تفضيلات التنبيهات: مفتاحٌ لكل نوع، وطرفا الوضع الهادئ بالدقائق من
 * منتصف الليل — و`null` فيهما إلغاءٌ للوضع.
 */
export const notifyInput = z.object({
  notifyDm: z.boolean(),
  notifyFriend: z.boolean(),
  notifyOnTag: z.boolean(),
  notifyReaction: z.boolean(),
  notifyComment: z.boolean(),
  /** الردود (القاعدة ٤٦٦): اختياريٌّ فنسخةٌ لا تعرفه لا تُطفئه بحفظها. */
  notifyReplies: z.boolean().optional(),
  notifyStoreNew: z.boolean(),
  notifyStoreDeals: z.boolean(),
  /** اختياريّ: نسخةٌ قديمة لا ترسله فلا يُطفأ بحفظها (كـ`notifyOnTag` في ٨٨ج). */
  notifyMemories: z.boolean().optional(),
  /** «من حولك»: مطفأٌ افتراضاً، واختياريٌّ لنسخةٍ قديمة لا تعرفه (القاعدة ٢٨٢). */
  notifyNearby: z.boolean().optional(),
  quietFrom: z.number().int().min(0).max(1439).nullish(),
  quietTo: z.number().int().min(0).max(1439).nullish(),
});

export type NotifyInput = z.infer<typeof notifyInput>;

/** تغيير كلمة المرور: القديمةُ شرطٌ، والجديدةُ ثمانيةٌ فأكثر. */
export const passwordChangeInput = z.object({
  current: z.string().min(1, "اكتب كلمة المرور الحالية").max(200),
  next: z.string().min(8, "كلمة المرور ٨ أحرف فأكثر").max(200),
});

/*
  `x` و`zoom` اختياريّان: الويب يضبط الموضع الرأسيّ وحده، ولو كُتبا
  افتراضاً لأعاد كلُّ حفظٍ منه ما ضبطه الجوّال إلى الوسط.
*/
export const coverInput = z.object({
  y: z.coerce.number().min(0).max(100),
  x: z.coerce.number().min(0).max(100).optional(),
  zoom: z.coerce.number().min(100).max(300).optional(),
});

export const groupInput = z.object({ name: z.string().trim().min(1, "اكتب اسم التصنيف").max(20) });

export const friendGroupInput = z.object({ groupId: cuid.nullish() });

export type ProfileInput = z.infer<typeof profileInput>;
export type PrivacyInput = z.infer<typeof privacyInput>;

export const emailChangeInput = z.object({
  email,
  password: z.string().min(1, "اكتب كلمة المرور").max(200),
});

/** «نسيت كلمة المرور»: بريدٌ وحده. */
export const forgotInput = z.object({ email });

/** ضبطُ كلمة المرور بالرمز الذي وصل البريد. */
export const resetInput = z.object({
  token: z.string().min(10).max(200),
  password: z.string().min(8, "كلمة المرور ٨ أحرف فأكثر").max(200),
});

/** تأكيدُ البريد بالرمز. */
export const verifyInput = z.object({ token: z.string().min(10).max(200) });

/** تسجيلُ جهازٍ للتنبيهات: رمزُ Expo ومنصّتُه. */
export const deviceInput = z.object({
  token: z.string().min(10).max(300),
  platform: z.enum(["ios", "android", "huawei"]),
});

/**
 * الدخول بمزوّد: رمزُ هويّةٍ موقَّعٌ منه.
 *
 * والاسمُ من الجهاز لآبل وحدها: لا تعطيه إلّا مرّةً واحدة وقت أوّل
 * موافقة، فمن لم يلتقطه التطبيقُ حينها لم يعد يجده في الرمز.
 */
export const oauthInput = z.object({
  provider: z.enum(["GOOGLE", "APPLE", "SNAP", "TIKTOK"]),
  /** رمزُ هويّةٍ من آبل وقوقل، ورمزُ وصولٍ من سناب، وشيفرةٌ من تيك توك تُبادَل على الخادم. */
  idToken: z.string().min(20).max(4000),
  name: z.string().trim().max(60).nullish(),
});
