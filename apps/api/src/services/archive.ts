import { momentsByIds } from "./feed";
import { prisma } from "@athar/db";
import { TIER_SELECT, tierOf } from "./lite";
import { bookSkinOf, cleanBookPrefs, DEFAULT_BOOK_PREFS, storeCoverId, type BookPrefs, type BookSkin } from "@athar/shared";
import { badRequest, forbidden, notFound } from "../lib/errors";
import { guard } from "../lib/moderation";
import { dayKey, riyadhDay } from "../lib/riyadh-day";
import { circleLines, circleYear, echoOf, echoText, gameLead, leadOf } from "../lib/book-story";
import { blockedWith, circleIds } from "./visibility";
import { OUTCOME_SELECT, outcomeOf } from "./game-stats";

/**
 * «أرشيفي» و«سنتك في كتاب» (القاعدة ٢٤٤) — لصاحبها وحده: لا معرّفَ حسابٍ في
 * أيّ مسار، فلا يُسأل عن أرشيف غيره أصلاً.
 *
 * **الأرشيفُ ما كتبه صاحبُه بيده** ومعه أسفارُه — لا أسطرُ النظام («انضم»،
 * «أصبح صديق فلان»، «غيّر صورته»، المنحُ والهدايا): تلك أخبارٌ عنه لا لحظاتُه.
 * و**آثار+ «أرشيفٌ بلا نهاية»** (وعدُ قائمة المزايا): غيرُ المشترك يرى آخر
 * ستّة أشهر، والأقدمُ باقٍ في القاعدة يعود بالاشتراك — لا يُحذف شيء.
 */
const KINDS = ["PHOTO", "PLACE", "THOUGHT", "MUSIC", "SLEEP", "WAKE", "CITY", "MOOD", "QUESTION"] as const;
export const FREE_ARCHIVE_DAYS = 183;

const select = {
  id: true,
  kind: true,
  text: true,
  placeName: true,
  placeCity: true,
  musicTitle: true,
  musicArtist: true,
  musicThumb: true,
  mediaId: true,
  // مقطعٌ و`mediaId` غلافُه (القاعدة ٤٣٤): الكتابُ والمعرضُ يرسمان الغلافَ وعليه علامةُ الفيديو.
  videoId: true,
  photoX: true,
  photoY: true,
  // المودُ (القاعدة ٤٨٤): اسمُه وإيموجيه في الأرشيف والكتاب.
  // ولونُه وصورتُه: المعرضُ والكتابُ يرسمانه بطاقةً لا نصّاً (القاعدة ٤٩٩).
  mood: { select: { emoji: true, name: true, color: true, mediaId: true } },
  createdAt: true,
} as const;

/** أرشيفُ «آثار لايت» سنة (القاعدة ٥٨٣)، والمجانيّ ستّة أشهر، وآثار+ بلا حدّ. */
export const LITE_ARCHIVE_DAYS = 366;

/** حدُّ الأرشيف بالأيّام لصاحبه — `null` بلا حدّ. */
async function limitDays(userId: string): Promise<number | null> {
  const me = await prisma.user.findUnique({ where: { id: userId }, select: TIER_SELECT });
  if (!me) throw notFound("الحساب غير موجود");
  const tier = tierOf(me);
  return tier === "plus" ? null : tier === "lite" ? LITE_ARCHIVE_DAYS : FREE_ARCHIVE_DAYS;
}

async function since(userId: string): Promise<Date | null> {
  const days = await limitDays(userId);
  return days === null ? null : new Date(Date.now() - days * 86_400_000);
}

/**
 * الألعابُ في الكتاب والمعرض (القاعدة ٥٧٧): ما نشره صاحبُها من لعبةٍ **انتهت** — بطاقةُ نتيجةٍ
 * أفقيّة، فاز أو خسر أو تعادل. ولمن يقول إنّه يرسمها (`x-archive-games`) وحده: نسخةٌ قبلها ترسم
 * نوعاً لا تعرفه لوحةً فارغة. وما لم ينتهِ — انتظارٌ أو جولةٌ تُلعب — ليس لحظةً تُحفظ بعد.
 */
function kindsWhere(games: boolean) {
  return games
    ? { OR: [{ kind: { in: [...KINDS] } }, { kind: "GAME" as const, game: { is: { status: "DONE" as const } } }] }
    : { kind: { in: [...KINDS] } };
}

/** بطاقةُ النتيجة لكلّ لعبة — الخصومُ بأسمائهم من دائرته اليوم بلا محجوب (كالقاعدة ٢٥٩). */
async function gameCards(
  userId: string,
  rows: { id: string; game?: Parameters<typeof outcomeOf>[0] | null }[],
) {
  const out = new Map<string, ReturnType<typeof outcomeOf> & { with: (string | null)[] }>();
  const games = rows.filter((row) => row.game);
  if (!games.length) return out;
  const outcomes = games.map((row) => ({ id: row.id, outcome: outcomeOf(row.game!, userId) }));
  const ids = [...new Set(outcomes.flatMap((one) => one.outcome.others))];
  const [circle, blocked, people] = await Promise.all([
    circleIds(userId),
    blockedWith(userId),
    prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }),
  ]);
  const known = new Set(circle);
  for (const id of blocked) known.delete(id);
  const names = new Map(people.map((p) => [p.id, p.name]));
  for (const { id, outcome } of outcomes) {
    out.set(id, { ...outcome, with: outcome.others.map((other) => (known.has(other) ? names.get(other) ?? null : null)) });
  }
  return out;
}

/** غلافٌ من المتجر يملكه صاحبُه الآن (القاعدة ٤٠٥). */
export type OwnedCover = {
  id: string;
  name: string;
  skin: BookSkin;
  mediaId: string | null;
  /** خلفيّةُ الورق وصورةُ الخاتمة (القاعدة ٤٠٦). */
  paperMediaId: string | null;
  endMediaId: string | null;
};

/** أغلفةُ الكتاب التي يملكها — ما انتهت مدّتُه لا يُعدّ (`ACTIVE`). */
export async function ownedCovers(userId: string): Promise<OwnedCover[]> {
  const now = new Date();
  const rows = await prisma.purchase.findMany({
    where: { userId, item: { kind: "BOOK" }, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
    select: { item: { select: { id: true, name: true, bookSkin: true, mediaId: true, bookPaperMediaId: true, bookEndMediaId: true } } },
    orderBy: { createdAt: "asc" },
  });
  return rows.map(({ item }) => ({
    id: item.id,
    name: item.name,
    skin: bookSkinOf(item.bookSkin),
    mediaId: item.mediaId,
    paperMediaId: item.bookPaperMediaId,
    endMediaId: item.bookEndMediaId,
  }));
}

/**
 * ما يُقرأ من التجهيز (القاعدة ٣٧٨ و٤٠٥): المشتركُ ما اختاره كلَّه، وغيرُه الهيئةُ الأصليّة
 * إلّا غلافاً من المتجر يملكه — ما اشتراه بنقاطه لا يُقفل بانتهاء اشتراك. وغلافُ متجرٍ
 * لم يعد يملكه يرجع «ليلي».
 */
function readPrefs(stored: unknown, free: boolean, owned: OwnedCover[]): { prefs: BookPrefs; cover: OwnedCover | null } {
  const clean = stored ? cleanBookPrefs(stored) : DEFAULT_BOOK_PREFS;
  const itemId = storeCoverId(clean.cover);
  const cover = itemId ? (owned.find((one) => one.id === itemId) ?? null) : null;
  const base = free ? { ...DEFAULT_BOOK_PREFS, cover: cover ? clean.cover : DEFAULT_BOOK_PREFS.cover } : clean;
  return { prefs: itemId && !cover ? { ...base, cover: "night" } : base, cover };
}

/**
 * ما تحمله لوحةُ المعرض فوق سطر الأرشيف (القاعدة ٣٤٩): الصورُ بعد الأولى بمواضعها لتُرسم
 * مكدّسةً، وصدى اللحظة — عددُ التفاعلات والتعليقات وأحدثُ من تفاعل بوجهه ونوع تفاعله.
 */
const HALL = {
  ...select,
  photos: { select: { mediaId: true, x: true, y: true }, orderBy: { position: "asc" } },
  reactions: {
    select: { kind: true, emoji: true, userId: true, user: { select: { name: true, avatarMediaId: true } } },
    orderBy: { createdAt: "desc" },
    take: 12,
  },
  _count: { select: { reactions: true, comments: true } },
  game: { select: OUTCOME_SELECT },
} as const;

/** صفحةٌ من الأرشيف، الأحدثُ أوّلاً، بمؤشّرٍ كالخطّ الزمنيّ. */
export async function archive(userId: string, options: { cursor?: string; limit: number; games?: boolean }) {
  const from = await since(userId);
  const [found, blocked] = await Promise.all([prisma.moment.findMany({
    where: {
      authorId: userId,
      ...kindsWhere(Boolean(options.games)),
      ...(from ? { createdAt: { gte: from } } : {}),
    },
    select: HALL,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: options.limit + 1,
    ...(options.cursor ? { cursor: { id: options.cursor }, skip: 1 } : {}),
  }), blockedWith(userId)]);
  // المحجوبُ لا يُعدّ ولا يُرى وجهُه (القاعدة ٢٥٩)، والحقولُ مسطّحةٌ فيقرؤها الجوّالُ القديم كما كانت.
  const hidden_ = new Set(blocked);
  const cards = await gameCards(userId, found);
  const rows = found.map(({ photos, reactions, _count, game: _game, ...rest }) => {
    const faces = reactions.filter((one) => !hidden_.has(one.userId));
    return {
      ...rest,
      morePhotos: photos.map((photo) => photo.mediaId),
      morePhotoPos: photos.map((photo) => ({ x: photo.x, y: photo.y })),
      ...(cards.has(rest.id) ? { game: cards.get(rest.id) } : {}),
      echo: {
        reactions: Math.max(0, _count.reactions - (reactions.length - faces.length)),
        comments: _count.comments,
        faces: faces.map((one) => ({ kind: one.kind, emoji: one.emoji, name: one.user.name, avatarMediaId: one.user.avatarMediaId })),
      },
    };
  });
  const more = rows.length > options.limit;
  const items = more ? rows.slice(0, options.limit) : rows;

  // كم يخبّئ الحدُّ — ليُقال «و١٢ لحظة أقدم مع آثار+» لا أن تختفي بصمت.
  const hidden = from
    ? await prisma.moment.count({
        where: { authorId: userId, kind: { in: [...KINDS] }, createdAt: { lt: from } },
      })
    : 0;

  // ثوبُ القاعة الملبوس (القاعدة ٣٤٨) — مع الصفحة الأولى وحدها، ومنتهي المدّة لا يُلبَس.
  const hall = options.cursor
    ? undefined
    : await prisma.user
        .findUnique({
          where: { id: userId },
          select: {
            hall: {
              select: {
                hallSkin: true,
                hallWallMediaId: true,
                hallFloorMediaId: true,
                hallFrameMediaId: true,
                purchases: { where: { userId, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }, select: { id: true } },
              },
            },
          },
        })
        .then((row) => (row?.hall?.purchases.length ? row.hall : null));

  return {
    moments: items,
    nextCursor: more ? items.at(-1)?.id : undefined,
    limited: Boolean(from),
    hidden,
    ...(hall !== undefined
      ? {
          hallSkin: hall?.hallSkin ?? null,
          // صورُ الثوب (القاعدة ٣٥٠): نقشا الجدار والأرضيّة وإطارُ الصورة.
          hallImages: hall
            ? { wall: hall.hallWallMediaId, floor: hall.hallFloorMediaId, frame: hall.hallFrameMediaId }
            : null,
        }
      : {}),
  };
}

/** السنواتُ التي فيها لحظات — شرائحُ «سنتك في كتاب». */
export async function years(userId: string) {
  const days = await limitDays(userId);
  const free = days !== null;
  // اليومُ والسنةُ بتوقيت الرياض (+٣ بلا توقيتٍ صيفيّ). وغيرُ المشترك يرى السنةَ التي في
  // آخر ستّة أشهرٍ منها لحظات — كحدّ الكتاب نفسه، فلا تظهر سنةٌ يُفتح كتابُها فارغاً.
  const now = new Date();
  const rows = await prisma.$queryRaw<{ year: number; n: bigint }[]>`
    SELECT EXTRACT(YEAR FROM "createdAt" + interval '3 hours')::int AS year, COUNT(*) AS n
    FROM "Moment"
    WHERE "authorId" = ${userId}
      AND "kind"::text IN ('PHOTO', 'PLACE', 'THOUGHT', 'MUSIC', 'SLEEP', 'WAKE', 'CITY', 'MOOD', 'QUESTION')
      AND (NOT ${free} OR "createdAt" >= LEAST(
        date_trunc('year', "createdAt" + interval '3 hours') + interval '1 year' - interval '3 hours',
        ${now}::timestamp
      ) - make_interval(days => ${days ?? FREE_ARCHIVE_DAYS}))
    GROUP BY 1 ORDER BY 1 DESC
  `;
  return { years: rows.map((row) => ({ year: row.year, moments: Number(row.n) })) };
}

/**
 * «سنتك في كتاب»: لحظاتُ السنة من أوّلها، **صفحةٌ لكلّ يوم** (القاعدة ٢٥٦)، ومعها ما يُكتب في
 * مقدّمته — كم لحظة، وكم صورة، والمدن، وأكثرُ مكانٍ عاد إليه، وأغانيه.
 * والسنةُ سنةُ الرياض (القاعدة ٢٣٥).
 */
export async function book(userId: string, year: number, games = false) {
  if (!Number.isInteger(year) || year < 2024 || year > 2100) throw badRequest("سنة غير صالحة");
  const limit = await limitDays(userId);
  const free = limit !== null;
  const start = new Date(Date.UTC(year, 0, 1, -3));
  const end = new Date(Date.UTC(year + 1, 0, 1, -3));
  // غيرُ المشترك: آخرُ ستّة أشهرٍ **من السنة نفسها** لا من اليوم — كتابُ سنةٍ مضت يبقى
  // من يوليو إلى ديسمبر ولا يتقلّص كلّما مرّ الوقت. والسنةُ الجارية حتى اليوم.
  const tail = new Date(Math.min(end.getTime(), Date.now()) - (limit ?? FREE_ARCHIVE_DAYS) * 86_400_000);
  const lower = free && tail > start ? tail : start;

  const [me, found, circleList, blockedList, stored, owned] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { name: true, memberNo: true, avatarMediaId: true, gender: true },
    }),
    prisma.moment.findMany({
      where: { authorId: userId, ...kindsWhere(games), createdAt: { gte: lower, lt: end } },
      select: {
        ...select,
        game: { select: OUTCOME_SELECT },
        audience: true,
        audienceGroup: { select: { name: true } },
        viewers: { select: { user: { select: { name: true } } } },
        tags: { select: { user: { select: { name: true } } } },
        reactions: {
          where: { userId: { not: userId } },
          select: { userId: true, kind: true, emoji: true, createdAt: true, user: { select: { name: true } } },
        },
        comments: {
          where: { userId: { not: userId } },
          select: { userId: true, body: true, user: { select: { name: true } } },
          orderBy: { createdAt: "asc" },
        },
      },
      orderBy: { createdAt: "asc" },
      take: 1000,
    }),
    circleIds(userId),
    blockedWith(userId),
    prisma.bookPrefs.findUnique({ where: { userId_year: { userId, year } } }),
    ownedCovers(userId),
  ]);
  if (!me) throw notFound("الحساب غير موجود");
  const circle = new Set(circleList);
  const chosen = readPrefs(stored, free, owned);
  const blocked = new Set(blockedList);

  /*
    اللحظةُ الخاصّة تقول في الكتاب لمن كانت (القاعدة ٢٥٦): «شاركتها مع فلان
    وفلان»، أو «لتصنيف العائلة»، أو «للكل ما عدا العمل». والكتابُ لصاحبه وحده،
    فأسماءُ مختاريه وتصنيفاتُه له أن يقرأها. و«مع» الإشارةُ كما كُتبت.
  */
  /*
    والراوي (القاعدة ٢٥٩): لكلّ لحظةٍ جملةٌ تقول ما فعله صاحبُها وما جرى حولها —
    من تفاعل وبماذا، وتعليقٌ يُقتبس — بدل أن تُنسخ كما نُشرت. والأسماءُ من دائرته
    اليوم بلا محجوب: صديقٌ أُزيل يُعدّ ولا يُسمّى.
  */
  const raw = new Map(
    found.map((moment) => [
      moment.id,
      {
        reactions: moment.reactions.map(({ user, ...reaction }) => ({ ...reaction, name: user.name })),
        comments: moment.comments.map(({ user, ...comment }) => ({ ...comment, name: user.name })),
      },
    ]),
  );
  const cards = await gameCards(userId, found);
  const rows = found.map(({ audience, audienceGroup, viewers, tags, reactions: _r, comments: _c, game: _game, ...moment }) => {
    const entry = raw.get(moment.id)!;
    const card = cards.get(moment.id);
    const echo = echoOf(entry.reactions, entry.comments, circle, blocked);
    const withNames = tags.map((tag) => tag.user.name);
    return {
      ...moment,
      with: withNames,
      echo,
      /** ما فعله صاحبُها بلسان الراوي: «كنت تسمع…»، «رحت إلى… وكان معك…». */
      story: card ? gameLead(card, me.gender) : leadOf({ ...moment, with: withNames }, me.gender),
      ...(card ? { game: card } : {}),
      /** ما جرى حولها: من تفاعل وبماذا، وما كُتب له — والاقتباسُ في `echo.quote`. */
      echoText: echo ? echoText(echo, me.gender) : null,
      private:
        audience === "CIRCLE"
          ? null
          : {
              audience,
              group: audienceGroup?.name ?? null,
              people: audience === "PICKED" ? viewers.map((viewer) => viewer.user.name) : [],
            },
    };
  });

  // صفحةٌ لكلّ يوم بتوقيت الرياض، ولحظاتُه مرقّمةً فيه بترتيبها.
  const days: { day: string; moments: typeof rows }[] = [];
  for (const row of rows) {
    const key = dayKey(riyadhDay(row.createdAt));
    const last = days.at(-1);
    if (last && last.day === key) last.moments.push(row);
    else days.push({ day: key, moments: [row] });
  }

  const count = (kind: string) => rows.filter((row) => row.kind === kind).length;
  const tally = (values: (string | null)[]) => {
    const map = new Map<string, number>();
    for (const value of values) if (value) map.set(value, (map.get(value) ?? 0) + 1);
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  };
  const places = tally(rows.filter((row) => row.kind === "PLACE").map((row) => row.placeName));
  const cities = tally(rows.map((row) => row.placeCity ?? (row.kind === "CITY" ? row.text : null)));
  const songs = tally(rows.filter((row) => row.kind === "MUSIC").map((row) => row.musicTitle));
  const circleStats = circleYear(
    rows.map((row) => ({
      id: row.id,
      day: dayKey(riyadhDay(row.createdAt)),
      line: headline(row),
      with: row.with,
      echo: row.echo,
    })),
    raw,
    circle,
    blocked,
  );

  return {
    year,
    name: me.name,
    memberNo: me.memberNo,
    avatarMediaId: me.avatarMediaId,
    partial: lower > start,
    /*
      تجهيزُ الكتاب (القاعدة ٣٧٨): يُقرأ والاشتراكُ قائم، وإلّا الهيئةُ الأصليّة — وما
      اختاره باقٍ في القاعدة يعود بعودته. والجوّالُ القديم لا يقرأ الحقلين فيبقى كما كان.
    */
    custom: !free,
    prefs: chosen.prefs,
    /** ثوبُ غلاف المتجر المختار — والجوّالُ القديم لا يقرؤه فيرسم «ليلي». */
    coverSkin: chosen.cover,
    /** أغلفةُ المتجر التي يملكها — تُعرض في «تجهيز الكتاب». */
    ownedCovers: owned,
    stats: {
      moments: rows.length,
      photos: count("PHOTO"),
      places: count("PLACE"),
      songs: count("MUSIC"),
      thoughts: count("THOUGHT"),
      cities: cities.slice(0, 6).map(([name]) => name),
      topPlace: places[0] ? { name: places[0][0], visits: places[0][1] } : null,
      topSong: songs[0]?.[0] ?? null,
      circle: circleStats,
      /** أسطرُ المقدّمة عن الدائرة جاهزةً — الأوجهُ الثلاثة تقرؤها ولا تكتبها. */
      circleLines: circleLines(circleStats, me.gender),
    },
    days,
    // النسخُ قبل صفحات الأيّام تقرأ القائمةَ مسطّحة.
    moments: rows,
  };
}

/** يحفظ تجهيزَ كتاب سنةٍ — لمشتركي آثار+ وحدهم، والخادمُ يفحص لا الشاشة (القاعدة ٣٧٨). */
export async function saveBookPrefs(userId: string, year: number, raw: unknown): Promise<BookPrefs> {
  if (!Number.isInteger(year) || year < 2024 || year > 2100) throw badRequest("سنة غير صالحة");
  const free = (await since(userId)) !== null;
  const prefs = cleanBookPrefs(raw);
  const itemId = storeCoverId(prefs.cover);
  if (itemId && !(await ownedCovers(userId)).some((one) => one.id === itemId)) throw forbidden("هذا الغلاف ليس عندك");
  /*
    غيرُ المشترك يختار غلافاً اشتراه أو «ليلي» وحدهما (القاعدة ٤٠٥)، وما سواه
    من التجهيز يبقى كما هو في القاعدة — لا يُكتب ولا يُمحى.
  */
  if (free) {
    if (!itemId && prefs.cover !== "night") throw forbidden("تجهيز الكتاب مع آثار+");
    const rest = DEFAULT_BOOK_PREFS;
    await prisma.bookPrefs.upsert({
      where: { userId_year: { userId, year } },
      create: { userId, year, cover: prefs.cover, title: null, dedication: null, sections: rest.sections },
      update: { cover: prefs.cover },
    });
    return { ...rest, cover: prefs.cover };
  }
  await guard(prefs.title);
  await guard(prefs.dedication);
  const data = { cover: prefs.cover, title: prefs.title, dedication: prefs.dedication, sections: prefs.sections };
  await prisma.bookPrefs.upsert({
    where: { userId_year: { userId, year } },
    create: { userId, year, ...data },
    update: data,
  });
  return prefs;
}

/** عنوانُ اللحظة في سطرٍ واحد — لـ«أكثرُ لحظةٍ حرّكت دائرتك». */
function headline(moment: {
  kind: string;
  text: string | null;
  placeName: string | null;
  placeCity: string | null;
  musicTitle: string | null;
  mood?: { emoji: string; name: string } | null;
}): string {
  const short = (value: string) => (value.length > 60 ? `${value.slice(0, 59)}…` : value);
  switch (moment.kind) {
    case "PLACE":
      return moment.placeName ?? "مكان";
    case "MUSIC":
      return moment.musicTitle ?? "أغنية";
    case "CITY":
      return `وصلت إلى ${moment.text ?? moment.placeCity ?? ""}`.trim();
    case "SLEEP":
      return "نمت";
    case "WAKE":
      return "صحيت";
    case "MOOD":
      return moment.mood ? `${moment.mood.emoji} ${moment.mood.name}` : "مود";
    case "QUESTION":
      return moment.text ? short(moment.text) : "سؤال";
    case "PHOTO":
      return moment.text ? short(moment.text) : "صورة";
    default:
      return moment.text ? short(moment.text) : "خاطرة";
  }
}

/**
 * «خريطتي» (القاعدة ٣٦٨): لحظاتُ صاحبها التي حُفظت معها نقطةٌ — لا يُرى فيها أحدٌ غيرُه،
 * فلا جمهورَ يُفحص. والنقطةُ لا تُحفظ إلا و«إظهار موقعي» مفتوح (القاعدة ٢١١)، فما قبلها
 * اسمُ مكانٍ بلا موضع: يُعدّ في الأرقام ولا يُرسم على الخريطة — والشاشةُ تقول كم.
 * وبحدّ الأرشيف نفسه (`since`): آثار+ «أرشيفٌ بلا نهاية».
 */
const MAP_KINDS = ["PHOTO", "PLACE", "THOUGHT", "MUSIC", "SLEEP", "WAKE", "CITY"] as const;

/** «الرياض، السعودية» ← مدينةٌ ودولة — وما بلا فاصلةٍ داخل المملكة (القاعدة ٢٨٦). */
function cityCountry(text: string | null): { city: string | null; country: string } {
  const [city, country] = (text ?? "").split("،").map((part) => part.trim());
  return { city: city || null, country: country || "السعودية" };
}

type MapStats = {
  places: number;
  cities: number;
  countries: number;
  top: { name: string; count: number } | null;
  unplaced: number;
};

export async function map(userId: string) {
  const from = await since(userId);
  const rows = await prisma.moment.findMany({
    where: {
      authorId: userId,
      kind: { in: [...MAP_KINDS] },
      memoryOf: null,
      ...(from ? { createdAt: { gte: from } } : {}),
    },
    select: {
      id: true,
      kind: true,
      text: true,
      placeName: true,
      placeCity: true,
      lat: true,
      lng: true,
      ownLat: true,
      ownLng: true,
      mediaId: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
    take: 4000,
  });
  /*
    مدينةُ كلّ نقطةٍ ودولتُها من آخر وصولٍ قبلها (القاعدة ٣٨١): خطوطُ الأثر لكلّ دولةٍ
    ولكلّ مدينةٍ وحدها، ولحظةٌ بلا مكانٍ لا تحمل مدينة. والوصولُ كلُّه لا ما بعد حدّ
    الأرشيف — سفرةٌ قبل الحدّ تقول أين كانت أولى لحظاته بعده.
  */
  const arrivals = (
    await prisma.moment.findMany({
      where: { authorId: userId, kind: "CITY" },
      select: { text: true, createdAt: true },
      orderBy: { createdAt: "asc" },
      take: 2000,
    })
  ).map((row) => ({ at: row.createdAt.getTime(), ...cityCountry(row.text) }));
  const whereAt = (at: Date) => {
    let found: (typeof arrivals)[number] | null = null;
    for (const arrival of arrivals) {
      // الوصولُ يُكتب بعد اللحظة التي كشفته بلحظات (`markCity` بعد الإنشاء).
      if (arrival.at > at.getTime() + 120_000) break;
      found = arrival;
    }
    return found;
  };
  /*
    ودولةُ لحظةٍ تحمل مدينتَها من وصولٍ إلى تلك المدينة نفسها — أقربُه زمناً — لا من آخر وصولٍ
    قبلها: وصولٌ إلى موسكو ثمّ لحظةٌ في المدينة المنورة قبل أن يُكتب الرجوعُ كانت تُعدّ روسيا،
    فتظهر المدينةُ المنورة بين مدن روسيا. ومدينةٌ لا وصولَ إليها داخل المملكة (القاعدة ٢٨٦).
  */
  const byCity = new Map<string, (typeof arrivals)[number][]>();
  for (const arrival of arrivals) {
    if (!arrival.city) continue;
    byCity.set(arrival.city, [...(byCity.get(arrival.city) ?? []), arrival]);
  }
  // تقريبُ المملكة بمستطيل — لمدينةٍ لا وصولَ باسمها وحدها، فخطؤه على الحدود لا يتجاوزها.
  const inSaudi = (lat: number, lng: number) => lat >= 16 && lat <= 32.2 && lng >= 34.5 && lng <= 55.7;
  const countryOf = (
    city: string | null,
    at: Date,
    arrived: (typeof arrivals)[number] | null,
    lat: number,
    lng: number,
  ) => {
    if (!city || city === arrived?.city) return arrived?.country ?? "السعودية";
    const same = byCity.get(city);
    if (!same) return inSaudi(lat, lng) ? "السعودية" : (arrived?.country ?? "السعودية");
    return same.reduce((best, one) =>
      Math.abs(one.at - at.getTime()) < Math.abs(best.at - at.getTime()) ? one : best,
    ).country;
  };
  const latOf = (row: (typeof rows)[number]) => row.ownLat ?? row.lat;
  const lngOf = (row: (typeof rows)[number]) => row.ownLng ?? row.lng;

  const yearOf = (at: Date) => riyadhDay(at).y;
  /*
    والموضعُ هو الحَكَم: لحظةٌ بلا مدينةٍ مكتوبة كانت تأخذ مدينةَ آخر وصولٍ قبلها، فوصولٌ إلى
    موسكو لم يُكتب بعده رجوعٌ جعل لحظاتِ الرياض كلَّها في موسكو. الآن تأخذ مدينةَ أقرب لحظةٍ
    مكتوبةِ المدينة على خمسين كيلومتراً منها، ولا تأخذ مدينةَ الوصول إلا إن وافق موضعُها دولتَه.
  */
  const named = rows.filter((row) => row.placeCity && latOf(row) != null && lngOf(row) != null);
  const km = (aLat: number, aLng: number, bLat: number, bLng: number) => {
    const rad = Math.PI / 180;
    const x = (bLng - aLng) * rad * Math.cos(((aLat + bLat) / 2) * rad);
    const y = (bLat - aLat) * rad;
    return Math.sqrt(x * x + y * y) * 6371;
  };
  const nearCity = (lat: number, lng: number) => {
    let best: { d: number; row: (typeof rows)[number] } | null = null;
    for (const row of named) {
      const d = km(lat, lng, latOf(row) as number, lngOf(row) as number);
      if (d <= 50 && (!best || d < best.d)) best = { d, row };
    }
    return best?.row ?? null;
  };
  // ما يقع جزءٌ منه في مستطيل المملكة — دولتُه تُصدَّق داخله.
  const NEIGHBORS = ["الإمارات", "قطر", "البحرين", "الكويت", "الأردن", "العراق", "اليمن", "عمان", "عُمان", "مصر", "فلسطين", "إيران"];
  const fits = (country: string, lat: number, lng: number) =>
    country === "السعودية" ? inSaudi(lat, lng) : !inSaudi(lat, lng) || NEIGHBORS.some((name) => country.includes(name));
  const points = rows
    .filter((row) => row.kind !== "CITY" && latOf(row) != null && lngOf(row) != null)
    .map((row) => {
      const lat = latOf(row) as number;
      const lng = lngOf(row) as number;
      let arrived = whereAt(row.createdAt);
      // وصولٌ يخالفه الموضعُ لا يُقرأ: لحظةٌ في الرياض بعد وصولٍ إلى موسكو لم يُكتب رجوعُه.
      if (arrived && !fits(arrived.country, lat, lng)) arrived = null;
      const near = row.placeCity ? null : nearCity(lat, lng);
      const city = row.placeCity ?? near?.placeCity ?? arrived?.city ?? null;
      let country = near
        ? countryOf(near.placeCity, near.createdAt, whereAt(near.createdAt), lat, lng)
        : countryOf(city, row.createdAt, arrived, lat, lng);
      if (!fits(country, lat, lng)) country = inSaudi(lat, lng) ? "السعودية" : (whereAt(row.createdAt)?.country ?? country);
      return {
        id: row.id,
        kind: row.kind,
        text: row.text,
        placeName: row.placeName,
        placeCity: city,
        country,
        lat,
        lng,
        mediaId: row.mediaId,
        at: row.createdAt.toISOString(),
        year: yearOf(row.createdAt),
      };
    });

  // الأرقامُ لكلّ سنةٍ وللكلّ — من كلّ لحظةٍ فيها مكانٌ أو مدينة، بنقطةٍ أو بلا نقطة.
  const statsOf = (year: number | null): MapStats => {
    const mine = year == null ? rows : rows.filter((row) => yearOf(row.createdAt) === year);
    const places = new Map<string, number>();
    const cities = new Set<string>();
    const countries = new Set<string>();
    let unplaced = 0;
    for (const row of mine) {
      if (row.kind === "CITY") {
        const { city, country } = cityCountry(row.text);
        if (city) cities.add(city);
        countries.add(country);
        continue;
      }
      if (row.placeName) places.set(row.placeName, (places.get(row.placeName) ?? 0) + 1);
      if (row.placeCity) cities.add(row.placeCity);
      if (row.placeName && (latOf(row) == null || lngOf(row) == null)) unplaced += 1;
    }
    if (cities.size && !countries.size) countries.add("السعودية");
    const best = [...places].sort((a, b) => b[1] - a[1])[0];
    return {
      places: places.size,
      cities: cities.size,
      countries: countries.size,
      top: best && best[1] > 1 ? { name: best[0], count: best[1] } : null,
      unplaced,
    };
  };

  const years = [...new Set(rows.map((row) => yearOf(row.createdAt)))].sort((a, b) => b - a);
  const stats: Record<string, MapStats> = { all: statsOf(null) };
  for (const year of years) stats[String(year)] = statsOf(year);

  // الوصولُ داخل حدّ الأرشيف — «زيارة» في بطاقة المدينة والدولة.
  const visits = arrivals
    .filter((arrival) => !from || arrival.at >= from.getTime())
    .filter((arrival) => arrival.city)
    .map((arrival) => ({ city: arrival.city as string, country: arrival.country, at: new Date(arrival.at).toISOString(), year: yearOf(new Date(arrival.at)) }));

  return { points, years, stats, visits, limited: from != null };
}

/** لحظاتُ «خريطتي» بأعيانها — لصاحبها وحده، وبحدّ الأرشيف نفسه. */
export async function mapMoments(userId: string, ids: string[]) {
  if (!ids.length) return [];
  const from = await since(userId);
  const own = await prisma.moment.findMany({
    where: { id: { in: ids }, authorId: userId, ...(from ? { createdAt: { gte: from } } : {}) },
    select: { id: true },
  });
  const allowed = new Set(own.map((row) => row.id));
  return momentsByIds(userId, ids.filter((id) => allowed.has(id)));
}
