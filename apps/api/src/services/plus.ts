import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { prisma } from "@athar/db";
import { cloudReady, getObject, putObject } from "@athar/storage";
import { dropMedia } from "./media";
import { resumeGift } from "./plus-gift";
import { baseMime, isAnimated } from "./upload";

/**
 * انتهاءُ آثار+ — كلُّ ما يخصّه ينتهي معه.
 *
 * كان الانتهاءُ يُطفئ `isPlus` وحده، فيبقى ما لبسه صاحبُه من أصناف
 * المشتركين عليه، وتبقى صورتُه المتحرّكة تتحرّك — والحركةُ ميزةٌ مدفوعة
 * (القاعدة ٨٢). فهنا يُنهى كلُّ شيءٍ في مكانٍ واحد:
 *
 * - الصورةُ المتحرّكة تصير **صورةً ثابتة JPEG** من إطارها الأوّل —
 *   بقرار المالك — لا تُحذف: وجهُ صاحبها يبقى، وتقف حركتُه.
 * - ما لبسه من أصنافٍ لمشتركي آثار+ وحدهم يُنزع، ويبقى في إكسسواراته
 *   يلبسه إن عاد (ما دُفع ثمنه لا يُسحب).
 * - وختمُ الرصيد يُنسى فيبدأ عند عودته دورةً جديدة (القاعدة ٧٣ب).
 * - و`plusEndedAt` يُكتب: منه تعرض الشاشة «انتهى اشتراكك» ومعها التجديد.
 *
 * ويُنادى من كلّ بابٍ ينتهي منه الاشتراك: حدثُ RevenueCat، والنقلُ إلى
 * حسابٍ آخر، والإيقافُ من اللوحة، والكنسُ الدوريّ لمن تجاوز `plusUntil`
 * — ومن `profile()` نفسها، فيرى صاحبُه ذلك أوّل ما يفتح التطبيق لا بعد
 * الكنس التالي. وتكرارُه لا يضرّ.
 */
export async function endPlus(userId: string): Promise<void> {
  // هديّةٌ محفوظة تبدأ حين ينتهي اشتراكُ المتجر — فلا يُنهى شيء (القاعدة ٢٣٤).
  if (await resumeGift(userId)) return;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      avatarMediaId: true,
      frame: { select: { plusOnly: true } },
      charm: { select: { plusOnly: true } },
      background: { select: { plusOnly: true } },
    },
  });
  if (!user) return;

  // الفشلُ في تثبيت الصورة لا يُبقي الاشتراك قائماً: يُكتب السطر ويمضي.
  const still = user.avatarMediaId
    ? await freeze(userId, user.avatarMediaId).catch((error) => {
        console.error("✗ تثبيت الصورة المتحرّكة", error);
        return null;
      })
    : null;

  await prisma.user.update({
    where: { id: userId },
    data: {
      isPlus: false,
      plusCreditAt: null,
      plusEndedAt: new Date(),
      ...(user.frame?.plusOnly ? { frameId: null } : null),
      ...(user.charm?.plusOnly ? { charmId: null } : null),
      ...(user.background?.plusOnly ? { backgroundId: null } : null),
      ...(still ? { avatarMediaId: still } : null),
    },
  });

  if (still && user.avatarMediaId) await dropMedia([user.avatarMediaId]);
}

/**
 * الإطارُ الأوّل من صورةٍ متحرّكة، JPEG — أو `null` إن لم تكن متحرّكة.
 *
 * `sharp` بلا `animated` يقرأ الصفحة الأولى وحدها، فلا حاجة إلى ffmpeg.
 * والخلفيةُ الشفّافة تُسطَّح على أبيض: JPEG لا يحمل شفافية، وبلا تسطيحٍ
 * تخرج سوداء.
 */
async function freeze(ownerId: string, mediaId: string): Promise<string | null> {
  const media = await prisma.media.findUnique({
    where: { id: mediaId },
    select: { mime: true, key: true, bytes: true },
  });
  if (!media) return null;
  const mime = baseMime(media.mime);
  if (mime !== "image/gif" && mime !== "image/webp") return null;

  let bytes: Uint8Array | null = null;
  if (media.key) {
    if (!cloudReady()) return null;
    const answer = await getObject(media.key);
    if (!answer.ok) return null;
    bytes = new Uint8Array(await answer.arrayBuffer());
  } else if (media.bytes) {
    bytes = new Uint8Array(media.bytes);
  }
  if (!bytes || !isAnimated(mime, bytes)) return null;

  const out = await sharp(Buffer.from(bytes))
    .flatten({ background: "#ffffff" })
    .webp({ quality: 86, effort: 5 })
    .toBuffer({ resolveWithObject: true });
  const data = new Uint8Array(out.data);

  if (cloudReady()) {
    const key = `${ownerId}/${randomUUID()}.webp`;
    await putObject(key, data, "image/webp");
    const row = await prisma.media.create({
      data: { ownerId, mime: "image/webp", key, width: out.info.width, height: out.info.height, purpose: "AVATAR" },
      select: { id: true },
    });
    return row.id;
  }

  const row = await prisma.media.create({
    data: { ownerId, mime: "image/webp", bytes: data, width: out.info.width, height: out.info.height, purpose: "AVATAR" },
    select: { id: true },
  });
  return row.id;
}

/**
 * مهلةُ المشترك من المتجر بعد `plusUntil` قبل أن يُنهى بلا حدث (القاعدة ١٩٦).
 *
 * آبل تجدّد في لحظة الانتهاء نفسها، وحدثُ التجديد من RevenueCat يصلنا بعدها
 * بثوانٍ أو دقائق — وفي تلك الفجوة كان الكنسُ (كل خمس دقائق) و`me()` يريان
 * `plusUntil` ماضياً فيُنهيان الاشتراك، و`endPlus` يثبّت الصورة المتحرّكة
 * **بلا رجعة**: يعود الاشتراكُ مع الحدث وتبقى الصورةُ ثابتة. فالمشترك من
 * المتجر يُنهيه حدثُ `EXPIRATION` نفسه، والكنسُ بعد يومين شبكةُ أمانٍ لحدثٍ
 * ضاع — لا سابقٌ للحدث.
 */
const STORE_GRACE_MS = 2 * 86_400_000;

/**
 * من تجاوز `plusUntil` وحقّ إنهاؤه الآن: منحُ اللوحة ينتهي في موعده (لا حدثَ
 * يُنهيه)، ومن اشترك من المتجر ينتظر مهلته.
 */
export async function lapsedNow(ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await prisma.user.findMany({
    where: { id: { in: ids }, isPlus: true, plusUntil: { lt: new Date() } },
    select: { id: true, plusUntil: true },
  });
  if (rows.length === 0) return [];
  const billed = new Set(
    (
      await prisma.billingEvent.findMany({
        where: { appUserId: { in: rows.map((row) => row.id) } },
        select: { appUserId: true },
        distinct: ["appUserId"],
      })
    ).map((row) => row.appUserId),
  );
  // النزعُ من اللوحة (`revokePlus`) ينتهي في الحال ولو كان له حدثُ فوترة (القاعدة ٥٧٨): مهلةُ المتجر
  // لتجديدٍ قد يتأخّر حدثُه، لا لمشرفٍ أوقفه بيده — كان يبقى مشتركاً بوسم «داعم» يومين. ويُعرف
  // النزعُ بسطره في السجلّ عند `plusUntil` نفسه (النزعُ يكتبه ماضياً بثانية)، فتجديدٌ بعده يُبطله.
  const revoked = new Set(
    (
      await prisma.moderationLog.findMany({
        where: { action: "PLUS_REVOKED", targetId: { in: rows.filter((row) => billed.has(row.id)).map((row) => row.id) } },
        select: { targetId: true, createdAt: true },
      })
    )
      .filter((log) => {
        const row = rows.find((one) => one.id === log.targetId);
        const gap = log.createdAt.getTime() - (row?.plusUntil?.getTime() ?? 0);
        return gap >= 0 && gap < 60_000;
      })
      .map((log) => log.targetId),
  );
  const edge = Date.now() - STORE_GRACE_MS;
  return rows
    .filter((row) => !billed.has(row.id) || revoked.has(row.id) || row.plusUntil!.getTime() < edge)
    .map((row) => row.id);
}

/** الكنس: من تجاوز `plusUntil` ولم يُنهَ بعد — منحُ اللوحة لا يصله حدثٌ ينهيه. */
export async function expirePlus(limit = 100): Promise<number> {
  const rows = await prisma.user.findMany({
    where: { isPlus: true, plusUntil: { lt: new Date() } },
    select: { id: true },
    orderBy: { plusUntil: "asc" },
    take: limit,
  });
  const ids = await lapsedNow(rows.map((row) => row.id));
  for (const id of ids) await endPlus(id);
  if (ids.length > 0) console.log(`↓ انتهى آثار+ لـ${ids.length}`);
  return ids.length;
}
