import { Prisma, prisma, type MomentKind } from "@athar/db";
import { GAME_SELECT, viewGame } from "./games";
import { knownWhere } from "../lib/client-kinds";
import { fullRatio } from "@athar/shared";
import { forbidden, notFound } from "../lib/errors";
import { blockedWith, canReachMoment, moderatorReach, visibleWhere } from "./visibility";

/**
 * شكل اللحظة كما يقرؤها الموبايل.
 *
 * مسطّحٌ لا متداخل: الشاشة تقرأ `author.name` لا
 * `author.profile.display.name`، وكل حقلٍ لا تعرضه شاشةٌ لا يُرسل — فبايتاتُ
 * الشبكة على جوّالٍ في مصعد ليست مجانية.
 */
/**
 * ما يزيد كلَّ تعليقٍ (القاعدة ٥٢٤): الردُّ يجلس تحت تعليق من أُشير إليه مقتبِساً منه، والتفاعلُ عليه
 * أنواعُه وأصحابُه (`userId`) فتُعدّ الوجوهُ ويُعرف تفاعلُ القارئ. وجوّالٌ قديمٌ يتجاهل الحقول.
 */
export const COMMENT_EXTRA = {
  replyToId: true,
  replyTo: { select: { id: true, body: true, user: { select: { id: true, name: true } } } },
  reactions: { select: { kind: true, emoji: true, userId: true }, orderBy: { createdAt: "asc" as const } },
} as const;

const shape = {
  id: true,
  kind: true,
  text: true,
  placeName: true,
  placeCity: true,
  // للخرائط (القاعدة ٢١١): لا تُحفظ إلا و«إظهار موقعي» مفتوح.
  lat: true,
  lng: true,
  musicTitle: true,
  musicArtist: true,
  musicUrl: true,
  musicThumb: true,
  imageSpec: true,
  photoX: true,
  photoY: true,
  mediaId: true,
  // مقطعُ اللحظة و`mediaId` غلافُه (القاعدة ٤٣٤).
  videoId: true,
  // لحظةُ آثار+ بنسبتها (القاعدة ٤٧٤) — تُسطَّح `ratio` من أبعاد صورتها أو غلاف مقطعها.
  fullFrame: true,
  media: { select: { width: true, height: true } },
  // الصورُ بعد الأولى (القاعدة ٣٤٣) — تُسطَّح `morePhotos`.
  photos: { select: { mediaId: true, videoId: true, x: true, y: true }, orderBy: { position: "asc" } },
  commentsLocked: true,
  // ذكرى شاركها صاحبُها، وملخّصُ سنة (القاعدة ٢٣٥).
  memoryOf: true,
  recapYear: true,
  // خياراتُ استطلاع المشرف — والأعدادُ من `/poll` (القاعدة ٢٨٩).
  pollOptions: true,
  pollEndsAt: true,
  // «عُدّلت» (القاعدة ٣١٩).
  editedAt: true,
  // ملصقُ اللحظة (القاعدة ٥٦٧): رسمُه، ونصُّها «ملصق» لنسخةٍ قديمة.
  sticker: { select: { mediaId: true } },
  // «خاصة»: من يرى اللحظة يُقال له إنّها لم تُوجَّه إلى الدائرة كلّها.
  audience: true,
  // المودُ (القاعدة ٤٨٤) بإيموجيه واسمه ولونه وصورته، و«الإجاباتُ لي وحدي» للسؤال.
  mood: { select: { id: true, emoji: true, name: true, color: true, mediaId: true } },
  answersPrivate: true,
  // اللعبةُ بحالها (القاعدة ٥٤١) — البطاقةُ ترسمها ثمّ تسأل `/v1/games/:id` ما دامت تُلعب.
  game: { select: GAME_SELECT },
  // أفضلُ إجابة (القاعدة ٥٣٧) — تُحجب في `withFaces` عمّن لا يقرأ الإجابات بعد.
  bestAnswer: {
    select: {
      id: true,
      body: true,
      stickerId: true,
      user: { select: { id: true, name: true, avatarMediaId: true, frame: { select: { spec: true, mediaId: true, frameHole: true, fit: true } } } },
    },
  },
  createdAt: true,
  author: {
    select: {
      id: true,
      name: true,
      isPlus: true,
      isLite: true,
      avatarMediaId: true,
      frame: { select: { spec: true, mediaId: true, frameHole: true, fit: true } },
      charm: { select: { spec: true, mediaId: true, fit: true } },
      tag: { select: { name: true, bg: true, fg: true } },
    },
  },
  tags: { select: { user: { select: { id: true, name: true } } } },
  /*
     التفاعلاتُ بسقف: لحظةٌ في دائرةٍ ممتلئة قد تحمل مئةً وخمسين، وعشرون
     لحظةً في الصفحة تعني ثلاثة آلاف صفٍّ في كلّ تمريرة. والصفُّ يُمرَّر
     أفقياً بلا عدد (القاعدة ٤٤٩)، فأربعون تكفيه — **وتفاعلُ القارئ يُلحق
     دائماً** (`ownReactions`): كان خارج الاثني عشر في لحظةٍ مزدحمة، فيرى
     الزرُّ «لم يتفاعل» ويُقرأ الوجهُ نفسُه ضغطةً تنزعه — «رفض التفاعل».
  */
  reactions: {
    select: {
      userId: true,
      kind: true,
      emoji: true,
      user: { select: { name: true, avatarMediaId: true } },
    },
    // بترتيب التفاعل: أوّلُ من تفاعل أوّلُ الصفّ من اليمين (القاعدة ٤٥٠).
    orderBy: { createdAt: "asc" },
    take: 40,
  },
  comments: {
    select: {
      id: true,
      body: true,
      // ملصقُ التعليق (القاعدة ٢٩١).
      sticker: { select: { mediaId: true } },
      createdAt: true,
      editedAt: true,
      // من أُشير إليه (القاعدة ٣٨٧) — الشاشةُ ترسم «@الاسم» رابطاً إلى ملفّه.
      mentionIds: true,
      ...COMMENT_EXTRA,
      user: {
        select: {
          id: true,
          name: true,
          isPlus: true,
          isLite: true,
          avatarMediaId: true,
          tag: { select: { name: true, bg: true, fg: true } },
          // الإطارُ والتشارم مع صورة المعلّق كما في كلّ مكانٍ تظهر فيه صورته.
          frame: { select: { spec: true, mediaId: true, frameHole: true, fit: true } },
          charm: { select: { spec: true, mediaId: true, fit: true } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
    take: 3,
  },
  _count: { select: { views: true, comments: true, reactions: true } },
} as const;

/**
 * التعليقاتُ التي يقرؤها القارئ (القاعدة ٤٨٤): كلُّها، إلّا على سؤالٍ «إجاباتُه لصاحبه وحده» —
 * فهناك يقرأ صاحبُ السؤال الكلَّ، وكلُّ مجيبٍ ما كتبه هو وما أُشير إليه فيه. شرطٌ في
 * الاستعلام لا تصفيةٌ بعده: لا تخرج إجابةٌ من الخادم إلى من لا يقرؤها.
 */
export function answersFor(userId: string) {
  return {
    OR: [
      // وإجاباتُ السؤال تُقرأ بعد أن تجيب (القاعدة ٥٣٧): لا يقلّد أحدٌ أحداً.
      { moment: { answersPrivate: false, kind: { not: "QUESTION" as const } } },
      { moment: { answersPrivate: false, comments: { some: { userId } } } },
      { moment: { authorId: userId } },
      { userId },
      { mentionIds: { has: userId } },
    ],
  };
}

/** شكلُ اللحظة لقارئٍ بعينه — تعليقاتُها بشرط `answersFor`. */
function shapeFor(userId: string) {
  // والعددُ بالشرط نفسه: «اقرأ ٣ تعليقات أخرى» على سؤالٍ لصاحبه وحده عددُ ما لا يراه القارئ.
  return {
    ...shape,
    comments: { ...shape.comments, where: answersFor(userId) },
    _count: { select: { views: true, reactions: true, comments: { where: answersFor(userId) } } },
  };
}

/**
 * يُسطّح ما ورد متداخلاً من Prisma.
 *
 * `tags` تأتي `{user:{…}}` و`reactions` تحمل `user` داخلها، والشاشة تقرأ
 * شخصاً لا غلافاً حوله. التسطيح هنا مرّةً أوفر من تكراره في كل شاشة.
 */
/** نسبةُ إطار صورة اللحظة من ملفّها: بين ٣:٤ والمربّع، و`null` بلا أبعاد فيبقى إطارُ الجهاز. */
function momentRatio(width: number | null | undefined, height: number | null | undefined): number | null {
  if (!width || !height) return null;
  return Math.min(1, Math.max(3 / 4, width / height));
}

function flatten<T extends Row>(row: T, viewerId: string) {
  const { tags, reactions, photos, fullFrame, media, game, ...rest } = row as T & { game?: Parameters<typeof viewGame>[0] | null };
  return {
    ...rest,
    // اللعبةُ كما يراها القارئ (القاعدة ٥٤٣): حرفُ «إنسان حيوان جماد» وإجاباتُ غيره لا تخرج قبل وقتها.
    ...(game !== undefined ? { game: game ? viewGame(game, viewerId) : null } : {}),
    /*
      نسبةُ إطار الصورة والمقطع (القاعدة ٤٧٤): لحظةُ آثار+ بنسبة ملفّها، وغيرُها `null` فيبقى
      المربّع. وجوّالٌ قديمٌ لا يقرؤها يرسمها مربّعاً بموضعها — الوسط، فملفُّها لم يُقصّ.
    */
    // وصورُ اللحظة ومقطعُها بنسبة ملفّها بين ٣:٤ قائماً والمربّع (القاعدة ٥٣٨): الجديدُ قائم، والقديمُ مربّعٌ كما نُشر.
    ratio: fullFrame ? fullRatio(media?.width, media?.height) : momentRatio(media?.width, media?.height),
    morePhotos: (photos ?? []).map((photo) => photo.mediaId),
    // موضعُ كلٍّ منها (القاعدة ٣٤٨) — حقلٌ موازٍ فلا يتغيّر شكلُ `morePhotos` على جوّالٍ قديم.
    morePhotoPos: (photos ?? []).map((photo) => ({ x: photo.x ?? 50, y: photo.y ?? 50 })),
    // مقطعٌ في موضعه بين الصور (القاعدة ٥٤٢) — `morePhotos` غلافُه، فيراه الجوّالُ القديم صورة.
    moreVideos: (photos ?? []).map((photo) => photo.videoId ?? null),
    tags: tags.map((t) => t.user),
    // `mine` تُحسب هنا: الشاشة لا تعرف من القارئ إلا بسؤالٍ آخر، وزرُّ
    // التفاعل يحتاجها في كل لحظةٍ يرسمها.
    reactions: reactions.map(({ user, ...r }) => ({
      ...r,
      ...user,
      mine: r.userId === viewerId,
    })),
  };
}

type Row = {
  fullFrame?: boolean;
  media?: { width: number | null; height: number | null } | null;
  photos?: { mediaId: string; videoId?: string | null; x?: number; y?: number }[];
  tags: { user: { id: string; name: string } }[];
  reactions: { userId: string; kind: string; emoji: string | null; user: { name: string; avatarMediaId: string | null } }[];
};

/**
 * تفاعلُ القارئ في كلّ لحظة — يُلحق بأوّل القائمة إن قصّها السقف (القاعدة ٤٤٩).
 * استعلامٌ واحد للصفحة كلّها لا لكلّ لحظة.
 */
async function ownReactions<T extends Row & { id: string }>(rows: T[], viewerId: string): Promise<T[]> {
  const missing = rows.filter((row) => !row.reactions.some((r) => r.userId === viewerId)).map((row) => row.id);
  if (missing.length === 0) return rows;
  const mine = await prisma.reaction.findMany({
    where: { userId: viewerId, momentId: { in: missing } },
    select: { momentId: true, userId: true, kind: true, emoji: true, user: { select: { name: true, avatarMediaId: true } } },
  });
  if (mine.length === 0) return rows;
  const byMoment = new Map(mine.map(({ momentId, ...reaction }) => [momentId, reaction]));
  return rows.map((row) => {
    const own = byMoment.get(row.id);
    return own ? { ...row, reactions: [own, ...row.reactions] } : row;
  });
}

/**
 * وجوهُ اللحظة في صفّين (القاعدة ٥٢٦): من تفاعل بوجهه، ثمّ من علّق بلا تفاعل بفقاعة التعليق، ثمّ من
 * شاهد بلا شيء — **للجميع لا لصاحبها وحده** — بقرار المالك، ونقضاً لما في ٢٠٢. ثلاثةَ عشر في البطاقة
 * و`people` عددُهم كلّهم لـ«+N». والمحجوبُ في الاتجاهين خارجها، وصاحبُها لا يُعدّ من وجوه لحظته.
 * وفي سؤالٍ «إجاباتُه لصاحبه وحده» لا يُقال لغيره من أجاب: المجيبُ وجهٌ بلا فقاعة.
 */
export type Face = {
  id: string;
  name: string;
  avatarMediaId: string | null;
  frame: { spec: string; mediaId: string | null; frameHole: number | null; fit: string | null } | null;
  reaction: { kind: string; emoji: string | null } | null;
  commented: boolean;
};
const FACE_COUNT = 13;

type Touch = { momentId: string; userId: string; kind: string | null; emoji: string | null; src: number; at: Date };

async function touchesOf(momentIds: string[]): Promise<Touch[]> {
  if (!momentIds.length) return [];
  return prisma.$queryRaw<Touch[]>`
    SELECT r."momentId", r."userId", r.kind::text AS kind, r.emoji, 0 AS src, r."createdAt" AS at
      FROM "Reaction" r WHERE r."momentId" IN (${Prisma.join(momentIds)})
    UNION ALL
    SELECT c."momentId", c."userId", NULL, NULL, 1, MIN(c."createdAt")
      FROM "Comment" c WHERE c."momentId" IN (${Prisma.join(momentIds)}) GROUP BY c."momentId", c."userId"
    UNION ALL
    SELECT v."momentId", v."userId", NULL, NULL, 2, v."seenAt"
      FROM "View" v WHERE v."momentId" IN (${Prisma.join(momentIds)})`;
}

const FACE_USER = {
  id: true,
  name: true,
  avatarMediaId: true,
  frame: { select: { spec: true, mediaId: true, frameHole: true, fit: true } },
} as const;

/** يرتّب من لمس لحظةً: التفاعلُ أوّلاً بترتيبه، فالتعليقُ، فالمشاهدةُ الأحدث. */
function orderTouches(rows: Touch[], skip: Set<string>, hideAnswers: boolean) {
  const by = new Map<string, { reaction: { kind: string; emoji: string | null } | null; reactAt: number; commentAt: number; seenAt: number }>();
  for (const row of rows) {
    if (skip.has(row.userId)) continue;
    const one = by.get(row.userId) ?? { reaction: null, reactAt: 0, commentAt: 0, seenAt: 0 };
    const at = new Date(row.at).getTime();
    if (row.src === 0 && row.kind) {
      one.reaction = { kind: row.kind, emoji: row.emoji };
      one.reactAt = at;
    } else if (row.src === 1) one.commentAt = at;
    else one.seenAt = at;
    by.set(row.userId, one);
  }
  const rank = (one: { reaction: unknown; commentAt: number }) => (one.reaction ? 0 : one.commentAt && !hideAnswers ? 1 : 2);
  return [...by.entries()]
    .sort(([, a], [, b]) => {
      const ra = rank(a);
      const rb = rank(b);
      if (ra !== rb) return ra - rb;
      if (ra === 0) return a.reactAt - b.reactAt;
      if (ra === 1) return a.commentAt - b.commentAt;
      return Math.max(b.seenAt, b.commentAt) - Math.max(a.seenAt, a.commentAt);
    })
    .map(([userId, one]) => ({ userId, reaction: one.reaction, commented: Boolean(one.commentAt) && !hideAnswers }));
}

/** وجوهُ صفحةٍ من اللحظات بثلاثة استعلامات لا بثلاثةٍ لكلّ لحظة. */
type Asked = { kind?: string; answersPrivate?: boolean; bestAnswer?: { user: { id: string } } | null };
async function withFaces<T extends { id: string; author: { id: string }; answersPrivate?: boolean }>(
  moments: T[],
  viewerId: string,
): Promise<(T & { faces: Face[]; people: number; saved: boolean; savers: number; answers?: number; answerLocked?: boolean })[]> {
  if (!moments.length) return [];
  const [touches, blocked, saves, counts] = await Promise.all([
    touchesOf(moments.map((m) => m.id)),
    blockedWith(viewerId),
    // في مفضّلة القارئ؟ (القاعدة ٥٢٥) — لزرّ الحفظ في أسفل البطاقة.
    prisma.momentSave.findMany({ where: { userId: viewerId, momentId: { in: moments.map((m) => m.id) } }, select: { momentId: true } }),
    // كم حفظها — عددٌ بلا أسماء، للجميع (القاعدة ٥٤٦).
    prisma.momentSave.groupBy({ by: ["momentId"], where: { momentId: { in: moments.map((m) => m.id) } }, _count: { _all: true } }),
  ]);
  const savedIds = new Set(saves.map((row) => row.momentId));
  const saversOf = new Map(counts.map((row) => [row.momentId, row._count._all]));
  const byMoment = new Map<string, Touch[]>();
  for (const row of touches) (byMoment.get(row.momentId) ?? byMoment.set(row.momentId, []).get(row.momentId)!).push(row);
  const ordered = moments.map((moment) =>
    orderTouches(byMoment.get(moment.id) ?? [], new Set([moment.author.id, ...blocked]), Boolean(moment.answersPrivate) && moment.author.id !== viewerId),
  );
  const ids = [...new Set(ordered.flatMap((list) => list.slice(0, FACE_COUNT).map((one) => one.userId)))];
  const users = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: FACE_USER }) : [];
  const userById = new Map(users.map((user) => [user.id, user]));
  return moments.map((moment, index) => {
    const list = ordered[index]!;
    const faces = list.slice(0, FACE_COUNT).flatMap((one) => {
      const user = userById.get(one.userId);
      return user ? [{ ...user, reaction: one.reaction, commented: one.commented }] : [];
    });
    const out = { ...moment, faces, people: list.length, saved: savedIds.has(moment.id), savers: saversOf.get(moment.id) ?? 0 };
    const asked = moment as T & Asked;
    if (asked.kind !== "QUESTION") return out;
    /*
      السؤال (القاعدة ٥٣٧): كم أجاب، وهل القارئُ لم يُجب بعد فالإجاباتُ مغطّاةٌ عنه.
      وأفضلُ إجابة إجابةٌ كغيرها: لا تخرج لمن لا يقرأ الإجابات.
    */
    const rows = byMoment.get(moment.id) ?? [];
    const answers = rows.filter((row) => row.src === 1 && row.userId !== moment.author.id).length;
    const mine = moment.author.id === viewerId;
    const answered = rows.some((row) => row.src === 1 && row.userId === viewerId);
    const answerLocked = !mine && !asked.answersPrivate && !answered;
    const best = asked.bestAnswer ?? null;
    const showBest = best && (mine || (!asked.answersPrivate && answered) || best.user.id === viewerId);
    return { ...out, answers, answerLocked, bestAnswer: showBest ? best : null };
  });
}

/** كلُّ من لمس اللحظة لنافذة الوجوه (القاعدة ٥٢٦) — لمن يراها، و«غير موجودة» لغيره. */
export async function momentPeople(viewerId: string, momentId: string) {
  if (!(await canReachMoment(viewerId, momentId))) throw notFound("اللحظة غير موجودة");
  const moment = await prisma.moment.findUnique({ where: { id: momentId }, select: { authorId: true, answersPrivate: true } });
  if (!moment) throw notFound("اللحظة غير موجودة");
  const [touches, blocked] = await Promise.all([touchesOf([momentId]), blockedWith(viewerId)]);
  const list = orderTouches(touches, new Set([moment.authorId, ...blocked]), moment.answersPrivate && moment.authorId !== viewerId).slice(0, 1000);
  const users = await prisma.user.findMany({ where: { id: { in: list.map((one) => one.userId) } }, select: FACE_USER });
  const userById = new Map(users.map((user) => [user.id, user]));
  const people = list.flatMap((one) => {
    const user = userById.get(one.userId);
    return user ? [{ ...user, reaction: one.reaction, commented: one.commented }] : [];
  });
  return { people, total: people.length };
}

/** صفحةٌ بمؤشّر: نقرأ واحدةً زائدة لنعرف أثمّة تالٍ، ولا نعدّ الكلّ. */
async function page<T extends Row & { id: string }>(rows: T[], limit: number, viewerId: string) {
  const more = rows.length > limit;
  const flat = (await ownReactions(more ? rows.slice(0, limit) : rows, viewerId)).map((row) => flatten(row, viewerId));
  const moments = await withFaces(flat as (typeof flat[number] & { id: string; author: { id: string }; answersPrivate?: boolean })[], viewerId);
  return { moments, nextCursor: more ? moments.at(-1)?.id : undefined };
}

/**
 * المؤشّر يُقصي نفسه: نبدأ بما بعده لا به.
 *
 * **والترتيبُ بالطابع وحده لا يكفي معه**: لحظتان في الطابع نفسه (وهو
 * حالُ البذرة، وحالُ من ينشر لحظتين في ثانية) تجعلان الصفحة التالية
 * تتخطّى إحداهما أو تُكرّرها — فيُضاف المعرّفُ ثانياً، وهو فريدٌ فيحسم
 * الترتيب دائماً.
 */
const cursorOf = (cursor?: string) => ({
  cursor: cursor ? { id: cursor } : undefined,
  skip: cursor ? 1 : 0,
});

/**
 * ما لا يرسمه جوّالٌ قديم يُحجب عنه (`unknownKinds` — القاعدة ٢٢٦). شرطٌ
 * يُضاف بـ`AND` لا يُدمج في شرط الرؤية فيكتب فوق حقلٍ فيه.
 */
const known = (hide: string[]) => knownWhere(hide) as Prisma.MomentWhereInput;

export type FeedMoment = Awaited<ReturnType<typeof timeline>>["moments"][number];

/**
 * الخط الزمني بصفحاتٍ بمؤشّر لا برقم صفحة.
 *
 * الترقيم بالرقم يكرّر لحظةً ويُسقط أخرى كلما نُشرت واحدةٌ أثناء التصفّح.
 * والمؤشّر هو معرّف آخر لحظةٍ قُرئت: ما بعده يأتي، ولو نُشر ألفٌ فوقه.
 */
export async function timeline(userId: string, options: { cursor?: string; limit: number }, hide: string[] = []) {
  const where = await visibleWhere(userId);

  const rows = await prisma.moment.findMany({
    where: { AND: [where, known(hide)] },
    select: shapeFor(userId),
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: options.limit + 1,
    ...cursorOf(options.cursor),
  });

  return page(rows, options.limit, userId);
}

/** المفضّلة (القاعدة ٥٢٥): ما حفظه القارئ، بشرط الرؤية فوقه — لحظةٌ لم يعد يراها لا تظهر ولو حُفظت. */
export async function savedTimeline(userId: string, options: { cursor?: string; limit: number }, hide: string[] = []) {
  const where = await visibleWhere(userId);
  const rows = await prisma.moment.findMany({
    where: { AND: [where, { saves: { some: { userId } } }, known(hide)] },
    select: shapeFor(userId),
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: options.limit + 1,
    ...cursorOf(options.cursor),
  });
  return page(rows, options.limit, userId);
}

/** اللحظات الخاصة: ما لم يُنشر للدائرة كلها. */
export async function privateTimeline(userId: string, options: { cursor?: string; limit: number }, hide: string[] = []) {
  const where = await visibleWhere(userId);

  const rows = await prisma.moment.findMany({
    where: { AND: [where, { audience: { not: "CIRCLE" } }, known(hide)] },
    select: shapeFor(userId),
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: options.limit + 1,
    ...cursorOf(options.cursor),
  });

  return page(rows, options.limit, userId);
}

/**
 * «آثارنا»: الأثرُ المشترك بين اثنين — **بقرار المالك** ما جمعهما بالإشارة
 * («مع فلان») وحدها: لحظةٌ كتبها أحدهما وأشار فيها إلى الآخر. وكان يدخلها
 * كلُّ تفاعلٍ وتعليق، فتصير «كلَّ ما مرّ عليه» لا «ما كنّا فيه معاً».
 * وشرط الرؤية يبقى فوق ذلك كلّه: `visibleWhere` هي الباب الوحيد.
 *
 * ومن ليس في دائرتك لا أثرَ معه: الخادم يمنع، لا الواجهة. وهي من مزايا
 * آثار+ — الخادمُ يمنعها عن غير المشترك كذلك.
 */
function involves(authorId: string, otherId: string) {
  return { AND: [{ authorId }, { tags: { some: { userId: otherId } } }] };
}

/**
 * ما يُعدّ أثراً مشتركاً (القاعدة ١٥٩): صورةٌ ومكانٌ وأغنيةٌ وخاطرة — لا
 * «أهديت فلان» ولا «أصبح صديق فلان» ولا النومُ والصحو. أسطرُ أحداثٍ تحمل
 * إشارةً لكنّها لا تقول شيئاً عمّا عاشاه معاً.
 */
export const TOGETHER_KINDS: MomentKind[] = ["PHOTO", "PLACE", "MUSIC", "THOUGHT"];

export async function togetherTimeline(userId: string, friendId: string) {
  const viewer = await prisma.user.findUnique({ where: { id: userId }, select: { isPlus: true } });
  if (!viewer?.isPlus) throw forbidden("«آثارنا» من مزايا آثار+");
  const { circleIds } = await import("./visibility");
  const ids = await circleIds(userId);
  if (!ids.includes(friendId)) throw notFound("لا يوجد هذا الحساب");

  const [visible, friendship] = await Promise.all([
    visibleWhere(userId),
    prisma.friendship.findFirst({
      where: {
        status: "ACCEPTED",
        OR: [
          { requesterId: userId, addresseeId: friendId },
          { requesterId: friendId, addresseeId: userId },
        ],
      },
      select: { createdAt: true },
    }),
  ]);

  const rows = await prisma.moment.findMany({
    where: {
      AND: [visible, { OR: [involves(userId, friendId), involves(friendId, userId)] }, { kind: { in: TOGETHER_KINDS } }],
    },
    select: shapeFor(userId),
    orderBy: { createdAt: "desc" },
    take: 80,
  });

  return {
    ...(await page(rows, rows.length, userId)),
    /** متى بدأ الأثر: تاريخ الصداقة. */
    since: friendship?.createdAt ?? null,
  };
}

/**
 * لحظةٌ بعينها.
 *
 * الشرط نفسه يُدمج هنا: «غير موجودة» لمن لا يراها — لا «غير مصرّح».
 * التفريق بينهما يقول للفضولي إنّ الشيء موجود.
 */
export async function momentById(userId: string, momentId: string) {
  // المشرفُ يفتح لحظةَ من لم يُضفه من ملفّه ليتفاعل ويعلّق (القاعدة ٣٦٩).
  const where = (await moderatorReach(userId, momentId)) ? {} : await visibleWhere(userId);

  const moment = await prisma.moment.findFirst({
    where: { id: momentId, ...where },
    select: {
      ...shape,
      comments: {
        select: shape.comments.select,
        where: answersFor(userId),
        orderBy: { createdAt: "asc" },
        take: 100,
      },
      // لحظةٌ واحدة تحمل تفاعلاتِها كلَّها: صفُّ الخطّ يجلبها حين يبلغ الإصبعُ آخرَه (القاعدة ٤٥٠).
      reactions: { ...shape.reactions, take: 1000 },
      _count: { select: { views: true, reactions: true, comments: { where: answersFor(userId) } } },
    },
  });
  if (!moment) throw notFound("اللحظة غير موجودة");
  const [own] = await ownReactions([moment], userId);
  const [faced] = await withFaces([flatten(own!, userId)], userId);
  return faced!;
}

/**
 * لحظاتٌ بأعيانها بشكل الخطّ الزمنيّ — للذكريات ومناسبات الصداقة وأكثرِ لحظةٍ
 * في السنة (القاعدة ٢٣٥). وشرطُ الرؤية فوقها كأيّ استعلام لحظات: معرّفٌ
 * جاء من حسابٍ لا يُجيز ما لا يراه القارئ.
 */
export async function momentsByIds(userId: string, ids: string[]) {
  if (ids.length === 0) return [];
  const where = await visibleWhere(userId);
  const rows = await prisma.moment.findMany({
    where: { AND: [where, { id: { in: ids } }] },
    select: shapeFor(userId),
  });
  const order = new Map(ids.map((id, index) => [id, index]));
  const flat = (await ownReactions(rows, userId))
    .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
    .map((row) => flatten(row, userId));
  return withFaces(flat, userId);
}

/** لحظات شخصٍ بعينه — بنفس شرط الرؤية. */
export async function momentsOf(
  userId: string,
  authorId: string,
  options: { cursor?: string; limit: number },
  hide: string[] = [],
) {
  /*
    والحساب المفتوح بابٌ ثانٍ ظاهرٌ كباب الإشراف: من يزوره يقرأ ما
    وُجّه إلى **الدائرة كلها** وحده — لا ما خُصّ به تصنيفٌ ولا أشخاصٌ
    بأعيانهم — فلا يُوسَّع `visibleWhere()` بثقبٍ يحمله كلُّ استعلام.
  */
  const author = await prisma.user.findUnique({
    where: { id: authorId },
    select: { isOpen: true },
  });

  // والحظر فوق الانفتاح: من حظره صاحبُ الحساب — أو حظره هو — لا يقرأه.
  // وصاحبُ الحساب المفتوح يقرأ لحظاتِه كلَّها: لحظتُه الخاصّة كانت تظهر في
  // الخطّ وتغيب عن «أنا» لأنّ هذا البابَ قصرَه على ما وُجّه إلى الدائرة.
  /*
    ومن أرسل إليّ طلبَ صداقةٍ معلّقاً بابٌ ثالثٌ مثلُه (القاعدة ٤٤٩) — **بقرار المالك**: طلبُه إذنٌ
    بأن يُرى ملفُّه، فأقرأ ما وجّهه إلى دائرته كلّها لأقبل أو أرفض. وبالرفض أو السحب يُغلق.
  */
  const asking =
    authorId !== userId &&
    Boolean(
      await prisma.friendship.findFirst({
        where: { status: "PENDING", requesterId: authorId, addresseeId: userId },
        select: { id: true },
      }),
    );
  const open =
    (author?.isOpen === true || asking) &&
    authorId !== userId &&
    !(await blockedWith(userId)).includes(authorId);

  const where = open ? { audience: "CIRCLE" as const } : await visibleWhere(userId);

  const rows = await prisma.moment.findMany({
    where: { AND: [where, { authorId }, known(hide)] },
    select: shapeFor(userId),
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: options.limit + 1,
    ...cursorOf(options.cursor),
  });

  return page(rows, options.limit, userId);
}

/**
 * لحظات شخصٍ كما يقرؤها **المشرف** — بلا شرط الرؤية.
 *
 * وهذا بابٌ ثانٍ قصداً لا توسعةٌ لـ`visibleWhere()`: القاعدة ٢٣ تقول إنّ
 * `visibleWhere()` البابُ الوحيد لقراءة اللحظات، وإضافةُ استثناءٍ داخلها
 * تجعل كلّ استعلامٍ في التطبيق يحمل ثقباً يُفتح بحقلٍ في صفّ القارئ.
 * فالثقب هنا وحده، ظاهرٌ باسمه، ولا يُنادى إلا من خلف `requireModerator`.
 *
 * ولا تفاعلَ فيه ولا تعليقَ يُكتب: المشرف يقرأ ليحكم، لا ليشارك.
 */
export async function moderatedMomentsOf(
  viewerId: string,
  authorId: string,
  options: { cursor?: string; limit: number },
) {
  // ممنوحُ اللوحة كلّها بلا صلاحية الإشراف (القاعدة ٥٧٩) يقرأ ما وُجّه إلى الدائرة كلّها أو «الكل ما عدا»
  // وحده: ما خُصّ به تصنيفٌ أو أشخاصٌ يبقى للإشراف الذي يحكم في بلاغ.
  const viewer = await prisma.user.findUnique({ where: { id: viewerId }, select: { role: true, canModerate: true } });
  const full = viewer?.role === "ADMIN" || viewer?.canModerate === true;
  const rows = await prisma.moment.findMany({
    where: full ? { authorId } : { authorId, audience: { in: ["CIRCLE", "EXCEPT"] } },
    select: shapeFor(viewerId),
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: options.limit + 1,
    ...cursorOf(options.cursor),
  });

  return page(rows, options.limit, viewerId);
}
