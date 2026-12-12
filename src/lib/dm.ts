import "server-only";
import { maskPresence } from "@/lib/presence";
import { prisma } from "@/lib/db";
import { circleIds } from "@/lib/circle";
import { sweepStories } from "@/lib/stories";
import { sweepPendingSignups } from "@/lib/signup";
import { dropMedia, migrateToCloud } from "@/lib/media";
import { groupUnread } from "@/lib/groups";
import { visibleWhere } from "@/lib/visibility";

/** الطرفان مرتّبان دائماً، فيكون للزوج صفٌّ واحد مهما بدأ المحادثة. */
export function pairKey(x: string, y: string): { aId: string; bId: string } {
  return x < y ? { aId: x, bId: y } : { aId: y, bId: x };
}

/** المحادثة لا تُفتح إلا بين من قُبلت بينهما الصداقة. */
export async function openConversation(me: string, other: string): Promise<string> {
  if (me === other) throw new Error("لا يمكنك محادثة نفسك");

  const circle = await circleIds(me);
  if (!circle.includes(other)) throw new Error("المحادثة للأصدقاء فقط");

  const { aId, bId } = pairKey(me, other);
  const conversation = await prisma.conversation.upsert({
    where: { aId_bId: { aId, bId } },
    create: { aId, bId },
    update: {},
    select: { id: true },
  });
  return conversation.id;
}

/** طرف المحادثة: صورته ووسمه — نفس ما يُعرض في بقية الشاشات. */
const PERSON = {
  id: true,
  name: true,
  isPlus: true,
  isLite: true,
  lastSeenAt: true,
  // وضعُ التخفّي — يُقرأ ليُحجب به الحضورُ ثمّ يُحذف (`maskPresence`).
  hideOnline: true,
  avatarMediaId: true,
  frame: { select: { spec: true, mediaId: true, frameHole: true, fit: true } },
  charm: { select: { spec: true, mediaId: true, fit: true } },
  tag: { select: { name: true, bg: true, fg: true } },
} as const;

export async function conversationsFor(userId: string) {
  const rows = await prisma.conversation.findMany({
    // محادثةٌ بلا رسالةٍ لا تُعرض: فتحُها يُنشئ صفّها قبل أن يُكتب شيء.
    where: { OR: [{ aId: userId }, { bId: userId }], messages: { some: {} } },
    select: {
      id: true,
      updatedAt: true,
      aId: true,
      aHiddenAt: true,
      bHiddenAt: true,
      a: { select: PERSON },
      b: { select: PERSON },
      messages: {
        select: {
          body: true,
          kind: true,
          seconds: true,
          createdAt: true,
          senderId: true,
          deliveredAt: true,
          readAt: true,
        },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
      // المفضّلةُ لصاحبها وحده (القاعدة ٢٢٠) — نسخةُ الخادم.
      pins: { where: { userId }, select: { createdAt: true } },
      _count: {
        select: { messages: { where: { senderId: { not: userId }, readAt: null } } },
      },
    },
    orderBy: { updatedAt: "desc" },
  });

  // ما حذفه صاحبُه يُخفى عنه حتى تصل رسالةٌ بعد الحذف (القاعدة ٤٧٥) — نسخةُ `hiddenFor` في الخادم.
  const visible = rows.filter((row) => {
    const at = row.aId === userId ? row.aHiddenAt : row.bHiddenAt;
    const last = row.messages[0]?.createdAt;
    return !(at && (!last || last <= at));
  });
  return visible.map((row) => {
    const other = maskPresence(row.a.id === userId ? row.b : row.a);
    const last = row.messages[0] ?? null;
    return {
      id: row.id,
      other,
      last,
      unread: row._count.messages > 0,
      // الشارة تقول كم رسالة تنتظر، لا «فيه جديد» وحدها.
      unseen: row._count.messages,
      pinnedAt: row.pins[0]?.createdAt ?? null,
    };
  });
}

/** حدُّ المفضّلة — كالخادم (القاعدة ٢٢٠). */
export const PIN_MAX = 3;

/** يتحقق أن المستخدم طرف في المحادثة قبل أي قراءة أو كتابة. */
export async function conversationFor(userId: string, conversationId: string) {
  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    select: {
      id: true,
      a: { select: PERSON },
      b: { select: PERSON },
      messages: {
        select: {
          id: true,
          body: true,
          kind: true,
          mediaId: true,
          seconds: true,
          senderId: true,
          createdAt: true,
          deliveredAt: true,
          readAt: true,
          editedAt: true,
          sticker: { select: { mediaId: true } },
          // لحظةٌ شاركها المرسل (القاعدة ٥٤٦) — معاينتُها بشروط القارئ أدناه.
          momentId: true,
        },
        // أحدثُ مئتين لا أقدمُها: `asc` مع `take` كان يقصّ آخرَ المحادثة فتُقرأ ناقصة.
        orderBy: { createdAt: "desc" },
        take: 200,
      },
    },
  });
  if (!conversation) return null;
  if (conversation.a.id !== userId && conversation.b.id !== userId) return null;

  // معاينةُ اللحظة لمن يراها وحده — نسخةُ `withMoments` في الخادم (القاعدة ٥٤٦).
  const ids = [...new Set(conversation.messages.map((m) => m.momentId).filter((id): id is string => Boolean(id)))];
  const seen = ids.length
    ? await prisma.moment.findMany({
        where: { id: { in: ids }, ...(await visibleWhere(userId)) },
        select: { id: true, kind: true, text: true, mediaId: true, musicTitle: true, placeName: true, author: { select: { id: true, name: true, avatarMediaId: true } } },
      })
    : [];
  const byId = new Map(seen.map((m) => [m.id, { ...m, text: m.text ? m.text.slice(0, 160) : null }]));
  return {
    ...conversation,
    messages: [...conversation.messages].reverse().map((m) => ({
      ...m,
      moment: m.momentId ? (byId.get(m.momentId) ?? { id: m.momentId, hidden: true as const }) : null,
    })),
    other: maskPresence(conversation.a.id === userId ? conversation.b : conversation.a),
    me: conversation.a.id === userId ? conversation.a : conversation.b,
  };
}

/** حدّ الرسالة الصوتية بالثواني: للجميع، ولمشتركي آثار+. */
export const VOICE_SECONDS = { free: 20, plus: 120 };

/** المحادثات تُحفظ ثلاثين يوماً ثم تذهب — من القاعدة نفسها لا من العرض. */
export const KEEP_DAYS = 30;

/** آخر كنسٍ في هذه العملية: الكنس مرّةً في الساعة يكفي، وتكراره حملٌ بلا فائدة. */
let sweptAt = 0;

/**
 * كنسُ ما تجاوز ثلاثين يوماً.
 *
 * حذفٌ فعليّ من القاعدة لا إخفاءٌ في الاستعلام: «لا نحتفظ بها» تعني ألّا
 * تبقى صفوفُها. والمحادثة التي لم يبقَ فيها شيء تذهب معها — صفٌّ فارغ
 * يبقي اسم من حادثتَ وتاريخَه بلا سبب.
 *
 * ويجري مع نبض الحضور، فلا يحتاج مهمّةً مجدولة على خادمٍ لا نملكه.
 */
export async function sweepOld(): Promise<void> {
  if (Date.now() - sweptAt < 3_600_000) return;
  sweptAt = Date.now();
  const cutoff = new Date(Date.now() - KEEP_DAYS * 86_400_000);
  try {
    // ما جُمعت ملفّاتُه وحده يُحذف، فلا يبقى في السحابة ملفٌّ بلا رسالة (القاعدة ٤٢٤).
    const withMedia = await prisma.message.findMany({
      where: { createdAt: { lt: cutoff }, mediaId: { not: null } },
      select: { id: true, mediaId: true },
      take: 500,
    });
    if (withMedia.length) {
      await prisma.message.deleteMany({ where: { id: { in: withMedia.map((row) => row.id) } } });
      await dropMedia(withMedia.map((row) => row.mediaId!));
    }
    await prisma.message.deleteMany({ where: { createdAt: { lt: cutoff }, mediaId: null } });
    await prisma.conversation.deleteMany({
      where: { messages: { none: {} }, createdAt: { lt: cutoff } },
    });
  } catch {}

  // ومع الكنس تُنقل دفعةٌ مما بقي في القاعدة إلى السحابة.
  try {
    await migrateToCloud();
  } catch {}
}

/**
 * التسليم: حضورُ المستلم على الشاشة هو دليل الوصول — لا خادم دائم بيننا
 * يخبرنا أنّ الرسالة نزلت جهازه. تُستدعى مع ختم الحضور ومع فتح المحادثات.
 */
export async function deliverTo(userId: string): Promise<void> {
  await sweepOld();
  await sweepStories();
  await sweepPendingSignups().catch(() => {});
  try {
    await prisma.message.updateMany({
      where: {
        senderId: { not: userId },
        deliveredAt: null,
        conversation: { OR: [{ aId: userId }, { bId: userId }] },
      },
      data: { deliveredAt: new Date() },
    });
  } catch {}
}

export async function unreadCount(userId: string): Promise<number> {
  const [direct, groups] = await Promise.all([
    prisma.message.count({
      where: {
        readAt: null,
        senderId: { not: userId },
        conversation: { OR: [{ aId: userId }, { bId: userId }] },
      },
    }),
    // ما لم يُقرأ في المجموعات يُجمع إلى الشارة نفسها، كالجوّال (القاعدة ٢١٥).
    groupUnread(userId),
  ]);
  return direct + groups;
}
