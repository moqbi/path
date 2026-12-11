import "server-only";
import { prisma } from "@/lib/db";
import { circleIds } from "@/lib/circle";
import { visibleWhere } from "@/lib/visibility";

/** شكل اللحظة في الخط الزمني — تستعمله صفحات الملف الشخصي أيضاً
 * فلا يختلف عرض اللحظة باختلاف الصفحة التي جاءت منها. */
export const momentShape = {
  id: true,
  kind: true,
  text: true,
  placeName: true,
  placeCity: true,
  musicTitle: true,
  musicArtist: true,
  musicUrl: true,
  musicThumb: true,
  imageSpec: true,
  photoX: true,
  photoY: true,
  mediaId: true,
  // مقطعٌ و`mediaId` غلافُه (القاعدة ٤٣٤).
  videoId: true,
  // الصورُ بعد الأولى (القاعدة ٣٤٣).
  photos: { select: { mediaId: true, videoId: true, x: true, y: true }, orderBy: { position: "asc" as const } },
  commentsLocked: true,
  // ذكرى شاركها صاحبُها، وملخّصُ سنة (القاعدة ٢٣٥).
  memoryOf: true,
  recapYear: true,
  // خياراتُ استطلاع المشرف — والأعدادُ من `pollState` (القاعدة ٢٨٩).
  pollOptions: true,
  // نوعُ اللعبة وحده (القاعدة ٥٤٣): الويبُ يقول ما هي ولا يرسم لوحتها.
  game: { select: { kind: true } },
  pollEndsAt: true,
  // «عُدّلت» (القاعدة ٣١٩).
  editedAt: true,
  // «خاصة»: من يرى اللحظة يُقال له إنّها لم تُوجَّه إلى الدائرة كلّها.
  audience: true,
  media: { select: { width: true, height: true } },
  // لحظةُ آثار+ بنسبة ملفّها (القاعدة ٤٧٤).
  fullFrame: true,
  lat: true,
  lng: true,
  createdAt: true,
  author: {
    select: {
      id: true,
      name: true,
      isPlus: true,
      avatarMediaId: true,
      frame: { select: { spec: true, mediaId: true, frameHole: true, fit: true } },
      charm: { select: { spec: true, mediaId: true, fit: true } },
      tag: { select: { name: true, bg: true, fg: true } },
    },
  },
  tags: { select: { user: { select: { id: true, name: true } } } },
  reactions: {
    select: {
      userId: true,
      kind: true,
      emoji: true,
      user: { select: { name: true, avatarMediaId: true } },
    },
  },
  // التعليقات تُعرض داخل الخط الزمني مباشرة، فلا حاجة لفتح اللحظة لقراءتها.
  comments: {
    select: {
      id: true,
      body: true,
      // ملصقُ التعليق (القاعدة ٢٩١).
      sticker: { select: { mediaId: true } },
      editedAt: true,
      // من أُشير إليه (القاعدة ٣٨٧).
      mentionIds: true,
      // الردُّ يجلس تحت ما ردّ عليه (القاعدة ٥٢٤).
      replyToId: true,
      // تفاعلُ التعليق (القاعدة ٥٢٤).
      reactions: { select: { kind: true, emoji: true, userId: true }, orderBy: { createdAt: "asc" } },
      createdAt: true,
      user: {
        select: {
          id: true,
          name: true,
          isPlus: true,
          avatarMediaId: true,
          frame: { select: { spec: true, mediaId: true, frameHole: true, fit: true } },
          charm: { select: { spec: true, mediaId: true, fit: true } },
          tag: { select: { name: true, bg: true, fg: true } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
    take: 3,
  },
  _count: { select: { views: true, comments: true } },
  // المود (القاعدة ٤٨٤): وجهُه واسمُه ولونُه وصورتُه.
  mood: { select: { id: true, emoji: true, name: true, color: true, mediaId: true } },
  answersPrivate: true,
  // أفضلُ إجابة (القاعدة ٥٣٧) — تُحجب في `withFaces` عمّن لا يقرأ الإجابات بعد.
  bestAnswer: { select: { id: true, body: true, stickerId: true, user: { select: { id: true, name: true, avatarMediaId: true } } } },
} as const;

/**
 * إجاباتُ «سؤالٍ لي وحدي» (القاعدة ٤٨٤) شرطٌ في الاستعلام لا في الشاشة — نسخةُ
 * `answersFor` في الخادم: لصاحب السؤال كلُّها، ولغيره ما كتبه أو أُشير إليه فيه.
 */
export function answersFor(userId: string) {
  return {
    OR: [
      // وإجاباتُ السؤال تُقرأ بعد أن تجيب (القاعدة ٥٣٧) — كالخادم.
      { moment: { answersPrivate: false, kind: { not: "QUESTION" as const } } },
      { moment: { answersPrivate: false, comments: { some: { userId } } } },
      { moment: { authorId: userId } },
      { userId },
      { mentionIds: { has: userId } },
    ],
  };
}

/** `momentShape` بتعليقاتٍ مصفّاةٍ لقارئها. */
export function shapeFor(userId: string) {
  // والعددُ بالشرط نفسه: عددُ إجاباتٍ لا يراها القارئ خبرٌ عنها.
  return {
    ...momentShape,
    comments: { ...momentShape.comments, where: answersFor(userId) },
    _count: { select: { views: true, comments: { where: answersFor(userId) } } },
  };
}

export type FeedMoment = Awaited<ReturnType<typeof timeline>>[number] & {
  /** وجوهُ اللحظة في صفّين و«+N» (القاعدة ٥٢٦) — من `withFaces` حيث تحملها الصفحة. */
  faces?: import("@/lib/faces").Face[];
  people?: number;
  /** في مفضّلة القارئ (القاعدة ٥٢٥). */
  saved?: boolean;
  /** كم حفظها (القاعدة ٥٤٦) — عددٌ بلا أسماء. */
  savers?: number;
};

/** الخط الزمني: لحظات الدائرة ولحظاتك، الأحدث أولاً. */
export async function timeline(userId: string) {
  return prisma.moment.findMany({
    where: await visibleWhere(userId),
    select: shapeFor(userId),
    orderBy: { createdAt: "desc" },
    take: 60,
  });
}

/**
 * «المفضلة» (القاعدة ٥٢٥) — نسخةُ `savedTimeline` في الخادم: ما حفظه صاحبُها **وما زال يراه**
 * (`visibleWhere`)، فلحظةٌ لم تعد تُرى لا تُعرض ولو حُفظت.
 */
export async function savedTimeline(userId: string) {
  const where = await visibleWhere(userId);
  return prisma.moment.findMany({
    where: { AND: [where, { saves: { some: { userId } } }] },
    select: shapeFor(userId),
    orderBy: { createdAt: "desc" },
    take: 60,
  });
}

/** اللحظات الخاصة: ما لم يُنشر للدائرة كلها — لي أو لمن اختارني. */
export async function privateTimeline(userId: string) {
  const where = await visibleWhere(userId);
  return prisma.moment.findMany({
    where: { ...where, audience: { not: "CIRCLE" } },
    select: shapeFor(userId),
    orderBy: { createdAt: "desc" },
    take: 60,
  });
}

export async function circleCount(userId: string): Promise<number> {
  return (await circleIds(userId)).length;
}

export async function momentById(id: string, viewerId: string) {
  return prisma.moment.findUnique({
    where: { id },
    select: {
      ...momentShape,
      /*
        صفحةُ اللحظة تقرأ تعليقاتها كلّها: الخطُّ الزمنيّ يعرض ثلاثةً
        ويقول «اقرأ ٧ تعليقات أخرى» — فكانت الصفحةُ تفتح على الثلاثة
        نفسها، لأنّ الشكلَ المشترك يأخذ ثلاثةً لا غير.
      */
      comments: { ...momentShape.comments, where: answersFor(viewerId), take: 100 },
      _count: { select: { views: true, comments: { where: answersFor(viewerId) } } },
      views: {
        select: { user: { select: { id: true, name: true } }, seenAt: true },
        orderBy: { seenAt: "desc" },
      },
    },
  });
}

/** لحظاتي كاملةً كما تُعرض في الخط الزمني — لتبويب «أنا». */
export async function myMoments(userId: string) {
  return prisma.moment.findMany({
    where: { authorId: userId },
    select: momentShape,
    orderBy: { createdAt: "desc" },
    take: 40,
  });
}

/** أرشيف المستخدم نفسه — كل شيء، بما فيه الحضور المنتهي. */
export async function archive(userId: string) {
  return prisma.moment.findMany({
    where: { authorId: userId },
    select: {
      id: true,
      kind: true,
      imageSpec: true,
      mediaId: true,
      createdAt: true,
      placeName: true,
    },
    orderBy: { createdAt: "desc" },
  });
}

/** لحظاتٌ بأعيانها بشكل الخطّ الزمنيّ وبشرط الرؤية — للذكريات وملخّص السنة. */
export async function momentsByIds(userId: string, ids: string[]) {
  if (ids.length === 0) return [];
  const rows = await prisma.moment.findMany({
    where: { AND: [await visibleWhere(userId), { id: { in: ids } }] },
    select: momentShape,
  });
  const order = new Map(ids.map((id, index) => [id, index]));
  return rows.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
}
