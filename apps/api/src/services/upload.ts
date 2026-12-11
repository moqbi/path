import { randomUUID } from "node:crypto";
import { prisma } from "@athar/db";
import {
  ANIMATED_SIDE,
  AVATAR_SIDE,
  LIMITS,
  MOMENT_VIDEO_SECONDS,
  STORY_VIDEO_SOURCE,
  MIME,
  SOUND_SOURCE,
  STORY_SECONDS,
  VOICE_SECONDS,
  type PresignInput,
} from "@athar/shared";
import { cloudReady, deleteObjects, getObject, headObject, presignUrl, putObject } from "@athar/storage";
import { badRequest, forbidden, notFound } from "../lib/errors";
import {
  NoFfmpeg,
  NoProbe,
  Silent,
  compressStoryVideo,
  type VideoLook,
  extractAudio,
  measure,
  probeClip,
  scrubChnl,
  processImage,
  squareAvatar,
} from "../lib/process";

/**
 * الرفع في خطوتين: رابطٌ مؤقّت ثم اعتماد.
 *
 * الجهاز يرفع إلى الدلو مباشرةً بالرابط، فلا تمرّ الميغابايتات بخادمنا
 * مرّتين. لكنّ الرابط يقول «لهذا المفتاح ولهذه المدّة» ولا يقول «هذا
 * الملفّ بعينه»، فما وصل يُفحص بعده: الحجم من الدلو لا من كلام العميل،
 * والنوع من بايتات الملف لا من امتداده ولا من ترويسته.
 *
 * وما لم يُعتمد لا يُقدَّم ولا يُربط بلحظةٍ ولا برسالة.
 */

/** ما يُقبل لكل غرض: الصيغ والحدّ. */
type Rule = { mimes: readonly string[]; max: number };

/**
 * صورةُ اللحظة ١٢٨٠ على الأطول وWebP بـ٧٢ — **بقرار المالك** (القاعدة ٣٤٣): خمسُ صورٍ في
 * لحظةٍ واحدة، والإطارُ في البطاقة بعرض الشاشة لا أكثر، والفتحُ الكامل يحتملها.
 */
const MOMENT_IMAGE = { side: 1280, quality: 72 };
/**
 * ولمشترك آثار+ جودةٌ عالية (القاعدة ٤٧٤): ٢٠٤٨ على الأطول وWebP بـ٨٨ — صورةٌ تُفتح بملء
 * شاشة آيباد فلا تُرى مغبّشة. والمقطعُ بضلعٍ قصيرٍ ١٠٨٠ (`compressStoryVideo` ← `plus`).
 */
const MOMENT_IMAGE_PLUS = { side: 2048, quality: 88 };

const RULES: Record<PresignInput["purpose"], Rule> = {
  AVATAR: { mimes: [...MIME.image, ...MIME.animated], max: LIMITS.animated },
  COVER: { mimes: MIME.image, max: LIMITS.image },
  // ومقطعُ اللحظة (القاعدة ٤٣٤) يُرفع كمقطع القصّة ويُقصّ إلى `MOMENT_VIDEO_SECONDS`.
  MOMENT: { mimes: [...MIME.image, ...MIME.video], max: STORY_VIDEO_SOURCE.bytes },
  // المقطعُ يُرفع كما صُوِّر ويُقصّ ويُضغط هنا (القاعدة ٢٤٩)، والصورةُ حدُّها `LIMITS.video`.
  STORY: { mimes: [...MIME.image, ...MIME.video], max: STORY_VIDEO_SOURCE.bytes },
  MESSAGE: { mimes: MIME.image, max: LIMITS.image },
  VOICE: { mimes: MIME.audio, max: LIMITS.audio },
  // مصدرُ صوت القصّة (القاعدة ٢٣٨): مقطعٌ من الاستديو أو ملفُّ صوت — يُسحب صوتُه وتُرمى صورتُه.
  SOUND: { mimes: [...MIME.video, ...MIME.audio, "audio/wav"], max: SOUND_SOURCE.bytes },
};

/** حدُّ الحجم لهذا الغرض وهذا النوع: صورةُ القصّة لا تأخذ حدَّ مصدر المقطع. */
function maxFor(purpose: PresignInput["purpose"], mime: string, plus = false): number {
  if (purpose === "STORY" && mime.startsWith("image/")) return LIMITS.video;
  if (purpose === "MOMENT" && mime.startsWith("image/")) return plus ? LIMITS.plusImage : LIMITS.image;
  return RULES[purpose].max;
}

/** مشتركُ آثار+ الآن — لحدّ صورة اللحظة وجودتها وحدهما (القاعدة ٤٧٤). */
async function plusNow(userId: string): Promise<boolean> {
  const row = await prisma.user.findUnique({ where: { id: userId }, select: { isPlus: true } });
  return Boolean(row?.isPlus);
}

/** امتدادٌ يُشتقّ من النوع — ليُقرأ المفتاح في لوحة السحابة. */
const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "audio/webm": "weba",
  "audio/mp4": "m4a",
  "audio/ogg": "ogg",
  "audio/mpeg": "mp3",
  "audio/aac": "aac",
  "audio/wav": "wav",
  "video/webm": "webm",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
};

/** `audio/webm;codecs=opus` ← `audio/webm`. */
export const baseMime = (mime: string) => mime.split(";")[0].trim().toLowerCase();

/** الرابط يعيش خمس دقائق: تكفي لرفعٍ على شبكةٍ بطيئة ولا تكفي لتسريبه. */
const LINK_SECONDS = 300;

/**
 * يُعطي رابطاً مؤقّتاً ويحجز صفّاً غير معتمد.
 *
 * الحدّ يُفحص هنا على ما *أعلنه* العميل كي يُردّ الرفع قبل أن يبدأ، ثم
 * يُفحص ثانيةً على ما وصل فعلاً — الأول أدبٌ مع المستخدم، والثاني أمن.
 */
export async function presign(userId: string, input: PresignInput) {
  if (!cloudReady()) throw badRequest("تخزين الملفات غير مضبوط");

  const rule = RULES[input.purpose];
  const mime = baseMime(input.mime);
  if (!rule.mimes.includes(mime)) throw badRequest("صيغة غير مدعومة");
  const plus = input.purpose === "MOMENT" && input.bytes > LIMITS.image ? await plusNow(userId) : false;
  if (input.bytes > maxFor(input.purpose, mime, plus)) throw badRequest("الملف كبير");

  // الصورة المتحركة ميزة اشتراك، وصورة العرض وحدها تقبلها.
  if ((MIME.animated as readonly string[]).includes(mime) && input.purpose !== "AVATAR") {
    if (mime === "image/gif") throw badRequest("يُقبل JPEG أو PNG أو WebP فقط");
  }

  const key = `${userId}/${randomUUID()}.${EXT[mime] ?? "bin"}`;
  const media = await prisma.media.create({
    data: {
      ownerId: userId,
      mime,
      key,
      width: input.width,
      height: input.height,
      ready: false,
      purpose: input.purpose,
    },
    select: { id: true },
  });

  const link = presignUrl({
    method: "PUT",
    objectKey: key,
    expiresIn: LINK_SECONDS,
    contentType: mime,
  });

  return {
    mediaId: media.id,
    url: link.url,
    headers: link.headers,
    expiresAt: link.expiresAt,
  };
}

/**
 * بصمات الصيغ.
 *
 * الامتداد يُكتب والترويسة تُرسل، وكلاهما من العميل. أول بايتات الملف
 * وحدها تقول ما هو حقاً — وبها يُردّ ملفٌّ تنفيذيّ سُمّي `.jpg`.
 */
function sniff(head: Uint8Array): string | null {
  const at = (offset: number, ...bytes: number[]) =>
    bytes.every((byte, index) => head[offset + index] === byte);
  const ascii = (offset: number, text: string) =>
    [...text].every((char, index) => head[offset + index] === char.charCodeAt(0));

  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return "image/png";
  if (ascii(0, "GIF8")) return "image/gif";
  if (ascii(0, "RIFF") && ascii(8, "WEBP")) return "image/webp";
  if (ascii(0, "RIFF") && ascii(8, "WAVE")) return "audio/wav";
  if (ascii(4, "ftyp")) {
    // MP4/MOV/M4A يشتركون في الحاوية ويفترقون بالعلامة.
    const brand = String.fromCharCode(...head.subarray(8, 12));
    if (brand.startsWith("qt")) return "video/quicktime";
    if (brand.startsWith("M4A")) return "audio/mp4";
    return "video/mp4";
  }
  // Matroska/WebM حاويةٌ واحدة للصوت والفيديو: التفريق يأتي من الغرض.
  if (at(0, 0x1a, 0x45, 0xdf, 0xa3)) return "video/webm";
  if (ascii(0, "OggS")) return "audio/ogg";
  if (at(0, 0xff, 0xfb) || at(0, 0xff, 0xf3) || ascii(0, "ID3")) return "audio/mpeg";
  return null;
}

/**
 * أمتحرّكةٌ هي؟ يُقرأ من الملف لا من امتداده.
 *
 * GIF متحرّكة إن سبقت أكثرَ من إطارٍ كتلةُ «التحكّم بالرسم»، وWebP
 * متحرّكة إن حملت كتلة `ANIM`. والفحص على الخادم لأن الميزة مدفوعة.
 */
export function isAnimated(mime: string, bytes: Uint8Array): boolean {
  if (mime === "image/gif") {
    let frames = 0;
    for (let i = 0; i < bytes.length - 2 && frames < 2; i++) {
      if (bytes[i] === 0x21 && bytes[i + 1] === 0xf9 && bytes[i + 2] === 0x04) frames++;
    }
    return frames >= 2;
  }
  if (mime === "image/webp") return Buffer.from(bytes.subarray(0, 64)).includes("ANIM");
  return false;
}

/**
 * يُسقط الصفّ وكائنه معاً حين يُرفض ما رُفع، ويردّ الخطأ ليُرمى.
 *
 * يردّ ولا يرمي كي يُكتب `throw await reject(…)`: الرمي داخل دالةٍ
 * غير متزامنة لا يُخبر المدقّق أنّ ما بعده لا يُبلَغ.
 */
async function reject(mediaId: string, key: string | null, message: string) {
  await prisma.media.deleteMany({ where: { id: mediaId } });
  if (key) await deleteObjects([key]);
  return badRequest(message);
}

/**
 * يعتمد ما رُفع بعد فحصه.
 *
 * الحجم من الدلو، والنوع من البايتات، والحركة من الإطارات. وما يُرفض
 * يذهب هو وكائنه في اللحظة نفسها: ملفٌّ مرفوضٌ يبقى في الدلو هو ملفٌّ
 * لا يعرف أحدٌ أنّه هناك.
 */
export async function commit(userId: string, mediaId: string, options: { start?: number; look?: VideoLook | null; length?: number; portrait?: boolean } = {}) {
  const media = await prisma.media.findUnique({
    where: { id: mediaId },
    select: { id: true, ownerId: true, key: true, mime: true, purpose: true, ready: true },
  });
  if (!media || media.ownerId !== userId) throw notFound("الملف غير موجود");
  if (media.ready) return { id: media.id, mime: media.mime };
  if (!media.key) throw badRequest("هذا الملف لا يُعتمد");

  const purpose = (media.purpose ?? "MOMENT") as PresignInput["purpose"];
  const rule = RULES[purpose];

  const head = await headObject(media.key);
  if (!head) throw badRequest("لم يصل الملف");
  if (head.bytes === 0) throw await reject(media.id, media.key, "الملف فارغ");
  const plus = purpose === "MOMENT" ? await plusNow(userId) : false;
  if (head.bytes > maxFor(purpose, media.mime, plus)) throw await reject(media.id, media.key, "الملف كبير");

  // يُنزَّل كاملاً: البصمة من أوّله، والمعالجة والمدّة من كلّه. والحدّ
  // فُحص قبل التنزيل، فلا يُجرّ إلى الذاكرة ما يتجاوزه.
  const response = await getObject(media.key);
  if (!response.ok) throw await reject(media.id, media.key, "لم يصل الملف");
  const bytes = new Uint8Array(await response.arrayBuffer());

  return accept(userId, { id: media.id, key: media.key, mime: media.mime }, purpose, bytes, { ...options, plus });
}

/**
 * الرسالةُ الصوتيّة تُرفع إلى الخادم مباشرةً (القاعدة ٤٢٣) لا إلى الدلو ثمّ تُنزَّل منه:
 * كانت تمشي جوّال ← R2 ← الخادم ← R2 في خمس رحلاتٍ متتابعة، والملفُّ في يد الخادم
 * من أوّل لحظة. يُطمس صندوقُ `chnl` قبل الكتابة (القاعدة ٤٠٣) فيُكتب الملفُّ مرّةً،
 * ثمّ الفحوصُ نفسُها التي في `commit` حرفاً بحرف.
 */
export async function direct(userId: string, declared: string, bytes: Uint8Array) {
  if (!cloudReady()) throw badRequest("تخزين الملفات غير مضبوط");
  const purpose = "VOICE" as const;
  const mime = baseMime(declared);
  if (!RULES[purpose].mimes.includes(mime)) throw badRequest("صيغة غير مدعومة");
  if (bytes.length === 0) throw badRequest("الملف فارغ");
  if (bytes.length > maxFor(purpose, mime)) throw badRequest("الملف كبير");

  const key = `${userId}/${randomUUID()}.${EXT[mime] ?? "bin"}`;
  const media = await prisma.media.create({
    data: { ownerId: userId, mime, key, width: 0, height: 0, ready: false, purpose },
    select: { id: true },
  });
  const clean = scrubChnl(bytes) ?? bytes;
  await putObject(key, clean, mime);
  return accept(userId, { id: media.id, key, mime }, purpose, clean, {});
}

async function accept(
  userId: string,
  media: { id: string; key: string; mime: string },
  purpose: PresignInput["purpose"],
  bytes: Uint8Array,
  options: { start?: number; look?: VideoLook | null; length?: number; plus?: boolean; portrait?: boolean },
) {
  const rule = RULES[purpose];
  const real = sniff(bytes);
  if (!real) throw await reject(media.id, media.key, "صيغة غير مدعومة");

  /*
    حاوياتٌ تحمل الصوت والفيديو معاً فلا تقول بصمتُها أيّهما فيها:
    WebM، وMP4 — فأندرويد يكتب تسجيله `.m4a` بعلامة `isom` لا `M4A `،
    فيُقرأ فيديو ويُردّ «صيغة غير مدعومة» وهو صوتٌ سليم. والغرض يفصل
    بينهما: بابُ الصوت لا يُرفع إليه إلا صوت.
  */
  const container = real === "video/webm" || real === "video/mp4";
  const actual =
    container && purpose === "VOICE"
      ? real === "video/webm"
        ? "audio/webm"
        : "audio/mp4"
      : real === "video/webm" && rule.mimes.includes("audio/webm")
        ? media.mime
        : (real as string);
  if (!rule.mimes.includes(actual)) throw await reject(media.id, media.key, "صيغة غير مدعومة");

  const moving = isAnimated(actual, bytes);
  if (moving) {
    if (purpose !== "AVATAR") throw await reject(media.id, media.key, "الصورة المتحركة لصورة العرض فقط");
    const owner = await prisma.user.findUnique({
      where: { id: userId },
      select: { isPlus: true },
    });
    if (!owner?.isPlus) {
      await prisma.media.deleteMany({ where: { id: media.id } });
      await deleteObjects([media.key]);
      throw forbidden("الصورة المتحركة لمشتركي آثار+");
    }
  } else if (actual === "image/gif") {
    throw await reject(media.id, media.key, "يُقبل JPEG أو PNG أو WebP فقط");
  }

  if (purpose === "STORY" && actual.startsWith("image/") && bytes.length > LIMITS.video) {
    throw await reject(media.id, media.key, "الملف كبير");
  }

  const shaped = await shape(media.id, media.key, actual, purpose, moving, bytes, options.start ?? 0, options.look ?? null, options.length, options.plus ?? false, options.portrait ?? false);

  const ready = await prisma.media.update({
    where: { id: media.id },
    data: { ready: true, mime: shaped.mime, width: shaped.width, height: shaped.height },
    select: { id: true, mime: true, width: true, height: true },
  });
  return { ...ready, seconds: shaped.seconds, peaks: shaped.peaks };
}

/**
 * يعالج ما وصل ويكتب الناتج مكان الأصل.
 *
 * الصورة الثابتة تُعاد كتابتها منزوعةَ البيانات الوصفية — وهذا هو
 * المقصود: إحداثيات الالتقاط لا تخرج مع صورةٍ نشرها من أطفأ موقعه.
 * والمتحركة تُترك كما هي ويُقرأ مقاسها وحده. والمقطع يُقاس زمنه.
 */
async function shape(
  mediaId: string,
  key: string,
  mime: string,
  purpose: PresignInput["purpose"],
  moving: boolean,
  bytes: Uint8Array,
  start = 0,
  look: VideoLook | null = null,
  length?: number,
  plus = false,
  portrait = false,
): Promise<{ mime: string; width: number; height: number; seconds?: number; peaks?: number[] }> {
  // صندوقُ `chnl` الذي يكتبه آبل ٢٦ ولا يقرؤه ffmpeg 6 يُطمس، ويُكتب الملفُّ المصحَّح مكان الأصل
  // فيقرؤه كلُّ مشغّلٍ بعده (القاعدة ٤٠٣). يسري على الصوت والمقطع: الكاميرا تكتبه أيضاً.
  if (mime.startsWith("audio/mp4") || mime.startsWith("video/")) {
    const clean = scrubChnl(bytes);
    if (clean) {
      bytes = clean;
      await putObject(key, bytes, mime);
    }
  }

  /*
    مصدرُ الصوت يُستبدل بصوته وحده: المقطعُ الأصليّ لا يبقى في الدلو لحظةً بعد
    هذا (القاعدة ٢٣٨)، وما يُحفظ M4A يُقصّ منه عند النشر. ومعه موجتُه لشريط القصّ.
  */
  if (purpose === "SOUND") {
    try {
      const sound = await extractAudio(bytes, EXT[mime] ?? "bin", SOUND_SOURCE.seconds);
      await putObject(key, sound.bytes, "audio/mp4");
      return { mime: "audio/mp4", width: 0, height: 0, seconds: sound.seconds, peaks: sound.peaks };
    } catch (problem) {
      if (problem instanceof NoFfmpeg) {
        console.error("[media] ffmpeg مفقود على هذا الخادم — صوتُ القصّة لا يُسحب");
        throw await reject(mediaId, key, "إضافة الصوت غير متاحة الآن");
      }
      if (problem instanceof Silent) throw await reject(mediaId, key, "المقطع بلا صوت");
      throw await reject(mediaId, key, "تعذّرت قراءة الصوت");
    }
  }

  const isImage = mime.startsWith("image/");

  if (isImage && !moving) {
    try {
      // صورةُ العرض مربّعٌ ٣٢٠ (القاعدة ٢٤٨)، وما سواها يُصغَّر بنسبته.
      const out =
        purpose === "AVATAR"
          ? await squareAvatar(bytes, mime, AVATAR_SIDE)
          : await processImage(bytes, mime, purpose === "MOMENT" ? (plus ? MOMENT_IMAGE_PLUS : MOMENT_IMAGE) : {});
      // المفتاح يحمل امتداد الأصل؛ والنوع يُقدَّم من الصفّ لا من الامتداد.
      await putObject(key, out.bytes, out.mime);
      return { mime: out.mime, width: out.width, height: out.height };
    } catch {
      throw await reject(mediaId, key, "تعذّرت قراءة الصورة");
    }
  }

  if (isImage) {
    let size: { width: number; height: number };
    try {
      size = await measure(bytes);
    } catch {
      throw await reject(mediaId, key, "تعذّرت قراءة الصورة");
    }

    /*
      والمقاس يُفحص هنا لا في الشاشة وحدها: المتحركة تُرفع بملفها بلا
      تصغير، فما يُقبل هو ما يُفكّ في ذاكرة كلّ جهازٍ يعرضه. ولم يكن
      على الخادم فحصٌ أصلاً — الشاشة وحدها كانت تمنع.
    */
    const side = Math.max(size.width, size.height);
    if (side > ANIMATED_SIDE.max) {
      throw await reject(mediaId, key, `مقاس الصورة المتحركة أكبر من ٣٢٠×٣٢٠`);
    }
    if (Math.min(size.width, size.height) < ANIMATED_SIDE.min) {
      throw await reject(mediaId, key, `مقاس الصورة المتحركة أقلّ من ١٢٠×١٢٠`);
    }

    return { mime, ...size };
  }

  /*
    مقطعُ القصّة يُقصّ ويُضغط (القاعدة ٢٤٩): دقيقةٌ من حيث اختار صاحبُه،
    والناتجُ يُكتب مكان الأصل — فلا يبقى المصدرُ الكبير في الدلو.
  */
  if (purpose === "STORY" || purpose === "MOMENT") {
    const cap = purpose === "STORY" ? STORY_SECONDS : MOMENT_VIDEO_SECONDS;
    let out: Awaited<ReturnType<typeof compressStoryVideo>> | null = null;
    try {
      out = await compressStoryVideo(bytes, EXT[mime] ?? "bin", start, Math.min(cap, Math.max(1, length ?? cap)), purpose === "STORY" ? look : null, plus && purpose === "MOMENT", purpose === "MOMENT" ? (portrait ? "portrait" : true) : false);
    } catch (problem) {
      if (!(problem instanceof NoFfmpeg)) throw await reject(mediaId, key, "تعذّرت قراءة المقطع");
      // بلا ffmpeg يبقى الطريقُ القديم: المصدرُ نفسه بحدّه ومدّته، والسطرُ ليُثبَّت.
      console.error("[media] ffmpeg مفقود على هذا الخادم — مقطعُ القصّة لا يُضغط");
      if (bytes.length > LIMITS.storyVideo) throw await reject(mediaId, key, "الملف كبير");
    }
    if (out) {
      if (out.bytes.length > LIMITS.storyVideo) throw await reject(mediaId, key, "تعذّر ضغط المقطع — اختر جزءاً أقصر");
      await putObject(key, out.bytes, "video/mp4");
      return { mime: "video/mp4", width: out.width, height: out.height, seconds: Math.min(out.seconds, cap) };
    }
  }

  /*
    وخادمٌ بلا ffprobe لا يردّ ملفاً سليماً: عطلُ بيئةٍ لا ملفٌّ فاسد،
    وصاحبُ المقطع لا يد له فيه. فيمرّ بحدّ بايتاته — `LIMITS.audio`
    للصوت و`LIMITS.video` للمقطع — ومدّتُه تُفحص حيث تُستعمل: عند
    إرسال الرسالة (`VOICE_SECONDS`) وعند نشر القصّة (`STORY_SECONDS`)،
    وكلاهما يقرأ ما أرسله العميل. وهذا **تنازلٌ مقصود** عن القاعدة ٩٨:
    مدّةٌ من العميل أضعفُ من مدّةٍ من الملفّ، وقصصٌ لا تُنشر أسوأ.
    والسطرُ في السجلّ ليُثبَّت ffprobe على الخادم فيعود الفحص.
  */
  const clip = await probeClip(bytes, EXT[mime] ?? "bin").catch((problem: unknown) => {
    if (problem instanceof NoProbe) {
      console.error("[media] ffprobe مفقود على هذا الخادم — المقطع يمرّ بحدّ حجمه وحده");
      return { seconds: 0, width: 0, height: 0 } as const;
    }
    return null;
  });
  if (!clip) throw await reject(mediaId, key, "تعذّرت قراءة المقطع");

  // القصّة عشرون ثانية، والرسالة الصوتية عشرون — ومئةٌ وعشرون لمشتركي
  // آثار+. الحدّ الأعلى هنا، والتمييز بينهما عند الإرسال حيث يُعرف المشترك.
  const cap = purpose === "STORY" ? STORY_SECONDS : purpose === "MOMENT" ? MOMENT_VIDEO_SECONDS : VOICE_SECONDS.plus;
  if (clip.seconds > cap) {
    throw await reject(
      mediaId,
      key,
      purpose === "STORY" ? "المقطع أطول من دقيقة" : purpose === "MOMENT" ? "المقطع أطول من ٢٠ ثانية" : "التسجيل طويل",
    );
  }

  return { mime, width: clip.width, height: clip.height, seconds: clip.seconds };
}

/**
 * يكنس ما لم يُعتمد.
 *
 * كل رابطٍ يُعطى ولا يُستعمل يترك صفّاً معلّقاً. بعد ساعةٍ لا أمل في
 * رفعٍ بدأ برابطٍ عمره خمس دقائق.
 */
export async function sweepPending(): Promise<number> {
  const stale = await prisma.media.findMany({
    where: { ready: false, createdAt: { lt: new Date(Date.now() - 3600_000) } },
    select: { id: true, key: true },
    take: 200,
  });
  if (stale.length === 0) return 0;

  await prisma.media.deleteMany({ where: { id: { in: stale.map((row) => row.id) } } });
  await deleteObjects(stale.map((row) => row.key).filter((key): key is string => !!key));
  return stale.length;
}

/**
 * يكنس ما اعتُمد ولم يُربط بشيء (القاعدة ٤٢٥): صورةٌ رُفعت ثمّ أُغلقت شاشةُ النشر، أو صورةُ
 * عرضٍ اعتُمدت ولم تُختر، أو بابٌ نسي أن يحذف القديم. لا يشير إليه صفٌّ فلا يحذفه أحد،
 * ويبقى في الدلو إلى الأبد. يُقرأ من علاقات `Media` نفسها — كلُّ مكانٍ يحمل ملفّاً علاقةٌ
 * هناك — فمكانٌ جديد يُضاف علاقةً ويُضاف هنا. ومهلةُ يومٍ لشاشةٍ ما زالت مفتوحة.
 */
export async function sweepOrphans(): Promise<number> {
  const stale = await prisma.media.findMany({
    where: {
      ready: true,
      createdAt: { lt: new Date(Date.now() - 86_400_000) },
      avatarOf: { is: null },
      coverOf: { is: null },
      storyOf: { is: null },
      storyAudio: { is: null },
      messageOf: { is: null },
      groupMessageOf: { is: null },
      groupPhotoOf: { is: null },
      moment: { is: null },
      momentPhoto: { is: null },
      momentVideo: { is: null },
      momentPhotoVideo: { is: null },
      storeItem: { is: null },
      storeCover: { is: null },
      storePromo: { is: null },
      storeHallWall: { is: null },
      storeHallFloor: { is: null },
      storeHallFrame: { is: null },
      storeBookPaper: { is: null },
      storeBookEnd: { is: null },
      sticker: { is: null },
      broadcast: { is: null },
      mood: { is: null },
      badge: { is: null },
      gameAsset: { is: null },
      blogCover: { is: null },
      blogImage: { is: null },
      siteImage: { is: null },
      siteShot: { is: null },
    },
    select: { id: true, key: true },
    take: 200,
  });
  if (stale.length === 0) return 0;

  await prisma.media.deleteMany({ where: { id: { in: stale.map((row) => row.id) } } });
  await deleteObjects(stale.map((row) => row.key).filter((key): key is string => !!key));
  return stale.length;
}
