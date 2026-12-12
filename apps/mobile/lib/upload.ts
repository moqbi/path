import { File } from "expo-file-system";
import { uploadAsync, FileSystemUploadType, FileSystemSessionType } from "expo-file-system/legacy";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { api, baseUrl, currentAccess, renewAccess } from "./api";

/**
 * رفعُ ملفٍ في خطوتين — كما يشترطه الخادم.
 *
 * رابطٌ مؤقّت إلى الدلو، ثم رفعٌ مباشرٌ إليه، ثم اعتماد. والبايتات لا
 * تمرّ بخادمنا: ميغاباياتٌ لا تُنقل مرّتين، وجوّالٌ على شبكةٍ ضعيفة لا
 * ينتظر وسيطاً.
 */
export type Purpose = "AVATAR" | "COVER" | "MOMENT" | "STORY" | "MESSAGE" | "VOICE" | "SOUND";

/** أطولُ ضلعٍ يُرفع — وهو حدُّ الخادم نفسه (`MAX_SIDE` في `lib/process.ts`). */
const MAX_SIDE = 1600;

/**
 * وصورةُ لحظةٍ لمشترك آثار+ بجودتها العالية (القاعدة ٤٧٤): ٢٥٦٠ على الأطول وJPEG بـ٠٫٩٢،
 * والخادمُ يكتبها ٢٠٤٨ بـWebP ٨٨. ما يخرج من الجوّال أكبرُ ممّا يُحفظ، فلا يُضغط مرّتين
 * إلى ما دون ما يُعرض. وحدُّها `LIMITS.plusImage`.
 */
const PLUS_SIDE = 2560;

/**
 * الصورة تُصغَّر وتُضغط على الجهاز قبل أن تخرج.
 *
 * صورةُ آيفون حديث ٤٨ ميغابكسل وأربعةُ ميغابايت وأكثر، وحدُّ الصورة على
 * الخادم دون ذلك — فكان إرسالُ صورةٍ في المحادثة يُردّ بـ«الملف كبير»
 * وهي صورةٌ عاديّة من ألبومه. والخادم يصغّرها إلى ١٦٠٠ على كلّ حال،
 * فرفعُ ما فوق ذلك ميغاباياتٌ تُدفع من باقة صاحبها لتُرمى.
 *
 * **والمتحرّكة تُرفع كما هي**: التصغيرُ يرسم الإطار الأوّل وحده فيقتلها
 * (القاعدة ٨٢)، وحدُّها ٣٢٠×٣٢٠ أصلاً فلا تحتاجه.
 */
export async function shrink(
  uri: string,
  mime: string,
  size: { width: number; height: number },
  plus = false,
): Promise<{ uri: string; mime: string; width: number; height: number }> {
  if (!mime.startsWith("image/") || mime === "image/gif" || mime === "image/webp") {
    return { uri, mime, ...size };
  }

  const context = ImageManipulator.manipulate(uri);
  const side = Math.max(size.width, size.height);
  const limit = plus ? PLUS_SIDE : MAX_SIDE;
  // الأبعادُ مجهولةٌ (صفر) لا تُصغَّر: تحجيمٌ أعمى يكبّر الصغيرة. تُضغط وحدها.
  if (side > limit) {
    if (size.height > size.width) context.resize({ height: limit });
    else context.resize({ width: limit });
  }
  const image = await context.renderAsync();
  const out = await image.saveAsync({ compress: plus ? 0.92 : 0.82, format: SaveFormat.JPEG });
  return { uri: out.uri, mime: "image/jpeg", width: out.width, height: out.height };
}

export async function uploadFile(
  uri: string,
  mime: string,
  purpose: Purpose,
  size: { width: number; height: number } = { width: 0, height: 0 },
  /** صورةُ لحظةٍ لمشترك آثار+ — تُرفع بجودتها العالية (القاعدة ٤٧٤). */
  plus = false,
): Promise<string> {
  const ready = await shrink(uri, mime, size, plus && purpose === "MOMENT").catch(() => ({ uri, mime, ...size }));
  return (await send(ready.uri, ready.mime, purpose, { width: ready.width, height: ready.height })).mediaId;
}

/**
 * الرسالةُ الصوتيّة إلى الخادم مباشرةً (القاعدة ٤٢٣): رحلةٌ واحدة بدل رابطٍ ورفعٍ إلى الدلو
 * واعتمادٍ يُنزّلها منه. وخادمٌ قديمٌ بلا البابِ (٤٠٤) يرجع إلى الطريق القديم.
 */
export async function uploadVoice(uri: string, mime: string): Promise<string> {
  if (!uri.startsWith("file://")) return uploadFile(uri, mime, "VOICE");
  const attempt = () =>
    uploadAsync(`${baseUrl}/v1/media/voice`, uri, {
      httpMethod: "POST",
      uploadType: FileSystemUploadType.BINARY_CONTENT,
      // جلسةٌ أماميّة لا خلفيّة: الخلفيّةُ في expo-file-system 58 تُنشئ URLSession
      // تسأل مستجيبَ AppDelegate بتوكيد طابورٍ يفشل خارج الخيط الرئيسيّ فيسقط
      // التطبيق أصليّاً (EXC_BREAKPOINT) ساعةَ النشر. والأماميّةُ تدفق الملفّ كما هو.
      sessionType: FileSystemSessionType.FOREGROUND,
      headers: {
        "content-type": mime,
        ...(currentAccess() ? { authorization: `Bearer ${currentAccess()}` } : {}),
      },
    });
  let done = await attempt().catch(() => null);
  if (done?.status === 401 && (await renewAccess())) done = await attempt().catch(() => null);
  if (!done) throw new Error("تعذّر رفع الملف");
  if (done.status === 404 || done.status === 405) return uploadFile(uri, mime, "VOICE");
  const data = (() => {
    try {
      return JSON.parse(done.body) as { id?: string; error?: string };
    } catch {
      return {} as { id?: string; error?: string };
    }
  })();
  if (done.status < 200 || done.status >= 300 || !data.id) throw new Error(data.error ?? "تعذّر رفع الملف");
  return data.id;
}

/**
 * مصدرُ صوت القصّة (القاعدة ٢٣٨): مقطعٌ من الاستديو يُرفع فيسحب الخادمُ صوتَه
 * ويرمي صورتَه، ويردّ مدّتَه وموجتَه لشريط القصّ.
 */
export async function uploadSound(
  uri: string,
  mime: string,
): Promise<{ mediaId: string; seconds: number; peaks: number[] }> {
  const done = await send(uri, mime, "SOUND", { width: 0, height: 0 });
  return { mediaId: done.mediaId, seconds: done.commit.seconds ?? 0, peaks: done.commit.peaks ?? [] };
}

/**
 * مقطعُ القصّة (القاعدة ٢٤٩): يُرفع كما صُوِّر بلا تصغير، ومعه `start` — من أين
 * تبدأ ثلاثون ثانيته — فيقصّه الخادمُ ويضغطه، ويردّ مدّتَه بعد القصّ.
 */
export async function uploadStoryVideo(
  uri: string,
  mime: string,
  start: number,
  size: { width: number; height: number },
  /** فلترُ المقطع يُطبع فيه على الخادم (القاعدة ٤٠٧). */
  look?: { matrix: number[]; vignette?: number },
  /** طولُ ما اختير بالمقبضين (القاعدة ٤٠٨) — بلاه يقصّ الخادمُ حدَّه كاملاً. */
  length?: number,
): Promise<{ mediaId: string; seconds: number }> {
  const done = await send(uri, mime, "STORY", size, { start, ...(look ? { look } : {}), ...(length ? { length } : {}) });
  return { mediaId: done.mediaId, seconds: done.commit.seconds ?? 0 };
}

/**
 * مقطعُ اللحظة (القاعدة ٤٣٤): كمقطع القصّة — يُرفع كما صُوِّر ويقصّه الخادمُ ويضغطه
 * إلى `MOMENT_VIDEO_SECONDS` من حيث اختار صاحبُه.
 */
export async function uploadMomentVideo(
  uri: string,
  mime: string,
  start: number,
  size: { width: number; height: number },
  length?: number,
): Promise<string> {
  // ٣:٤ قائماً (القاعدة ٥٣٨): الخادمُ يقصّه من وسطه.
  const done = await send(uri, mime, "MOMENT", size, { start, portrait: true, ...(length ? { length } : {}) });
  return done.mediaId;
}

async function send(
  uri: string,
  mime: string,
  purpose: Purpose,
  size: { width: number; height: number },
  extra?: { start: number; length?: number; look?: { matrix: number[]; vignette?: number }; portrait?: boolean },
): Promise<{ mediaId: string; commit: { seconds?: number; peaks?: number[] } }> {

  /*
    الملفُّ على الجهاز يُرفع بـ`uploadAsync` الأصليّة (القاعدة ٤٠١) لا بـ`fetch(file://).blob()`:
    منذ React Native 0.88 صار الرفعُ بالأخيرة يُرسل ما لا يُقرأ — فكانت الرسالةُ الصوتيّة تُسمع في
    المعاينة ويردّها الخادمُ «تعذّرت قراءة المقطع». والرفعُ الأصليّ يدفق الملفَّ كما هو بلا قراءته
    في ذاكرة جافاسكربت — وهذا يهمّ الفيديو الكبير.
  */
  const isLocal = uri.startsWith("file://");
  const blob = isLocal ? null : await (await fetch(uri)).blob();
  const bytes = isLocal ? new File(uri).size : blob!.size;

  const ticket = await api<{ mediaId: string; url: string; headers: Record<string, string> }>(
    "/v1/media/presign",
    {
      method: "POST",
      body: JSON.stringify({
        mime,
        bytes,
        width: Math.round(size.width),
        height: Math.round(size.height),
        purpose,
      }),
    },
  );

  const headers = { ...ticket.headers, "content-type": mime };
  const ok = isLocal
    ? await uploadAsync(ticket.url, uri, {
        httpMethod: "PUT",
        uploadType: FileSystemUploadType.BINARY_CONTENT,
        // أماميّة لا خلفيّة (القاعدة ٥١٧): الخلفيّةُ تُسقط التطبيق عند النشر.
        sessionType: FileSystemSessionType.FOREGROUND,
        headers,
      })
        .then((done) => done.status >= 200 && done.status < 300)
        .catch(() => false)
    : (await fetch(ticket.url, { method: "PUT", headers, body: blob })).ok;
  if (!ok) throw new Error("تعذّر رفع الملف");

  // الاعتماد يفحص البايتات: ما لم يُعتمد لا يُربط بلحظةٍ ولا يُقدَّم.
  // الاعتمادُ قد يضغط مقطعاً ويطبع فلترَه بـffmpeg (القاعدة ٥٧٥): مهلتُه ٩٥ ثانية لا عشرون.
  const commit = await api<{ seconds?: number; peaks?: number[] }>(`/v1/media/${ticket.mediaId}/commit`, {
    method: "POST",
    timeout: 95_000,
    ...(extra ? { body: JSON.stringify(extra) } : {}),
  });
  return { mediaId: ticket.mediaId, commit };
}
