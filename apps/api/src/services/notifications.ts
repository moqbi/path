import { prisma } from "@athar/db";
import { inviteLine } from "../lib/invite-line";
import { blockedWith, canSeeMoment } from "./visibility";

export type NoteKind = "REACTION" | "COMMENT" | "TAG" | "FRIEND" | "MESSAGE" | "GIFT" | "STORE";

export type Note = {
  id: string;
  kind: NoteKind;
  at: Date;
  text: string;
  /** وجهةٌ منطقية: `moment:<id>` أو `user:<id>` أو `dm:<id>` أو `circle` أو `me`. */
  href: string;
  /**
   * من فعل. وهو **اختياريّ**: خبرُ المتجر لا صاحب له — صنفٌ جديد ليس
   * فعلَ أحدٍ بك، فيجلس في مكان الصورة رسمُ الصنف نفسه.
   */
  person?: { id: string; name: string; avatarMediaId: string | null };
  /** رسمُ صنف المتجر في خبره: صورته إن رُفعت، وإلا تدرّجه. */
  item?: { spec: string; mediaId: string | null };
  emoji?: string | null;
  reaction?: string;
  /** صورة اللحظة المعنية — تظهر مصغّرة في طرف الصف. */
  thumb?: string | null;
  /**
   * مفتاحُ التجميع (القاعدة ٥٦٥): ما يشترك فيه يُجمع صفّاً واحداً — تفاعلاتُ اللحظة الواحدة،
   * وتعليقاتُها، وتفاعلاتُ التعليق الواحد، والقصّة، والنوت، ورسائلُ المحادثة.
   */
  group?: string;
  /** سطرٌ تحت الخبر: نصُّ اللحظة أو التعليق أو الرسالة. */
  quote?: string | null;
};

/** صفٌّ مجمّع (القاعدة ٥٦٥) — بشكل `Note` نفسه وزيادة: نسخةٌ قديمة تقرأ `person` و`text` كما كانت. */
export type GroupedNote = Note & {
  /** من فعل، الأحدثُ أوّلاً، بلا تكرار. */
  people: { id: string; name: string; avatarMediaId: string | null }[];
  /** عددُ من فعل (لا عددُ الأفعال). */
  count: number;
  /** وجوهُ التفاعل المختلفة، الأحدثُ أوّلاً — ثلاثةٌ على الأكثر. */
  faces: { reaction: string; emoji: string | null }[];
  /** معرّفاتُ الإشعارات التي جُمعت — تُحذف كلُّها بسحب الصفّ. */
  ids: string[];
};

/**
 * الإشعارات تُشتقّ من الجداول القائمة ولا تُخزَّن.
 *
 * نسخةٌ من `src/lib/notifications.ts`: النسخ متعمّد ومؤقّت حتى تُسحب
 * `src/`. والفرق الوحيد أنّ `href` هنا مسارٌ منطقيّ يفهمه الموبايل
 * والويب معاً، لا مسار صفحةٍ في Next.
 *
 * جدولٌ ثالثٌ للإشعارات يعني كتابةً عند كل تفاعل وتعليق وإشارة، ثم مسحاً
 * حين تُحذف اللحظة أو الحساب. الاشتقاق يبقيها صادقة دائماً: ما تراه هو
 * ما في القاعدة الآن، لا نسخةٌ منه قديمة.
 */
/** عمرُ خبر المتجر: ثلاثة أيام كنافذة «الجديد» في عدّاد التبويب. */
const NEW_ITEM_DAYS = 3;
/**
 * عمرُ الإشعار ١٥ يوماً — **بقرار المالك**: ما مضى عليه أكثرُ يختفي من كل
 * مكانٍ وحده. ولأنّها تُشتقّ (القاعدة ٢٥) فلا صفَّ يُمحى: شرطٌ في الاشتقاق
 * نفسه في الخادم والويب، فلا يعود بتحديثٍ ولا يبقى في مكانٍ دون آخر.
 */
const NOTE_DAYS = 15;

/**
 * خبيئةٌ قصيرة للاشتقاق.
 *
 * الاشتقاقُ ثمانيةُ استعلاماتٍ في كلّ فتحة تبويب، والتبويبُ يُفتح
 * ويُغلق ويُسحب للتحديث في دقيقة. وخمسٌ وأربعون ثانية لا يُحسّها أحد:
 * من تفاعل معك الآن يراه بعدها، ومن سحب للتحديث يراه — لأنّ السحب
 * يُبطلها.
 *
 * وفي الذاكرة لا في Redis: نسخةٌ واحدة من الخادم اليوم، وعند تعدّدها
 * تصير كلُّ نسخةٍ خبيئتَها وهذا مقبول — أسوأُ ما يقع أن يرى المستخدم
 * خبراً متأخّراً خمسَ عشرة ثانية.
 */
const CACHE_MS = 45_000;
const cache = new Map<string, { at: number; notes: Note[] }>();

/** يُنسى ما خُبّئ لصاحبه — يُنادى عند فعلٍ يغيّر ما يُشتقّ. */
export function forgetNotifications(userId: string): void {
  cache.delete(userId);
}

/** يُنسى ما خُبّئ للجميع — خبرٌ يخصّ الناس كلَّهم (صنفٌ جديد في المتجر). */
export function forgetAllNotifications(): void {
  cache.clear();
}

export async function notifications(userId: string, limit = 40): Promise<Note[]> {
  const fresh = cache.get(userId);
  if (fresh && Date.now() - fresh.at < CACHE_MS) return fresh.notes.slice(0, limit);

  const notes = await derive(userId, limit);

  // كنسٌ كسول: ما بردت خبيئتُه يُحذف عند أوّل مرورٍ بعد المئة.
  if (cache.size > 100) {
    const now = Date.now();
    for (const [key, row] of cache) if (now - row.at > CACHE_MS) cache.delete(key);
  }
  cache.set(userId, { at: Date.now(), notes });
  return notes;
}

async function derive(userId: string, limit: number): Promise<Note[]> {
  const me = await prisma.user.findUnique({
    where: { id: userId },
    select: { notifyOnTag: true, notesClearedAt: true, createdAt: true },
  });
  const dismissed = new Set(
    (await prisma.noteDismissal.findMany({ where: { userId }, select: { noteId: true } })).map(
      (row) => row.noteId,
    ),
  );
  const clearedAt = me?.notesClearedAt?.getTime() ?? 0;
  const hidden = new Set(await blockedWith(userId));

  const person = { select: { id: true, name: true, avatarMediaId: true } };

  const [reactions, comments, tags, friendships, messages, gifts, fresh, grants, plusGifts, invites, stickerGifts, storyReacts, noteReacts, commentReacts] = await Promise.all([
    prisma.reaction.findMany({
      where: { moment: { authorId: userId }, userId: { not: userId } },
      select: {
        id: true,
        kind: true,
        emoji: true,
        createdAt: true,
        momentId: true,
        moment: { select: { mediaId: true, text: true } },
        user: person,
      },
      orderBy: { createdAt: "desc" },
      take: limit,
    }),
    prisma.comment.findMany({
      // تعليقٌ على لحظتي، أو تعليقٌ أُشير إليّ فيه (القاعدة ٣٨٧).
      where: {
        OR: [{ moment: { authorId: userId } }, { mentionIds: { has: userId } }],
        userId: { not: userId },
      },
      select: {
        id: true,
        body: true,
        createdAt: true,
        momentId: true,
        mentionIds: true,
        moment: { select: { mediaId: true, authorId: true, text: true } },
        user: person,
      },
      orderBy: { createdAt: "desc" },
      take: limit,
    }),
    me?.notifyOnTag === false
      ? []
      : prisma.momentTag.findMany({
          where: { userId, moment: { authorId: { not: userId } } },
          select: {
            id: true,
            moment: { select: { id: true, createdAt: true, mediaId: true, author: person } },
          },
          orderBy: { moment: { createdAt: "desc" } },
          take: limit,
        }),
    prisma.friendship.findMany({
      where: {
        // المتابعةُ ليست خبراً (القاعدة ٢٦٣): لا «قبل طلبك» لمن تابع حسابَ الإدارة،
        // ولا آلافُ «أضافك» في إشعارات ذلك الحساب.
        follow: false,
        OR: [
          { requesterId: userId, status: "ACCEPTED" },
          { addresseeId: userId },
        ],
      },
      select: {
        id: true,
        status: true,
        createdAt: true,
        requesterId: true,
        requester: person,
        addressee: person,
      },
      orderBy: { createdAt: "desc" },
      take: limit,
    }),
    prisma.message.findMany({
      where: {
        senderId: { not: userId },
        readAt: null,
        conversation: { OR: [{ aId: userId }, { bId: userId }] },
      },
      select: { id: true, body: true, createdAt: true, conversationId: true, sender: person },
      orderBy: { createdAt: "desc" },
      take: limit,
    }),
    // الهدايا تُشتقّ من الشراء نفسه: من دفع ومن ملك ومتى.
    prisma.purchase.findMany({
      where: { userId, giftedById: { not: null } },
      select: {
        id: true,
        createdAt: true,
        item: { select: { name: true } },
        giftedBy: person,
      },
      orderBy: { createdAt: "desc" },
      take: limit,
    }),
    /*
      جديدُ المتجر: خبرٌ لا فعل — ويُشتقّ من `createdAt` كبقيّته لا من
      جدولٍ يُكتب لكل مستخدمٍ عند كل إضافة. والمخفيُّ لا يُخبَر عنه،
      وما يُكتسب بالوقت كذلك: ليس وصولاً جديداً إلى المتجر.
    */
    prisma.storeItem.findMany({
      where: {
        hidden: false,
        // والحصريُّ لوسمٍ ليس جديداً في المتجر (القاعدة ٤٧٩).
        exclusiveTagId: null,
        earnedAfterDays: null,
        // ثوبُ القاعة لا يُخبَر عنه بعد: يُباع في نسخة التطوير وحدها (القاعدة ٣٤٨).
        kind: { notIn: ["GALLERY", "BOOK"] },
        /*
          ولا ما سبق الحساب: من سجّل اليوم لم يفُته شيء، وخبرُ صنفٍ رُفع قبل
          وجوده لا يُقرأ «جديداً» عنده.
        */
        createdAt: {
          gt: new Date(
            Math.max(Date.now() - NEW_ITEM_DAYS * 86_400_000, me?.createdAt.getTime() ?? 0),
          ),
        },
      },
      select: { id: true, name: true, spec: true, mediaId: true, createdAt: true, limited: true },
      orderBy: { createdAt: "desc" },
      take: 8,
    }),
    // نقاطٌ منحتها الإدارة (القاعدة ١٩٨) — خبرٌ من التطبيق لا من صديق.
    prisma.coinGrant.findMany({
      where: { userId },
      select: { id: true, coins: true, note: true, invites: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
    // إهداءُ آثار+ (القاعدة ٢٣٤) — يُشتقّ من الصفّ المكتمل كبقيّة الهدايا.
    prisma.plusGift.findMany({
      where: { recipientId: userId, status: "DONE" },
      select: { id: true, plan: true, doneAt: true, createdAt: true, giver: person },
      orderBy: { doneAt: "desc" },
      take: limit,
    }),
    // إعلانُ برنامج الدعوات (القاعدة ٢٤٣) — خبرٌ من التطبيق ما دام مفعّلاً.
    prisma.inviteProgram.findFirst({
      where: { id: "main", enabled: true, announcedAt: { not: null } },
      select: { every: true, coins: true, announcedAt: true },
    }),
    // مجموعاتُ الملصقات المُهداة (القاعدة ٢٩٨) — تُشتقّ من صفّ الملكيّة كهدايا المتجر.
    prisma.stickerPurchase.findMany({
      where: { userId, giftedById: { not: null } },
      select: { id: true, createdAt: true, pack: { select: { name: true } }, giftedBy: person },
      orderBy: { createdAt: "desc" },
      take: limit,
    }),
    // التفاعلُ على قصّتي ونوتي (القاعدة ٣١١): في صفّ المشاهدة نفسه، فلا جدولَ يُكتب.
    // ورفعُ الوجه يمسح `reaction` فيذهب الخبرُ معه، والقصّةُ والنوتُ تُكنسان بعد يومٍ فيذهب.
    prisma.storyView.findMany({
      where: { story: { authorId: userId }, userId: { not: userId }, reaction: { not: null }, reactedAt: { not: null } },
      select: {
        id: true,
        reaction: true,
        reactedAt: true,
        storyId: true,
        story: { select: { mediaId: true, seconds: true } },
        user: person,
      },
      orderBy: { reactedAt: "desc" },
      take: limit,
    }),
    prisma.noteView.findMany({
      where: { note: { authorId: userId }, userId: { not: userId }, reaction: { not: null }, reactedAt: { not: null } },
      select: { id: true, noteId: true, reaction: true, reactedAt: true, user: person },
      orderBy: { reactedAt: "desc" },
      take: limit,
    }),
    // التفاعلُ على تعليقي (القاعدة ٥٦٥) — «Noura وReem تفاعلوا مع تعليقك».
    prisma.commentReaction.findMany({
      where: { comment: { userId }, userId: { not: userId } },
      select: {
        id: true,
        kind: true,
        emoji: true,
        createdAt: true,
        commentId: true,
        comment: { select: { body: true, momentId: true, moment: { select: { mediaId: true } } } },
        user: person,
      },
      orderBy: { createdAt: "desc" },
      take: limit,
    }),
  ]);

  const notes: Note[] = [
    // بنوع التفاعل نفسه: الجوّالُ القائم يرسمه بوجهه بلا نوعٍ جديد يجهله.
    ...storyReacts.map((row) => ({
      id: `sr-${row.id}`,
      kind: "REACTION" as const,
      at: row.reactedAt!,
      text: `${row.user.name} تفاعل مع قصتك`,
      href: "circle",
      person: row.user,
      reaction: row.reaction!,
      // المقطعُ لا يُرسم صورةً مصغّرة.
      thumb: row.story.seconds ? null : row.story.mediaId,
      group: `sr:${row.storyId}`,
    })),
    ...noteReacts.map((row) => ({
      id: `nr-${row.id}`,
      kind: "REACTION" as const,
      at: row.reactedAt!,
      text: `${row.user.name} تفاعل مع نوتك`,
      href: "circle",
      person: row.user,
      reaction: row.reaction!,
      group: `nr:${row.noteId}`,
    })),
    ...commentReacts.map((row) => ({
      id: `cr-${row.id}`,
      kind: "REACTION" as const,
      at: row.createdAt,
      text: `${row.user.name} تفاعل مع تعليقك`,
      href: `moment:${row.comment.momentId}`,
      person: row.user,
      reaction: row.kind,
      emoji: row.emoji,
      thumb: row.comment.moment.mediaId,
      group: `cr:${row.commentId}`,
      quote: row.comment.body.slice(0, 80),
    })),
    ...reactions.map((row) => ({
      id: `r-${row.id}`,
      kind: "REACTION" as const,
      at: row.createdAt,
      text: `${row.user.name} تفاعل مع لحظتك`,
      href: `moment:${row.momentId}`,
      person: row.user,
      reaction: row.kind,
      emoji: row.emoji,
      thumb: row.moment.mediaId,
      group: `r:${row.momentId}`,
      quote: row.moment.text ? row.moment.text.slice(0, 80) : null,
    })),
    ...comments.map((row) => ({
      id: `c-${row.id}`,
      // الإشارةُ في تعليقٍ خبرُها «أشار إليك» — وبنوع الإشارة فيرسمه الجوّالُ القائم.
      kind: row.mentionIds.includes(userId) ? ("TAG" as const) : ("COMMENT" as const),
      at: row.createdAt,
      text: row.mentionIds.includes(userId)
        ? `${row.user.name} أشار إليك في تعليق: ${row.body.slice(0, 40)}`
        : `${row.user.name} علّق: ${row.body.slice(0, 40)}`,
      href: `moment:${row.momentId}`,
      person: row.user,
      thumb: row.moment.mediaId,
      // الإشارةُ لا تُجمع: كلُّ إشارةٍ خبرٌ يخصّك.
      group: row.mentionIds.includes(userId) ? undefined : `c:${row.momentId}`,
      quote: row.body.slice(0, 80),
    })),
    ...(await replies(userId, limit)).map((row) => ({
      id: `rp-${row.id}`,
      kind: "COMMENT" as const,
      at: row.createdAt,
      text: `تعليق جديد على لحظة ${row.moment.author.name} — ${row.user.name}: ${row.body.slice(0, 40)}`,
      href: `moment:${row.momentId}`,
      person: row.user,
      thumb: row.moment.mediaId,
      group: `rp:${row.momentId}:${row.moment.author.name}`,
      quote: row.body.slice(0, 80),
    })),
    ...tags.map((row) => ({
      id: `t-${row.id}`,
      kind: "TAG" as const,
      at: row.moment.createdAt,
      text: `${row.moment.author.name} أشار إليك في لحظة`,
      href: `moment:${row.moment.id}`,
      person: row.moment.author,
      thumb: row.moment.mediaId,
    })),
    ...friendships.map((row) => {
      const mine = row.requesterId === userId;
      const other = mine ? row.addressee : row.requester;
      const text =
        row.status === "ACCEPTED"
          ? mine
            ? `${other.name} قبل إضافتك`
            : `${other.name} صار في دائرتك`
          : `${other.name} يريد إضافتك`;
      return {
        id: `f-${row.id}`,
        kind: "FRIEND" as const,
        at: row.createdAt,
        text,
        href: row.status === "ACCEPTED" ? `user:${other.id}` : "circle",
        person: other,
      };
    }),
    ...gifts.flatMap((row) =>
      row.giftedBy
        ? [
            {
              id: `g-${row.id}`,
              kind: "GIFT" as const,
              at: row.createdAt,
              text: `${row.giftedBy.name} أهداك ${row.item.name}`,
              href: "me",
              person: row.giftedBy,
            },
          ]
        : [],
    ),
    ...stickerGifts.flatMap((row) =>
      row.giftedBy
        ? [
            {
              id: `gs-${row.id}`,
              kind: "GIFT" as const,
              at: row.createdAt,
              text: `${row.giftedBy.name} أهداك ملصقات ${row.pack.name}`,
              href: "me",
              person: row.giftedBy,
            },
          ]
        : [],
    ),
    ...plusGifts.map((row) => ({
      id: `p-${row.id}`,
      kind: "GIFT" as const,
      at: row.doneAt ?? row.createdAt,
      text: `${row.giver.name} أهداك ${row.plan === "year" ? "آثار+ سنة" : "آثار+ شهر"}`,
      href: "me",
      person: row.giver,
    })),
    ...fresh.map((row) => ({
      id: `s-${row.id}`,
      kind: "STORE" as const,
      at: row.createdAt,
      text: row.limited ? `${row.name} في المتجر — لفترة محدودة` : `${row.name} وصل المتجر`,
      href: "store",
      item: { spec: row.spec, mediaId: row.mediaId },
    })),
    ...(invites?.announcedAt
      ? [
          {
            id: `i-${invites.announcedAt.getTime()}`,
            kind: "STORE" as const,
            at: invites.announcedAt,
            text: `ادعُ أصدقاءك إلى آثار — ${inviteLine(invites.every, invites.coins)}`,
            href: "me",
          },
        ]
      : []),
    ...grants.map((row) => ({
      // `k-` لا `c-`: الأخيرةُ للتعليقات.
      id: `k-${row.id}`,
      kind: "STORE" as const,
      at: row.createdAt,
      text: grantText(row.coins, row.note, row.invites),
      href: "store",
    })),
    ...messages.map((row) => ({
      id: `m-${row.id}`,
      kind: "MESSAGE" as const,
      at: row.createdAt,
      text: `رسالة من ${row.sender.name}: ${row.body.slice(0, 40)}`,
      href: `dm:${row.conversationId}`,
      person: row.sender,
      group: `m:${row.conversationId}`,
      quote: row.body.slice(0, 80),
    })),
  ];

  return notes
    // وما لا صاحب له لا يُحجب: خبرُ المتجر ليس من أحد.
    .filter((note) => !note.person || !hidden.has(note.person.id))
    // وما حذفه صاحبُه لا يعود: بالسحب واحداً، أو بـ«احذف الكل».
    .filter(
      (note) => note.at.getTime() > Math.max(clearedAt, Date.now() - NOTE_DAYS * 86_400_000) && !dismissed.has(note.id),
    )
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, limit);
}

/**
 * ما لم يُقرأ: الأحدثُ من آخر فتحٍ للتبويب (`notesSeenAt`) — كانت النقطةُ تعدّ
 * كلَّ ما في ثلاثة أيام، فتبقى على الأيقونة بعد القراءة وتعود مع كل تبويب.
 */
/** الصفوفُ المجمّعة ومعها آخرُ قراءةٍ للتبويب — «جديد» ما بعدها (القاعدة ٥٦٥). */
export async function groupedNotifications(userId: string, limit = 40) {
  const [all, me] = await Promise.all([
    // يُشتقّ أكثرُ من حدّ الصفوف: ثلاثون تفاعلاً على لحظةٍ واحدة صفٌّ واحد.
    notifications(userId, Math.min(limit * 3, 150)),
    prisma.user.findUnique({ where: { id: userId }, select: { notesSeenAt: true } }),
  ]);
  return { notes: groupNotes(all).slice(0, limit), seenAt: me?.notesSeenAt ?? null };
}

/** يحذف صفّاً مجمّعاً بمعرّفاته كلّها — كالسحب على صفٍّ واحد. */
export async function dismissMany(userId: string, ids: string[]) {
  await prisma.noteDismissal.createMany({ data: [...new Set(ids)].map((noteId) => ({ userId, noteId })), skipDuplicates: true });
  forgetNotifications(userId);
}

export async function unseenCount(userId: string): Promise<number> {
  const [all, me] = await Promise.all([
    notifications(userId, 40),
    prisma.user.findUnique({ where: { id: userId }, select: { notesSeenAt: true } }),
  ]);
  const since = Math.max(me?.notesSeenAt?.getTime() ?? 0, Date.now() - 3 * 24 * 60 * 60 * 1000);
  // النقطةُ تعدّ الصفوفَ كما تُرى (القاعدة ٥٦٥): ثلاثُ تفاعلاتٍ على لحظةٍ واحدة خبرٌ واحد.
  return groupNotes(all.filter((note) => note.at.getTime() > since)).length;
}

/** فتحُ تبويب الإشعارات يقرؤها كلَّها. */
export async function markSeen(userId: string): Promise<void> {
  await prisma.user.update({ where: { id: userId }, data: { notesSeenAt: new Date() } });
}

/** حذفُ إشعارٍ واحد بالسحب — يُستثنى من الاشتقاق بعدها في كل مكان. */
export async function dismiss(userId: string, noteId: string): Promise<void> {
  await prisma.noteDismissal.upsert({
    where: { userId_noteId: { userId, noteId } },
    create: { userId, noteId },
    update: {},
  });
  forgetNotifications(userId);
}

/** «احذف الكل»: ختمٌ واحد، وما حُذف قبله واحداً واحداً لم يعد يلزم. */
export async function clearAll(userId: string): Promise<void> {
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { notesClearedAt: new Date() } }),
    prisma.noteDismissal.deleteMany({ where: { userId } }),
  ]);
  forgetNotifications(userId);
}

/** «لأنك تستحق! تمّ منحك ٥٠٠ نقطة من قبل الإدارة» — بنصّ المالك (القاعدة ١٩٨). */
export function grantText(coins: number, note: string | null, invites?: number | null): string {
  const n = coins.toLocaleString("ar-SA");
  // مكافأةُ دعوات (القاعدة ٢٤٣) لا منحٌ من الإدارة.
  if (invites) return `دعوت ${invites.toLocaleString("ar-SA")} أصدقاء إلى آثار — لك ${n} نقطة`;
  return `لأنك تستحق! تمّ منحك ${n} نقطة من قبل الإدارة${note ? ` — ${note}` : ""}`;
}

/**
 * الردود (القاعدة ٤٦٦): تعليقٌ جديد على لحظةٍ علّقتُ عليها — **بعد تعليقي الأوّل عليها لا قبله** — من
 * غيري، على لحظةٍ ليست لي (تلك «علّق» أعلاه)، ولم يُشِر إليّ (تلك «أشار إليك»). ولما ما زلتُ أراه وحده.
 */
async function replies(userId: string, limit: number) {
  const since = new Date(Date.now() - NOTE_DAYS * 86_400_000);
  const rows = await prisma.comment.findMany({
    where: {
      userId: { not: userId },
      createdAt: { gt: since },
      NOT: { mentionIds: { has: userId } },
      // إجاباتُ سؤالٍ لصاحبه وحده ليست ردوداً تُقرأ (القاعدة ٤٨٤).
      moment: { authorId: { not: userId }, answersPrivate: false, comments: { some: { userId } } },
    },
    select: {
      id: true,
      body: true,
      createdAt: true,
      momentId: true,
      moment: { select: { mediaId: true, author: { select: { name: true } } } },
      user: { select: { id: true, name: true, avatarMediaId: true } },
    },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
  if (!rows.length) return [];
  const momentIds = [...new Set(rows.map((row) => row.momentId))];
  const first = await prisma.comment.groupBy({
    by: ["momentId"],
    where: { userId, momentId: { in: momentIds } },
    _min: { createdAt: true },
  });
  const mineAt = new Map(first.map((row) => [row.momentId, row._min.createdAt?.getTime() ?? Infinity]));
  const visible = new Set<string>();
  for (const id of momentIds) if (await canSeeMoment(userId, id)) visible.add(id);
  return rows.filter(
    (row) => visible.has(row.momentId) && row.createdAt.getTime() > (mineAt.get(row.momentId) ?? Infinity),
  );
}

/** «A»، «A وB»، «A وB و٣ غيرهم» — الأسماءُ كما تُرى في الصفّ المجمّع (القاعدة ٥٦٥). */
export function namesLine(names: string[], count: number): string {
  if (count <= 1) return names[0] ?? "";
  if (count === 2) return `${names[0]} و${names[1]}`;
  const rest = count - 2;
  return rest === 1 ? `${names[0]} و${names[1]} وشخص آخر` : `${names[0]} و${names[1]} و${rest.toLocaleString("ar-SA")} غيرهم`;
}

/** فعلُ الصفّ بالمفرد والجمع — من مفتاح التجميع. */
function verbOf(group: string, many: boolean): string {
  const [kind, , author] = group.split(":");
  switch (kind) {
    case "r":
      return many ? "تفاعلوا مع لحظتك" : "تفاعل مع لحظتك";
    case "cr":
      return many ? "تفاعلوا مع تعليقك" : "تفاعل مع تعليقك";
    case "sr":
      return many ? "تفاعلوا مع قصتك" : "تفاعل مع قصتك";
    case "nr":
      return many ? "تفاعلوا مع نوتك" : "تفاعل مع نوتك";
    case "c":
      return many ? "علّقوا على لحظتك" : "علّق على لحظتك";
    case "rp":
      return many ? `علّقوا على لحظة ${author ?? ""}`.trim() : `علّق على لحظة ${author ?? ""}`.trim();
    default:
      return "";
  }
}

/**
 * يجمع الإشعارات (القاعدة ٥٦٥) — **بقرار المالك**: ثلاثُ تفاعلاتٍ على لحظةٍ واحدة صفٌّ واحد
 * «Sara وNoura و٤ غيرهم تفاعلوا مع لحظتك» بوجوههم ووجوه تفاعلهم. يُجمع ما له `group`،
 * والباقي (الإشارةُ، وطلبُ الصداقة، والهدايا، وأخبارُ آثار) صفٌّ وحده كما كان.
 *
 * والجمعُ في الإخراج لا في الاشتقاق: الخبيئةُ والحذفُ والعدُّ على الصفوف الأصليّة، والصفُّ
 * المجمّع يحمل معرّفاتها كلَّها فيُحذف بها. والتاريخُ أحدثُ ما فيه، فيصعد الصفُّ مع كلّ تفاعلٍ جديد.
 */
export function groupNotes(notes: Note[]): GroupedNote[] {
  const out: GroupedNote[] = [];
  const at = new Map<string, GroupedNote>();
  for (const note of [...notes].sort((a, b) => b.at.getTime() - a.at.getTime())) {
    const key = note.group;
    const row = key ? at.get(key) : undefined;
    if (!row) {
      const fresh: GroupedNote = {
        ...note,
        people: note.person ? [note.person] : [],
        count: note.person ? 1 : 0,
        faces: note.reaction ? [{ reaction: note.reaction, emoji: note.emoji ?? null }] : [],
        ids: [note.id],
      };
      out.push(fresh);
      if (key) at.set(key, fresh);
      continue;
    }
    row.ids.push(note.id);
    if (note.person && !row.people.some((one) => one.id === note.person!.id)) {
      row.people.push(note.person);
      row.count += 1;
    }
    if (note.reaction && row.faces.length < 3) {
      const face = { reaction: note.reaction, emoji: note.emoji ?? null };
      if (!row.faces.some((one) => one.reaction === face.reaction && one.emoji === face.emoji)) row.faces.push(face);
    }
  }
  for (const row of out) {
    if (!row.group || row.ids.length < 2) continue;
    if (row.group.startsWith("m:")) {
      // رسائلُ المحادثة الواحدة: مرسلٌ واحد، فالعددُ عددُ الرسائل.
      const n = row.ids.length;
      row.text = `${n.toLocaleString("ar-SA")} رسائل من ${row.person?.name ?? ""}`.trim();
      continue;
    }
    row.text = `${namesLine(row.people.map((one) => one.name), row.count)} ${verbOf(row.group, row.count > 1)}`;
  }
  return out;
}
