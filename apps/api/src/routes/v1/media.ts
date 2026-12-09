import { Hono } from "hono";
import { z } from "zod";
import { bodyLimit } from "hono/body-limit";
import { prisma } from "@athar/db";
import { getObject } from "@athar/storage";
import { LIMITS, cuid, presignInput } from "@athar/shared";
import { zValidator } from "../../lib/validate";
import { requireAuth, me } from "../../middleware/auth";
import { canSeeMedia } from "../../services/visibility";
import { rateLimit } from "../../middleware/rate-limit";
import { badRequest, notFound } from "../../lib/errors";

/** فلترُ مقطع القصّة كما يرسمه الجوّال: مصفوفةٌ ٤×٥ وإعتامُ أطراف. */
const LOOK = z.object({
  matrix: z.array(z.number().finite().min(-8).max(8)).length(20),
  vignette: z.number().min(0).max(1).optional(),
});
import * as upload from "../../services/upload";
import sharp from "sharp";

/**
 * صورةُ العرض رماديّةً لغير المتّصل (القاعدة ٤٣٥): تُصنع هنا لا على الجهاز — `filter` في آبل لا يُرسم
 * إلا في بناءٍ بـRN 0.88، والخادمُ يصل كلَّ بناء. صغيرةٌ ومحفوظةٌ في الذاكرة بمعرّفها.
 */
const grays = new Map<string, Uint8Array>();
async function grayOf(id: string, bytes: Uint8Array): Promise<Uint8Array> {
  const hit = grays.get(id);
  if (hit) return hit;
  const out = new Uint8Array(await sharp(Buffer.from(bytes)).resize(256, 256, { fit: "inside" }).grayscale().webp({ quality: 80 }).toBuffer());
  if (grays.size > 400) grays.delete(grays.keys().next().value as string);
  grays.set(id, out);
  return out;
}

/**
 * نسخةٌ بمقاس ما يُعرض (`?w=`): الجهازُ كان ينزّل صورةَ اللحظة ٢٠٤٨ ليرسمها في قرصٍ ٤٠ أو بطاقةٍ ٣٨٠،
 * ثمّ يصغّرها expo-image على الخيط الرئيسيّ (`resize`) — فيعلق التطبيقُ ثوانيَ مع كلّ قائمة (Sentry
 * ATHAR-MOBILE-7) ويسخن الجهاز. والمقاساتُ قائمةٌ مغلقة فلا يُطلب منها ما لا يُحصى، والمتحرّكةُ كما هي
 * (القاعدة ٨٢ تحدّها ٣٢٠ أصلاً). والذاكرةُ بسقف بايتاتٍ لا بعدد.
 */
export const WIDTHS = [96, 192, 320, 480, 720, 1080, 1440] as const;
const sized = new Map<string, Uint8Array>();
let sizedBytes = 0;
const SIZED_CAP = 128 * 1024 * 1024;
const making = new Map<string, Promise<Uint8Array | null>>();

function bucketOf(raw: string | undefined): number | null {
  const want = Number(raw);
  if (!Number.isFinite(want) || want <= 0) return null;
  return WIDTHS.find((w) => w >= want) ?? null;
}

async function sizedOf(id: string, width: number, bytes: Uint8Array): Promise<Uint8Array | null> {
  const key = `${id}:${width}`;
  const hit = sized.get(key);
  if (hit) {
    sized.delete(key);
    sized.set(key, hit);
    return hit;
  }
  const pending = making.get(key);
  if (pending) return pending;
  const job = (async () => {
    const image = sharp(Buffer.from(bytes));
    const meta = await image.metadata();
    if ((meta.pages ?? 1) > 1) return null;
    // أصغرُ من المقاس أصلاً: لا تكبير، والأصلُ يُقدَّم.
    if (Math.max(meta.width ?? 0, meta.height ?? 0) <= width) return null;
    const out = new Uint8Array(
      await image.rotate().resize(width, width, { fit: "inside", withoutEnlargement: true }).webp({ quality: 80, alphaQuality: 90 }).toBuffer(),
    );
    sized.set(key, out);
    sizedBytes += out.byteLength;
    while (sizedBytes > SIZED_CAP && sized.size) {
      const [oldKey, oldOut] = sized.entries().next().value as [string, Uint8Array];
      sized.delete(oldKey);
      sizedBytes -= oldOut.byteLength;
    }
    return out;
  })()
    .catch(() => null)
    .finally(() => making.delete(key));
  making.set(key, job);
  return job;
}

/**
 * تقديم الملفات.
 *
 * خلف التوكن دائماً: الدلو مغلق ولا رابط مباشر يخرج منه، فكل بايتٍ يمرّ
 * من هنا وتُفحص الجلسة قبله. والمعرّف `cuid` لا يُخمَّن، فلا يُطلب ملفٌ
 * بالمصادفة.
 *
 * وطلب المدى يُمرَّر كما هو: سفاري لا يشغّل فيديو من مصدرٍ يردّ الملف
 * كاملاً على `Range`.
 */
export const mediaRoutes = new Hono()
  .use("*", requireAuth)

  /**
   * رابطٌ مؤقّت للرفع.
   *
   * محدود المعدّل: كل طلبٍ يحجز صفّاً ومفتاحاً، فلا يُترك باباً يُملأ به
   * الدلو بصفوفٍ معلّقة.
   */
  .use("/presign", rateLimit(30, 60))
  .post("/presign", zValidator("json", presignInput), async (c) =>
    c.json(await upload.presign(me(c), c.req.valid("json")), 201),
  )

  /**
   * الرسالةُ الصوتيّة بجسمها خاماً (القاعدة ٤٢٣): رحلةٌ واحدة بدل رابطٍ ورفعٍ واعتماد.
   * والحدُّ يُفحص والجسمُ يُقرأ (`bodyLimit`): الترويسةُ وحدها يكتبها المرسل أو يحذفها —
   * طلبٌ مجزّأ بلا `Content-Length` كان يُقرأ كلُّه في الذاكرة ثمّ يُردّ.
   */
  .use("/voice", rateLimit(30, 60))
  .post("/voice", bodyLimit({ maxSize: LIMITS.audio, onError: () => { throw badRequest("الملف كبير"); } }), async (c) => {
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    return c.json(await upload.direct(me(c), c.req.header("content-type") ?? "", bytes), 201);
  })

  /**
   * اعتماد ما رُفع بعد فحص بايتاته.
   *
   * ومعه `start` اختياريّاً: من أين تبدأ ثلاثون ثانيةُ مقطع القصّة (القاعدة
   * ٢٤٩). يُقرأ بلا مدقّق: النسخُ القديمة ترسل الطلب بلا جسمٍ أصلاً.
   */
  .post("/:id/commit", zValidator("param", z.object({ id: cuid })), async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { start?: unknown; look?: unknown; length?: unknown; portrait?: unknown };
    const start = Number(body.start);
    // وطولُ ما اختاره صاحبُه بالمقبضين (القاعدة ٤٠٨) — بلاه الحدُّ كاملاً كما كان.
    const length = Number(body.length);
    // وفلترُ مقطع القصّة (القاعدة ٤٠٧): يُطبع فيه أثناء الضغط. وما فسد يُترك — المقطعُ بلا فلتر.
    const look = LOOK.safeParse(body.look);
    return c.json(
      await upload.commit(me(c), c.req.valid("param").id, {
        start: Number.isFinite(start) ? Math.max(0, Math.min(start, 3600)) : 0,
        look: look.success ? look.data : null,
        length: Number.isFinite(length) && length > 0 ? length : undefined,
        // مقطعُ اللحظة ٣:٤ قائماً (القاعدة ٥٣٨) — نسخةٌ لا ترسله تبقى على المربّع.
        portrait: body.portrait === true,
      }),
    );
  })

  .get("/:id", zValidator("param", z.object({ id: cuid })), async (c) => {
    const { id } = c.req.valid("param");

    const media = await prisma.media.findUnique({
      where: { id },
      select: { bytes: true, key: true, mime: true, ready: true },
    });
    // غير المعتمد لا يُقدَّم: بايتاته لم تُفحص بعد.
    if (!media || !media.ready) throw notFound("الملف غير موجود");

    /*
      ومعرّفُ الملف ليس صلاحية: يُفحص من يرى ما عُلِّق عليه
      (`canSeeMedia`). و«غير موجود» لا «ممنوع» — الثانية تؤكّد للسائل
      أنّ الملفّ قائم.
    */
    if (!(await canSeeMedia(me(c), id))) throw notFound("الملف غير موجود");

    /*
      والمتحرّكةُ رماديّةٌ ثابتةٌ من إطارها الأوّل (القاعدة ٤٥١): sharp بلا `animated` يقرأ الأوّلَ وحده.
      كانت تُستثنى فتعود ملوّنة — وصورُ آثار+ متحرّكةٌ غالباً، فبقي مشتركوه ملوّنين وهم غيرُ متّصلين.
    */
    if (c.req.query("gray") === "1" && media.mime.startsWith("image/")) {
      let raw: Uint8Array | null = media.bytes ? new Uint8Array(media.bytes) : null;
      if (!raw && media.key) {
        const answer = await getObject(media.key);
        if (answer.ok) raw = new Uint8Array(await answer.arrayBuffer());
      }
      if (raw) {
        const out = await grayOf(id, raw).catch(() => null);
        if (out) {
          return new Response(out, {
            headers: { "Content-Type": "image/webp", "Cache-Control": "private, max-age=31536000, immutable" },
          });
        }
      }
    }

    const width = media.mime.startsWith("image/") && media.mime !== "image/gif" ? bucketOf(c.req.query("w")) : null;
    if (width) {
      let raw: Uint8Array | null = media.bytes ? new Uint8Array(media.bytes) : null;
      if (!raw && media.key) {
        const answer = await getObject(media.key);
        if (answer.ok) raw = new Uint8Array(await answer.arrayBuffer());
      }
      const out = raw ? await sizedOf(id, width, raw) : null;
      if (out) {
        return new Response(out, {
          headers: { "Content-Type": "image/webp", "Cache-Control": "private, max-age=31536000, immutable" },
        });
      }
      // أصغرُ من المقاس أو متحرّكة: الأصلُ كما هو — والجسمُ قُرئ فيُقدَّم منه لا من الدلو ثانيةً.
      if (raw) {
        return new Response(raw, {
          headers: { "Content-Type": media.mime, "Cache-Control": "private, max-age=31536000, immutable" },
        });
      }
    }

    const headers = new Headers({
      "Content-Type": media.mime,
      // خاصٌّ لا عام: وسيطٌ مشترك لا يحتفظ بملفّ أحدهم ليقدّمه لغيره.
      "Cache-Control": "private, max-age=31536000, immutable",
      "Accept-Ranges": "bytes",
    });

    if (media.key) {
      const upstream = await getObject(media.key, c.req.header("range"));
      if (!upstream.ok && upstream.status !== 206) throw notFound("الملف غير موجود");
      for (const name of ["content-length", "content-range", "etag"]) {
        const value = upstream.headers.get(name);
        if (value) headers.set(name, value);
      }
      return new Response(upstream.body, { status: upstream.status, headers });
    }

    if (!media.bytes) throw notFound("الملف غير موجود");
    const bytes = new Uint8Array(media.bytes);

    const range = /bytes=(\d*)-(\d*)/.exec(c.req.header("range") ?? "");
    if (range) {
      const start = range[1] ? Number(range[1]) : 0;
      const end = range[2] ? Math.min(Number(range[2]), bytes.length - 1) : bytes.length - 1;
      if (start >= bytes.length || start > end) {
        headers.set("Content-Range", `bytes */${bytes.length}`);
        return new Response(null, { status: 416, headers });
      }
      headers.set("Content-Range", `bytes ${start}-${end}/${bytes.length}`);
      return new Response(bytes.subarray(start, end + 1), { status: 206, headers });
    }

    return new Response(bytes, { headers });
  });
