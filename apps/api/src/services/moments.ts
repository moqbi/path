import { prisma } from "@athar/db";
import { recordCity } from "./city";
import { extractHashtags, MOMENT_PHOTOS_MAX, MOOD_TEXT_MAX, POLL_DAYS_DEFAULT, type MomentInput } from "@athar/shared";
import { badRequest, forbidden, notFound } from "../lib/errors";
import { reverseGeocode } from "../lib/places";
import { expandMusicUrl, pickMusicUrl, resolveTrack } from "../lib/music-link";
import { guard } from "../lib/moderation";
import { blockedWith, canInteract, canReachMoment, canSeeMoment, circleIds, moderatorReach } from "./visibility";
import { answersFor, COMMENT_EXTRA } from "./feed";
import { dropMedia, posterFor, squareMomentPhoto } from "./media";
import { pushBatched } from "./push-batch";
import { push } from "./push";
import { assertSticker, STICKER_TEXT } from "./stickers";

/** تدرّجات تقوم مقام الصورة حين تُنشر لحظة صورة بلا ملف. */

/**
 * جمهور اللحظة.
 *
 * `CIRCLE` أو تصنيفٌ يملكه الناشر أو الدائرةُ ما عدا تصنيفاً منها أو
 * أشخاصٌ بأعيانهم من دائرته. وحين لا
 * يُذكر جمهورٌ يُطبَّق تصنيفه الافتراضي من الخصوصية — «من يمكنه رؤية
 * لحظاتي» — فالإعداد يعمل بلا أن يتذكّره أحد.
 *
 * المختارون يُصفّون بالدائرة هنا لا في الشاشة: معرّفٌ يُدسّ في الطلب لا
 * يجعل غريباً جمهوراً.
 */
export async function readAudience(userId: string, input: MomentInput) {
  if (input.audience === "PICKED") {
    const circle = new Set(await circleIds(userId));
    const viewers = (input.viewers ?? []).filter((id) => circle.has(id));
    if (viewers.length === 0) throw badRequest("اختر من يرى هذه اللحظة");
    return { audience: "PICKED" as const, audienceGroupId: null, viewers };
  }

  // تصنيفٌ يراها وحده، أو تصنيفٌ يُستثنى منها والدائرةُ كلُّها سواه (القاعدة ٢٥٥).
  if (input.audience === "GROUP" || input.audience === "EXCEPT") {
    if (!input.audienceGroupId) throw badRequest("اختر التصنيف");
    const group = await prisma.friendGroup.findFirst({
      where: { id: input.audienceGroupId, ownerId: userId },
      select: { id: true },
    });
    if (!group) throw notFound("التصنيف غير موجود");
    return { audience: input.audience, audienceGroupId: group.id, viewers: [] };
  }

  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: { viewGroupId: true },
  });
  return row?.viewGroupId
    ? { audience: "GROUP" as const, audienceGroupId: row.viewGroupId, viewers: [] }
    : { audience: "CIRCLE" as const, audienceGroupId: null, viewers: [] };
}

/** المختارون يُحفظون بأعيانهم بعد إنشاء اللحظة. */
export async function attachViewers(momentId: string, viewers: string[]) {
  if (viewers.length === 0) return;
  await prisma.momentViewer.createMany({
    data: viewers.map((userId) => ({ momentId, userId })),
    skipDuplicates: true,
  });
}

/**
 * الإشارة «مع فلان» تظهر فوراً بلا موافقة.
 *
 * واللحظة تبقى في صفحة كاتبها وحده ولا تدخل صفحة المُشار إليه — سلوك
 * Path نفسه. ولا يُشار إلا لمن هو داخل الدائرة.
 */
async function attachTags(momentId: string, authorId: string, userIds: string[]) {
  const wanted = [...new Set(userIds)].filter((id) => id && id !== authorId);
  if (wanted.length === 0) return;

  const allowed = new Set(await circleIds(authorId));
  const data = wanted.filter((id) => allowed.has(id)).map((userId) => ({ momentId, userId }));
  if (data.length === 0) return;

  await prisma.momentTag.createMany({ data, skipDuplicates: true });

  // والإشارة تصل صاحبَها تنبيهاً: هي الخبرُ الذي لا يراه في خطّه
  // (اللحظة تبقى في صفحة كاتبها وحده).
  const [who, photo] = await Promise.all([
    prisma.user.findUnique({ where: { id: authorId }, select: { name: true } }),
    prisma.moment.findUnique({ where: { id: momentId }, select: { mediaId: true } }),
  ]);
  for (const row of data) {
    void push({
      userId: row.userId,
      kind: "TAG",
      title: "إشارة جديدة",
      body: `${who?.name ?? "صديقك"} أشار إليك في لحظته`,
      path: `/m/${momentId}`,
      image: photo?.mediaId,
    });
  }
}

/**
 * الموقع على أي لحظة.
 *
 * الإحداثيات من الجهاز، والاسم ما اختاره صاحبها وإلا أقرب عنوان.
 * و«إظهار موقعي» مطفأً يُبقي المدينة وحدها: لا نقطة ولا اسم مكان.
 */
async function readPlace(
  userId: string,
  input: MomentInput,
  fallbackCity: string | null,
): Promise<{
  lat: number | null;
  lng: number | null;
  placeName: string | null;
  placeCity: string | null;
}> {
  if (input.lat === undefined || input.lng === undefined) {
    return { lat: null, lng: null, placeName: null, placeCity: null };
  }

  const place = await reverseGeocode(input.lat, input.lng);
  const city = place.city ?? fallbackCity;

  const settings = await prisma.user.findUnique({
    where: { id: userId },
    select: { shareLocation: true },
  });
  const precise = settings?.shareLocation !== false;

  return {
    lat: precise ? input.lat : null,
    lng: precise ? input.lng : null,
    placeName: precise ? (input.place?.trim() || place.name) : null,
    placeCity: city,
  };
}

/** الملف المرفوع لصاحبه وحده، وغير موصولٍ بلحظةٍ سابقة. */
async function ownMedia(userId: string, mediaId: string) {
  // معتمدٌ لا مرفوعٌ فقط: ما لم تُفحص بايتاته لا يُربط بلحظة. وصورةٌ لا مقطع —
  // المقطعُ بابُه `videoId` (القاعدة ٤٣٤).
  const media = await prisma.media.findFirst({
    // وغيرُ موصول: ملفٌّ واحدٌ في لحظتين تحذفه الأولى بحذفها فتنكسر الثانية (القاعدة ١٠٤).
    where: { id: mediaId, ownerId: userId, ready: true, mime: { startsWith: "image/" }, moment: null, momentPhoto: null },
    select: { id: true },
  });
  if (!media) throw notFound("الملف غير موجود");
  return media.id;
}

/**
 * نشر لحظة.
 *
 * `PLACE` وحدها تشترط إحداثيات؛ وما عداها يقبلها زائدةً. والمدينة إن
 * تغيّرت كُتبت سطراً مستقلاً: الانتقال حدثٌ في حياة الدائرة، ويُشتقّ من
 * التحديد نفسه فلا شاشة له ولا زر.
 */
export async function createMoment(userId: string, input: MomentInput) {
  const me = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, city: true, isPlus: true },
  });
  if (!me) throw notFound("لا يوجد هذا الحساب");
  /*
    صورةُ اللحظة مربّعةٌ للجميع (القاعدة ٥١٩) — **بقرار المالك**، ونقضاً لنسبة آثار+ في ٤٧٤:
    ميزةُ المشترك جودةٌ أعلى في المربّع نفسه (١٦٠٠ بـ٩٠) وفي المقطع، لا شكلٌ آخر في الخطّ.
  */
  const plus = me.isPlus && input.kind === "PHOTO";

  const text = input.text?.trim() || null;
  if (!text && input.kind === "THOUGHT") throw badRequest("اكتب شيئاً");
  /*
    المودُ والسؤال (القاعدة ٤٨٤): المودُ من قائمة اللوحة ظاهرٌ لا يُكتب، وعبارتُه سطر؛
    والسؤالُ نصُّه، وإجاباتُه تعليقاتُه — وقد تكون لصاحبه وحده.
  */
  let moodId: string | null = null;
  if (input.kind === "MOOD") {
    if (!input.moodId) throw badRequest("اختر مودك");
    const mood = await prisma.mood.findFirst({ where: { id: input.moodId, hidden: false }, select: { id: true } });
    if (!mood) throw notFound("المود غير موجود");
    moodId = mood.id;
    if (text && text.length > MOOD_TEXT_MAX) throw badRequest(`العبارة ${MOOD_TEXT_MAX} حرفاً على الأكثر`);
  }
  if (input.kind === "QUESTION" && !text) throw badRequest("اكتب سؤالك");
  // الفلترة قبل الكتابة: ما يُمنع يقف عند صاحبه لا بعد أن يراه الناس.
  // واسمُ المكان نصٌّ يرسله الجهاز وإن اختير من قائمة، فيُفحص معه.
  /*
    الاستطلاعُ للمشرف وحده وعلى الخاطرة وحدها (القاعدة ٢٨٩): السؤالُ نصُّها،
    والخياراتُ تمرّ بقائمة الكلمات معه.
  */
  const poll = input.poll?.map((option) => option.trim()).filter(Boolean) ?? [];
  if (poll.length) {
    // واللحظةُ بلا صورٍ من الزائد تصير خاطرة (القاعدة ٥٤٢) — فالاستطلاعُ عليها كذلك.
    const textOnly = input.kind === "THOUGHT" || (input.kind === "PHOTO" && !input.items?.length && !input.mediaId && !input.videoId);
    if (!textOnly) throw badRequest("الاستطلاع على اللحظة النصية");
    // للجميع (القاعدة ٥٦٧) — **بقرار المالك**، وكان للمشرف وحده (القاعدة ٢٨٩).
    if (poll.length < 2) throw badRequest("اكتب خيارين على الأقل");
    if (new Set(poll).size !== poll.length) throw badRequest("الخيارات مكرّرة");
  }
  await guard([text, input.place, ...poll].filter(Boolean).join("\n"));
  /*
    الستيكرُ على اللحظة النصّيّة (القاعدتان ٥٦٧ و٥٧٣) لمشتركي آثار+ وحدهم — **بقرار المالك**، وأضيقُ من
    التعليق: مجموعةٌ مملوكة بالنقاط لا تكفي هنا. ثمّ شروطُ الملصق نفسه. وبلا نصٍّ تُكتب «ملصق» كالتعليق
    (القاعدة ٢٩١): نسخةٌ قديمة ترسم الخاطرةَ نصّاً لا قالباً فارغاً.
  */
  let stickerId: string | null = null;
  if (input.stickerId) {
    const textOnly = input.kind === "THOUGHT" || (input.kind === "PHOTO" && !input.items?.length && !input.mediaId && !input.videoId);
    if (!textOnly) throw badRequest("الملصق على اللحظة النصية");
    if (!me.isPlus) throw forbidden("الستيكر في اللحظات لمشتركي آثار+");
    stickerId = await assertSticker(userId, input.stickerId);
  }
  if (input.kind === "PLACE" && (input.lat === undefined || input.lng === undefined)) {
    throw badRequest("تعذّر تحديد موقعك");
  }

  /*
    الأغنية رابطٌ يُلصق لا حسابٌ يُربط.

    العنوان والفنان والصورة تُقرأ من oEmbed — واجهةٌ عامّة بلا مفاتيح ولا
    OAuth — والفشل لا يمنع النشر: يبقى الرابط وحده قابلاً للفتح.
  */
  const pasted = input.kind === "MUSIC" ? (input.musicUrl?.trim() ?? "") : "";
  let musicUrl = "";
  if (input.kind === "MUSIC") {
    if (!pasted) throw badRequest("الصق رابط الأغنية");
    const picked = pickMusicUrl(pasted);
    if (!picked) throw badRequest("الرابط من يوتيوب أو ساوندكلاود أو سبوتيفاي");
    musicUrl = await expandMusicUrl(picked);
  }
  const track = musicUrl ? await resolveTrack(musicUrl) : null;

  /*
    صورُ اللحظة ومقاطعُها بترتيبها (القاعدة ٥٤٢): `items` من نسخة اليوم — صورٌ ومقاطع معاً
    حتى خمس — وما قبلها يُترجم إليها: مقطعٌ وحده (القاعدة ٤٣٤)، أو صورةٌ وبعدها صور (٣٤٣).
    كلٌّ لصاحبه، معتمدٌ، غيرُ موصول؛ والمقطعُ يصنع له الخادمُ غلافاً يكتبه `mediaId`،
    فيقرؤه الجوّالُ القديم والكتابُ والمعرضُ والخريطة صورةً كما هي.
  */
  const wanted: { photo?: string; video?: string; x?: number; y?: number }[] =
    input.kind !== "PHOTO"
      ? []
      : input.items?.length
        ? input.items
        : input.videoId
          ? [{ video: input.videoId }]
          : input.mediaId
            ? [
                { photo: input.mediaId, x: input.photoX, y: input.photoY },
                ...(input.photos ?? []).map((id, index) => ({ photo: id, ...input.photoPositions?.[index] })),
              ]
            : [];
  const ids = wanted.map((item) => item.photo ?? item.video);
  if (new Set(ids).size !== ids.length) throw badRequest("ملفٌّ مكرّر");
  if (wanted.length > MOMENT_PHOTOS_MAX) throw badRequest(`${MOMENT_PHOTOS_MAX} على الأكثر`);
  const photoIds = wanted.flatMap((item) => (item.photo ? [item.photo] : []));
  const videoIds = wanted.flatMap((item) => (item.video ? [item.video] : []));
  if (photoIds.length) {
    const found = await prisma.media.count({
      where: { id: { in: photoIds }, ownerId: userId, ready: true, mime: { startsWith: "image/" }, moment: null, momentPhoto: null },
    });
    if (found !== photoIds.length) throw notFound("الملف غير موجود");
  }
  if (videoIds.length) {
    const found = await prisma.media.count({
      where: {
        id: { in: videoIds },
        ownerId: userId,
        ready: true,
        mime: { startsWith: "video/" },
        momentVideo: null,
        momentPhotoVideo: null,
      },
    });
    if (found !== videoIds.length) throw notFound("الملف غير موجود");
  }
  const entries: { mediaId: string | null; videoId: string | null; x: number | null; y: number | null; photo: boolean }[] = [];
  for (const item of wanted) {
    if (item.video) {
      const poster = await posterFor(userId, item.video, plus);
      // مقطعٌ وحده بلا غلاف يُنشر كما كان (القاعدة ٤٣٤)؛ وما بعد الأولى صفٌّ يشترط غلافاً.
      if (!poster && entries.length) throw badRequest("تعذّر تجهيز المقطع — حاول مرة ثانية");
      entries.push({ mediaId: poster, videoId: item.video, x: null, y: null, photo: false });
    } else {
      entries.push({ mediaId: item.photo!, videoId: null, x: item.x ?? null, y: item.y ?? null, photo: true });
    }
  }
  const first = entries[0] ?? null;
  const mediaId = first?.mediaId ?? null;
  const videoId = first?.videoId ?? null;
  /*
    لحظةُ صورةٍ بلا صورة خاطرةٌ بنصّها — **بقرار المالك**: كانت تُلبَس تدرّجاً
    عشوائيّاً (`imageSpec`) فتنزل قالباً أصفر فارغاً فوق ما كتبه صاحبُها. وبلا
    صورةٍ ولا نصّ لا شيء يُنشر.
  */
  if (input.kind === "PHOTO" && !mediaId && !videoId && !text) throw badRequest("اختر صورة أو اكتب شيئاً");
  const kind = input.kind === "PHOTO" && !mediaId && !videoId ? "THOUGHT" : input.kind;
  const seen = await readAudience(userId, input);
  const where = await readPlace(userId, input, me.city);

  // لحظة المكان لا تُنشر بلا اسم: المدينة تقوم مقامه حين يُطفأ الموقع.
  const placeName =
    input.kind === "PLACE" ? (where.placeName ?? where.placeCity ?? "مكان") : where.placeName;

  /*
    الصورُ مربّعةٌ مقصوصةٌ بموضعها في الملفّ (القاعدة ٣٦٤) لمن يرسل `square`،
    فيصير الموضعُ الوسطَ. وما لم يُقصّ يبقى بموضعه يُقصّ عند العرض.
  */
  const squared = new Set<string>();
  if (input.square && kind === "PHOTO") {
    const jobs = entries.flatMap((entry) => (entry.photo && entry.mediaId ? [{ id: entry.mediaId, x: entry.x ?? 50, y: entry.y ?? 50 }] : []));
    const done = await Promise.all(jobs.map((job) => squareMomentPhoto(job.id, job.x, job.y, plus, input.portrait === true)));
    jobs.forEach((job, index) => done[index] && squared.add(job.id));
  }

  const moment = await prisma.moment.create({
    data: {
      authorId: userId,
      kind,
      text: stickerId && !text ? STICKER_TEXT : text,
      // الوسومُ من النصّ (القاعدة ٥٦٦) — يُبحث بها بفهرس.
      hashtags: extractHashtags(text),
      stickerId,
      mediaId,
      videoId,
      fullFrame: false,
      photoX: first?.mediaId ? (squared.has(first.mediaId) || !first.photo ? 50 : first.x) : null,
      photoY: first?.mediaId ? (squared.has(first.mediaId) || !first.photo ? 50 : first.y) : null,
      // ما بعد الأولى بترتيبه، والمقطعُ فيه بغلافه (القاعدة ٥٤٢).
      photos: entries.length > 1
        ? {
            create: entries.slice(1).map((entry, index) => ({
              mediaId: entry.mediaId!,
              videoId: entry.videoId,
              position: index + 1,
              x: squared.has(entry.mediaId!) || !entry.photo ? 50 : (entry.x ?? 50),
              y: squared.has(entry.mediaId!) || !entry.photo ? 50 : (entry.y ?? 50),
            })),
          }
        : undefined,
      lat: where.lat,
      lng: where.lng,
      // لصاحبها وحده (القاعدة ٣٨١): ما أرسله الجهاز ولو أطفأ «إظهار موقعي».
      ownLat: input.lat ?? input.here?.lat ?? null,
      ownLng: input.lng ?? input.here?.lng ?? null,
      placeName,
      placeCity: where.placeCity,
      audience: seen.audience,
      audienceGroupId: seen.audienceGroupId,
      musicUrl: musicUrl || null,
      musicTitle: track?.title ?? null,
      musicArtist: track?.artist ?? null,
      musicThumb: track?.thumb ?? null,
      moodId,
      answersPrivate: input.kind === "QUESTION" && input.answersPrivate === true,
      pollOptions: poll,
      // نسخةٌ قبل المدّة لا ترسلها، فتأخذ الافتراضيّ (القاعدة ٢٩٠).
      pollEndsAt: poll.length
        ? new Date(Date.now() + (input.pollDays ?? POLL_DAYS_DEFAULT) * 86_400_000)
        : null,
    },
    select: { id: true },
  });

  await attachViewers(moment.id, seen.viewers);
  await attachTags(moment.id, userId, input.with ?? []);

  await markCity(userId, where.placeCity);

  return { id: moment.id };
}

/**
 * «وصل إلى الرياض»: مدينةٌ تغيّرت تُكتب لحظةً بنفسها.
 *
 * والمدينةُ تُحفظ مع اللحظة لا تُحسب مرّتين: من لم تتغيّر مدينتُه لا
 * يُكتب له شيء، ومن تغيّرت كُتبت مرّةً واحدة — الصفُّ والحدث في معاملةٍ
 * واحدة فلا تبقى لحظةٌ بلا مدينةٍ محفوظة ولا مدينةٌ بلا لحظة.
 */
async function markCity(userId: string, city: string | null) {
  return recordCity(userId, city);
}

/**
 * فتحُ التطبيق في مدينةٍ أخرى يكتب لحظةَ الوصول.
 *
 * وكان لا يُكتب إلا مع نشر لحظةٍ فيها موقع — فمن سافر ولم ينشر شيئاً
 * لم تعرف دائرتُه أنّه سافر، **وهذا ما طلبه المالك**: اللحظةُ تُرسل
 * أوّل ما يُفتح التطبيق في مدينةٍ ثانية.
 *
 * والإذنُ لا يُطلب من أجلها (القاعدة ٦٨): الجهاز يرسل إحداثياته إن
 * كان الإذنُ ممنوحاً أصلاً، وإلّا لم يُنادَ هذا الباب.
 * و«إظهار موقعي» لا يمنعها: المدينةُ تبقى في كل حال (القاعدة ٦٨)،
 * وهي وحدها ما يُحفظ هنا — لا نقطةَ ولا اسمَ مكان.
 */
/** ما يقرؤه الجوّالُ من خرائط آبل ويرسله مع الإحداثيات (القاعدة ٢٨٦). */
type FromDevice = { airport?: string; city?: string; country?: string; countryCode?: string };

/** عربيٌّ؟ اسمٌ لاتينيّ من جهازٍ بلغةٍ أخرى يُقرأ مدينةً ثانية بجانب الاسم العربيّ المحفوظ. */
const arabic = (text?: string | null) => (text && /[\u0600-\u06FF]/.test(text) ? text : null);

export async function checkInCity(userId: string, lat: number, lng: number, device: FromDevice = {}) {
  const place = await reverseGeocode(lat, lng);
  /*
    المدينةُ والدولةُ والمطارُ من خرائط آبل على الجهاز (القاعدة ٢٨٦) — بلا مفتاحٍ
    ولا حصّة — ونوميناتيم احتياطٌ لما لم يرسله الجهاز. والمطارُ لا يُكتب إلا حين
    تتبدّل الدولة (`recordCity`)؛ وتبدّلُ المدينة يُكتب «وصل إلى جدة» كما كان.
  */
  /*
    آبل ونوميناتيم قد يكتبان المدينةَ نفسها بحرفين («جدة» و«جده»): إن قال
    نوميناتيم إنّها مدينةُ آخر قراءة بقيت كما حُفظت — وإلّا كُتب وصولٌ كاذب
    لكلّ أحدٍ ساعةَ يصله التحديث.
  */
  const before = await prisma.user.findUnique({ where: { id: userId }, select: { lastCity: true } });
  if (!before) throw notFound("لا حساب");
  const stored = before.lastCity?.split("، ")[0] ?? null;
  const city = stored && place.city === stored ? stored : (arabic(device.city) ?? place.city);
  const wrote = await recordCity(userId, {
    city,
    country: arabic(device.country) ?? place.country ?? null,
    countryCode: device.countryCode?.toLowerCase() ?? place.countryCode ?? null,
    airport: place.airport ?? device.airport ?? null,
  });
  return { city, wrote };
}

/**
 * حذف لحظة: لصاحبها وحده.
 *
 * التفاعلات والتعليقات والمشاهدات والإشارات تذهب بـ`Cascade`. وصورتها
 * تذهب بيدنا: علاقة الصورة `SetNull`، فحذف اللحظة وحده كان يترك
 * بكسلاتها إلى الأبد. «تُحذف» تعني ألّا يبقى منها شيء — لا في القاعدة
 * ولا في السحابة.
 */
export async function deleteMoment(userId: string, momentId: string) {
  const moment = await prisma.moment.findUnique({
    where: { id: momentId },
    select: { authorId: true, mediaId: true, videoId: true, photos: { select: { mediaId: true, videoId: true } } },
  });
  if (!moment) throw notFound("اللحظة غير موجودة");

  // «لا تُحذف لحظة غيرك» تُقال لمن يراها. ومن لا يراها أصلاً يُردّ
  // بـ«غير موجودة»: وإلا صار الحذف باباً يُعرف منه أنّ اللحظة موجودة.
  if (moment.authorId !== userId) {
    if (!(await canSeeMoment(userId, momentId))) throw notFound("اللحظة غير موجودة");
    throw forbidden("لا تُحذف لحظة غيرك");
  }

  await prisma.moment.delete({ where: { id: momentId } });
  // والصورُ بعد الأولى معها (القاعدة ٣٤٣).
  await dropMedia([moment.mediaId, moment.videoId, ...moment.photos.flatMap((photo) => [photo.mediaId, photo.videoId])].filter((id): id is string => Boolean(id)));

  return { ok: true };
}

/** أنواعٌ لها متنٌ يكتبه صاحبُها — وما سواها أسطرُ أحداثٍ لا نصَّ فيها يُعدَّل. */
const EDITABLE = new Set(["THOUGHT", "PHOTO"]);

/**
 * تعديلُ نصّ اللحظة (القاعدة ٣١٩): لصاحبها وحده، والكلماتُ الممنوعة تُفحص كالنشر،
 * و«عُدّلت» يبقى ظاهراً — لا نُخفي أنّ الكلام تغيّر (كالقاعدة ٣٥). ولا يُعدَّل سؤالُ
 * استطلاعٍ صُوّت عليه، ولا ملخّصُ سنة: النصّان أرقامٌ وسؤالٌ لا كلام.
 */
export async function editMoment(userId: string, momentId: string, text: string) {
  const moment = await prisma.moment.findUnique({
    where: { id: momentId },
    select: { authorId: true, kind: true, recapYear: true, pollOptions: true },
  });
  if (!moment) throw notFound("اللحظة غير موجودة");
  if (moment.authorId !== userId) {
    if (!(await canSeeMoment(userId, momentId))) throw notFound("اللحظة غير موجودة");
    throw forbidden("لا تُعدَّل لحظة غيرك");
  }
  if (!EDITABLE.has(moment.kind) || moment.recapYear || moment.pollOptions.length > 0) {
    throw badRequest("هذه اللحظة لا تُعدَّل");
  }
  const clean = text.trim();
  if (moment.kind === "THOUGHT" && !clean) throw badRequest("اكتب شيئاً");
  if (clean) await guard(clean);

  const saved = await prisma.moment.update({
    where: { id: momentId },
    data: { text: clean || null, hashtags: extractHashtags(clean), editedAt: new Date() },
    select: { id: true, text: true, editedAt: true },
  });
  return { moment: saved };
}

/** التفاعل والتعليق يمرّان بحدّ صاحب اللحظة: «من يمكنه التفاعل معك». */
/** وجهُ التفاعل في نصّ التنبيه (القاعدة ٤٩٨) — رسومُ التطبيق صورٌ لا تُكتب، فأقربُ إيموجي إليها. */
const REACTION_EMOJI: Record<string, string> = {
  SMILE: "😊", LAUGH: "😂", GASP: "😮", SAD: "😢", LOVE: "😍",
  CAMERA: "📸", CHAT: "💬", PIN: "📍", SLEEPY: "😴",
};

/**
 * عمّ التنبيه (القاعدة ٤٩٨): «على لحظة كذا» سطراً قصيراً — نصُّها إن كان لها نصّ، وإلّا نوعُها
 * وما يعرّفها (الأغنية، المكان، المدينة، المود). يُقرأ في السطر الأوسط فيُعرف أيُّ لحظةٍ هي.
 */
async function momentGist(momentId: string): Promise<{ text?: string; image?: string | null }> {
  try {
    const m = await prisma.moment.findUnique({
      where: { id: momentId },
      select: {
        kind: true, text: true, placeName: true, placeCity: true, musicTitle: true,
        videoId: true, mediaId: true, mood: { select: { name: true, emoji: true, mediaId: true } },
      },
    });
    if (!m) return {};
    const quote = (value: string) => {
      const flat = value.replace(/\s+/g, " ").trim();
      return `«${flat.length > 48 ? `${flat.slice(0, 47)}…` : flat}»`;
    };
    // بطاقةُ المود صورتُه (القاعدة ٤٩٩) — اللحظةُ نفسُها بلا صورة.
    if (m.kind === "MOOD" && m.mood) return { text: `مودك: ${m.mood.emoji} ${m.mood.name}`, image: m.mood.mediaId };
    if (m.kind === "QUESTION" && m.text) return { text: `سؤالك ${quote(m.text)}`, image: m.mediaId };
    if (m.text?.trim()) return { text: `لحظتك ${quote(m.text)}`, image: m.mediaId };
    if (m.kind === "MUSIC" && m.musicTitle) return { text: `أغنيتك ${quote(m.musicTitle)}`, image: m.mediaId };
    if (m.kind === "PLACE" && m.placeName) return { text: `لحظتك في ${m.placeName}`, image: m.mediaId };
    if (m.kind === "CITY" && m.placeCity) return { text: `وصولك إلى ${m.placeCity}`, image: m.mediaId };
    if (m.videoId) return { text: "الفيديو اللي نشرته", image: m.mediaId };
    if (m.mediaId) return { text: "الصورة اللي نشرتها", image: m.mediaId };
    return { image: m.mediaId };
  } catch {
    return {};
  }
}

async function assertCanInteract(userId: string, momentId: string) {
  const seen = await canSeeMoment(userId, momentId);
  // بابُ المشرف (القاعدة ٣٦٩): يبلغ اللحظة ولا يقف عند حدّ «من يتفاعل معك».
  const reach = !seen && (await moderatorReach(userId, momentId));
  if (!seen && !reach) throw notFound("اللحظة غير موجودة");

  const moment = await prisma.moment.findUnique({
    where: { id: momentId },
    select: { authorId: true, kind: true, commentsLocked: true, mediaId: true, answersPrivate: true },
  });
  if (!moment) throw notFound("اللحظة غير موجودة");
  if (!reach && !(await canInteract(userId, moment.authorId))) {
    throw forbidden("صاحب اللحظة حصر التفاعل في تصنيف من أصدقائه");
  }
  return moment;
}

/**
 * تفاعلٌ واحد لكل شخصٍ لكل لحظة، والضغط على نفسه يلغيه.
 *
 * الإيموجي الحر لمشتركي آثار+، ووجه النوم للحظات النوم وحدها — والفحصان
 * هنا لا في إخفاء الزر: ما لا يُفحص على الخادم ليس ممنوعاً.
 */
export async function react(
  userId: string,
  momentId: string,
  input: { kind: string; emoji?: string },
) {
  const moment = await assertCanInteract(userId, momentId);

  if (input.kind === "CUSTOM") {
    const me = await prisma.user.findUnique({
      where: { id: userId },
      select: { isPlus: true },
    });
    if (!me?.isPlus) throw forbidden("الإيموجي الحر لمشتركي آثار+");
    if (!input.emoji) throw badRequest("اختر رمزاً");
  }

  // وجهُ النوم ذهب مع «نمت» من قوس النشر (القاعدة ٤٨٤): نسخةٌ قديمة ترسله تُردّ.
  if (input.kind === "SLEEPY") throw badRequest("هذا التفاعل لم يعد متاحاً");

  const emoji = input.kind === "CUSTOM" ? (input.emoji ?? null) : null;
  const existing = await prisma.reaction.findUnique({
    where: { momentId_userId: { momentId, userId } },
    select: { id: true, kind: true, emoji: true },
  });

  if (existing && existing.kind === input.kind && existing.emoji === emoji) {
    await prisma.reaction.delete({ where: { id: existing.id } });
    return { reacted: false };
  }

  await prisma.reaction.upsert({
    where: { momentId_userId: { momentId, userId } },
    create: { momentId, userId, kind: input.kind as never, emoji },
    update: { kind: input.kind as never, emoji },
  });

  // ولا يُنبَّه أحدٌ على تفاعله بنفسه، ولا من كتم اللحظة (القاعدة ٥٢٥).
  const silenced = await prisma.momentMute.findUnique({ where: { userId_momentId: { userId: moment.authorId, momentId } }, select: { id: true } });
  if (moment.authorId !== userId && !silenced) {
    const who = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
    const face = input.kind === "CUSTOM" ? (emoji ?? "") : (REACTION_EMOJI[input.kind] ?? "");
    const gist = await momentGist(momentId);
    // مجمّعة (القاعدة ٥٦٥): الأوّلُ في الحال، وما بعده في خمس دقائق تنبيهٌ واحد.
    pushBatched(
      `r:${moment.authorId}:${momentId}`,
      {
        userId: moment.authorId,
        kind: "REACTION",
        title: `${who?.name ?? "صديقك"} تفاعل مع لحظتك ${face}`.trim(),
        body: gist.text ? `على ${gist.text}` : "اضغط لتراها",
        path: `/m/${momentId}`,
        image: gist.image ?? moment.mediaId,
      },
      who?.name ?? "صديقك",
      face,
      "تفاعلوا مع لحظتك",
    );
  }

  return { reacted: true };
}

/**
 * نتيجةُ الاستطلاع كما يراها القارئ (القاعدة ٢٨٩).
 *
 * الأعدادُ بعد التصويت أو لصاحبه وحده: من يرى النسبَ قبل أن يختار يتبع
 * الأغلبيّة. والرؤيةُ شرطُها شرطُ اللحظة — «غير موجودة» لمن لا يراها.
 */
export async function pollState(userId: string, momentId: string) {
  if (!(await canReachMoment(userId, momentId))) throw notFound("اللحظة غير موجودة");
  const moment = await prisma.moment.findUnique({
    where: { id: momentId },
    select: { authorId: true, pollOptions: true, pollEndsAt: true },
  });
  if (!moment || moment.pollOptions.length === 0) throw notFound("لا استطلاع هنا");
  const closed = pollClosed(moment.pollEndsAt);

  const [mine, groups] = await Promise.all([
    prisma.pollVote.findUnique({
      where: { momentId_userId: { momentId, userId } },
      select: { choice: true },
    }),
    prisma.pollVote.groupBy({ by: ["choice"], where: { momentId }, _count: { _all: true } }),
  ]);

  const counts = moment.pollOptions.map(
    (_, index) => groups.find((row) => row.choice === index)?._count._all ?? 0,
  );
  // وبعد انتهائه النتيجةُ للجميع (القاعدة ٢٩٠).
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

/** انتهى؟ — `null` استطلاعٌ قبل المدّة لم تُصلحه الهجرة، فيبقى مفتوحاً. */
const pollClosed = (endsAt: Date | null) => endsAt !== null && endsAt.getTime() <= Date.now();

/** صوتٌ واحد لكلّ شخص، والضغطُ على خيارٍ آخر يبدّله. ولا يصوّت صاحبُه. */
export async function votePoll(userId: string, momentId: string, choice: number) {
  const moment = await assertCanInteract(userId, momentId);
  if (moment.authorId === userId) throw badRequest("لا تصوّت على استطلاعك");
  const row = await prisma.moment.findUnique({
    where: { id: momentId },
    select: { pollOptions: true, pollEndsAt: true },
  });
  if (!row || choice >= row.pollOptions.length) throw badRequest("الخيار غير موجود");
  // المنتهي لا يُصوَّت فيه ولا يُبدَّل صوتُه (القاعدة ٢٩٠).
  if (pollClosed(row.pollEndsAt)) throw badRequest("انتهى الاستطلاع");

  await prisma.pollVote.upsert({
    where: { momentId_userId: { momentId, userId } },
    create: { momentId, userId, choice },
    update: { choice },
  });
  return pollState(userId, momentId);
}

/** تعليق. */
/**
 * من يُشار إليه في تعليق (القاعدة ٣٨٧): معلّقو اللحظة وصاحبُها وحدهم — النافذةُ لا تعرض
 * غيرهم، والطلبُ يُرسَل بيد — ولا نفسُك، ولمن يرى اللحظة: إشارةٌ إلى من لا يراها تخبره
 * بما لم يُكتب له. والاسمُ مكتوبٌ في النصّ بعد «@»، فما مُحي منه لا يُشار إليه.
 */
async function mentionTargets(
  userId: string,
  momentId: string,
  authorId: string,
  body: string,
  wanted: string[],
  answersPrivate = false,
) {
  if (!wanted.length) return [];
  // «الإجاباتُ لي وحدي» (القاعدة ٤٨٤): المجيبُ لا يعرف غيرَه من المجيبين، فلا يُشير إلا إلى صاحب السؤال.
  const commenters =
    answersPrivate && userId !== authorId
      ? []
      : await prisma.comment.findMany({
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

/**
 * الردود (القاعدة ٤٦٦): من علّق على لحظةٍ يصله تنبيهٌ بكلّ تعليقٍ بعده — لا الكاتبُ نفسُه، ولا
 * صاحبُ اللحظة (وصله «تعليق جديد على لحظتك»)، ولا من أُشير إليه (وصله «أشار إليك»). ولمن ما
 * زال يرى اللحظة وحده (`canSeeMoment` — الحظرُ والجمهورُ فيه): تعليقُ غريبٍ عنه على لحظةٍ لم
 * تُكتب له خبرٌ عمّا لا يراه. كلُّ من علّق قبله بلا سقف، ولا ينتظره التعليق.
 */
async function notifyThread(
  userId: string,
  momentId: string,
  authorId: string,
  mentionIds: string[],
  name: string,
  body: string,
  image: string | null,
) {
  try {
    const skip = new Set([userId, authorId, ...mentionIds]);
    const rows = await prisma.comment.findMany({
      where: { momentId, userId: { notIn: [...skip] } },
      select: { userId: true },
      distinct: ["userId"],
    });
    const author = await prisma.user.findUnique({ where: { id: authorId }, select: { name: true } });
    for (const row of rows) {
      if (!(await canSeeMoment(row.userId, momentId))) continue;
      void push({
        userId: row.userId,
        kind: "REPLY",
        title: `تعليق جديد على لحظة ${author?.name ?? ""}`.trim(),
        body: `${name}: ${body.slice(0, 110)}`,
        path: `/m/${momentId}`,
        image,
      });
    }
  } catch (error) {
    console.error("[الردود]", error);
  }
}

export async function addComment(
  userId: string,
  momentId: string,
  body: string,
  stickerId?: string,
  mentions: string[] = [],
  replyTo?: string,
) {
  // الملصقُ يحلّ محلّ النصّ، و«ملصق» نصُّه لما لا يرسمه (القاعدة ٢٩١).
  // اللحظةُ أوّلاً: من لا يراها يُقال له «غير موجودة» قبل أيّ سؤالٍ عن الملصق.
  const moment = await assertCanInteract(userId, momentId);
  // القفلُ بيد صاحبها، ولا يُقفل عليه هو: يردّ على ما سبق القفل.
  if (moment.commentsLocked && moment.authorId !== userId) {
    throw forbidden("أقفل صاحبُ اللحظة التعليقات");
  }
  const sticker = stickerId ? await assertSticker(userId, stickerId) : null;
  if (sticker) body = STICKER_TEXT;
  await guard(body);

  const text = body.trim().slice(0, 500);
  const mentionIds = sticker
    ? []
    : await mentionTargets(userId, momentId, moment.authorId, text, mentions, moment.answersPrivate);
  /*
    الردُّ المقتبِس (القاعدة ٥٢٤): يجلس تحت تعليق من أُشير إليه. يُقبل إن كان التعليقُ على اللحظة
    نفسها وكاتبُه ممّن أُشير إليهم فعلاً — وإلّا كتب التعليقُ في آخر القائمة كما كان، بلا خطأ.
  */
  const target = replyTo
    ? await prisma.comment.findFirst({ where: { id: replyTo, momentId }, select: { id: true, userId: true } })
    : null;
  const replyToId = target && mentionIds.includes(target.userId) ? target.id : null;
  const comment = await prisma.comment.create({
    data: { momentId, userId, body: text, stickerId: sticker, mentionIds, replyToId },
    select: {
      id: true,
      body: true,
      ...COMMENT_EXTRA,
      sticker: { select: { mediaId: true } },
      createdAt: true,
      user: {
        select: {
          id: true,
          name: true,
          isPlus: true,
          avatarMediaId: true,
          tag: { select: { name: true, bg: true, fg: true } },
          // الإطارُ والتشارم مع صورة المعلّق كما في كلّ مكانٍ تظهر فيه صورته.
          frame: { select: { spec: true, mediaId: true, frameHole: true, fit: true } },
          charm: { select: { spec: true, mediaId: true, fit: true } },
        },
      },
    },
  });

  const muted = new Set(
    (await prisma.momentMute.findMany({ where: { momentId }, select: { userId: true } })).map((row) => row.userId),
  );
  if (moment.authorId !== userId && !muted.has(moment.authorId)) {
    void push({
      userId: moment.authorId,
      kind: "COMMENT",
      title: `${comment.user.name} علّق على لحظتك`,
      ...(await momentGist(momentId).then((gist) => ({
        subtitle: gist.text ? `على ${gist.text}` : undefined,
        // الملصقُ صورتُه، وإلّا صورةُ اللحظة أو بطاقةُ مودها (القاعدة ٣٨٨ و٤٩٩).
        image: comment.sticker?.mediaId ?? gist.image ?? moment.mediaId,
      }))),
      body: comment.body.slice(0, 160),
      path: `/m/${momentId}`,
    });
  }
  // ومن أُشير إليه يصله تنبيهٌ بالتعليق — وصاحبُ اللحظة وصله تنبيهُ التعليق أعلاه فلا يُقرع مرّتين.
  const owner = mentionIds.length
    ? await prisma.user.findUnique({ where: { id: moment.authorId }, select: { name: true } })
    : null;
  for (const id of mentionIds) {
    if (id === moment.authorId) continue;
    void push({
      userId: id,
      kind: "TAG",
      title: `${comment.user.name} ذكرك في لحظة ${owner?.name ?? ""}`.trim(),
      body: comment.body.slice(0, 120),
      path: `/m/${momentId}`,
      image: comment.sticker?.mediaId ?? moment.mediaId,
    });
  }
  // إجابةٌ لصاحب السؤال وحده لا تُقرع لغيره من المجيبين (القاعدة ٤٨٤).
  if (!moment.answersPrivate) {
    void notifyThread(userId, momentId, moment.authorId, [...mentionIds, ...muted], comment.user.name, comment.body, comment.sticker?.mediaId ?? moment.mediaId);
  }

  return { ...comment, mentionIds };
}

/**
 * تعديلُ تعليق (القاعدة ٣١٩): لكاتبه وحده — صاحبُ اللحظة يحذف ولا يُعدّل كلامَ غيره.
 * والملصقُ لا يُعدَّل (القاعدة ٢٩١)، والكلماتُ تُفحص كالكتابة الأولى.
 */
export async function editComment(userId: string, commentId: string, body: string) {
  const comment = await prisma.comment.findUnique({
    where: { id: commentId },
    select: { userId: true, stickerId: true, momentId: true },
  });
  if (!comment) throw notFound("التعليق غير موجود");
  if (comment.userId !== userId) {
    if (!(await canSeeMoment(userId, comment.momentId))) throw notFound("التعليق غير موجود");
    throw forbidden("لا يُعدَّل تعليق غيرك");
  }
  if (comment.stickerId) throw badRequest("الملصق لا يُعدَّل");
  await guard(body);

  const saved = await prisma.comment.update({
    where: { id: commentId },
    data: { body: body.trim().slice(0, 500), editedAt: new Date() },
    select: { id: true, body: true, editedAt: true },
  });
  return { comment: saved };
}

/** حذف تعليق: لكاتبه ولصاحب اللحظة. */
export async function deleteComment(userId: string, commentId: string) {
  const comment = await prisma.comment.findUnique({
    where: { id: commentId },
    select: { userId: true, moment: { select: { authorId: true } } },
  });
  if (!comment) throw notFound("التعليق غير موجود");
  if (comment.userId !== userId && comment.moment.authorId !== userId) {
    throw forbidden("لا تُحذف تعليق غيرك");
  }

  await prisma.comment.delete({ where: { id: commentId } });
  return { ok: true };
}

/** «شافها»: مرّةً واحدة لكل شخص، وبصمتٍ إن لم يكن يراها. */
export async function markSeen(userId: string, momentId: string) {
  if (!(await canSeeMoment(userId, momentId))) return { ok: true };

  await prisma.view.upsert({
    where: { momentId_userId: { momentId, userId } },
    create: { momentId, userId },
    update: {},
  });
  return { ok: true };
}

/** «شافها» لدفعةٍ ممّا مرّ على الشاشة — الخطّ الزمنيّ لا يُفتح لحظةً لحظة. */
export async function markSeenMany(userId: string, ids: string[]) {
  for (const id of [...new Set(ids)].slice(0, 50)) await markSeen(userId, id);
  return { ok: true };
}

/**
 * لوحةُ صاحب اللحظة: من شاهدها ومن تفاعل منهم وبماذا، وقفلُ التعليقات.
 *
 * لصاحبها وحده، ولغيره «غير موجودة» (القاعدة ٢٣ب). والمشاهدُ هو من مرّت
 * اللحظةُ على شاشته — وصاحبُها لا يُعدّ من مشاهديه. ومن تفاعل ولم تُسجَّل
 * مشاهدتُه (نسخةٌ قديمة لا ترسلها) يُعدّ مشاهداً: التفاعلُ دليلُ الرؤية.
 */
export async function audience(userId: string, momentId: string) {
  const moment = await prisma.moment.findUnique({
    where: { id: momentId },
    select: { authorId: true, commentsLocked: true },
  });
  if (!moment || moment.authorId !== userId) throw notFound("اللحظة غير موجودة");

  const person = {
    id: true,
    name: true,
    avatarMediaId: true,
    // بلا تشارم: ركنُ الوجه هنا لشارة التفاعل (القاعدة ٤٧).
    frame: { select: { spec: true, mediaId: true, frameHole: true, fit: true } },
  } as const;

  const [views, reactions] = await Promise.all([
    prisma.view.findMany({
      where: { momentId, userId: { not: userId } },
      orderBy: { seenAt: "desc" },
      take: 300,
      select: { seenAt: true, user: { select: person } },
    }),
    prisma.reaction.findMany({
      where: { momentId, userId: { not: userId } },
      orderBy: { createdAt: "desc" },
      select: { kind: true, emoji: true, createdAt: true, user: { select: person } },
    }),
  ]);

  const seen = new Set(views.map((v) => v.user.id));
  // من تفاعل أوّلاً، ثمّ من شاهد بلا تفاعل — الأحدثُ أوّلاً في كلٍّ.
  const people = [
    ...reactions.map((r) => ({ user: r.user, reaction: { kind: r.kind, emoji: r.emoji } })),
    ...views
      .filter((v) => !reactions.some((r) => r.user.id === v.user.id))
      .map((v) => ({ user: v.user, reaction: null })),
  ];
  const count = seen.size + reactions.filter((r) => !seen.has(r.user.id)).length;

  return { commentsLocked: moment.commentsLocked, views: count, people };
}

/** قفلُ التعليقات وفتحُها — لصاحب اللحظة وحده. */
export async function lockComments(userId: string, momentId: string, locked: boolean) {
  const done = await prisma.moment.updateMany({
    where: { id: momentId, authorId: userId },
    data: { commentsLocked: locked },
  });
  if (done.count === 0) throw notFound("اللحظة غير موجودة");
  return { commentsLocked: locked };
}

/**
 * أفضلُ إجابة (القاعدة ٥٣٧): صاحبُ السؤال يثبّت إجابةً فتظهر تحت السؤال في الخطّ، ويصل صاحبَها
 * «اختار فلان إجابتك». إجابتُه هو لا تُختار، والإجابةُ من السؤال نفسه. و`null` يرفع الاختيار.
 */
export async function setBestAnswer(userId: string, momentId: string, commentId: string | null) {
  const moment = await prisma.moment.findFirst({
    where: { id: momentId, authorId: userId, kind: "QUESTION" },
    select: { id: true, bestAnswerId: true, text: true, author: { select: { name: true } } },
  });
  if (!moment) throw notFound("السؤال غير موجود");
  if (!commentId) {
    await prisma.moment.update({ where: { id: momentId }, data: { bestAnswerId: null } });
    return { bestAnswerId: null };
  }
  const comment = await prisma.comment.findFirst({
    where: { id: commentId, momentId },
    select: { id: true, userId: true },
  });
  if (!comment) throw notFound("الإجابة غير موجودة");
  if (comment.userId === userId) throw badRequest("اختر إجابةً من غيرك");
  await prisma.moment.update({ where: { id: momentId }, data: { bestAnswerId: comment.id } });
  if (moment.bestAnswerId !== comment.id) {
    void push({
      userId: comment.userId,
      kind: "COMMENT",
      title: `${moment.author.name} اختار إجابتك أفضل إجابة`,
      body: (moment.text ?? "").slice(0, 120),
      path: `/m/${momentId}`,
    });
  }
  return { bestAnswerId: comment.id };
}

/* ─────────────── تفاعلُ التعليق (القاعدة ٥٢٤) ─────────────── */

/** التعليقُ كما يقرؤه القارئ — شرطُ اللحظة و«الإجاباتُ لي وحدي» معاً، وإلّا «غير موجود». */
async function readableComment(userId: string, commentId: string) {
  const comment = await prisma.comment.findFirst({
    where: { id: commentId, ...answersFor(userId) },
    select: { id: true, userId: true, momentId: true, body: true },
  });
  if (!comment || !(await canReachMoment(userId, comment.momentId))) throw notFound("التعليق غير موجود");
  return comment;
}

/**
 * تفاعلٌ واحدٌ لكلّ شخصٍ على التعليق بأنواع تفاعل اللحظة، والضغطُ على نفسه يلغيه. الإيموجي الحرّ
 * لآثار+ كما على اللحظة. وكاتبُ التعليق يُنبَّه بتفاعله ما لم يكن هو المتفاعل.
 */
export async function reactComment(userId: string, commentId: string, input: { kind: string; emoji?: string }) {
  const comment = await readableComment(userId, commentId);
  await assertCanInteract(userId, comment.momentId);
  if (input.kind === "SLEEPY") throw badRequest("هذا التفاعل لم يعد متاحاً");
  if (input.kind === "CUSTOM") {
    const me = await prisma.user.findUnique({ where: { id: userId }, select: { isPlus: true } });
    if (!me?.isPlus) throw forbidden("الإيموجي الحر لمشتركي آثار+");
    if (!input.emoji) throw badRequest("اختر رمزاً");
  }
  const emoji = input.kind === "CUSTOM" ? (input.emoji ?? null) : null;
  const existing = await prisma.commentReaction.findUnique({
    where: { commentId_userId: { commentId, userId } },
    select: { id: true, kind: true, emoji: true },
  });
  if (existing && existing.kind === input.kind && existing.emoji === emoji) {
    await prisma.commentReaction.delete({ where: { id: existing.id } });
  } else {
    await prisma.commentReaction.upsert({
      where: { commentId_userId: { commentId, userId } },
      create: { commentId, userId, kind: input.kind as never, emoji },
      update: { kind: input.kind as never, emoji },
    });
    if (!existing && comment.userId !== userId) {
      // الجرسُ لا يؤخّر الردّ: من ضغط ينتظر تفاعلَه لا اسمَه.
      const face = input.kind === "CUSTOM" ? (emoji ?? "") : (REACTION_EMOJI[input.kind] ?? "");
      void prisma.user
        .findUnique({ where: { id: userId }, select: { name: true } })
        .then((who) =>
          pushBatched(
            `cr:${comment.userId}:${commentId}`,
            {
              userId: comment.userId,
              kind: "REACTION",
              title: `${who?.name ?? "صديقك"} تفاعل مع تعليقك ${face}`.trim(),
              body: comment.body.slice(0, 120),
              path: `/m/${comment.momentId}`,
            },
            who?.name ?? "صديقك",
            face,
            "تفاعلوا مع تعليقك",
          ),
        )
        .catch(() => undefined);
    }
  }
  const reactions = await prisma.commentReaction.findMany({
    where: { commentId },
    orderBy: { createdAt: "asc" },
    select: { kind: true, emoji: true, userId: true },
  });
  return { reactions };
}

/** من تفاعل مع التعليق — لنافذته بتبويباتها. */
export async function commentReactors(userId: string, commentId: string) {
  await readableComment(userId, commentId);
  const blocked = await blockedWith(userId);
  const rows = await prisma.commentReaction.findMany({
    where: { commentId, userId: { notIn: blocked } },
    orderBy: { createdAt: "asc" },
    select: {
      kind: true,
      emoji: true,
      user: { select: { id: true, name: true, avatarMediaId: true, frame: { select: { spec: true, mediaId: true, frameHole: true, fit: true } } } },
    },
  });
  return { people: rows.map((row) => ({ ...row.user, reaction: { kind: row.kind, emoji: row.emoji }, commented: false })) };
}

/* ─────────────── المفضّلة وكتمُ اللحظة (القاعدة ٥٢٥) ─────────────── */

/** حفظُ لحظةٍ في المفضّلة أو نزعُها — لمن يراها. والنزعُ يمضي ولو لم يعد يراها. */
export async function saveMoment(userId: string, momentId: string, on: boolean) {
  if (!on) {
    await prisma.momentSave.deleteMany({ where: { userId, momentId } });
    return { saved: false };
  }
  if (!(await canReachMoment(userId, momentId))) throw notFound("اللحظة غير موجودة");
  await prisma.momentSave.upsert({
    where: { userId_momentId: { userId, momentId } },
    create: { userId, momentId },
    update: {},
  });
  return { saved: true };
}

/** كتمُ تنبيه الردود والتفاعل على لحظةٍ بعينها — لمن يراها. */
export async function muteMoment(userId: string, momentId: string, on: boolean) {
  if (!on) {
    await prisma.momentMute.deleteMany({ where: { userId, momentId } });
    return { muted: false };
  }
  if (!(await canReachMoment(userId, momentId))) throw notFound("اللحظة غير موجودة");
  await prisma.momentMute.upsert({
    where: { userId_momentId: { userId, momentId } },
    create: { userId, momentId },
    update: {},
  });
  return { muted: true };
}

/** حالُ اللحظة لقائمة «…»: في المفضّلة؟ مكتومة؟ */
export async function momentFlags(userId: string, momentId: string) {
  if (!(await canReachMoment(userId, momentId))) throw notFound("اللحظة غير موجودة");
  const [saved, muted] = await Promise.all([
    prisma.momentSave.findUnique({ where: { userId_momentId: { userId, momentId } }, select: { id: true } }),
    prisma.momentMute.findUnique({ where: { userId_momentId: { userId, momentId } }, select: { id: true } }),
  ]);
  return { saved: Boolean(saved), muted: Boolean(muted) };
}
