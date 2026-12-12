"use server";

import { apiAs } from "@/lib/api-bridge";
import { extractHashtags } from "@/lib/hashtags";

import { MOMENT_PHOTOS_MAX } from "@/lib/photo";
import { clear, clientIp, hit, TOO_MANY } from "@/lib/rate-limit";
import { recordCity } from "@/lib/city";
import { cityInput } from "@/lib/city-input";
import { revalidatePath } from "next/cache";
import { BETA_DEVICES, CONTACT_REASONS, TOPIC_LABEL } from "@/lib/topics";
import { readTicketFiles, saveTicketFiles } from "@/lib/ticket-files";
import { redirect } from "next/navigation";
import { z } from "zod";
import { cookieInviter } from "@/lib/invite-ref";
import { prisma } from "@/lib/db";
import {
  createSession,
  currentUser,
  destroySession,
  hashPassword,
  requireUser,
  verifyPassword,
} from "@/lib/auth";
import { assertRoomForBoth, canChat, circleIds } from "@/lib/circle";
import { dmClosedReason } from "@/lib/dm-privacy";
import { STORY_HOURS, STORY_SECONDS, storyVisibleTo } from "@/lib/stories";
import { blockedWith, canInteract, canReachMoment, canSeeMoment, moderatorReach, visibleAuthors } from "@/lib/visibility";
import { placeVisitors, type VisitorsView } from "@/lib/place-visitors";
import { reverseGeocode } from "@/lib/places";
import { HEX_COLOR, PALETTE_KEYS } from "@/lib/theme";
import { consume, sendReset, sendVerify } from "@/lib/email-tokens";
import { readIdentity, upsertIdentity } from "@/lib/oauth";
import { mailReply, tellSupport } from "@/lib/support-mail";
import { conversationFor, deliverTo, openConversation, PIN_MAX, VOICE_SECONDS } from "@/lib/dm";
import { seat as groupSeat, sendToGroup } from "@/lib/groups";
import { dropMedia, migrateToCloud, storeClip, storeUpload } from "@/lib/media";
import { announceAvatar } from "@/lib/avatar-moment";
import { cloudReady, probeBucket } from "@/lib/storage";
import { ageOn } from "@/lib/age";
import { expandMusicUrl, pickMusicUrl, resolveTrack } from "@/lib/music-link";
import { guard } from "@/lib/moderation";
import { assertSticker, buyStickerPack as buyPack, canTryStickers, STICKER_TEXT, stickerPacks as readStickerPacks, type StickerPack } from "@/lib/stickers";
import { ar } from "@/lib/format";
import {
  NOTE_FACES,
  noteAudio,
  noteViewers,
  postNote as createNote,
  reactNote as setNoteReaction,
  removeMyNote,
  seeNote as markNoteSeen,
  type NoteFace,
} from "@/lib/notes";
import { previewUrl, searchTracks, type Track } from "@/lib/music";
import { SUSPEND_HOURS } from "@/lib/suspend";
import { dismiss as dismissToday, shareMemory } from "@/lib/memories";
import { shareRecap } from "@/lib/recap";
import { isPlusDays, PLUS_COINS, PLUS_LABEL } from "@/lib/plus";
import type { MomentKind, ReactionKind } from "@/generated/prisma/client";
import { requestSignup } from "@/lib/signup";

// ───────────────────────────── الدخول والخروج ─────────────────────────────

const credentials = z.object({
  email: z.string().trim().toLowerCase().email("بريد غير صالح"),
  password: z.string().min(1, "اكتب كلمة المرور"),
});

/**
 * طلبُ إنشاء حساب بالبريد.
 *
 * **ولا يُنشأ حسابٌ هنا** (`lib/signup.ts`): يُحفظ الطلبُ ويُرسَل
 * الرابط، ويُولَد `User` عند فتحه فيأخذ رقمَ عضويّته حينئذٍ — فلا تبقى
 * عضويّةٌ بلا صاحب إن لم يؤكّد (القاعدة ١٥).
 *
 * وكان بابُ التسجيل مفقوداً من الويب والجوّال معاً والخادمُ يحمله:
 * فمن لا يملك قوقل ولا آبل ولا سناب لا يدخل التطبيق بحال — وأوّلُ ما
 * يفعله مراجعُ المتجر أن يُنشئ حساباً.
 */
const newAccount = z.object({
  name: z.string().trim().min(2, "اكتب اسمك").max(40, "الاسم طويل"),
  email: z.string().trim().toLowerCase().email("بريد غير صالح"),
  password: z.string().min(8, "كلمة المرور ثمانية أحرف فأكثر"),
});

export async function signUp(
  _previous: { ok?: string; error?: string } | null,
  formData: FormData,
): Promise<{ ok?: string; error?: string }> {
  const parsed = newAccount.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "بيانات غير صالحة" };
  }
  // كلُّ تسجيلٍ رسالةُ تأكيدٍ تخرج إلى عنوانٍ يكتبه الزائر.
  if (!hit(`signup:ip:${await clientIp()}`, 5, 60 * 60_000)) return { error: TOO_MANY };
  // الداعي من رابط الدعوة لا من حقل (القاعدة ٢٤٣).
  return requestSignup({ ...parsed.data, inviterNo: await cookieInviter(), birthDate: String(formData.get("birthDate") ?? "") });
}

/** تجزئةٌ لا تطابق شيئاً: يُفحص بها حين لا حساب، فيبقى وقتُ الردّ واحداً. */
const DUMMY_HASH = `${"0".repeat(32)}:${"0".repeat(128)}`;

export async function signIn(
  _previous: { error?: string } | null,
  formData: FormData,
): Promise<{ error?: string }> {
  const parsed = credentials.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "بيانات غير صالحة" };
  }

  // عشرُ محاولاتٍ لكل عنوان وخمسٌ لكل بريد في ربع ساعة.
  const byMail = `login:mail:${parsed.data.email}`;
  if (!hit(`login:ip:${await clientIp()}`, 10, 15 * 60_000) || !hit(byMail, 5, 15 * 60_000)) {
    return { error: TOO_MANY };
  }

  const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  // رسالة واحدة للحالتين حتى لا يكشف النموذج أي البُرد مسجَّلة.
  // ومن دخل بمزوّدٍ ولم يضع كلمةً بعد لا كلمةَ له تُطابَق — والرسالةُ
  // واحدةٌ في الحالين، فلا يُعرف من الشاشة أيُّ بريدٍ مسجّل ولا كيف دخل.
  // والوقتُ واحدٌ أيضاً: scrypt يجري وإن لم يوجد الحساب، فلا تقول الساعةُ
  // ما تخفيه الرسالة.
  const ok = await verifyPassword(parsed.data.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !user.passwordHash || !ok) return { error: "البريد أو كلمة المرور غير صحيحة" };

  clear(byMail);
  await createSession(user.id);
  redirect("/");
}

/**
 * «نسيت كلمة المرور»: رسالةٌ فيها رابطٌ لساعةٍ واحدة.
 *
 * **والجواب واحدٌ سواء وُجد الحساب أو لم يوجد**: لو قلنا «لا حساب بهذا
 * البريد» لصار البابُ وسيلةً لمعرفة من عندنا حسابٌ ومن ليس عنده. ومثلُه
 * حين تُمنع رسالةٌ ثانيةً في دقيقة، أو حين لا يكون البريدُ مربوطاً بعد.
 */
export async function requestReset(
  _prev: { ok?: string; error?: string } | null,
  formData: FormData,
): Promise<{ ok?: string; error?: string }> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const said = { ok: "إن كان هذا البريد مسجّلاً عندنا فقد أرسلنا إليه رابطاً. تحقّق من بريدك." };
  if (!email.includes("@")) return { error: "اكتب بريداً صحيحاً" };
  if (!hit(`reset:ip:${await clientIp()}`, 5, 60 * 60_000)) return { error: TOO_MANY };

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, name: true, email: true },
  });
  // ومن لا بريدَ له (دخل بسناب) لا يصله شيء — ولا يُقال ذلك للسائل.
  if (user?.email) await sendReset(user.id, user.email, user.name);
  return said;
}

/**
 * ضبطُ كلمة المرور بالرابط.
 *
 * والرمزُ يُستهلك قبل الكتابة: رابطٌ يُفتح مرّتين لا يضبط كلمتين.
 * **وتُبطَل جلساتُه القائمة**: من نسي كلمته قد يكون فقد جهازه، وإعادةُ
 * الضبط بابُه الوحيد لإخراج من فيه.
 */
export async function resetPassword(
  _prev: { ok?: string; error?: string } | null,
  formData: FormData,
): Promise<{ ok?: string; error?: string }> {
  const token = String(formData.get("token") ?? "");
  const next = String(formData.get("next") ?? "");
  const again = String(formData.get("again") ?? "");

  if (next.length < 8) return { error: "كلمة المرور ٨ أحرف فأكثر" };
  if (next !== again) return { error: "الكلمتان غير متطابقتين" };

  const read = await consume(token, "RESET");
  if ("error" in read) return { error: read.error };

  await prisma.$transaction([
    prisma.user.update({
      where: { id: read.userId },
      data: {
        passwordHash: await hashPassword(next),
        // من وصلته الرسالة يملك البريد، فهذا تأكيدُه أيضاً.
        emailVerifiedAt: new Date(),
      },
    }),
    // الجلساتُ القائمة تذهب: قد يكون الجهازُ القديم في يدٍ أخرى.
    prisma.refreshToken.deleteMany({ where: { userId: read.userId } }),
  ]);

  return { ok: "تم ضبط كلمة المرور — تقدر تدخل بها الآن" };
}

/** إعادةُ إرسال رسالة التأكيد من الإعدادات. */
export async function resendVerify(): Promise<{ ok?: string; error?: string }> {
  const user = await requireUser();
  const row = await prisma.user.findUnique({
    where: { id: user.id },
    select: { email: true, name: true, emailVerifiedAt: true },
  });
  if (!row) return { error: "لا يوجد هذا الحساب" };
  if (!row.email) return { error: "اربط بريدك أوّلاً" };
  if (row.emailVerifiedAt) return { ok: "بريدك مؤكَّد أصلاً" };

  const sent = await sendVerify(user.id, row.email, row.name);
  return sent
    ? { ok: "أرسلنا رابط التأكيد إلى بريدك" }
    : { error: "تعذّر الإرسال الآن — جرّب بعد دقيقة" };
}

/**
 * الدخول بمزوّد من الويب.
 *
 * الصفحةُ تأخذ رمزَ الهويّة من المزوّد، والخادمُ يتحقّق منه ثمّ يفتح
 * جلستَنا — ولا يُصدَّق ما يرسله المتصفّح كما جاء.
 */
export async function signInWithProvider(
  provider: "GOOGLE" | "APPLE",
  idToken: string,
): Promise<{ error?: string }> {
  try {
    const identity = await readIdentity(provider, idToken, null);
    const { userId } = await upsertIdentity(identity);
    await createSession(userId, provider);
  } catch (problem) {
    return { error: problem instanceof Error ? problem.message : "تعذّر الدخول" };
  }
  redirect("/");
}

export async function signOut(): Promise<void> {
  await destroySession();
  redirect("/login");
}

/**
 * حذف الحساب من داخل التطبيق — شرط من شروط متجر آبل لكل تطبيق فيه
 * تسجيل دخول، ولا يكفي فيه إيقاف الحساب أو مراسلة الدعم.
 *
 * حذفٌ حقيقي لا تعطيل: صفّ المستخدم يذهب ومعه كل ما يشير إليه بالتتالي —
 * لحظاته وصوره وتفاعلاته وتعليقاته ومحادثاته وصداقاته. ولهذا يُطلب
 * كلمة المرور: جهازٌ مفتوح في يد غير صاحبه لا يجب أن يمحو عمر حساب
 * بضغطتين.
 */
/**
 * إيقافُ الحساب شهرين (القاعدة ٥٤٨) — بباب الخادم نفسه (`/v1/me/deactivate`): هو يتحقّق ويُخفي
 * ويُخرج من كلّ جهاز ويكنس الحذفَ في موعده. والويبُ يُغلق جلستَه بعده.
 */
export async function deactivateMyAccount(_prev: string | null, formData: FormData): Promise<string | null> {
  const user = await requireUser();
  const password = String(formData.get("password") ?? "").slice(0, 200);
  if (!password.trim()) return "التأكيد مطلوب";
  try {
    await apiAs(user.id, "/v1/me/deactivate", { method: "POST", body: { password } });
  } catch (problem) {
    return problem instanceof Error ? problem.message : "تعذّر الإيقاف";
  }
  await destroySession();
  redirect("/login");
}

export async function deleteAccount(
  _prev: string | null,
  formData: FormData,
): Promise<string | null> {
  const user = await requireUser();

  const password = String(formData.get("password") ?? "");
  const row = await prisma.user.findUnique({
    where: { id: user.id },
    select: { passwordHash: true },
  });
  /*
     كلمة مرور خاطئة تُردّ رسالةً في الشاشة لا استثناءً يكسرها: هذه آخر
     خطوة قبل فقد كل شيء، فلا يجوز أن تنتهي بصفحة خطأ غامضة.

     **ومن دخل بمزوّدٍ ولا كلمةَ له يكتب بريده** بدلها: لا بدّ من شيءٍ
     يعرفه هو ولا يعرفه من التقط جهازه المفتوح، وحذفٌ بضغطةٍ واحدة ليس
     حذفاً بل حادثة.
  */
  if (!row) return "كلمة المرور غير صحيحة";
  /*
     ومن لا كلمةَ له ولا بريد (دخل بسناب ولم يربط بريداً) يكتب **اسمه**
     كما هو: شيءٌ يعرفه هو، ولا بدّ من حاجزٍ قبل آخر خطوة.
  */
  const proof = (row.passwordHash ?? null)
    ? await verifyPassword(password, row.passwordHash as string)
    : password.trim().toLowerCase() === (user.email ?? user.name).toLowerCase();
  if (!proof) {
    return row.passwordHash
      ? "كلمة المرور غير صحيحة"
      : user.email
        ? "اكتب بريدك كما هو للتأكيد"
        : "اكتب اسمك كما هو للتأكيد";
  }

  /*
    ملفاته تُجمَع قبل حذفه: الصفوف تذهب بـ`Cascade`، وكائنات السحابة لا
    تذهب معها — فتبقى بكسلاته بعد ذهاب حسابه.
  */
  const files = await prisma.media.findMany({
    where: { ownerId: user.id },
    select: { id: true },
  });
  await dropMedia(files.map((row) => row.id));

  await prisma.user.delete({ where: { id: user.id } });
  await destroySession();
  redirect("/login?deleted=1");
}

// ───────────────────────────── اللحظات ─────────────────────────────

/** تدرّجات تقوم مقام رفع الصور في النموذج الأولي. */

/**
 * الإشارة «مع فلان» تظهر فوراً بلا موافقة.
 * اللحظة تُنشر في صفحة كاتبها وحده ولا تدخل صفحة المُشار إليه، وهذا سلوك
 * Path نفسه. ولا يُشار إلا لمن هو داخل الدائرة.
 */
async function attachTags(momentId: string, authorId: string, userIds: string[]): Promise<void> {
  const wanted = [...new Set(userIds)].filter((id) => id && id !== authorId);
  if (wanted.length === 0) return;

  const allowed = new Set(await circleIds(authorId));
  const data = wanted.filter((id) => allowed.has(id)).map((userId) => ({ momentId, userId }));
  if (data.length === 0) return;

  await prisma.momentTag.createMany({ data, skipDuplicates: true });
}

/**
 * جمهور اللحظة من النموذج.
 *
 * `audience` إما `CIRCLE` أو معرّف تصنيف أو `PICKED` ومعها المختارون، أو
 * `EXCEPT` ومعها `exceptGroup` — الدائرةُ ما عدا ذلك التصنيف.
 * وحين لا يختار الناشر شيئاً يُطبَّق تصنيفه الافتراضي من الخصوصية —
 * «من يمكنه رؤية لحظاتي» — فالإعداد يعمل بلا أن يتذكّره أحد.
 */
async function readAudience(
  formData: FormData,
  user: { id: string },
): Promise<{
  audience: "CIRCLE" | "GROUP" | "PICKED" | "EXCEPT";
  audienceGroupId: string | null;
  viewers: string[];
}> {
  const raw = String(formData.get("audience") ?? "").trim();
  const circle = new Set(await circleIds(user.id));

  // الدائرةُ كلُّها ما عدا تصنيفاً (القاعدة ٢٥٥).
  if (raw === "EXCEPT") {
    const group = await prisma.friendGroup.findFirst({
      where: { id: String(formData.get("exceptGroup") ?? ""), ownerId: user.id },
      select: { id: true },
    });
    if (!group) throw new Error("اختر التصنيف الذي لا يراها");
    return { audience: "EXCEPT", audienceGroupId: group.id, viewers: [] };
  }

  if (raw === "PICKED") {
    const viewers = formData
      .getAll("viewer")
      .map(String)
      .filter((id) => circle.has(id));
    if (viewers.length === 0) throw new Error("اختر من يرى هذه اللحظة");
    return { audience: "PICKED", audienceGroupId: null, viewers };
  }

  if (raw && raw !== "CIRCLE" && raw !== "DEFAULT") {
    const group = await prisma.friendGroup.findFirst({
      where: { id: raw, ownerId: user.id },
      select: { id: true },
    });
    if (!group) throw new Error("التصنيف غير موجود");
    return { audience: "GROUP", audienceGroupId: group.id, viewers: [] };
  }

  if (raw === "CIRCLE") return { audience: "CIRCLE", audienceGroupId: null, viewers: [] };

  const row = await prisma.user.findUnique({
    where: { id: user.id },
    select: { viewGroupId: true },
  });
  return row?.viewGroupId
    ? { audience: "GROUP", audienceGroupId: row.viewGroupId, viewers: [] }
    : { audience: "CIRCLE", audienceGroupId: null, viewers: [] };
}

/** يحفظ المختارين بأعيانهم بعد إنشاء اللحظة. */
async function attachViewers(momentId: string, viewers: string[]): Promise<void> {
  if (viewers.length === 0) return;
  await prisma.momentViewer.createMany({
    data: viewers.map((userId) => ({ momentId, userId })),
    skipDuplicates: true,
  });
}

/** حدّ نصّ اللحظة — نفس حدّ الشاشة، فلا يقصّ الخادم ما سمحت به. */
const TEXT_MAX = 250;
/** حدّ عبارة المود — `MOOD_TEXT_MAX` في `packages/shared` (القاعدة ٤٨٤). */
const MOOD_TEXT_MAX = 60;

/** النبذة سطرٌ يُقرأ تحت الاسم لا فقرة — والرقم نفسه في الشاشة. */
const BIO_MAX = 100;

/**
 * موقعٌ اختياريٌّ على لحظةٍ ليست لحظة مكان.
 *
 * نفس قواعد لحظة المكان: الإحداثيات من الجهاز، والاسم ما اختاره صاحبها من
 * الأماكن حوله وإلا أقرب عنوان — و«إظهار موقعي» مطفأً يُبقي المدينة وحدها.
 */
async function readPlace(
  formData: FormData,
  user: { id: string; city: string | null },
): Promise<
  | {
      lat: number | null;
      lng: number | null;
      ownLat: number;
      ownLng: number;
      placeName: string | null;
      placeCity: string | null;
    }
  | Record<string, never>
> {
  const parsed = placeInput.safeParse({ lat: formData.get("lat"), lng: formData.get("lng") });
  if (!parsed.success) return {};

  const { lat, lng } = parsed.data;
  const place = await reverseGeocode(lat, lng);
  const city = place.city ?? user.city;
  const picked = String(formData.get("place") ?? "").trim().slice(0, 80);
  // اسمُ المكان نصٌّ يرسله المتصفّح وإن اختير من قائمة، فيُفحص كالمتن.
  await guard(`${picked}\n${String(formData.get("text") ?? "")}`);

  const settings = await prisma.user.findUnique({
    where: { id: user.id },
    select: { shareLocation: true },
  });
  const precise = settings?.shareLocation !== false;

  return {
    lat: precise ? lat : null,
    lng: precise ? lng : null,
    // لصاحبها وحده في «خريطتي» (القاعدة ٣٨١).
    ownLat: lat,
    ownLng: lng,
    placeName: precise ? (picked || place.name) : null,
    placeCity: city,
  };
}

/** نسبةٌ صحيحة بين ٠ و١٠٠ أو لا شيء — ما يكتبه المتصفّح لا يُصدَّق كما هو. */
function percent(value: FormDataEntryValue | null): number | null {
  const n = Math.round(Number(value));
  return value === null || value === "" || !Number.isFinite(n) ? null : Math.max(0, Math.min(100, n));
}

/** لحظة صورة أو فكرة: نص، وإشارة اختيارية. */
export async function postSimple(formData: FormData): Promise<void> {
  const user = await requireUser();

  const kind = String(formData.get("kind") ?? "");
  if (kind !== "PHOTO" && kind !== "THOUGHT") throw new Error("نوع غير صالح");

  const text = String(formData.get("text") ?? "").trim().slice(0, TEXT_MAX);
  if (!text && kind === "THOUGHT") throw new Error("اكتب شيئاً");
  // الفلترة قبل الكتابة: ما يُمنع يقف عند صاحبه لا بعد أن يراه الناس.
  await guard(text);

  // الصورة المرفوعة تسبق التدرّج؛ التدرّج بديل حين لا توجد صورة.
  let mediaId: string | null = null;
  const picture = formData.get("image");
  if (kind === "PHOTO" && picture instanceof File && picture.size > 0) {
    const stored = await storeUpload(
      user.id,
      picture,
      Number(formData.get("imageWidth") ?? 0),
      Number(formData.get("imageHeight") ?? 0),
    );
    mediaId = stored.id;
  }

  /*
    الصورُ بعد الأولى (القاعدة ٣٤٣) — للمالك وممنوحي اللوحة كلّها (`canTryStickers`)
    مقابلَ نسخة التطوير. خمسٌ مع الأولى على الأكثر، وكلٌّ منها يمرّ بباب الرفع نفسه.
  */
  const more: string[] = [];
  if (mediaId && canTryStickers(user)) {
    const files = formData.getAll("more").slice(0, MOMENT_PHOTOS_MAX - 1);
    const widths = formData.getAll("moreWidth").map(Number);
    const heights = formData.getAll("moreHeight").map(Number);
    for (const [at, file] of files.entries()) {
      if (!(file instanceof File) || file.size === 0) continue;
      const stored = await storeUpload(user.id, file, widths[at] ?? 0, heights[at] ?? 0);
      more.push(stored.id);
    }
  }

  /*
    مقطعُ اللحظة من الويب (القاعدة ٥٤٧): رُفع واعتُمد بباب الخادم (`/api/moment-video`)، فاللحظةُ
    كلُّها تُنشر من الخادم نفسه — هو يصنع غلافَ المقطع ويقصّ الصورَ بإطارها ويحكم بحدودها —
    والصورُ قبله بترتيبها. ويرجع الويبُ إلى خطّه بعدها.
  */
  const video = String(formData.get("video") ?? "");
  if (kind === "PHOTO" && /^[a-z0-9]{20,40}$/.test(video)) {
    const seen = await readAudience(formData, user);
    const lat = Number(formData.get("lat"));
    const lng = Number(formData.get("lng"));
    const place = String(formData.get("place") ?? "").trim();
    const items = [
      ...(mediaId ? [{ photo: mediaId, x: percent(formData.get("photoX")) ?? 50, y: percent(formData.get("photoY")) ?? 50 }] : []),
      ...more.map((id) => ({ photo: id })),
      { video },
    ].slice(0, MOMENT_PHOTOS_MAX);
    try {
      await apiAs(user.id, "/v1/moments", {
        method: "POST",
        body: {
          kind: "PHOTO",
          ...(text ? { text } : {}),
          items,
          square: true,
          portrait: true,
          audience: seen.audience,
          ...(seen.audienceGroupId ? { audienceGroupId: seen.audienceGroupId } : {}),
          ...(seen.viewers.length ? { viewers: seen.viewers } : {}),
          ...(Number.isFinite(lat) && Number.isFinite(lng) && formData.get("lat") ? { lat, lng, ...(place ? { place } : {}) } : {}),
          with: formData.getAll("with").map(String).slice(0, 20),
        },
      });
    } catch (problem) {
      throw new Error(problem instanceof Error ? problem.message : "تعذّر النشر");
    }
    revalidatePath("/");
    redirect("/");
  }

  // لحظةُ صورةٍ بلا صورة خاطرةٌ بنصّها — لا تدرّجٌ عشوائيّ فارغ فوقه (كالخادم).
  if (kind === "PHOTO" && !mediaId && !text) throw new Error("اختر صورة أو اكتب شيئاً");
  const posted = kind === "PHOTO" && !mediaId ? "THOUGHT" : kind;

  const seen = await readAudience(formData, user);
  // الموقع اختياريٌّ هنا: اللحظة والصورة تحملان مكانهما كما يحمله المكان.
  const where = await readPlace(formData, user);

  const moment = await prisma.moment.create({
    data: {
      authorId: user.id,
      kind: posted as MomentKind,
      text: text || null,
      hashtags: extractHashtags(text),
      mediaId,
      // صورةُ اللحظة بإطار البطاقة للجميع (القاعدة ٥١٩) — نسبةُ آثار+ أُلغيت.
      fullFrame: false,
      // موضعُ الصورة في إطار البطاقة كما ضبطه صاحبُها بالسحب (٠–١٠٠).
      photoX: mediaId ? percent(formData.get("photoX")) : null,
      photoY: mediaId ? percent(formData.get("photoY")) : null,
      photos: more.length ? { create: more.map((id, at) => ({ mediaId: id, position: at + 1 })) } : undefined,
      ...where,
      audience: seen.audience,
      audienceGroupId: seen.audienceGroupId,
    },
  });

  await attachViewers(moment.id, seen.viewers);
  await attachTags(moment.id, user.id, formData.getAll("with").map(String));
  revalidatePath("/");
  redirect("/");
}

/**
 * «مود» (القاعدة ٤٨٤): وجهٌ من مودات اللوحة وعبارةٌ اختياريّة — نسخةُ باب الخادم
 * (`createMoment`) في شروطه. للدائرة كلّها، كالخاطرة بلا جمهورٍ مختار.
 */
export async function postMood(formData: FormData): Promise<string | null> {
  const user = await requireUser();
  const moodId = String(formData.get("moodId") ?? "");
  const mood = moodId ? await prisma.mood.findFirst({ where: { id: moodId, hidden: false }, select: { id: true } }) : null;
  if (!mood) return "اختر مودك";
  const text = String(formData.get("text") ?? "").trim();
  if (text.length > MOOD_TEXT_MAX) return `العبارة ${MOOD_TEXT_MAX} حرفاً على الأكثر`;
  try {
    await guard(text);
  } catch (problem) {
    return problem instanceof Error ? problem.message : "تعذّر النشر";
  }
  await prisma.moment.create({ data: { authorId: user.id, kind: "MOOD", moodId: mood.id, text: text || null } });
  revalidatePath("/");
  return null;
}

/** المودات الظاهرة لنافذة «مود» — يقرؤها كلُّ داخل، والإدارةُ من اللوحة. */
export async function listMoods(): Promise<{ id: string; emoji: string; name: string; color: string; mediaId: string | null }[]> {
  await requireUser();
  return prisma.mood.findMany({
    where: { hidden: false },
    orderBy: { sortOrder: "asc" },
    select: { id: true, emoji: true, name: true, color: true, mediaId: true },
  });
}

/** «سؤال»: إجاباتُه تعليقاتُه، و«الإجابات لي وحدي» يحصرها في صاحبه وكاتب كلٍّ منها. */
export async function postQuestion(formData: FormData): Promise<string | null> {
  const user = await requireUser();
  const text = String(formData.get("text") ?? "").trim().slice(0, TEXT_MAX);
  if (!text) return "اكتب سؤالك";
  try {
    await guard(text);
  } catch (problem) {
    return problem instanceof Error ? problem.message : "تعذّر النشر";
  }
  await prisma.moment.create({
    data: { authorId: user.id, kind: "QUESTION", text, hashtags: extractHashtags(text), answersPrivate: formData.get("private") === "on" },
  });
  revalidatePath("/");
  return null;
}

const placeInput = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
});

/**
 * المكان يأتي من إذن الموقع في الجهاز، لا من إدخال يدوي.
 * الاسم يُشتق من الإحداثيات على الخادم؛ وإن تعذّر، تبقى الإحداثيات وحدها.
 */
export async function postPlace(formData: FormData): Promise<void> {
  const user = await requireUser();

  const parsed = placeInput.safeParse({
    lat: formData.get("lat"),
    lng: formData.get("lng"),
  });
  if (!parsed.success) throw new Error("تعذّر تحديد موقعك");

  const { lat, lng } = parsed.data;
  const place = await reverseGeocode(lat, lng);
  const city = place.city ?? user.city;
  // ما اختاره صاحبها من الأماكن حوله أصدق من أقرب عنوان: هو يعرف أين هو.
  const picked = String(formData.get("place") ?? "").trim().slice(0, 80);
  // اسمُ المكان نصٌّ يرسله المتصفّح وإن اختير من قائمة، فيُفحص كالمتن.
  await guard(`${picked}\n${String(formData.get("text") ?? "")}`);

  const settings = await prisma.user.findUnique({
    where: { id: user.id },
    select: { shareLocation: true },
  });
  // «إظهار موقعي» مطفأ: تُنشر المدينة وحدها بلا اسم المكان ولا إحداثياته.
  const precise = settings?.shareLocation !== false;
  const seen = await readAudience(formData, user);

  const moment = await prisma.moment.create({
    data: {
      authorId: user.id,
      kind: "PLACE",
      lat: precise ? lat : null,
      lng: precise ? lng : null,
      ownLat: lat,
      ownLng: lng,
      placeName: precise ? (picked || place.name) : (city ?? "مكان"),
      placeCity: city,
      text: String(formData.get("text") ?? "").trim().slice(0, 200) || null,
      audience: seen.audience,
      audienceGroupId: seen.audienceGroupId,
    },
  });

  await attachViewers(moment.id, seen.viewers);

  // الانتقال إلى مدينة أخرى حدثٌ في حياة الدائرة، فيُكتب سطراً مستقلاً.
  // يُشتقّ من التحديد نفسه: لا شاشة له ولا زر، وإلا صار عبئاً على الناشر.
  // بالمدينة المكتشفة لا المكتوبة، ومرّةً لكل وصول (`lib/city.ts`).
  await recordCity(user.id, place.city);

  await attachTags(moment.id, user.id, formData.getAll("with").map(String));
  revalidatePath("/");
  redirect("/");
}

/** نشر أغنية برابطها: يُقرأ عنوانها تلقائياً، ويبقى الرابط ليُفتح ويُسمع. */
export async function postMusicLink(formData: FormData): Promise<void> {
  const user = await requireUser();

  const picked = pickMusicUrl(String(formData.get("url") ?? ""));
  if (!picked) throw new Error("الرابط من يوتيوب أو ساوندكلاود أو سبوتيفاي");
  const url = await expandMusicUrl(picked);

  const track = await resolveTrack(url);
  await prisma.moment.create({
    data: {
      authorId: user.id,
      kind: "MUSIC",
      musicUrl: url,
      musicTitle: track.title ?? (String(formData.get("title") ?? "").trim() || null),
      musicArtist: track.artist,
      musicThumb: track.thumb,
    },
  });

  revalidatePath("/");
  redirect("/");
}

// ───────────────────────────── الصورة والغلاف ─────────────────────────────

/**
 * صورة العرض.
 *
 * تردّ نصَّ الخطأ ولا ترميه: رميُه في إجراءٍ يُستدعى من زرٍّ يُسقط الشاشة
 * كلها، فيرى صاحبها «فشل» بلا سبب — أو لا يرى شيئاً أصلاً.
 */
/** الصورة ومقاسها من النموذج — وسائط الإجراء لا تحمل ملفاً بنفسها. */
function picture(formData: FormData): { file: File; width: number; height: number } {
  const file = formData.get("image");
  if (!(file instanceof File) || file.size === 0) throw new Error("ما وصلت الصورة");
  return {
    file,
    width: Number(formData.get("width") ?? 0),
    height: Number(formData.get("height") ?? 0),
  };
}

export async function setAvatar(formData: FormData): Promise<string | void> {
  const user = await requireUser();
  try {
    const { file, width, height } = picture(formData);
    // صورة العرض المتحركة من مزايا آثار+ — والفحص هنا، فالعميل ليس قيداً.
    const media = await storeUpload(user.id, file, width, height, user.isPlus);
    const before = await prisma.user.findUnique({ where: { id: user.id }, select: { avatarMediaId: true } });
    await prisma.user.update({ where: { id: user.id }, data: { avatarMediaId: media.id } });
    // السابقةُ تذهب ببكسلاتها (القاعدة ١٠٤).
    if (before?.avatarMediaId && before.avatarMediaId !== media.id) await dropMedia([before.avatarMediaId]);
    // «غيّر صورته» لدائرته (القاعدة ٢١٤).
    await announceAvatar(user.id);
  } catch (problem) {
    return problem instanceof Error ? problem.message : "تعذّر حفظ الصورة";
  }
  revalidatePath("/me");
  revalidatePath("/");
}

export async function setCover(formData: FormData): Promise<string | void> {
  const user = await requireUser();
  try {
    const { file, width, height } = picture(formData);
    const media = await storeUpload(user.id, file, width, height);
    const before = await prisma.user.findUnique({ where: { id: user.id }, select: { coverMediaId: true } });
    await prisma.user.update({
      where: { id: user.id },
      data: { coverMediaId: media.id, coverItemId: null, coverY: 50, coverX: 50, coverZoom: 100 },
    });
    if (before?.coverMediaId && before.coverMediaId !== media.id) await dropMedia([before.coverMediaId]);
  } catch (problem) {
    return problem instanceof Error ? problem.message : "تعذّر حفظ الصورة";
  }
  revalidatePath("/me");
  revalidatePath("/");
}

/** ضبط الغلاف: نسبة الموضع العمودي التي وقف عندها السحب. */
/** نشر قصة: صورة تُعرض لأصدقائك يوماً ثم تذهب. */
export async function postStory(
  formData: FormData,
): Promise<{ ok?: string; error?: string }> {
  const user = await requireUser();
  try {
    const file = formData.get("image");
    if (!(file instanceof File) || file.size === 0) return { error: "ما وصل الملف" };

    const width = Number(formData.get("width") ?? 0);
    const height = Number(formData.get("height") ?? 0);
    const filter = String(formData.get("filter") ?? "").slice(0, 20) || null;

    // الفيديو له حدّه بالثواني، والصورة لا مدّة لها.
    const video = file.type.startsWith("video/");
    const seconds = video ? Math.round(Number(formData.get("seconds") ?? 0)) : null;
    if (video && (!Number.isFinite(seconds) || (seconds ?? 0) < 1)) {
      return { error: "تعذّرت قراءة مدّة الفيديو" };
    }
    if (video && (seconds ?? 0) > STORY_SECONDS + 1) {
      return { error: `الحدّ ${STORY_SECONDS} ثانية` };
    }

    const media = video
      ? await storeClip(user.id, file, "video", width, height)
      : await storeUpload(user.id, file, width, height);

    await prisma.story.create({
      data: {
        authorId: user.id,
        mediaId: media.id,
        filter,
        seconds,
        expiresAt: new Date(Date.now() + STORY_HOURS * 60 * 60 * 1000),
      },
    });
  } catch (problem) {
    return { error: problem instanceof Error ? problem.message : "تعذّر النشر" };
  }

  revalidatePath("/circle");
  revalidatePath("/");
  return { ok: "نُشرت" };
}

/** إيصال مشاهدة القصة — منه تُطفأ حلقتها. */
export async function seeStory(storyId: string): Promise<void> {
  const user = await requireUser();
  // الإيصالُ لمن يرى القصّة فعلاً، ولا يُكتب لصاحبها.
  const story = await prisma.story.findFirst({
    where: { id: storyId, expiresAt: { gt: new Date() }, ...storyVisibleTo(user.id) },
    select: { authorId: true },
  });
  if (!story || story.authorId === user.id) return;
  if (!(await visibleAuthors(user.id)).includes(story.authorId)) return;
  await prisma.storyView.upsert({
    where: { storyId_userId: { storyId, userId: user.id } },
    create: { storyId, userId: user.id },
    update: {},
  });
}

/**
 * تفاعلُ مشاهد القصّة بأحد الوجوه الخمسة (القاعدة ٢٣٨) — كبابِ الخادم: لمن يرى
 * القصّة ولا لصاحبها، و`null` يرفعه. والتفاعلُ مشاهدةٌ فيُكتب في صفّ الإيصال.
 */
/**
 * رابطُ أغنية القصّة طازجاً وبدايتُها (القاعدة ٢٧٧) — لمن يرى القصّة وحده، كباب الخادم.
 * والمعاينةُ تُسأل من دِيزر، فحدٌّ لكل حساب كي لا يصير البابُ وسيطاً مفتوحاً.
 */
export async function storyTrack(storyId: string): Promise<{ url?: string; start?: number; seconds?: number; error?: string }> {
  const user = await requireUser();
  if (!hit(`story-track:${user.id}`, 60, 60_000)) return { error: TOO_MANY };
  const story = await prisma.story.findFirst({
    where: { id: String(storyId), expiresAt: { gt: new Date() }, ...storyVisibleTo(user.id) },
    select: { authorId: true, trackId: true, trackStart: true, trackSeconds: true },
  });
  if (!story?.trackId) return { error: "القصة غير موجودة" };
  if (story.authorId !== user.id && !(await visibleAuthors(user.id)).includes(story.authorId)) {
    return { error: "القصة غير موجودة" };
  }
  try {
    return { url: await previewUrl(story.trackId), start: story.trackStart, seconds: story.trackSeconds ?? 20 };
  } catch {
    return { error: "تعذّر الآن" };
  }
}

export async function reactStory(storyId: string, kind: string | null): Promise<void> {
  const user = await requireUser();
  const FACES = ["SMILE", "LAUGH", "GASP", "SAD", "LOVE"] as const;
  const face = kind && (FACES as readonly string[]).includes(kind) ? (kind as (typeof FACES)[number]) : null;
  if (kind && !face) return;
  const story = await prisma.story.findFirst({
    where: { id: storyId, expiresAt: { gt: new Date() }, ...storyVisibleTo(user.id) },
    select: { authorId: true },
  });
  if (!story || story.authorId === user.id) return;
  if (!(await visibleAuthors(user.id)).includes(story.authorId)) return;
  const data = { reaction: face, reactedAt: face ? new Date() : null };
  await prisma.storyView.upsert({
    where: { storyId_userId: { storyId, userId: user.id } },
    create: { storyId, userId: user.id, ...data },
    update: data,
  });
}

export async function deleteStory(storyId: string): Promise<void> {
  const user = await requireUser();
  const story = await prisma.story.findFirst({
    where: { id: storyId, authorId: user.id },
    select: { id: true, mediaId: true, audioMediaId: true },
  });
  if (!story) return;
  await prisma.story.delete({ where: { id: story.id } });
  // وملفُّها وصوتُها معها (القاعدة ١٠٤): حذفُ الصفّ وحده يُبقي بكسلاتها في السحابة.
  await dropMedia([story.mediaId, ...(story.audioMediaId ? [story.audioMediaId] : [])]);
  revalidatePath("/circle");
}

/* ── النوت (القاعدة ٢٦٩) — الإجراءُ يردّ نصَّ الخطأ ولا يرميه (القاعدة ٩٠). ── */

const noteError = (error: unknown) => (error instanceof Error ? error.message : "تعذّر الآن");

export async function postNote(input: {
  text?: string;
  trackId?: string | null;
  trackStart?: number;
  trackSeconds?: number;
  trackFull?: boolean;
  groupId?: string | null;
}): Promise<{ ok?: true; error?: string }> {
  const user = await requireUser();
  try {
    await createNote(user.id, {
      text: typeof input.text === "string" ? input.text : "",
      trackId: typeof input.trackId === "string" ? input.trackId : null,
      trackStart: Number(input.trackStart) || 0,
      trackSeconds: Number.isFinite(Number(input.trackSeconds)) && input.trackSeconds != null ? Number(input.trackSeconds) : undefined,
      trackFull: input.trackFull === true,
      groupId: typeof input.groupId === "string" ? input.groupId : null,
    });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (error) {
    return { error: noteError(error) };
  }
}

export async function deleteNote(): Promise<void> {
  const user = await requireUser();
  await removeMyNote(user.id);
  revalidatePath("/", "layout");
}

export async function seeNote(noteId: string, listened = false): Promise<void> {
  const user = await requireUser();
  await markNoteSeen(user.id, String(noteId), Boolean(listened)).catch(() => {});
}

export async function playNote(noteId: string): Promise<{ url?: string; start?: number; seconds?: number; error?: string }> {
  const user = await requireUser();
  // المعاينةُ تُسأل من دِيزر — حدٌّ لكل حساب كي لا يصير البابُ وسيطاً مفتوحاً.
  if (!hit(`note-audio:${user.id}`, 60, 60_000)) return { error: TOO_MANY };
  try {
    return await noteAudio(user.id, String(noteId));
  } catch (error) {
    return { error: noteError(error) };
  }
}

export async function reactNote(noteId: string, kind: string | null): Promise<{ error?: string }> {
  const user = await requireUser();
  const face = kind && (NOTE_FACES as readonly string[]).includes(kind) ? (kind as NoteFace) : null;
  try {
    await setNoteReaction(user.id, String(noteId), face);
    return {};
  } catch (error) {
    return { error: noteError(error) };
  }
}

export async function myNoteViewers(noteId: string) {
  const user = await requireUser();
  try {
    const rows = await noteViewers(user.id, String(noteId));
    return {
      rows: rows.map((row) => ({
        id: row.user.id,
        name: row.user.name,
        avatarMediaId: row.user.avatarMediaId,
        frame: row.user.frame,
        charm: row.user.charm,
        reaction: row.reaction,
        listened: Boolean(row.listenedAt),
        seenAt: row.seenAt.toISOString(),
      })),
    };
  } catch (error) {
    return { error: noteError(error), rows: [] };
  }
}

export async function findSongs(query: string): Promise<{ tracks: Track[]; error?: string }> {
  const user = await requireUser();
  if (!hit(`music:${user.id}`, 30, 60_000)) return { tracks: [], error: TOO_MANY };
  try {
    // Apple Music مع دِيزر للمالك وممنوحي اللوحة وحدهم حتى يُعتمد (القاعدة ٣٠٤).
    return { tracks: await searchTracks(String(query ?? ""), canTryStickers(user)) };
  } catch (error) {
    return { tracks: [], error: noteError(error) };
  }
}

/** معاينةُ أغنيةٍ قبل اختيارها في المحرّر — رابطٌ طازج لا يُحفظ. */
export async function songPreview(trackId: string): Promise<{ url?: string; error?: string }> {
  const user = await requireUser();
  if (!hit(`note-audio:${user.id}`, 60, 60_000)) return { error: TOO_MANY };
  try {
    return { url: await previewUrl(String(trackId)) };
  } catch (error) {
    return { error: noteError(error) };
  }
}

export async function setCoverPosition(y: number): Promise<void> {
  const user = await requireUser();
  const value = Math.round(Math.min(100, Math.max(0, Number(y) || 0)));
  await prisma.user.update({ where: { id: user.id }, data: { coverY: value } });
  revalidatePath("/me");
  revalidatePath("/");
}

export async function clearCover(): Promise<void> {
  const user = await requireUser();
  const before = await prisma.user.findUnique({ where: { id: user.id }, select: { coverMediaId: true } });
  await prisma.user.update({ where: { id: user.id }, data: { coverMediaId: null, coverItemId: null } });
  if (before?.coverMediaId) await dropMedia([before.coverMediaId]);
  revalidatePath("/me");
  revalidatePath("/");
}

// ───────────────────────────── لوحة المشرف ─────────────────────────────

/**
 * كل إجراء مشرف يتحقق من الصلاحية بنفسه — إخفاء الرابط ليس حماية.
 *
 * المالك (`role = ADMIN`) يملك كل شيء. وغيره يُمنح مدىً: «المتجر» يفتح
 * أصناف المتجر وتصنيفاته وحدها، و«اللوحة» يفتحها كاملةً — عدا منح
 * الصلاحيات نفسها، فتلك للمالك وحده وإلا منح المشرفُ نفسَه ما شاء.
 */
async function requireAdmin(area: "store" | "panel" = "panel") {
  const user = await requireUser();
  const row = await prisma.user.findUnique({
    where: { id: user.id },
    select: { role: true, adminScope: true },
  });
  if (!row) throw new Error("هذه الصفحة للمشرفين");
  const allowed =
    row.role === "ADMIN" ||
    row.adminScope === "ALL" ||
    (area === "store" && row.adminScope === "STORE");
  if (!allowed) throw new Error("هذه الصفحة للمشرفين");
  return user;
}

/** منح الصلاحيات وسحبها: للمالك وحده. */
async function requireOwner() {
  const user = await requireUser();
  const row = await prisma.user.findUnique({
    where: { id: user.id },
    select: { role: true },
  });
  if (row?.role !== "ADMIN") throw new Error("هذا للمالك وحده");
  return user;
}

/** يقرأ ألوان الثيم من النموذج، ويردّ `null` إن لم تُطلب أو نقصت. */
function readPalette(formData: FormData): string | null {
  if (formData.get("hasPalette") !== "on") return null;
  const out: Record<string, string> = {};
  for (const key of PALETTE_KEYS) {
    const value = String(formData.get(`palette.${key}`) ?? "").trim();
    if (!HEX_COLOR.test(value)) return null;
    out[key] = value.toLowerCase();
  }
  return JSON.stringify(out);
}

/** نتيجة نموذج في اللوحة: رسالة تُعرض في الشاشة بدل استثناء يكسرها. */
export type AdminResult = { ok?: string; error?: string } | null;

const storeItemInput = z.object({
  kind: z.enum(["FRAME", "BACKGROUND", "THEME", "CHARM", "BUNDLE"]),
  name: z.string().trim().min(1, "اكتب الاسم").max(40),
  priceCoins: z.coerce.number().int().min(0).max(1_000_000),
  spec: z.string().trim().min(1, "اكتب تدرّج CSS").max(1000),
  plusOnly: z.coerce.boolean(),
  earnedAfterDays: z.coerce.number().int().min(0).max(3650).optional(),
  /** التصنيف اختياري: صنفٌ بلا تصنيف يظهر في «المميز» وحده. */
  categoryId: z.string().trim().optional(),
  limited: z.coerce.boolean(),
  hidden: z.coerce.boolean(),
  sortOrder: z.coerce.number().int().min(0).max(9999).optional(),
});

const categoryInput = z.object({
  name: z.string().trim().min(1, "اكتب اسم التصنيف").max(30),
  slug: z
    .string()
    .trim()
    .min(2, "اكتب معرّفاً إنجليزياً")
    .max(24)
    .regex(/^[a-z0-9-]+$/, "المعرّف حروف إنجليزية صغيرة وأرقام وشرطة"),
  sortOrder: z.coerce.number().int().min(0).max(999).optional(),
});

// ───────────────────────── تصنيفات المتجر (اللوحة) ─────────────────────────

// ───────────────────────────── الوسوم ─────────────────────────────


const tagInput = z.object({
  name: z.string().trim().min(1, "اكتب اسم الوسم").max(20),
  bg: z.string().trim().regex(HEX_COLOR, "لون الخلفية بصيغة #rrggbb"),
  fg: z.string().trim().regex(HEX_COLOR, "لون النص بصيغة #rrggbb"),
  autoForPlus: z.coerce.boolean(),
});

function readTag(formData: FormData) {
  return tagInput.safeParse({
    name: formData.get("name"),
    // منتقي اللون يعطي حروفاً كبيرة أحياناً، والقاعدة لا تفرّق — لكن
    // الفحص يفرّق، فتُوحَّد قبله.
    bg: String(formData.get("bg") ?? "").toLowerCase(),
    fg: String(formData.get("fg") ?? "").toLowerCase(),
    autoForPlus: formData.get("autoForPlus") === "on",
  });
}

/** وسم واحد فقط يُمنح تلقائياً للمشتركين، وإلا تنازع وسمان على الاسم نفسه. */
async function keepSingleAuto(tagId: string, autoForPlus: boolean) {
  if (!autoForPlus) return;
  await prisma.tag.updateMany({
    where: { id: { not: tagId }, autoForPlus: true },
    data: { autoForPlus: false },
  });
}

function revalidateTags() {
  revalidatePath("/admin");
  revalidatePath("/");
  revalidatePath("/me");
  revalidatePath("/circle");
}

/**
 * الإشراف: المالك، أو مشرفٌ مُنح `canModerate`.
 *
 * ويُقرأ من الصفّ في كل إجراء لا من الجلسة: هذا الباب يقرأ لحظات الناس
 * ويحذفها، فلا يكفي أن تكون الصفحة مخفيّة (القاعدة ١٣).
 */
async function requireModerator() {
  const user = await requireUser();
  const row = await prisma.user.findUnique({
    where: { id: user.id },
    select: { role: true, canModerate: true },
  });
  if (row?.role !== "ADMIN" && !row?.canModerate) throw new Error("هذا للمشرفين");
  return user;
}

/**
 * حذفُ لحظةٍ بيد مشرف — لا بيد صاحبها.
 *
 * البلاغ يصل على منشور، فلا بدّ من بابٍ يدخله المشرف ليتأكّد ثم يحذف.
 * وما يذهب معها يذهب: التفاعلات والتعليقات بـ`Cascade` (القاعدة ٦١)،
 * وصورتها بيدها لأنّ علاقتها `SetNull` (القاعدة ٨٤).
 *
 * وكلُّ حذفٍ يُختم في `ModerationLog`: سلطةٌ بلا أثرٍ مكتوب لا يُسأل عنها
 * أحد. والإجراء يردّ رسالةً ولا يرمي (القاعدة ٣١ و٩٠).
 */
export async function removeMomentAsAdmin(
  momentId: string,
  _prev: AdminResult,
): Promise<AdminResult> {
  const admin = await requireModerator();

  const moment = await prisma.moment.findUnique({
    where: { id: momentId },
    select: { id: true, authorId: true, text: true, mediaId: true, videoId: true, photos: { select: { mediaId: true, videoId: true } } },
  });
  if (!moment) return { error: "اللحظة غير موجودة" };

  await prisma.moderationLog.create({
    data: {
      adminId: admin.id,
      action: "MOMENT_REMOVED",
      targetId: moment.id,
      ownerId: moment.authorId,
      snippet: moment.text?.slice(0, 200) ?? null,
    },
  });

  await prisma.moment.delete({ where: { id: moment.id } });
  await dropMedia([moment.mediaId, moment.videoId, ...moment.photos.flatMap((photo) => [photo.mediaId, photo.videoId])].filter((id): id is string => Boolean(id)));

  revalidatePath(`/admin/u/${moment.authorId}`);
  revalidatePath("/admin");
  return { ok: "حُذفت اللحظة" };
}

// ───────────────────────────── الدعم الفني ─────────────────────────────

/**
 * الدعم داخل التطبيق لا بريدٌ خارجه.
 *
 * الرسالة تُحفظ في القاعدة ويقرؤها المشرف في اللوحة ويردّ عليها، ويقرأ
 * صاحبها الردّ في مكانه — بريدٌ في صفحة «تواصل معنا» يعني رسالةً تخرج من
 * التطبيق فلا يعرف أحد أوصلت أم لا.
 */
export async function openTicket(_prev: AdminResult, formData: FormData): Promise<AdminResult> {
  const user = await requireUser();
  const body = String(formData.get("body") ?? "").trim().slice(0, 1200);
  if (body.length < 5) return { error: "اكتب رسالتك" };

  // سببُ التواصل قائمةٌ مغلقة (القاعدة ١٨٠ب): قيمةٌ مزوّرة تُردّ لا تُكتب.
  const topic = String(formData.get("topic") ?? "");
  if (!CONTACT_REASONS.some((reason) => reason.key === topic)) return { error: "اختر سبب التواصل" };

  // رسالةٌ مفتوحة واحدة تكفي: تكرارها يُغرق اللوحة ولا يُسرّع الردّ.
  const open = await prisma.supportTicket.count({
    where: { userId: user.id, closed: false, NOT: { topic: "beta" } },
  });
  if (open >= 3) return { error: "عندك رسائل مفتوحة — انتظر الردّ عليها" };

  // المرفقات تُفحص قبل أن يُكتب شيء — صورٌ وحدها في رسالة الدعم.
  const read = await readTicketFiles(formData, false);
  if ("error" in read) return { error: read.error };

  const ticket = await prisma.supportTicket.create({ data: { userId: user.id, body, topic } });
  try {
    await saveTicketFiles(ticket.id, read.files);
  } catch {
    // مرفقٌ لم يُحفظ يمحو الرسالة كلَّها — لا نصفَ رسالة (القاعدة ١٧٩).
    await prisma.supportTicket.delete({ where: { id: ticket.id } });
    return { error: "تعذّر رفع المرفقات — حاول مرّةً أخرى" };
  }

  // خبرٌ إلى صندوق الدعم: لوحةٌ لا يفتحها أحدٌ تترك سؤالاً أسبوعاً.
  void tellSupport({
    from: `${user.name} (#${user.memberNo}) — ${TOPIC_LABEL[topic]}`,
    body: read.files.length ? `${body}\n\n[${read.files.length} مرفق — في اللوحة]` : body,
    replyTo: user.email,
    ticket: { id: ticket.id, number: ticket.number },
  });
  revalidatePath("/settings/support");
  return { ok: `تم إرسال رسالتك — طلب رقم ${ar(ticket.number)}` };
}

/**
 * الانضمامُ إلى فريق التجربة من داخل التطبيق — نموذجُ `/beta` في الموقع
 * نفسه: بريدٌ وجهاز، والدعوةُ تُرسل بيدٍ من TestFlight وGoogle Play.
 * وطلبٌ مفتوحٌ واحد يكفي: إعادتُه لا تُسرّع الدعوة.
 */
export async function joinBetaFromApp(_prev: AdminResult, formData: FormData): Promise<AdminResult> {
  const user = await requireUser();
  const device = String(formData.get("device") ?? "");
  if (!(BETA_DEVICES as readonly string[]).includes(device)) return { error: "اختر جهازك" };
  const email = String(formData.get("email") ?? "").trim().slice(0, 200);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "اكتب بريداً صحيحاً" };
  const note = String(formData.get("body") ?? "").trim().slice(0, 600);

  const pending = await prisma.supportTicket.count({
    where: { userId: user.id, topic: "beta", closed: false },
  });
  if (pending > 0) return { ok: "طلبك وصلنا — ننتظر دعوتك قريباً" };

  const body = `الجهاز: ${device}\nالبريد: ${email}${note ? `\n\n${note}` : ""}`;
  await prisma.supportTicket.create({
    data: { userId: user.id, topic: "beta", body, name: user.name, email },
  });
  void tellSupport({ from: `${user.name} (#${user.memberNo}) — فريق التجربة`, body, replyTo: email });
  return { ok: "وصلنا طلبك — تصلك الدعوة على بريدك" };
}

// ───────────────────────────── الدائرة ─────────────────────────────

/**
 * قبول الصداقة ينشئ لحظة «أضاف فلاناً» لكلا الطرفين — فالإضافة حدث في
 * حياة الدائرة يستحق أن يُرى، لا تغييراً صامتاً في جدول.
 */
export async function acceptFriend(friendshipId: string): Promise<void> {
  const user = await requireUser();

  const friendship = await prisma.friendship.findUnique({
    where: { id: friendshipId },
    select: { id: true, requesterId: true, addresseeId: true, status: true, source: true },
  });
  if (!friendship || friendship.addresseeId !== user.id) throw new Error("غير مصرح");
  if (friendship.status === "ACCEPTED") return;

  // طلبُ «اكتشف العالم» يُقبل والطرفان مؤهّلان الآن (القاعدة ٥٠٣) — كبابِ الخادم.
  if (friendship.source === "DISCOVER") {
    const rows = await prisma.user.findMany({
      where: { id: { in: [friendship.requesterId, friendship.addresseeId] } },
      select: { birthDate: true, appleAgeHigh: true, ageReview: true, discoverBanned: true, suspendedUntil: true },
    });
    const now = new Date();
    const fit = rows.length === 2 && rows.every((row) =>
      !(row.suspendedUntil && row.suspendedUntil > now) && !row.discoverBanned && !row.ageReview && row.birthDate &&
      !(row.appleAgeHigh != null && row.appleAgeHigh < 18) && ageOn(row.birthDate, now) >= 18,
    );
    if (!fit) throw new Error("لا يمكن قبول هذا الطلب الآن");
  }

  await assertRoomForBoth(friendship.requesterId, friendship.addresseeId);
  await befriend(friendshipId);

  revalidatePath("/");
  revalidatePath("/circle");
}

/**
 * يقبل الصداقة ويكتب «أصبح صديق فلان» في خطّ كلٍّ منهما — إلّا الحسابَ
 * المفتوح (القاعدة ٢٢١): آلافُ الأسطر تدفن أخباره، والسطرُ يبقى في خطّ من أضافه.
 */
async function befriend(friendshipId: string): Promise<void> {
  const friendship = await prisma.friendship.findUniqueOrThrow({
    where: { id: friendshipId },
    select: {
      requester: { select: { id: true, name: true, isOpen: true } },
      addressee: { select: { id: true, name: true, isOpen: true } },
    },
  });
  const { requester, addressee } = friendship;
  const line = (author: typeof requester, other: typeof requester) =>
    prisma.moment.create({
      data: { authorId: author.id, kind: "FRIEND_ADDED", text: other.name, tags: { create: { userId: other.id } } },
    });

  await prisma.$transaction([
    prisma.friendship.update({ where: { id: friendshipId }, data: { status: "ACCEPTED", acceptedAt: new Date() } }),
    ...(addressee.isOpen ? [] : [line(addressee, requester)]),
    ...(requester.isOpen ? [] : [line(requester, addressee)]),
  ]);
}

/** تُرفض الطلبات بالحذف: لا حالة «مرفوض» تُبقي أثراً لمن رفض من. */
export async function ignoreFriend(friendshipId: string): Promise<void> {
  const user = await requireUser();
  const friendship = await prisma.friendship.findUnique({
    where: { id: friendshipId },
    select: { addresseeId: true, requesterId: true, status: true, source: true },
  });
  if (!friendship || friendship.addresseeId !== user.id) throw new Error("غير مصرح");
  if (friendship.status === "ACCEPTED") throw new Error("الصداقة مقبولة");

  await prisma.friendship.delete({ where: { id: friendshipId } });
  // كبابِ الخادم: رفضُ طلب الاكتشاف يُحفظ ثلاثين يوماً (القاعدة ٥٠٤).
  if (friendship.source === "DISCOVER") {
    await prisma.discoverDecline.upsert({
      where: { requesterId_addresseeId: { requesterId: friendship.requesterId, addresseeId: user.id } },
      create: { requesterId: friendship.requesterId, addresseeId: user.id },
      update: { createdAt: new Date() },
    });
  }
  revalidatePath("/circle");
}

/**
 * طلب صداقة يُرسل من المقترحين وحدهم — ومن يجمعك به صديق مشترك.
 * لا بحث بالبريد ولا اكتشاف عام: من لا يعرفه أحد من دائرتك لا يظهر لك
 * ولا يصلك منه طلب.
 */
/**
 * إخراج صديق من الدائرة.
 * حذفٌ للصفّ لا حالة «سابق»: الدائرة سجلّ من فيها الآن، لا أرشيف من مرّ.
 */
export async function removeFriend(friendId: string): Promise<void> {
  const user = await requireUser();
  await prisma.friendship.deleteMany({
    where: {
      OR: [
        { requesterId: user.id, addresseeId: friendId },
        { requesterId: friendId, addresseeId: user.id },
      ],
    },
  });
  revalidatePath("/circle");
  revalidatePath("/");
}

export async function requestFriend(targetId: string): Promise<void> {
  const user = await requireUser();
  if (targetId === user.id) throw new Error("لا يمكنك إضافة نفسك");

  /*
    ولا يُشترط صديقٌ مشترك: من فتح بطاقةً يرسل طلباً، وصاحبُها يقبل أو
    يدع — الحارسُ هو القبول لا الوصول (القاعدة ٢٠).
  */
  const target = await prisma.user.findUnique({
    where: { id: targetId },
    select: { id: true, isOpen: true },
  });
  if (!target || (await blockedWith(user.id)).includes(targetId)) throw new Error("لا يوجد هذا الحساب");

  // متابعةُ الحساب المفتوح لا تأخذ خانةً فلا يُسأل السقف (القاعدة ٢٦٣).
  if (!target.isOpen) await assertRoomForBoth(user.id, targetId);

  // الحسابُ المفتوح يُضيف متابِعَه صديقاً: المتابعةُ تصير صداقةً من الجهتين.
  const incoming = await prisma.friendship.findUnique({
    where: { requesterId_addresseeId: { requesterId: targetId, addresseeId: user.id } },
    select: { id: true, follow: true, status: true },
  });
  if (incoming) {
    // وطلبٌ قادمٌ من الطرف الآخر يُقبل بالطلب المقابل: لا يُنشأ طلبان.
    if (incoming.status === "PENDING") await befriend(incoming.id);
    else if (incoming.follow) {
      await prisma.friendship.update({ where: { id: incoming.id }, data: { follow: false } });
    }
    revalidatePath("/circle");
    revalidatePath(`/u/${targetId}`);
    return;
  }

  const row = await prisma.friendship.upsert({
    where: { requesterId_addresseeId: { requesterId: user.id, addresseeId: targetId } },
    create: { requesterId: user.id, addresseeId: targetId },
    update: {},
    select: { id: true, status: true },
  });

  // الحسابُ المفتوح يُتابَع في الحال، لا صداقةً ولا سطرَ «أصبح صديق» (القاعدة ٢٦٣).
  if (target.isOpen && row.status === "PENDING") {
    await prisma.friendship.update({
      where: { id: row.id },
      data: { status: "ACCEPTED", follow: true, acceptedAt: new Date() },
    });
    revalidatePath("/");
  }

  revalidatePath("/circle");
  revalidatePath(`/u/${targetId}`);
}

// ───────────────────────────── التصنيفات والخصوصية ─────────────────────────────

/**
 * التصنيف يملكه صاحبه وحده: تصنيفك لشخصٍ «عائلة» لا يراه هو ولا غيره،
 * وهو الفرق بين تنظيمٍ لنفسك وتسميةٍ تُلصق بالناس.
 */
export async function createGroup(formData: FormData): Promise<void> {
  const user = await requireUser();
  const name = String(formData.get("name") ?? "").trim().slice(0, 20);
  if (!name) throw new Error("اكتب اسم التصنيف");
  // «دوائر منفصلة» لآثار+ (القاعدة ٥٧٩): الإنشاءُ والإضافةُ وحدهما — ما بُني قبلُ يبقى يعمل.
  if (!user.isPlus) throw new Error("دوائر منفصلة لمشتركي آثار+");

  const last = await prisma.friendGroup.findFirst({
    where: { ownerId: user.id },
    orderBy: { sortOrder: "desc" },
    select: { sortOrder: true },
  });

  await prisma.friendGroup.upsert({
    where: { ownerId_name: { ownerId: user.id, name } },
    create: { ownerId: user.id, name, sortOrder: (last?.sortOrder ?? 0) + 1 },
    update: {},
  });
  revalidatePath("/circle");
  revalidatePath("/settings/privacy");
}

export async function deleteGroup(groupId: string): Promise<void> {
  const user = await requireUser();
  await prisma.friendGroup.deleteMany({ where: { id: groupId, ownerId: user.id } });
  revalidatePath("/circle");
  revalidatePath("/settings/privacy");
}

/** نقل صديق إلى تصنيف، أو إخراجه منها كلها بقيمة فارغة. */
export async function setFriendGroup(friendId: string, formData: FormData): Promise<string | null> {
  const user = await requireUser();

  const circle = await circleIds(user.id);
  if (!circle.includes(friendId)) throw new Error("ليس من أصدقائك");

  const groupId = String(formData.get("groupId") ?? "");
  const mine = await prisma.friendGroup.findMany({
    where: { ownerId: user.id },
    select: { id: true },
  });
  const ids = mine.map((group) => group.id);

  // الإخراجُ من التصنيف مفتوحٌ للجميع، والإضافةُ لآثار+ — والفحصُ قبل الحذف فلا يُخرَج من تصنيفه ثمّ يُردّ.
  // يردّ النصَّ ولا يرميه (القاعدة ٩٠): الرمي في الإنتاج يصل الشاشةَ خطأً عامّاً بلا سبب.
  if (groupId && !user.isPlus) return "دوائر منفصلة لمشتركي آثار+";
  await prisma.groupMember.deleteMany({ where: { userId: friendId, groupId: { in: ids } } });
  if (groupId && ids.includes(groupId)) {
    await prisma.groupMember.create({ data: { groupId, userId: friendId } });
  }

  revalidatePath("/circle");
  return null;
}

/**
 * تصنيفٌ جديد ومعه الصديقُ فيه — حقلُ نافذة التصنيف في صفّ الصديق (القاعدة ٢٦٨).
 * يردّ نصَّ الخطأ ولا يرميه (القاعدة ٩٠).
 */
export async function createGroupWith(friendId: string, name: string): Promise<string | null> {
  const user = await requireUser();
  const clean = name.trim().slice(0, 20);
  if (!clean) return "اكتب اسم التصنيف";
  if (!user.isPlus) return "دوائر منفصلة لمشتركي آثار+";
  if (!(await circleIds(user.id)).includes(friendId)) return "ليس من أصدقائك";

  const last = await prisma.friendGroup.findFirst({
    where: { ownerId: user.id },
    orderBy: { sortOrder: "desc" },
    select: { sortOrder: true },
  });
  const group = await prisma.friendGroup.upsert({
    where: { ownerId_name: { ownerId: user.id, name: clean } },
    create: { ownerId: user.id, name: clean, sortOrder: (last?.sortOrder ?? 0) + 1 },
    update: {},
    select: { id: true },
  });
  const mine = await prisma.friendGroup.findMany({ where: { ownerId: user.id }, select: { id: true } });
  await prisma.groupMember.deleteMany({ where: { userId: friendId, groupId: { in: mine.map((one) => one.id) } } });
  await prisma.groupMember.create({ data: { groupId: group.id, userId: friendId } });
  revalidatePath("/circle");
  return null;
}

export async function savePrivacy(formData: FormData): Promise<void> {
  const user = await requireUser();

  const groups = await prisma.friendGroup.findMany({
    where: { ownerId: user.id },
    select: { id: true },
  });
  const ids = new Set(groups.map((group) => group.id));
  const pick = (name: string) => {
    const value = String(formData.get(name) ?? "");
    return value && ids.has(value) ? value : null;
  };

  await prisma.user.update({
    where: { id: user.id },
    data: {
      viewGroupId: pick("viewGroupId"),
      interactGroupId: pick("interactGroupId"),
      shareLocation: formData.get("shareLocation") === "on",
      // وضعُ التخفّي لمشتركي آثار+ وآثار لايت (القاعدتان ٢٥١ و٥٨٣): يُفحص هنا لا في الشاشة.
      hideOnline: formData.get("hideOnline") === "on" && (user.isPlus || Boolean(user.isLite && user.liteUntil && user.liteUntil.getTime() > Date.now())),
      // «أظهرني في من زار الموقع» (القاعدة ٤٨٥): لا يُكتب إلا والحقلُ في النموذج.
      ...(formData.has("showInVisitorsField") ? { showInVisitors: formData.get("showInVisitors") === "on" } : {}),
      // «يلقاني أهل مدينتي» (القاعدة ٥٣٣) — لا يُكتب إلا والحقلُ في النموذج.
      ...(formData.has("findByCityField") ? { findByCity: formData.get("findByCity") === "on" } : {}),
      // من يراسلني (القاعدة ٣٨٥): «off» لا أحد، ومعرّفُ تصنيفٍ يملكه، وفراغٌ الدائرةُ كلّها.
      // ونموذجٌ بلا الحقل لا يمسّه.
      ...(formData.has("dmChoice")
        ? formData.get("dmChoice") === "off"
          ? { dmOpen: false, dmGroupId: null }
          : { dmOpen: true, dmGroupId: pick("dmChoice") }
        : {}),
      // وإشعارُ الإشارة انتقل إلى «التنبيهات» — فلا يُكتب من هنا بحال:
      // نموذجٌ لا يحمل الحقل كان سيطفئه في كل حفظٍ للخصوصية.
    },
  });

  revalidatePath("/settings");
  revalidatePath("/");
}

/**
 * تفضيلات التنبيهات.
 *
 * حقلٌ لكل نوع، فيقرأ المرسلُ ما يخصّه وحده. **وتسري على تنبيهات
 * الجهاز** لا على تبويب الإشعارات: التبويب سجلُّ ما جرى، وإطفاءُ نوعٍ
 * يعني «لا توقظني» لا «امحُ الخبر» — ومن أطفأ التفاعلات ثم فتح
 * التطبيق يريد أن يرى من تفاعل.
 *
 * والوضع الهادئ دقائقُ من منتصف الليل: «١٠:٣٠ مساءً» وقتٌ يختاره
 * الناس، والساعةُ وحدها لا تكفيه. وفراغُ أحد الطرفين إلغاءٌ للوضع كلّه
 * — بدايةٌ بلا نهاية صمتٌ إلى الأبد.
 */
export async function saveNotifications(formData: FormData): Promise<void> {
  const user = await requireUser();

  const on = (name: string) => formData.get(name) === "on";
  /** «٢٢:٣٠» ← ١٣٥٠ دقيقة. وما ليس وقتاً يردّ فراغاً. */
  const minutes = (name: string): number | null => {
    const raw = String(formData.get(name) ?? "");
    const match = /^(\d{1,2}):(\d{2})$/.exec(raw);
    if (!match) return null;
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    if (hour > 23 || minute > 59) return null;
    return hour * 60 + minute;
  };

  const quiet = on("quiet");
  const from = quiet ? minutes("quietFrom") : null;
  const to = quiet ? minutes("quietTo") : null;
  // تبديلُ «من حولك» باليد يحسمه فلا يُفعَّل وحده بعدها (القاعدة ٣٠٩).
  const before = await prisma.user.findUnique({ where: { id: user.id }, select: { notifyNearby: true } });
  const decided = before !== null && before.notifyNearby !== on("notifyNearby");

  await prisma.user.update({
    where: { id: user.id },
    data: {
      ...(decided ? { nearbyDecidedAt: new Date() } : null),
      notifyDm: on("notifyDm"),
      notifyFriend: on("notifyFriend"),
      notifyOnTag: on("notifyOnTag"),
      notifyReaction: on("notifyReaction"),
      notifyComment: on("notifyComment"),
      notifyReplies: on("notifyReplies"),
      notifyStoreNew: on("notifyStoreNew"),
      notifyStoreDeals: on("notifyStoreDeals"),
      notifyMemories: on("notifyMemories"),
      notifyNearby: on("notifyNearby"),
      // الطرفان معاً أو لا وضعَ هادئ.
      quietFrom: from !== null && to !== null ? from : null,
      quietTo: from !== null && to !== null ? to : null,
    },
  });

  revalidatePath("/settings");
}

/**
 * تغيير كلمة المرور.
 *
 * القديمةُ شرط: جهازٌ مفتوحٌ في يد غيرك لا يقفل الحساب على صاحبه
 * بضغطتين. والجديدة تُكتب مرّتين، فخطأٌ في حرفٍ واحد يُقفل الحساب على
 * من كتبه.
 *
 * ومن غيّر كلمته من متصفّحه لا يُخرَج منه — تُعاد جلسته ببصمة الجديدة —
 * وتخرج متصفّحاته الأخرى. وأجهزةُ الجوّال تبقى: جلستُها توكن تجديدٍ مستقلّ.
 */
export async function changePassword(
  _prev: AdminResult,
  formData: FormData,
): Promise<AdminResult> {
  const user = await requireUser();

  const current = String(formData.get("current") ?? "");
  const next = String(formData.get("next") ?? "");
  const again = String(formData.get("again") ?? "");

  const row = await prisma.user.findUnique({
    where: { id: user.id },
    select: { passwordHash: true },
  });
  if (!row) return { error: "لا يوجد هذا الحساب" };
  /*
     ومن دخل بمزوّدٍ ولا كلمةَ له **يضعها بلا قديمة**: لا قديمةَ تُطلب،
     والجلسةُ نفسها دليلُ أنّه هو. وبها يصير له بابان: المزوّد والبريد.
  */
  if (row.passwordHash && !(await verifyPassword(current, row.passwordHash))) {
    return { error: "كلمة المرور الحالية غير صحيحة" };
  }
  if (next.length < 8) return { error: "كلمة المرور الجديدة ٨ أحرف فأكثر" };
  if (next !== again) return { error: "الكلمتان الجديدتان غير متطابقتين" };
  if (row.passwordHash && next === current) return { error: "الجديدة هي نفسها الحالية" };

  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(next) },
  });
  // الجلسةُ تحمل بصمةَ الكلمة: تُعاد لهذا المتصفّح فلا يُخرَج منه صاحبُه،
  // وما سواه من متصفّحاتٍ يخرج — ومن غيّر كلمته لشكٍّ يريد ذلك.
  await createSession(user.id, null);

  return { ok: "تم تغيير كلمة المرور" };
}

/** الحظر: لا يرى أحدهما الآخر ولا يتفاعل معه، والصداقة تُفكّ إن وُجدت. */
export async function blockUser(targetId: string): Promise<void> {
  const user = await requireUser();
  if (targetId === user.id) throw new Error("لا يمكنك حظر نفسك");
  // المشرفُ لا يُحظر (القاعدة ٣١٨) — كباب الخادم.
  const target = await prisma.user.findUnique({ where: { id: targetId }, select: { role: true, adminScope: true } });
  if (target?.role === "ADMIN" || target?.adminScope === "ALL") throw new Error("لا يمكن حظر حساب الإدارة");

  await prisma.$transaction([
    prisma.block.upsert({
      where: { blockerId_blockedId: { blockerId: user.id, blockedId: targetId } },
      create: { blockerId: user.id, blockedId: targetId },
      update: {},
    }),
    prisma.friendship.deleteMany({
      where: {
        OR: [
          { requesterId: user.id, addresseeId: targetId },
          { requesterId: targetId, addresseeId: user.id },
        ],
      },
    }),
  ]);

  revalidatePath("/");
  revalidatePath("/circle");
  revalidatePath("/settings/blocked");
}

export async function unblockUser(targetId: string): Promise<void> {
  const user = await requireUser();
  await prisma.block.deleteMany({ where: { blockerId: user.id, blockedId: targetId } });
  revalidatePath("/settings/blocked");
}

function genderOf(value: FormDataEntryValue | null) {
  return value === "MALE" || value === "FEMALE" || value === "UNSPECIFIED" ? value : null;
}

/** الملف الشخصي: الاسم والمعرّف والنبذة والمدينة. */
export async function saveProfile(
  _prev: AdminResult,
  formData: FormData,
): Promise<AdminResult> {
  const user = await requireUser();

  const name = String(formData.get("name") ?? "").trim().slice(0, 40);
  if (!name) return { error: "الاسم مطلوب" };
  // الاسمُ والنبذة يُقرآن في الدائرة وفي صفحة المشاركة العامّة: يُفحصان كاللحظة.
  const blocked = await guard(`${name}\n${String(formData.get("bio") ?? "")}`).then(
    () => null,
    (problem: Error) => problem.message,
  );
  if (blocked) return { error: blocked };

  const rawHandle = String(formData.get("handle") ?? "").trim().replace(/^@/, "").toLowerCase();
  // المعرّف حروف لاتينية وأرقام وشرطة سفلية: يُكتب في الروابط ويُنطق.
  if (rawHandle && !/^[a-z0-9_]{3,20}$/.test(rawHandle)) {
    return { error: "المعرّف حروف إنجليزية وأرقام و_ من ٣ إلى ٢٠" };
  }

  if (rawHandle) {
    const taken = await prisma.user.findFirst({
      where: { handle: rawHandle, id: { not: user.id } },
      select: { id: true },
    });
    if (taken) return { error: "المعرّف محجوز" };
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      name,
      handle: rawHandle || null,
      bio: String(formData.get("bio") ?? "").trim().slice(0, BIO_MAX) || null,
      ...cityInput(String(formData.get("city") ?? ""), user.city),
      // صيغةُ خطاب الكتاب (القاعدة ٢٦٠): قائمةٌ مغلقة، وما سواها يُمسح لا يُكتب.
      ...(formData.has("gender") ? { gender: genderOf(formData.get("gender")) } : {}),
    },
  });

  // لا إعادة توجيه: التحرير يجري في نافذةٍ فوق التبويب، فتُغلق وحدها.
  revalidatePath("/me");
  revalidatePath("/");
  return { ok: "حُفظ" };
}

// ───────────────────────────── التفاعل ─────────────────────────────

export async function react(momentId: string, kind: string, emoji?: string): Promise<void> {
  const user = await requireUser();
  if (!(await canReachMoment(user.id, momentId))) throw new Error("غير مصرح");
  await assertCanInteract(user.id, momentId);

  // الإيموجي الحر ميزة اشتراك؛ الوجوه الخمسة مفتوحة للجميع دائماً.
  if (kind === "CUSTOM" && !user.isPlus) throw new Error("الإيموجي الحر لمشتركي آثار+");

  // وجهُ النوم ذهب مع «نمت» (القاعدة ٤٨٤) — والفحصُ هنا لا في إخفاء الزرّ.
  if (kind === "SLEEPY") throw new Error("هذا التفاعل لم يعد متاحاً");

  const existing = await prisma.reaction.findUnique({
    where: { momentId_userId: { momentId, userId: user.id } },
  });

  // الضغط على نفس التفاعل يلغيه — تفاعل واحد لكل شخص لكل لحظة.
  if (existing && existing.kind === kind && (existing.emoji ?? undefined) === emoji) {
    await prisma.reaction.delete({ where: { id: existing.id } });
  } else {
    await prisma.reaction.upsert({
      where: { momentId_userId: { momentId, userId: user.id } },
      create: {
        momentId,
        userId: user.id,
        kind: kind as ReactionKind,
        emoji: kind === "CUSTOM" ? (emoji ?? null) : null,
      },
      update: {
        kind: kind as ReactionKind,
        emoji: kind === "CUSTOM" ? (emoji ?? null) : null,
      },
    });
  }

  revalidatePath("/");
  revalidatePath(`/m/${momentId}`);
}

/**
 * حذف لحظة: لصاحبها وحده.
 *
 * التفاعلات والتعليقات والمشاهدات تذهب معها بحكم `onDelete: Cascade`،
 * فلا تبقى في القاعدة يتيمةٌ تشير إلى لحظةٍ لم تعد موجودة.
 */
export async function deleteMoment(momentId: string): Promise<void> {
  const user = await requireUser();

  const moment = await prisma.moment.findUnique({
    where: { id: momentId },
    select: { authorId: true, mediaId: true, videoId: true, photos: { select: { mediaId: true, videoId: true } } },
  });
  if (!moment) return;
  if (moment.authorId !== user.id) throw new Error("لا تُحذف لحظة غيرك");

  // التفاعلات والتعليقات والمشاهدات والإشارات تذهب بـ`Cascade`.
  await prisma.moment.delete({ where: { id: momentId } });

  /*
    وصورتها تذهب بيدنا: علاقة الصورة `SetNull`، فحذف اللحظة وحده كان
    يترك بكسلاتها في القاعدة إلى الأبد. «تُحذف» تعني ألّا يبقى منها شيء
    لا عند الخادم ولا في القاعدة.
  */
  await dropMedia([moment.mediaId, moment.videoId, ...moment.photos.flatMap((photo) => [photo.mediaId, photo.videoId])].filter((id): id is string => Boolean(id)));

  revalidatePath("/");
  revalidatePath("/me");
}

export async function markSeen(momentId: string): Promise<void> {
  const user = await requireUser();
  if (!(await canSee(user.id, momentId))) return;

  await prisma.view.upsert({
    where: { momentId_userId: { momentId, userId: user.id } },
    create: { momentId, userId: user.id },
    update: {},
  });
}

/** «شافها» لما مرّ على الشاشة من الخطّ الزمنيّ — دفعةً، ولا يُعدّ صاحبها. */
export async function markSeenMany(ids: string[]): Promise<void> {
  const user = await requireUser();
  for (const momentId of [...new Set(ids)].slice(0, 50)) {
    if (typeof momentId !== "string" || !(await canSee(user.id, momentId))) continue;
    await prisma.view.upsert({
      where: { momentId_userId: { momentId, userId: user.id } },
      create: { momentId, userId: user.id },
      update: {},
    });
  }
}

export type AudienceView = {
  commentsLocked: boolean;
  views: number;
  people: {
    user: {
      id: string;
      name: string;
      avatarMediaId: string | null;
      frame: { spec: string; mediaId: string | null; frameHole: number | null } | null;
    };
    reaction: { kind: string; emoji: string | null } | null;
  }[];
};

/**
 * لوحةُ صاحب اللحظة: من شاهد ومن تفاعل، وقفلُ التعليقات — نسخةُ
 * `audience` في الخادم. لصاحبها وحده، ولغيره «غير موجودة».
 */
export async function momentAudience(momentId: string): Promise<AudienceView | { error: string }> {
  const user = await requireUser();
  const moment = await prisma.moment.findUnique({
    where: { id: momentId },
    select: { authorId: true, commentsLocked: true },
  });
  if (!moment || moment.authorId !== user.id) return { error: "اللحظة غير موجودة" };

  const person = {
    id: true,
    name: true,
    avatarMediaId: true,
    frame: { select: { spec: true, mediaId: true, frameHole: true, fit: true } },
  } as const;
  const [views, reactions] = await Promise.all([
    prisma.view.findMany({
      where: { momentId, userId: { not: user.id } },
      orderBy: { seenAt: "desc" },
      take: 300,
      select: { user: { select: person } },
    }),
    prisma.reaction.findMany({
      where: { momentId, userId: { not: user.id } },
      orderBy: { createdAt: "desc" },
      select: { kind: true, emoji: true, user: { select: person } },
    }),
  ]);
  const reacted = new Set(reactions.map((r) => r.user.id));
  const seen = new Set(views.map((v) => v.user.id));
  return {
    commentsLocked: moment.commentsLocked,
    views: seen.size + reactions.filter((r) => !seen.has(r.user.id)).length,
    people: [
      ...reactions.map((r) => ({ user: r.user, reaction: { kind: r.kind as string, emoji: r.emoji } })),
      ...views.filter((v) => !reacted.has(v.user.id)).map((v) => ({ user: v.user, reaction: null })),
    ],
  };
}

/** «من كان هنا» لصاحب لحظة المكان (القاعدة ٢٣٠) — ولغيره «غير موجودة». */
export async function momentVisitors(momentId: string): Promise<VisitorsView | { error: string }> {
  const user = await requireUser();
  return (await placeVisitors(user.id, momentId)) ?? { error: "اللحظة غير موجودة" };
}

/** قفلُ التعليقات وفتحُها — لصاحب اللحظة وحده. */
export async function setCommentsLock(momentId: string, locked: boolean): Promise<{ error?: string }> {
  const user = await requireUser();
  const done = await prisma.moment.updateMany({
    where: { id: momentId, authorId: user.id },
    data: { commentsLocked: Boolean(locked) },
  });
  if (done.count === 0) return { error: "اللحظة غير موجودة" };
  revalidatePath("/");
  revalidatePath(`/m/${momentId}`);
  return {};
}

async function mentionTargets(
  userId: string,
  momentId: string,
  authorId: string,
  body: string,
  wanted: string[],
  answersPrivate = false,
) {
  if (!wanted.length) return [];
  // سؤالٌ إجاباتُه لصاحبه: لا يُشار فيه إلا إلى صاحبه، وإلّا قرأ المُشارُ إليه إجابةً ليست له.
  if (answersPrivate && userId !== authorId) wanted = wanted.filter((id) => id === authorId);
  const commenters = await prisma.comment.findMany({
    where: { momentId, userId: { in: wanted } },
    select: { userId: true },
    distinct: ["userId"],
  });
  const allowed = new Set([authorId, ...commenters.map((row) => row.userId)]);
  const ids = [...new Set(wanted)].filter((id) => id !== userId && allowed.has(id));
  if (!ids.length) return [];
  const people = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
  const named = people.filter((person) => body.includes(`@${person.name}`));
  const seen = await Promise.all(named.map((person) => canSeeMoment(person.id, momentId)));
  return named.filter((_, index) => seen[index]).map((person) => person.id);
}

export async function addComment(momentId: string, formData: FormData): Promise<void> {
  const user = await requireUser();
  if (!(await canReachMoment(user.id, momentId))) throw new Error("غير مصرح");
  const moment = await assertCanInteract(user.id, momentId);
  if (moment.commentsLocked && moment.authorId !== user.id) throw new Error("أقفل صاحبُ اللحظة التعليقات");

  // الملصقُ يحلّ محلّ النصّ، و«ملصق» نصُّه لما لا يرسمه (القاعدة ٢٩١).
  const wanted = String(formData.get("stickerId") ?? "");
  const stickerId = wanted ? await assertSticker(user.id, wanted) : null;
  const body = stickerId ? STICKER_TEXT : String(formData.get("body") ?? "").trim();
  if (!body) return;
  await guard(body);

  // الإشارةُ بـ@ (القاعدة ٣٨٧) بشروط الخادم حرفاً بحرف: معلّقو اللحظة وصاحبُها، واسمُه في
  // النصّ، ومن يرى اللحظة. ولا جرسَ من الويب — والإشعارُ مشتقٌّ فيصل.
  const text = body.slice(0, 500);
  const wantedIds = stickerId
    ? []
    : String(formData.get("mentions") ?? "").split(",").filter((id) => /^c[a-z0-9]{20,32}$/.test(id)).slice(0, 10);
  const mentionIds = await mentionTargets(user.id, momentId, moment.authorId, text, wantedIds, moment.answersPrivate);
  // الردُّ (القاعدة ٥٢٤) بشرط الخادم: التعليقُ على اللحظة نفسها وكاتبُه ممّن أُشير إليه فعلاً،
  // وإلّا كُتب في آخر القائمة بلا خطأ.
  const replyTo = String(formData.get("replyTo") ?? "");
  const target = replyTo && /^c[a-z0-9]{20,32}$/.test(replyTo)
    ? await prisma.comment.findFirst({ where: { id: replyTo, momentId }, select: { id: true, userId: true } })
    : null;
  const replyToId = target && mentionIds.includes(target.userId) ? target.id : null;
  await prisma.comment.create({ data: { momentId, userId: user.id, body: text, stickerId, mentionIds, replyToId } });
  revalidatePath("/");
  revalidatePath(`/m/${momentId}`);
}

/** نتيجةُ الاستطلاع كما يراها القارئ — الأعدادُ بعد التصويت أو لصاحبه (القاعدة ٢٨٩). */
export type PollState = {
  options: string[];
  endsAt: Date | null;
  closed: boolean;
  mine: number | null;
  counts: number[] | null;
  total: number | null;
};

async function readPoll(userId: string, momentId: string): Promise<PollState | null> {
  if (!(await canReachMoment(userId, momentId))) return null;
  const moment = await prisma.moment.findUnique({
    where: { id: momentId },
    select: { authorId: true, pollOptions: true, pollEndsAt: true },
  });
  if (!moment || moment.pollOptions.length === 0) return null;
  const closed = moment.pollEndsAt !== null && moment.pollEndsAt.getTime() <= Date.now();

  const [mine, groups] = await Promise.all([
    prisma.pollVote.findUnique({ where: { momentId_userId: { momentId, userId } }, select: { choice: true } }),
    prisma.pollVote.groupBy({ by: ["choice"], where: { momentId }, _count: { _all: true } }),
  ]);
  const counts = moment.pollOptions.map(
    (_, index) => groups.find((row) => row.choice === index)?._count._all ?? 0,
  );
  const reveal = closed || mine !== null || moment.authorId === userId;
  return {
    options: moment.pollOptions,
    endsAt: moment.pollEndsAt,
    closed,
    mine: mine?.choice ?? null,
    counts: reveal ? counts : null,
    total: reveal ? counts.reduce((sum, n) => sum + n, 0) : null,
  };
}

export async function pollState(momentId: string): Promise<{ poll: PollState } | { error: string }> {
  const user = await requireUser();
  const poll = await readPoll(user.id, momentId);
  return poll ? { poll } : { error: "لا استطلاع هنا" };
}

/** صوتٌ واحد لكلّ شخص يُبدَّل، ولا يصوّت صاحبُه — نسخةُ `votePoll` في الخادم. */
export async function votePoll(momentId: string, choice: number): Promise<{ poll: PollState } | { error: string }> {
  const user = await requireUser();
  const poll = await readPoll(user.id, momentId);
  if (!poll) return { error: "اللحظة غير موجودة" };
  if (!Number.isInteger(choice) || choice < 0 || choice >= poll.options.length) return { error: "الخيار غير موجود" };
  if (poll.closed) return { error: "انتهى الاستطلاع" };
  try {
    const moment = await assertCanInteract(user.id, momentId);
    if (moment.authorId === user.id) return { error: "لا تصوّت على استطلاعك" };
  } catch (error) {
    return { error: (error as Error).message };
  }
  await prisma.pollVote.upsert({
    where: { momentId_userId: { momentId, userId: user.id } },
    create: { momentId, userId: user.id, choice },
    update: { choice },
  });
  const next = await readPoll(user.id, momentId);
  return next ? { poll: next } : { error: "اللحظة غير موجودة" };
}

/** اللحظة مرئية لصاحبها ولمن شمله جمهورها من دائرته — `lib/visibility`. */
async function canSee(userId: string, momentId: string): Promise<boolean> {
  return canSeeMoment(userId, momentId);
}

/** التفاعل والتعليق يمرّان بحدّ صاحب اللحظة: «من يمكنه التفاعل معك». */
async function assertCanInteract(userId: string, momentId: string) {
  // بابُ المشرف (القاعدة ٣٦٩) لا يقف عند حدّ «من يتفاعل معك».
  const reach = !(await canSeeMoment(userId, momentId)) && (await moderatorReach(userId, momentId));
  const moment = await prisma.moment.findUnique({
    where: { id: momentId },
    select: { authorId: true, commentsLocked: true, answersPrivate: true },
  });
  if (!moment) throw new Error("اللحظة غير موجودة");
  if (!reach && !(await canInteract(userId, moment.authorId))) {
    throw new Error("صاحب اللحظة حصر التفاعل في تصنيف من أصدقائه");
  }
  return moment;
}

// ───────────────────────────── المحادثات الخاصة ─────────────────────────────

export async function startConversation(otherId: string): Promise<void> {
  const user = await requireUser();

  // الخاص للدائرة وحدها — إلّا الحسابَ المفتوح (القاعدة ٢٢١) — وإخفاء الزر ليس حماية.
  if (!(await canChat(user.id, otherId))) throw new Error("المحادثة بعد قبول الإضافة");
  // الخاصُّ المقفل (القاعدة ٣٨٥): يرجع إلى ملفّه ومعه سطرٌ يقول ذلك.
  if (await dmClosedReason(user.id, otherId)) redirect(`/u/${otherId}?dm=closed`);

  const id = await openConversation(user.id, otherId);
  redirect(`/messages/${id}`);
}

/** يتحقق أنّ المحادثة لي ثم يردّ معرّفها — كل إرسالٍ يمرّ عليه. */
async function myConversation(conversationId: string, userId: string): Promise<{ aId: string; bId: string }> {
  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    select: { aId: true, bId: true },
  });
  if (!conversation) throw new Error("المحادثة غير موجودة");
  if (conversation.aId !== userId && conversation.bId !== userId) throw new Error("غير مصرح");
  // الحظرُ يقطع المحادثة القائمة أيضاً (القاعدة ٢٤).
  const other = conversation.aId === userId ? conversation.bId : conversation.aId;
  if ((await blockedWith(userId)).includes(other)) throw new Error("المحادثة غير موجودة");
  return conversation;
}

/** يرفع طابع المحادثة فتصعد إلى أعلى القائمة. */
function touchConversation(conversationId: string) {
  return prisma.conversation.update({
    where: { id: conversationId },
    data: { updatedAt: new Date() },
  });
}

/**
 * رسالة صوتية.
 *
 * المدّة تُقاس في المتصفح وتُرسل، ويُعاد فحصها هنا: الحدّ عشرون ثانية
 * وللمشترك مئة وعشرون — والتسجيل الأطول يُردّ برسالة لا يُقصّ صامتاً.
 */
export async function sendVoice(
  conversationId: string,
  formData: FormData,
): Promise<{ ok?: string; error?: string }> {
  const user = await requireUser();
  try {
    await myConversation(conversationId, user.id);

    const clip = formData.get("clip");
    if (!(clip instanceof File) || clip.size === 0) return { error: "ما وصل التسجيل" };

    const seconds = Math.round(Number(formData.get("seconds") ?? 0));
    const cap = user.isPlus ? VOICE_SECONDS.plus : VOICE_SECONDS.free;
    if (!Number.isFinite(seconds) || seconds < 1) return { error: "التسجيل قصير جداً" };
    if (seconds > cap + 1) {
      return {
        error: user.isPlus
          ? `الحدّ ${cap} ثانية`
          : `الحدّ ${cap} ثانية — ومع آثار+ ${VOICE_SECONDS.plus}`,
      };
    }

    const media = await storeClip(user.id, clip, "audio");
    await prisma.$transaction([
      prisma.message.create({
        data: {
          conversationId,
          senderId: user.id,
          body: "",
          kind: "VOICE",
          mediaId: media.id,
          seconds,
        },
      }),
      touchConversation(conversationId),
    ]);
  } catch (problem) {
    return { error: problem instanceof Error ? problem.message : "تعذّر الإرسال" };
  }

  revalidatePath(`/messages/${conversationId}`);
  revalidatePath("/messages");
  return { ok: "أُرسل" };
}

/** صورة في المحادثة — مضغوطةً في المتصفح قبل أن تصل. */
export async function sendPhoto(
  conversationId: string,
  formData: FormData,
): Promise<{ ok?: string; error?: string }> {
  const user = await requireUser();
  try {
    await myConversation(conversationId, user.id);
    const { file, width, height } = picture(formData);
    const media = await storeUpload(user.id, file, width, height);
    await prisma.$transaction([
      prisma.message.create({
        data: {
          conversationId,
          senderId: user.id,
          body: "",
          kind: "PHOTO",
          mediaId: media.id,
        },
      }),
      touchConversation(conversationId),
    ]);
  } catch (problem) {
    return { error: problem instanceof Error ? problem.message : "تعذّر الإرسال" };
  }

  revalidatePath(`/messages/${conversationId}`);
  revalidatePath("/messages");
  return { ok: "أُرسلت" };
}

export async function sendMessage(conversationId: string, formData: FormData): Promise<{ error?: string }> {
  const user = await requireUser();

  const thread = await myConversation(conversationId, user.id);
  // والمحادثةُ القائمة لا تبقى باباً بعد إقفال الخاصّ (القاعدة ٣٨٥).
  const closed = await dmClosedReason(user.id, thread.aId === user.id ? thread.bId : thread.aId);
  if (closed) return { error: closed };

  const wanted = String(formData.get("stickerId") ?? "");
  const stickerId = wanted ? await assertSticker(user.id, wanted) : null;
  const body = stickerId ? STICKER_TEXT : String(formData.get("body") ?? "").trim();
  if (!body) return {};
  await guard(body);

  await prisma.$transaction([
    prisma.message.create({
      data: { conversationId, senderId: user.id, body: body.slice(0, 2000), stickerId },
    }),
    touchConversation(conversationId),
  ]);

  revalidatePath(`/messages/${conversationId}`);
  revalidatePath("/messages");
  return {};
}

/**
 * المفضّلة (القاعدة ٢٢٠): تثبيتُ محادثةٍ أو فكُّه، والحدُّ ثلاثٌ يُفحص هنا.
 * يردّ نصَّ الخطأ ولا يرميه (القاعدة ٩٠).
 */
export async function pinConversation(conversationId: string, on: boolean): Promise<{ error?: string }> {
  const user = await requireUser();
  await myConversation(conversationId, user.id);
  if (!on) {
    await prisma.conversationPin.deleteMany({ where: { userId: user.id, conversationId } });
  } else {
    const already = await prisma.conversationPin.findUnique({
      where: { userId_conversationId: { userId: user.id, conversationId } },
      select: { userId: true },
    });
    if (!already) {
      const count = await prisma.conversationPin.count({ where: { userId: user.id } });
      if (count >= PIN_MAX) return { error: `المفضّلة فلّت! — تقدر تثبّت ${ar(PIN_MAX)} محادثات بس` };
      await prisma.conversationPin.create({ data: { userId: user.id, conversationId } });
    }
  }
  revalidatePath("/messages");
  return {};
}

/** رسالةٌ نصّيّة في مجموعة — العضويّةُ تُفحص في `sendToGroup` (القاعدة ٢١٥). */
export async function sendGroupMessage(groupId: string, formData: FormData): Promise<{ error?: string }> {
  const user = await requireUser();
  try {
    await sendToGroup(user.id, String(groupId), { kind: "TEXT", body: String(formData.get("body") ?? "") });
  } catch (problem) {
    return { error: problem instanceof Error ? problem.message : "تعذّر الإرسال" };
  }
  revalidatePath(`/group/${groupId}`);
  revalidatePath("/messages");
  return {};
}

export async function sendGroupPhoto(groupId: string, formData: FormData): Promise<{ ok?: string; error?: string }> {
  const user = await requireUser();
  try {
    // العضويّةُ قبل الرفع: ملفٌّ يُرفع لمجموعةٍ ليس فيها ملفٌّ يتيم.
    await groupSeat(user.id, String(groupId));
    const { file, width, height } = picture(formData);
    const media = await storeUpload(user.id, file, width, height);
    await sendToGroup(user.id, String(groupId), { kind: "PHOTO", mediaId: media.id });
  } catch (problem) {
    return { error: problem instanceof Error ? problem.message : "تعذّر الإرسال" };
  }
  revalidatePath(`/group/${groupId}`);
  return { ok: "أُرسلت" };
}

/** حذف محادثة: لصاحبه وحده (القاعدة ٤٧٥) — تبقى عند الآخر، ورسالةٌ بعدها تُعيدها بأرشيفها. */
export async function deleteConversation(conversationId: string): Promise<void> {
  const user = await requireUser();

  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    select: { aId: true, bId: true },
  });
  if (!conversation) return;
  if (conversation.aId !== user.id && conversation.bId !== user.id) throw new Error("غير مصرح");

  // لصاحبه وحده (القاعدة ٤٧٥): تُخفى عنه وتبقى عند الآخر، ورسالةٌ بعدها تُعيدها بأرشيفها.
  const now = new Date();
  await prisma.$transaction([
    prisma.conversation.update({
      where: { id: conversationId },
      data: conversation.aId === user.id ? { aHiddenAt: now } : { bHiddenAt: now },
    }),
    prisma.message.updateMany({
      where: { conversationId, senderId: { not: user.id }, readAt: null },
      data: { readAt: now, deliveredAt: now },
    }),
    prisma.conversationPin.deleteMany({ where: { userId: user.id, conversationId } }),
  ]);
  revalidatePath("/messages");
}

export async function markConversationRead(conversationId: string): Promise<void> {
  const user = await requireUser();
  const now = new Date();
  await prisma.message.updateMany({
    // طرفا المحادثة وحدهما: كان أيُّ حسابٍ يعرف معرّفها يكتب «قُرئت» على رسائلها.
    where: {
      conversationId,
      senderId: { not: user.id },
      readAt: null,
      conversation: { OR: [{ aId: user.id }, { bId: user.id }] },
    },
    // القراءة تستلزم التسليم، فنكتبهما معاً ولا نترك رسالةً «مقروءة غير واصلة».
    data: { readAt: now, deliveredAt: now },
  });
}

/**
 * التسليم: يُكتب حين يفتح المستلم شاشة المحادثات — وصلت جهازه وإن لم يقرأها.
 * لا خادم دائم بيننا، فحضوره على الشاشة هو أصدق دليلٍ على الوصول.
 */
export async function markDelivered(): Promise<void> {
  const user = await currentUser();
  if (!user) return;
  await deliverTo(user.id);
}

/** تعديل رسالة: لصاحبها وحده، ويبقى أثر التعديل ظاهراً للطرفين. */
export async function editMessage(
  messageId: string,
  formData: FormData,
): Promise<void> {
  const user = await requireUser();

  const message = await prisma.message.findUnique({
    where: { id: messageId },
    select: { senderId: true, conversationId: true, body: true, kind: true, stickerId: true },
  });
  if (!message) throw new Error("الرسالة غير موجودة");
  if (message.senderId !== user.id) throw new Error("لا تُعدَّل رسالة غيرك");
  // الملصقُ لا يُعدَّل كباب الخادم (القاعدة ٢٩١).
  if (message.kind !== "TEXT" || message.stickerId) throw new Error("النصّ وحده يُعدَّل");
  await myConversation(message.conversationId, user.id);

  const body = String(formData.get("body") ?? "").trim();
  if (!body) return;
  if (body === message.body) return;
  // التعديلُ كتابةٌ كالإرسال: بلا فحصٍ كان بابَ الكلمات الممنوعة (كالخادم).
  await guard(body);

  await prisma.message.update({
    where: { id: messageId },
    data: { body: body.slice(0, 2000), editedAt: new Date() },
  });

  revalidatePath(`/messages/${message.conversationId}`);
  revalidatePath("/messages");
}

// ───────────────────────────── المتجر والاشتراك ─────────────────────────────

const PLUS_DISCOUNT = 0.2;

/**
 * ما تحمله الحزمة من أصناف — فارغةٌ لما ليس حزمة.
 *
 * والمخفيُّ منها يُتجاوَز: صنفٌ أُنزل من المتجر لا يُملَّك بشراء حزمةٍ
 * قديمة تحمله.
 */
async function bundleContents(bundleId: string) {
  const rows = await prisma.bundleItem.findMany({
    where: { bundleId, item: { hidden: false } },
    select: { item: { select: { id: true } } },
  });
  return rows.map((row) => row.item);
}

/**
 * الإهداء: تشتري الصنف بمالك فيملكه صاحبك.
 *
 * الشرط أن يكون في دائرتك — لا هدايا من غريب، فالهدية بابُ إزعاجٍ إن
 * فُتح للجميع. ولا يُهدى ما يُكتسب بالوقت (يُنال بالبقاء لا بالمال)، ولا
 * ما يملكه أصلاً، ولا صنفُ «آثار+» لمن ليس مشتركاً — يبقى في صندوقه لا
 * يلبسه. والخصم والتمليك في معاملة واحدة.
 */
export async function giftItem(
  itemId: string,
  toUserId: string,
): Promise<{ ok?: string; error?: string }> {
  const user = await requireUser();
  if (toUserId === user.id) return { error: "الإهداء لصاحبك لا لنفسك" };

  const circle = await circleIds(user.id);
  if (!circle.includes(toUserId)) return { error: "الإهداء للأصدقاء فقط" };

  const [item, friend] = await Promise.all([
    prisma.storeItem.findUnique({ where: { id: itemId } }),
    prisma.user.findUnique({
      where: { id: toUserId },
      select: { name: true, isPlus: true },
    }),
  ]);
  if (!item || !friend || item.hidden || item.exclusiveTagId) return { error: "الصنف غير موجود" };
  if (item.earnedAfterDays !== null) return { error: "هذا الصنف يُكتسب بالوقت، لا يُهدى" };
  if (item.plusOnly && !friend.isPlus) return { error: `${friend.name} ليس مشتركاً في آثار+` };

  if ((await prisma.storeItemPlan.count({ where: { itemId } })) > 0) {
    return { error: "هذا الصنف بمدّة — أهدِه من التطبيق حيث تُختار المدّة" };
  }
  const owned = await prisma.purchase.findUnique({
    where: { userId_itemId: { userId: toUserId, itemId } },
  });
  if (owned && (!owned.expiresAt || owned.expiresAt > new Date())) {
    return { error: `${friend.name} يملكه أصلاً` };
  }
  if (owned) await prisma.purchase.delete({ where: { id: owned.id } });

  // الخصم خصمُ المُهدي: هو الدافع، فله سعره هو.
  const price = user.isPlus
    ? Math.round(item.priceCoins * (1 - PLUS_DISCOUNT))
    : item.priceCoins;
  if (user.coins < price) return { error: "رصيدك لا يكفي" };

  // وحزمةٌ تُهدى تُملّك المُهدى إليه ما بداخلها كذلك.
  const giftInside = await bundleContents(itemId);
  const hasAlready = new Set(
    giftInside.length
      ? (
          await prisma.purchase.findMany({
            where: { userId: toUserId, itemId: { in: giftInside.map((one) => one.id) } },
            select: { itemId: true },
          })
        ).map((row) => row.itemId)
      : [],
  );

  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: { coins: { decrement: price } },
    }),
    prisma.purchase.create({
      data: { userId: toUserId, itemId, paidCoins: price, giftedById: user.id },
    }),
    ...giftInside
      .filter((one) => !hasAlready.has(one.id))
      .map((one) =>
        prisma.purchase.create({
          data: { userId: toUserId, itemId: one.id, paidCoins: 0, giftedById: user.id },
        }),
      ),
  ]);

  /*
    الهدية حدثٌ بين اثنين، فتُكتب سطراً في مخطط كلٍّ منهما: «أهديت فلاناً
    كذا» عند المُهدي، و«وصلتك هدية من فلان» عند صاحبها — كما تُكتب الصداقة
    سطراً عند الطرفين. والصنف في `text`، والطرف الآخر إشارةٌ (`MomentTag`)
    فيبقى اسمه حيّاً لو تغيّر.
  */
  const [sent, got] = await prisma.$transaction([
    prisma.moment.create({ data: { authorId: user.id, kind: "GIFT_SENT", text: item.name } }),
    prisma.moment.create({ data: { authorId: toUserId, kind: "GIFT_GOT", text: item.name } }),
  ]);
  await prisma.momentTag.createMany({
    data: [
      { momentId: sent.id, userId: toUserId },
      { momentId: got.id, userId: user.id },
    ],
    skipDuplicates: true,
  });

  revalidatePath(`/u/${toUserId}`);
  revalidatePath("/store");
  revalidatePath("/me");
  revalidatePath("/");
  return { ok: `أُهديت ${item.name} إلى ${friend.name}` };
}

/**
 * الشراءُ نفسه — **غير مُصدَّر**.
 *
 * كان إجراءَ خادمٍ تناديه شبكةُ اللوحة القديمة، وقد ذهبت. وما بقي له
 * منادٍ إلا `buyNow` في هذا الملفّ — وإبقاؤه مُصدَّراً يترك باب شراءٍ
 * حيّاً بـPOST لا شاشةَ تحرسه ولا أحد ينظر إليه.
 */
async function buyItem(itemId: string): Promise<void> {
  const user = await requireUser();

  const item = await prisma.storeItem.findUnique({ where: { id: itemId } });
  if (!item) throw new Error("الصنف غير موجود");
  /*
    والمخفيّ لا يُشترى ولو عُرف معرّفه: إجراءُ الخادم يُستدعى بـPOST
    مباشرةً، فإخفاؤه من الشاشة ليس منعاً. و«غير موجود» لا «مخفيّ» —
    وجودُه ليس ممّا يُخبَر به.
  */
  if (item.hidden || item.exclusiveTagId) throw new Error("الصنف غير موجود");
  if (item.plusOnly && !user.isPlus) throw new Error("هذا الصنف لمشتركي آثار+");

  if (item.earnedAfterDays !== null) {
    const days = Math.floor((Date.now() - user.createdAt.getTime()) / 86_400_000);
    if (days < item.earnedAfterDays) throw new Error("هذا الصنف يُكتسب بالوقت، لا يُشترى");
  }

  // الصنفُ بمُدَدٍ يُشترى من التطبيق: هناك تُختار المدّة وسعرُها.
  if ((await prisma.storeItemPlan.count({ where: { itemId } })) > 0) {
    throw new Error("هذا الصنف بمدّة — اختر مدّته واشترِه من التطبيق");
  }

  const price = user.isPlus
    ? Math.round(item.priceCoins * (1 - PLUS_DISCOUNT))
    : item.priceCoins;

  const owned = await prisma.purchase.findUnique({
    where: { userId_itemId: { userId: user.id, itemId } },
  });
  if (owned && (!owned.expiresAt || owned.expiresAt > new Date())) return;
  if (owned) await prisma.purchase.delete({ where: { id: owned.id } });

  if (user.coins < price) throw new Error("رصيدك لا يكفي");

  /*
    الحزمة صنفٌ لا يُلبَس: شراؤها يملّك ما بداخلها.

    وما يملكه المشتري منها أصلاً يُتجاوَز بلا خصمٍ ثانٍ — والسعر سعرُ
    الحزمة كما هو: من اشتراها وهو يملك نصفها اشترى النصف الآخر بسعرها،
    وهذا ما تقوله بطاقتُها قبل الضغط.
  */
  const inside = await bundleContents(itemId);
  const already = inside.length
    ? new Set(
        (
          await prisma.purchase.findMany({
            where: { userId: user.id, itemId: { in: inside.map((one) => one.id) } },
            select: { itemId: true },
          })
        ).map((row) => row.itemId),
      )
    : new Set<string>();

  // الخصم والشراء في معاملة واحدة حتى لا ينقص الرصيد بلا صنف والعكس.
  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: { coins: { decrement: price } },
    }),
    prisma.purchase.create({ data: { userId: user.id, itemId, paidCoins: price } }),
    // وما بداخلها بثمنٍ صفر: ثمنُه دُفع في الحزمة، والصفّ ملكيّةٌ لا فاتورة.
    ...inside
      .filter((one) => !already.has(one.id))
      .map((one) =>
        prisma.purchase.create({ data: { userId: user.id, itemId: one.id, paidCoins: 0 } }),
      ),
  ]);

  revalidatePath("/store");
  revalidatePath("/me");
  revalidatePath("/");
}
/**
 * شراءٌ من نافذةٍ لا من صفحة المتجر: يردّ الرسالة ولا يرميها.
 *
 * الرمي في `buyItem` لا يناسب نافذةً صغيرة فوق ملف صديقك: فيها تُقرأ
 * النتيجة في مكانها لا في شاشةِ خطأٍ عامّة (القاعدة ٩٠).
 */
export async function buyNow(itemId: string): Promise<{ ok?: string; error?: string }> {
  try {
    await buyItem(itemId);
    return { ok: "صار لك — البسه من إكسسواراتك" };
  } catch (problem) {
    return { error: problem instanceof Error ? problem.message : "تعذّر الشراء" };
  }
}

export async function equip(itemId: string): Promise<void> {
  const user = await requireUser();

  const bought = await prisma.purchase.findUnique({
    where: { userId_itemId: { userId: user.id, itemId } },
    include: { item: { select: { kind: true } } },
  });
  // وتشارمُ الوسم يلبسه حاملُ الوسم بلا شراء (القاعدة ٤٧٩) — كالخادم.
  const purchase =
    bought ??
    (await prisma.storeItem
      .findFirst({
        where: { id: itemId, exclusiveTag: { users: { some: { id: user.id } } } },
        select: { kind: true },
      })
      .then((item) => (item ? { expiresAt: null, item } : null)));
  if (!purchase) throw new Error("لا تملك هذا الصنف");
  // ما انتهت مدّتُه لا يُعدّ مملوكاً (القاعدة ٤٤ج)، والحزمةُ لا تُلبَس (٤٤ب).
  if (purchase.expiresAt && purchase.expiresAt <= new Date()) throw new Error("انتهت مدّة هذا الصنف");
  if (purchase.item.kind === "BUNDLE") throw new Error("الحزمة لا تُلبَس — البس ما فيها");

  const field =
    purchase.item.kind === "FRAME"
      ? { frameId: itemId }
      : purchase.item.kind === "CHARM"
        ? { charmId: itemId }
        : { backgroundId: itemId };

  await prisma.user.update({ where: { id: user.id }, data: field });
  if (purchase.item.kind === "BACKGROUND") await dropThemeCover(user.id, itemId);

  // وغلافُ الثيم يُرسم خلف غلافه من الثيم نفسه، لا يُنسخ فوقه (القاعدة ٢٨٨).

  revalidatePath("/me");
  revalidatePath("/store");
  revalidatePath("/");
}

/**
 * حذفُ إشعارٍ واحد — الصفُّ نفسه الذي يكتبه التطبيق (`NoteDismissal`)، فما
 * حُذف هنا لا يعود في الجوّال ولا العكس (القاعدة ٢٥ب). والمعرّفُ يُفحص
 * شكلُه: حرفُ النوع ثمّ شرطةٌ ثمّ معرّف — لا نصٌّ حرٌّ يُكتب في القاعدة.
 */
export async function dismissNote(noteId: string): Promise<void> {
  const user = await requireUser();
  if (!/^[a-z]-[A-Za-z0-9_-]{1,64}$/.test(noteId)) return;
  await prisma.noteDismissal.upsert({
    where: { userId_noteId: { userId: user.id, noteId } },
    create: { userId: user.id, noteId },
    update: {},
  });
  revalidatePath("/notifications");
  revalidatePath("/", "layout");
}

/** «احذف الكل»: ختمٌ واحد، وما حُذف قبله واحداً واحداً لم يعد يلزم. */
export async function clearNotes(): Promise<void> {
  const user = await requireUser();
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { notesClearedAt: new Date() } }),
    prisma.noteDismissal.deleteMany({ where: { userId: user.id } }),
  ]);
  revalidatePath("/notifications");
  revalidatePath("/", "layout");
}

/** نسخةُ `dropThemeCover` في الخادم حرفاً بحرف (القاعدة ٤٤٤). غيرُ مُصدَّرة: دالّةٌ لا باب. */
async function dropThemeCover(userId: string, keep: string | null) {
  const worn = await prisma.user.findFirst({
    where: { id: userId, coverItemId: keep ? { not: keep } : { not: null } },
    select: { coverMediaId: true },
  });
  if (!worn) return;
  await prisma.user.update({
    where: { id: userId },
    data: { coverMediaId: null, coverItemId: null, coverY: 50, coverX: 50, coverZoom: 100 },
  });
  if (worn.coverMediaId) await dropMedia([worn.coverMediaId]).catch(() => undefined);
}

export async function unequip(kind: "FRAME" | "BACKGROUND" | "CHARM"): Promise<void> {
  const user = await requireUser();
  await prisma.user.update({
    where: { id: user.id },
    data:
      kind === "FRAME"
        ? { frameId: null }
        : kind === "CHARM"
          ? { charmId: null }
          : { backgroundId: null },
  });
  if (kind === "BACKGROUND") await dropThemeCover(user.id, null);
  revalidatePath("/me");
  revalidatePath("/store");
  revalidatePath("/");
}

/*
  لا تفعيلَ لآثار+ ولا إيداعَ نقاطٍ من الويب (القاعدة ٥٧٨) — **ثغرةٌ أُغلقت**: كان هنا `subscribe` يكتب
  `isPlus` و`plusUntil` ويودع ٣٠٠٠ نقطة بلا أيّ دفع، وإجراءُ الخادم يُستدعى بـPOST مباشرةً (القاعدة ١٣)،
  فكلُّ من ضغط «اشترك» في الويب صار مشتركاً. ومعه `cancelPlus`: كان يُنهي آثار+ والمتجرُ ما زال يفوتر.
  الاشتراكُ والنقاطُ يُشتريان من التطبيق وحده بنافذة المتجر، ولا يفعّلهما إلا حدثٌ موثَّق من الخادم
  (`/v1/webhooks/revenuecat` و`/v1/billing/huawei`). لا تُعِد إجراءً هنا يكتب `isPlus` أو `coins`.
*/

// ───────────────────────────── تغيير البريد ─────────────────────────────

/**
 * البريد يُصغَّر دائماً.
 *
 * الدخول يبحث عن البريد مُصغَّراً (`credentials` أعلاه)، فلو حُفظ
 * «Ali@Athar.sa» كما كُتب لما وجده البحث أبداً — يُحفظ الحساب ولا يُدخَل
 * إليه. والتصغير هنا وفي الدخول واحد، لا تصادفاً بل لأنّه مكتوبٌ مرّتين
 * بنفس المخطّط.
 */
const emailInput = z.object({
  email: z.string().trim().toLowerCase().email("بريد غير صالح").max(120),
});

/**
 * يفحص بريداً جديداً لحسابٍ بعينه.
 *
 * فحصٌ واحد للطريقين — صاحبُ الحساب من الخصوصية، والمالكُ من اللوحة —
 * فلا يفترق ما يُقبل هنا عمّا يُقبل هناك.
 *
 * والحجز يُفحص قبل الكتابة وتُمسك الكتابة أيضاً: بين الفحص والكتابة
 * لحظةٌ يسع فيها طلبٌ آخر أن يأخذ البريد، وقيدُ الفرادة في القاعدة هو
 * الحَكَم الأخير لا الفحص.
 */
async function readNewEmail(
  userId: string,
  formData: FormData,
): Promise<{ email: string } | { error: string }> {
  const parsed = emailInput.safeParse({ email: formData.get("email") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "بريد غير صالح" };

  const email = parsed.data.email;
  const row = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
  if (!row) return { error: "لا يوجد هذا الحساب" };
  if (row.email === email) return { error: "هذا بريده الحالي" };

  const taken = await prisma.user.findFirst({
    where: { email, id: { not: userId } },
    select: { id: true },
  });
  if (taken) return { error: "هذا البريد مستعمل في حسابٍ آخر" };

  return { email };
}

/** يكتب البريد، ويترجم اصطدام قيد الفرادة إلى رسالةٍ لا صفحة خطأ. */
async function writeEmail(userId: string, email: string): Promise<AdminResult> {
  // بريدٌ جديد بريدٌ غيرُ مؤكَّد، ورسالتُه تخرج معه — كنسخة الخادم.
  let name: string;
  try {
    ({ name } = await prisma.user.update({
      where: { id: userId },
      data: { email, emailVerifiedAt: null },
      select: { name: true },
    }));
  } catch {
    return { error: "هذا البريد مستعمل في حسابٍ آخر" };
  }
  const sent = await sendVerify(userId, email, name).catch(() => false);
  return {
    ok: sent
      ? `صار البريد ${email} — أرسلنا إليه رابط التأكيد`
      : `صار البريد ${email} — أكّده من «أرسل رابط التأكيد»`,
  };
}

/**
 * تغيير البريد من صفحة الخصوصية — بكلمة المرور.
 *
 * البريد هو اسم الدخول، فتغييرُه تغييرُ مفتاحِ الباب. وجهازٌ مفتوحٌ في
 * يد غيرك لا يجب أن ينقل حسابك إلى عنوانه بضغطتين — ولهذا تُطلب كلمة
 * المرور كما تُطلب عند الحذف.
 *
 * ولا يُرسَل إلى العنوان الجديد ما يؤكّده: لا بريد صادر في المنظومة
 * بعد. فالتأكيد بالرابط يأتي يوم يُربط مزوّدُ بريد، ويُكتب حينها عمودٌ
 * «مؤكَّد» — وحتى ذلك اليوم كلمةُ المرور هي الحارس.
 */
export async function changeEmail(_prev: AdminResult, formData: FormData): Promise<AdminResult> {
  const user = await requireUser();

  const password = String(formData.get("password") ?? "");
  const row = await prisma.user.findUnique({
    where: { id: user.id },
    select: { passwordHash: true },
  });
  /*
     ومن دخل بمزوّدٍ ولا كلمةَ له: الجلسةُ دليلُه، وبريدُه اليومَ من
     المزوّد نفسه — فتغييرُه هنا لا يُغلق عليه باب الدخول بمزوّده.
  */
  if (!row) return { error: "لا يوجد هذا الحساب" };
  if (row.passwordHash && !(await verifyPassword(password, row.passwordHash))) {
    return { error: "كلمة المرور غير صحيحة" };
  }

  const checked = await readNewEmail(user.id, formData);
  if ("error" in checked) return checked;

  const result = await writeEmail(user.id, checked.email);
  revalidatePath("/settings");
  revalidatePath("/me");
  return result;
}

// ───────────────────────── الإيقاف المؤقّت ─────────────────────────



// ───────────────────────────── التعليقات: حذفٌ وبلاغ ─────────────────────────────

/**
 * حذفُ تعليقي — أو تعليقٍ على لحظتي — كبابِ الخادم (`deleteComment`) حرفاً
 * بحرف. يُكشف بالسحب كالجوّال (القاعدة ١٣٨)، ويردّ الخطأ نصّاً (القاعدة ٩٠).
 */
export async function deleteMyComment(commentId: string): Promise<{ error?: string }> {
  const user = await requireUser();
  const comment = await prisma.comment.findUnique({
    where: { id: commentId },
    select: { userId: true, momentId: true, moment: { select: { authorId: true } } },
  });
  if (!comment) return { error: "التعليق غير موجود" };
  if (comment.userId !== user.id && comment.moment.authorId !== user.id) {
    return { error: "التعليق غير موجود" };
  }
  await prisma.comment.delete({ where: { id: commentId } });
  revalidatePath("/");
  revalidatePath(`/m/${comment.momentId}`);
  return {};
}

/**
 * حذفُ المشرف تعليقَ غيره — بابٌ ثانٍ لا توسعةٌ لباب صاحبه (القاعدة ١٣٦)،
 * ومعه سطرٌ في السجلّ باسمه.
 */
export async function removeCommentAsAdmin(commentId: string): Promise<{ error?: string }> {
  const admin = await requireModerator();
  const comment = await prisma.comment.findUnique({
    where: { id: commentId },
    select: { id: true, userId: true, body: true, momentId: true },
  });
  if (!comment) return { error: "التعليق غير موجود" };
  await prisma.moderationLog.create({
    data: {
      adminId: admin.id,
      action: "COMMENT_REMOVED",
      targetId: comment.id,
      ownerId: comment.userId,
      snippet: comment.body.slice(0, 200),
    },
  });
  await prisma.comment.delete({ where: { id: comment.id } });
  revalidatePath("/");
  revalidatePath(`/m/${comment.momentId}`);
  return {};
}

const REPORT_REASONS = ["SPAM", "HATE", "SEXUAL", "VIOLENCE", "SELF_HARM", "OTHER"] as const;

/**
 * بلاغٌ عن تعليق (القاعدة ٢٠٧) — كبابِ الخادم: بلاغٌ واحد من كل شخص على كل
 * تعليق، ولا يُبلغ أحدٌ عن نفسه، ولا عن تعليقٍ على لحظةٍ لا يراها («غير
 * موجود» لا «ممنوع» — القاعدة ٢٣ب). والمتنُ يُنسخ وقتها: التعليقُ قد يُحذف
 * قبل أن يُقرأ البلاغ.
 */
export async function reportComment(
  commentId: string,
  reason: string,
  note?: string,
): Promise<{ ok?: string; error?: string }> {
  const user = await requireUser();
  if (!(REPORT_REASONS as readonly string[]).includes(reason)) return { error: "اختر سبباً" };
  if (!hit(`report:${user.id}`, 20, 60 * 60_000)) return { error: TOO_MANY };

  const comment = await prisma.comment.findUnique({
    where: { id: commentId },
    select: { userId: true, body: true, momentId: true },
  });
  if (!comment || !(await canSeeMoment(user.id, comment.momentId))) return { error: "ما عاد موجوداً" };
  if (comment.userId === user.id) return { error: "هذا منك أنت" };

  const clean = note?.trim().slice(0, 500) || null;
  await prisma.report.upsert({
    where: { reporterId_target_targetId: { reporterId: user.id, target: "COMMENT", targetId: commentId } },
    update: { reason: reason as (typeof REPORT_REASONS)[number], note: clean },
    create: {
      target: "COMMENT",
      targetId: commentId,
      reporterId: user.id,
      reportedId: comment.userId,
      reason: reason as (typeof REPORT_REASONS)[number],
      note: clean,
      snippet: comment.body.slice(0, 500),
    },
  });
  return { ok: "وصلنا بلاغك. نقرأه ونتصرّف." };
}

/**
 * بلاغٌ عن لحظة — من نافذة التفاعل الزجاجيّة (القاعدة ٢٤٧)، كبابِ الخادم: واحدٌ
 * من كل شخص، ولا عن لحظته، ولا عن لحظةٍ لا يراها («ما عادت موجودة»).
 */
export async function reportMoment(
  momentId: string,
  reason: string,
  note?: string,
): Promise<{ ok?: string; error?: string }> {
  const user = await requireUser();
  if (!(REPORT_REASONS as readonly string[]).includes(reason)) return { error: "اختر سبباً" };
  if (!hit(`report:${user.id}`, 20, 60 * 60_000)) return { error: TOO_MANY };

  const moment = await prisma.moment.findUnique({ where: { id: momentId }, select: { authorId: true, text: true } });
  if (!moment || !(await canSeeMoment(user.id, momentId))) return { error: "ما عادت موجودة" };
  if (moment.authorId === user.id) return { error: "هذه لحظتك" };

  const clean = note?.trim().slice(0, 500) || null;
  await prisma.report.upsert({
    where: { reporterId_target_targetId: { reporterId: user.id, target: "MOMENT", targetId: momentId } },
    update: { reason: reason as (typeof REPORT_REASONS)[number], note: clean },
    create: {
      target: "MOMENT",
      targetId: momentId,
      reporterId: user.id,
      reportedId: moment.authorId,
      reason: reason as (typeof REPORT_REASONS)[number],
      note: clean,
      snippet: moment.text?.slice(0, 500) ?? null,
    },
  });
  return { ok: "وصلنا بلاغك. نقرأه ونتصرّف." };
}

// ───────────────────────────── الذكريات وآثرك السنويّ (القاعدة ٢٣٥) ─────────────────────────────

/** «×» على بطاقة اليوم: تُطوى لليوم على الجهازين وتعود غداً. */
export async function dismissMemories(): Promise<void> {
  const user = await requireUser();
  await dismissToday(user.id);
  revalidatePath("/");
}

/** «شاركها»: نسخةٌ باسم صاحبها في خطّه — والإجراءُ يفحص أنّ الأصل له. */
export async function shareMemoryAction(momentId: string): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser();
  try {
    await shareMemory(user.id, momentId);
    revalidatePath("/");
    return { ok: true };
  } catch (problem) {
    return { ok: false, error: problem instanceof Error ? problem.message : "تعذّرت المشاركة" };
  }
}

export async function shareRecapAction(year: number): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser();
  if (!Number.isInteger(year)) return { ok: false, error: "سنة غير صالحة" };
  try {
    await shareRecap(user.id, year);
    revalidatePath("/");
    return { ok: true };
  } catch (problem) {
    return { ok: false, error: problem instanceof Error ? problem.message : "تعذّرت المشاركة" };
  }
}

/**
 * مجموعاتُ الملصقات للوحة (القاعدة ٢٩١) — والإرسالُ وحده يُفحص. و`allowed` يقول هل
 * يُرسم زرُّها: الواجهةُ في الويب للمالك وممنوحي اللوحة كلّها حتى تُرفع عن الجوّال.
 */
/** خريطةُ الشارات وحامليها (القاعدة ٥٢٣) — كبابِ الخادم `/v1/site/badges`، نصف دقيقةٍ في الذاكرة. */
type BadgeMap = {
  badges: { id: string; name: string; description: string; note: string; color: string; mediaId: string | null }[];
  holders: Record<string, string[]>;
};
let badgeCache: { at: number; value: BadgeMap } | null = null;

export async function badgeMap(): Promise<BadgeMap> {
  await requireUser();
  if (badgeCache && Date.now() - badgeCache.at < 30_000) return badgeCache.value;
  const badges = await prisma.badge.findMany({
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { id: true, name: true, description: true, note: true, color: true, mediaId: true, holders: { select: { userId: true } } },
  });
  const holders: Record<string, string[]> = {};
  for (const badge of badges) for (const { userId } of badge.holders) (holders[userId] ??= []).push(badge.id);
  const value = { badges: badges.map(({ holders: _, ...rest }) => rest), holders };
  badgeCache = { at: Date.now(), value };
  return value;
}

export async function stickerPacks(): Promise<{ allowed: boolean; packs: StickerPack[]; coins: number }> {
  const user = await requireUser();
  if (!canTryStickers(user)) return { allowed: false, packs: [], coins: 0 };
  return { allowed: true, packs: await readStickerPacks(user.id), coins: user.coins };
}

/** شراءُ مجموعة ملصقاتٍ مدفوعة بالنقاط (القاعدة ٢٩٤) — يردّ نصّ الخطأ ولا يرميه (القاعدة ٩٠). */
export async function buyStickerPack(packId: string): Promise<{ ok?: string; error?: string }> {
  const user = await requireUser();
  if (!canTryStickers(user)) return { error: "غير متاح" };
  return buyPack(user.id, String(packId));
}


// ───────────────────────── التعديل وتنبيهُ القصص (القاعدة ٣١٩) ─────────────────────────

/** ما له متنٌ يكتبه صاحبُه — كـ`EDITABLE` في الخادم حرفاً بحرف. */
const EDITABLE: ReadonlySet<string> = new Set(["THOUGHT", "PHOTO"]);

/** تعديلُ نصّ لحظتي — كبابِ الخادم (`editMoment`)، ويردّ الخطأ نصّاً (القاعدة ٩٠). */
export async function editMoment(momentId: string, text: string): Promise<{ error?: string }> {
  const user = await requireUser();
  const moment = await prisma.moment.findUnique({
    where: { id: momentId },
    select: { authorId: true, kind: true, recapYear: true, pollOptions: true },
  });
  if (!moment || moment.authorId !== user.id) return { error: "اللحظة غير موجودة" };
  if (!EDITABLE.has(moment.kind) || moment.recapYear || moment.pollOptions.length > 0) {
    return { error: "هذه اللحظة لا تُعدَّل" };
  }
  const clean = text.trim().slice(0, 250);
  if (moment.kind === "THOUGHT" && !clean) return { error: "اكتب شيئاً" };
  try {
    if (clean) await guard(clean);
  } catch (problem) {
    return { error: problem instanceof Error ? problem.message : "تعذّر الحفظ" };
  }
  await prisma.moment.update({ where: { id: momentId }, data: { text: clean || null, hashtags: extractHashtags(clean), editedAt: new Date() } });
  revalidatePath("/");
  revalidatePath("/me");
  revalidatePath(`/m/${momentId}`);
  return {};
}

/** تعديلُ تعليقي — لكاتبه وحده، والملصقُ لا يُعدَّل (كبابِ الخادم `editComment`). */
export async function editComment(commentId: string, body: string): Promise<{ error?: string }> {
  const user = await requireUser();
  const comment = await prisma.comment.findUnique({
    where: { id: commentId },
    select: { userId: true, stickerId: true, momentId: true },
  });
  if (!comment || comment.userId !== user.id) return { error: "التعليق غير موجود" };
  if (comment.stickerId) return { error: "الملصق لا يُعدَّل" };
  const clean = body.trim().slice(0, 500);
  if (!clean) return { error: "اكتب شيئاً" };
  try {
    await guard(clean);
  } catch (problem) {
    return { error: problem instanceof Error ? problem.message : "تعذّر الحفظ" };
  }
  await prisma.comment.update({ where: { id: commentId }, data: { body: clean, editedAt: new Date() } });
  revalidatePath("/");
  revalidatePath(`/m/${comment.momentId}`);
  return {};
}

/** «نبّهني بقصصه ونوته» — للأصدقاء وحدهم (كبابِ الخادم `setAlert`). */
export async function setStoryAlert(friendId: string, on: boolean): Promise<{ on: boolean; error?: string }> {
  const user = await requireUser();
  if (!on) {
    await prisma.storyAlert.deleteMany({ where: { userId: user.id, friendId } });
    return { on: false };
  }
  if (!(await circleIds(user.id)).includes(friendId)) return { on: false, error: "للأصدقاء وحدهم" };
  await prisma.storyAlert.upsert({
    where: { userId_friendId: { userId: user.id, friendId } },
    create: { userId: user.id, friendId },
    update: {},
  });
  return { on: true };
}
