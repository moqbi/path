import { prisma } from "@athar/db";
import { push } from "./push";
import { dropMedia } from "./media";
import { guard } from "../lib/moderation";
import { MESSAGE_KEEP_DAYS, VOICE_SECONDS } from "@athar/shared";
import { badRequest, forbidden, notFound } from "../lib/errors";
import { blockedWith, canSeeMoment, circleIds, visibleWhere } from "./visibility";
import { dmClosedReason } from "./dm-privacy";
import { canRunGroups } from "./groups";
import { assertSticker, STICKER_TEXT } from "./stickers";

/**
 * المحادثات الخاصة.
 *
 * للدائرة وحدها: قبل قبول الصداقة لا محادثة. وكل قراءةٍ وكتابةٍ تمرّ
 * على `mine()` — الطرف يُثبَت من القاعدة لا من معرّفٍ في الطلب.
 */

/** الطرفان مرتّبان دائماً، فيكون للزوج صفٌّ واحد مهما بدأ المحادثة. */
export function pairKey(x: string, y: string) {
  return x < y ? { aId: x, bId: y } : { aId: y, bId: x };
}

/** طرف المحادثة كما يُعرض. */
const PERSON = {
  id: true,
  name: true,
  isPlus: true,
  lastSeenAt: true,
  // وضعُ التخفّي — يُقرأ ليُحجب به الحضور ثمّ يُحذف من الردّ (`maskPresence`).
  hideOnline: true,
  avatarMediaId: true,
  frame: { select: { spec: true, mediaId: true, frameHole: true, fit: true } },
  charm: { select: { spec: true, mediaId: true, fit: true } },
  tag: { select: { name: true, bg: true, fg: true } },
} as const;

const MESSAGE = {
  id: true,
  body: true,
  kind: true,
  mediaId: true,
  seconds: true,
  // ملصقُ الرسالة (القاعدة ٢٩١).
  sticker: { select: { mediaId: true } },
  // لحظةٌ شاركها المرسل (القاعدة ٥٤٦) — معاينتُها تُبنى لكلّ قارئٍ بشروطه (`withMoments`).
  momentId: true,
  senderId: true,
  createdAt: true,
  deliveredAt: true,
  readAt: true,
  editedAt: true,
} as const;

/**
 * المحادثة لا تُفتح إلا بين من قُبلت بينهما الصداقة — إلّا الحسابَ المفتوح
 * (القاعدة ٢٢١): حسابُ الدعم يُراسَل بلا إضافة، فمن يسأل لا يُطلب منه أن
 * يصير صديقاً أوّلاً. والحظرُ فوقه في الاتجاهين.
 */
export async function open(userId: string, otherId: string) {
  if (userId === otherId) throw badRequest("لا يمكنك محادثة نفسك");
  // الحسابُ الموقوف لا يُراسَل حتى يرجع (القاعدة ٥٤٨).
  if (await prisma.user.count({ where: { id: otherId, deactivatedAt: { not: null } } })) throw notFound("لا يوجد هذا الحساب");

  const circle = await circleIds(userId);
  if (!circle.includes(otherId)) {
    // والحسابُ المفتوح يردّ على من يتابعه وإن لم يكن من دائرته (القاعدة ٢٦٣).
    // والمشرفُ يبدأ محادثةً مع أيّ حساب (القاعدة ٣١٧) — هو لا الطرفُ الآخر.
    const [open, blocked, staff] = await Promise.all([
      prisma.user.count({ where: { id: { in: [userId, otherId] }, isOpen: true } }),
      blockedWith(userId),
      canRunGroups(userId),
    ]);
    if ((open === 0 && !staff) || blocked.includes(otherId)) throw forbidden("المحادثة بعد قبول الإضافة");
  }

  // الخاصُّ المقفل (القاعدة ٣٨٥) — والجوابُ يقول اسمَه وسببَه.
  const closed = await dmClosedReason(userId, otherId);
  if (closed) throw forbidden(closed);

  const { aId, bId } = pairKey(userId, otherId);
  const conversation = await prisma.conversation.upsert({
    where: { aId_bId: { aId, bId } },
    create: { aId, bId },
    update: {},
    select: { id: true },
  });
  return { id: conversation.id };
}

/** قائمة المحادثات وآخر رسالةٍ في كلٍّ وعدد ما لم يُقرأ. */
export async function list(userId: string) {
  const rows = await prisma.conversation.findMany({
    // محادثةٌ بلا رسالةٍ لا تُعرض: فتحُ المحادثة يُنشئ صفّها، فكان من ضغط
    // «محادثة» في ملفّ أحدٍ ولم يكتب يظهر في قائمة الطرف الآخر.
    where: { OR: [{ aId: userId }, { bId: userId }], messages: { some: {} } },
    select: {
      id: true,
      updatedAt: true,
      aId: true,
      aHiddenAt: true,
      bHiddenAt: true,
      a: { select: PERSON },
      b: { select: PERSON },
      messages: { select: MESSAGE, orderBy: { createdAt: "desc" }, take: 1 },
      pins: { where: { userId }, select: { createdAt: true } },
      _count: {
        select: { messages: { where: { senderId: { not: userId }, readAt: null } } },
      },
    },
    orderBy: { updatedAt: "desc" },
  });

  const conversations = rows.filter((row) => !hiddenFor(row, userId, row.messages[0]?.createdAt)).map((row) => ({
    id: row.id,
    updatedAt: row.updatedAt,
    other: row.a.id === userId ? row.b : row.a,
    last: row.messages[0] ?? null,
    unseen: row._count.messages,
    /** مفضّلةٌ مثبّتةٌ أعلى القائمة (القاعدة ٢٢٠). */
    pinned: row.pins.length > 0,
    pinnedAt: row.pins[0]?.createdAt ?? null,
  }));
  // المفضّلةُ أوّلاً بترتيب تثبيتها، ثمّ البقيّةُ بآخر رسالة كما كانت.
  conversations.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (a.pinnedAt && b.pinnedAt) return a.pinnedAt.getTime() - b.pinnedAt.getTime();
    return 0;
  });
  return { conversations };
}

/** حدُّ المفضّلة — ثلاثٌ تبقى أعلى القائمة، وما زاد قائمةٌ ثانية لا مفضّلة. */
export const PIN_MAX = 3;

/** تثبيتُ محادثةٍ مفضّلةً أو فكُّه (القاعدة ٢٢٠). والحدُّ يُفحص هنا لا في الشاشة وحدها. */
export async function pin(userId: string, conversationId: string, on: boolean) {
  await mine(userId, conversationId);
  if (!on) {
    await prisma.conversationPin.deleteMany({ where: { userId, conversationId } });
    return { pinned: false };
  }
  const already = await prisma.conversationPin.findUnique({
    where: { userId_conversationId: { userId, conversationId } },
    select: { userId: true },
  });
  if (already) return { pinned: true };
  const count = await prisma.conversationPin.count({ where: { userId } });
  if (count >= PIN_MAX) throw badRequest("المفضّلة ثلاث محادثات بالكثير");
  await prisma.conversationPin.create({ data: { userId, conversationId } });
  return { pinned: true };
}

/** يثبت أن المستخدم طرفٌ في المحادثة، ويردّ الطرفين. */
async function mine(userId: string, conversationId: string) {
  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    select: { id: true, aId: true, bId: true },
  });
  if (!conversation) throw notFound("المحادثة غير موجودة");
  if (conversation.aId !== userId && conversation.bId !== userId) {
    // «ليست لك» تقول إنّها موجودة؛ و«غير موجودة» لا تقول شيئاً.
    throw notFound("المحادثة غير موجودة");
  }
  return conversation;
}

/** الطرف الآخر — إليه تُدفع الأحداث. */
export const otherSide = (conversation: { aId: string; bId: string }, userId: string) =>
  conversation.aId === userId ? conversation.bId : conversation.aId;

/** محادثةٌ برسائلها، بصفحاتٍ بمؤشّر: الأحدث أولاً ثم ما قبله. */
export async function thread(
  userId: string,
  conversationId: string,
  options: { cursor?: string; limit: number },
) {
  await mine(userId, conversationId);

  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    select: { id: true, a: { select: PERSON }, b: { select: PERSON } },
  });
  if (!conversation) throw notFound("المحادثة غير موجودة");

  const rows = await prisma.message.findMany({
    where: { conversationId },
    select: MESSAGE,
    orderBy: { createdAt: "desc" },
    take: options.limit + 1,
    cursor: options.cursor ? { id: options.cursor } : undefined,
    skip: options.cursor ? 1 : 0,
  });

  const more = rows.length > options.limit;
  const page = more ? rows.slice(0, options.limit) : rows;

  return {
    id: conversation.id,
    other: conversation.a.id === userId ? conversation.b : conversation.a,
    // تُقلب لتُعرض بترتيب الزمن، والمؤشّر يبقى على الأقدم في الصفحة.
    messages: await withMoments(userId, [...page].reverse()),
    nextCursor: more ? page.at(-1)?.id : undefined,
  };
}

/**
 * معاينةُ اللحظة المشاركة (القاعدة ٥٤٦) **لمن يراها وحده** — بشرط `visibleWhere` نفسه: لحظةٌ
 * خاصّةٌ لم تُكتب للقارئ، أو صاحبُها حذفه، تُعرض «غير متاحة» لا معاينة. والرسالةُ تحمل
 * المعرّفَ وحده، فلا يخرج من اللحظة شيءٌ لم يكن القارئُ يراه.
 */
const PREVIEW = {
  id: true,
  kind: true,
  text: true,
  mediaId: true,
  musicTitle: true,
  placeName: true,
  author: { select: { id: true, name: true, avatarMediaId: true } },
} as const;

export async function withMoments<T extends { momentId: string | null }>(viewerId: string, messages: T[]) {
  const ids = [...new Set(messages.map((m) => m.momentId).filter((id): id is string => Boolean(id)))];
  if (!ids.length) return messages.map((m) => ({ ...m, moment: null }));
  const seen = await prisma.moment.findMany({ where: { id: { in: ids }, ...(await visibleWhere(viewerId)) }, select: PREVIEW });
  const byId = new Map(seen.map((m) => [m.id, { ...m, text: m.text ? m.text.slice(0, 160) : null }]));
  return messages.map((m) => ({
    ...m,
    moment: m.momentId ? (byId.get(m.momentId) ?? { id: m.momentId, hidden: true as const }) : null,
  }));
}

/** الملف المرفق لمرسله ومعتمدٌ وبالنوع الذي يدّعيه. */
async function ownMedia(userId: string, mediaId: string, kind: "audio" | "image") {
  const media = await prisma.media.findFirst({
    where: { id: mediaId, ownerId: userId, ready: true },
    select: { id: true, mime: true },
  });
  if (!media) throw notFound("الملف غير موجود");
  const family = kind === "audio" ? "audio/" : "image/";
  if (!media.mime.startsWith(family)) throw badRequest("صيغة غير مدعومة");
  return media.id;
}

type Sent = Awaited<ReturnType<typeof send>>;

/**
 * إرسال: نصّاً أو صوتاً أو صورة.
 *
 * والمعاملة واحدة: الرسالة وطابع المحادثة يُكتبان معاً — رسالةٌ تُكتب
 * ولا يرتفع طابع محادثتها تبقى تحت القائمة ولا يراها صاحبها.
 */
export async function send(
  userId: string,
  conversationId: string,
  input: { kind: "TEXT" | "VOICE" | "PHOTO"; body?: string; mediaId?: string; seconds?: number; stickerId?: string; momentId?: string },
) {
  const conversation = await mine(userId, conversationId);

  // الحظرُ يقطع المحادثة القائمة أيضاً (القاعدة ٢٤): المحادثةُ تبقى صفّاً بعد
  // الحظر، فلولا هذا لبقي المحظورُ يكتب فيها.
  if ((await blockedWith(userId)).includes(otherSide(conversation, userId))) {
    throw notFound("المحادثة غير موجودة");
  }
  // والمحادثةُ القائمة لا تبقى باباً بعد إقفال الخاصّ (القاعدة ٣٨٥).
  const closed = await dmClosedReason(userId, otherSide(conversation, userId));
  if (closed) throw forbidden(closed);

  let body = "";
  let mediaId: string | null = null;
  let seconds: number | null = null;

  let stickerId: string | null = null;
  let momentId: string | null = null;

  // لحظةٌ تُشارك (القاعدة ٥٤٦): للطرفين أن يرياها معاً — لا تُرسل لحظةٌ إلى من لم تُكتب له.
  if (input.kind === "TEXT" && input.momentId) {
    const to = otherSide(conversation, userId);
    if (!(await canSeeMoment(userId, input.momentId))) throw notFound("اللحظة غير موجودة");
    if (!(await canSeeMoment(to, input.momentId))) throw forbidden("صديقك ما يقدر يشوف هذي اللحظة");
    momentId = input.momentId;
    body = (input.body ?? "").trim().slice(0, 500);
    if (body) await guard(body);
    // ونسخةٌ قديمة لا تعرف المعاينة تقرأ النصّ وحده.
    else body = "شاركك لحظة";
  } else if (input.kind === "TEXT" && input.stickerId) {
    // الملصقُ رسالةٌ نصّيّة نصُّها «ملصق» — تقرؤها النسخُ القديمة كلمةً (القاعدة ٢٩١).
    stickerId = await assertSticker(userId, input.stickerId);
    body = STICKER_TEXT;
  } else if (input.kind === "TEXT") {
    body = (input.body ?? "").trim().slice(0, 2000);
    if (!body) throw badRequest("اكتب شيئاً");
    await guard(body);
  } else if (input.kind === "VOICE") {
    if (!input.mediaId) throw badRequest("ما وصل التسجيل");
    mediaId = await ownMedia(userId, input.mediaId, "audio");

    // الحدّ عشرون ثانية ومئةٌ وعشرون للمشترك — يُفحص هنا لأنّ الشاشة
    // ليست حدّاً، والمدّة الحقيقية قيست من الملف عند اعتماده.
    const me = await prisma.user.findUnique({
      where: { id: userId },
      select: { isPlus: true },
    });
    const cap = me?.isPlus ? VOICE_SECONDS.plus : VOICE_SECONDS.free;
    seconds = Math.round(input.seconds ?? 0);
    if (seconds < 1) throw badRequest("التسجيل قصير جداً");
    if (seconds > cap) {
      throw badRequest(
        me?.isPlus ? `الحدّ ${cap} ثانية` : `الحدّ ${cap} ثانية — ومع آثار+ ${VOICE_SECONDS.plus}`,
      );
    }
  } else {
    if (!input.mediaId) throw badRequest("ما وصلت الصورة");
    mediaId = await ownMedia(userId, input.mediaId, "image");
  }

  const [message] = await prisma.$transaction([
    prisma.message.create({
      data: { conversationId, senderId: userId, body, kind: input.kind, mediaId, seconds, stickerId, momentId },
      select: MESSAGE,
    }),
    prisma.conversation.update({
      where: { id: conversationId },
      data: { updatedAt: new Date() },
    }),
  ]);

  const to = otherSide(conversation, userId);

  const who = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
  /*
    «وصلت» (القاعدة ٤٣٠): المستلمُ في التطبيق الآن (ظهر في آخر دقيقتين) فالرسالةُ عنده؛
    وإلّا فحين يقبل خادمُ التنبيهات التنبيهَ لجهازه — ما لم يُرسَل (أطفأ التنبيهات، بلا جهاز،
    وضعٌ هادئ) يبقى صحّاً واحداً حتى يفتح التطبيق.
  */
  const reader = await prisma.user.findUnique({ where: { id: to }, select: { lastSeenAt: true } });
  const delivered = () =>
    prisma.message
      .updateMany({ where: { id: message.id, deliveredAt: null }, data: { deliveredAt: new Date() } })
      .catch(() => undefined);
  if (reader?.lastSeenAt && Date.now() - reader.lastSeenAt.getTime() < 120_000) {
    await delivered();
    message.deliveredAt = new Date();
  }

  void push({
    userId: to,
    kind: "DM",
    // العنوانُ يقول ما جرى ومن فعله، والمتنُ ما قيل (القاعدة ١٦٨).
    title: `رسالة جديدة من ${who?.name ?? "صديقك"}`,
    // ولا يُكتب متنُ الرسالة الصوتية ولا الصورة: نوعُها خبرُها.
    body:
      input.kind === "TEXT"
        ? body.slice(0, 140)
        : input.kind === "VOICE"
          ? "رسالة صوتية"
          : "صورة",
    // صورةُ الرسالة أو ملصقُها تُرى في التنبيه (القاعدة ٣٨٨).
    image: input.kind === "PHOTO" ? mediaId : message.sticker?.mediaId,
    path: `/dm/${conversationId}`,
  }).then((outcome) => (outcome === "sent" ? delivered() : undefined));

  // ومعه معاينةُ اللحظة المشاركة لمرسلها — الشاشةُ تكتب الردَّ في المحادثة في الحال.
  const [shown] = await withMoments(userId, [message]);
  return { message: shown!, to, conversationId };
}

/** تعديل رسالة: لصاحبها وحده، ويبقى أثر التعديل ظاهراً للطرفين. */
export async function edit(userId: string, messageId: string, body: string) {
  await guard(body);
  const message = await prisma.message.findUnique({
    where: { id: messageId },
    select: { senderId: true, conversationId: true, body: true, kind: true, stickerId: true },
  });
  if (!message) throw notFound("الرسالة غير موجودة");
  if (message.senderId !== userId) throw forbidden("لا تُعدَّل رسالة غيرك");
  if (message.kind !== "TEXT" || message.stickerId) throw badRequest("النصّ وحده يُعدَّل");

  const clean = body.trim().slice(0, 2000);
  if (!clean) throw badRequest("اكتب شيئاً");

  const conversation = await mine(userId, message.conversationId);
  const updated = await prisma.message.update({
    where: { id: messageId },
    data: { body: clean, editedAt: new Date() },
    select: MESSAGE,
  });
  return { message: updated, to: otherSide(conversation, userId), conversationId: conversation.id };
}

/**
 * حذفُ رسالة (القاعدة ٣٦٧): لمرسلها وحده، ومن الطرفين — كحذف المحادثة، لا نصفُ حذفٍ
 * يُبقي نسخةً عند الآخر. وملفُّها (صورة أو صوت) يذهب ببكسلاته (القاعدة ١٠٤). وبلاغٌ
 * سبق عليها يبقى بنسخته (`Report.context` — القاعدة ١٩٥)، فالحذفُ لا يمحو الدليل.
 */
export async function removeMessage(userId: string, messageId: string) {
  const message = await prisma.message.findUnique({
    where: { id: messageId },
    select: { senderId: true, conversationId: true, mediaId: true },
  });
  if (!message) throw notFound("الرسالة غير موجودة");
  if (message.senderId !== userId) throw forbidden("لا تُحذف رسالة غيرك");
  const conversation = await mine(userId, message.conversationId);
  await prisma.message.delete({ where: { id: messageId } });
  if (message.mediaId) await dropMedia([message.mediaId]).catch(() => {});
  return { to: otherSide(conversation, userId), conversationId: conversation.id };
}

/**
 * حذفُ المحادثة لصاحبه وحده — **بقرار المالك** (القاعدة ٤٧٥)، ونقضاً لـ«للطرفين»: كانت تختفي
 * من قائمة الآخر بلا علمه. الآن تُختم مخفيّةً عنه، وما لم يُقرأ يُقرأ، ومفضّلتُه تُفكّ. ورسالةٌ
 * بعد الختم — منه أو من الآخر — تُعيدها بأرشيفها، والأرشيفُ يُكنس بعد شهرٍ كما كان.
 */
export async function remove(userId: string, conversationId: string) {
  const conversation = await mine(userId, conversationId);
  const now = new Date();
  await prisma.$transaction([
    prisma.conversation.update({
      where: { id: conversationId },
      data: conversation.aId === userId ? { aHiddenAt: now } : { bHiddenAt: now },
    }),
    prisma.message.updateMany({
      where: { conversationId, senderId: { not: userId }, readAt: null },
      data: { readAt: now, deliveredAt: now },
    }),
    prisma.conversationPin.deleteMany({ where: { userId, conversationId } }),
  ]);
  return { ok: true, conversationId };
}

/** مخفيّةٌ عن هذا الطرف ما دامت لم تصل رسالةٌ بعد حذفه. */
export function hiddenFor(
  row: { aId: string; aHiddenAt: Date | null; bHiddenAt: Date | null },
  userId: string,
  last: Date | undefined,
): boolean {
  const at = row.aId === userId ? row.aHiddenAt : row.bHiddenAt;
  return Boolean(at && (!last || last <= at));
}

/** «قُرئت»: والقراءة تستلزم التسليم فيُكتبان معاً. */
export async function markRead(userId: string, conversationId: string) {
  const conversation = await mine(userId, conversationId);
  const now = new Date();
  const { count } = await prisma.message.updateMany({
    where: { conversationId, senderId: { not: userId }, readAt: null },
    data: { readAt: now, deliveredAt: now },
  });
  return { read: count, to: otherSide(conversation, userId), conversationId };
}

/** «وصلت»: كل ما لم يُسلَّم في محادثات هذا الشخص. */
export async function markDelivered(userId: string) {
  const { count } = await prisma.message.updateMany({
    where: {
      senderId: { not: userId },
      deliveredAt: null,
      conversation: { OR: [{ aId: userId }, { bId: userId }] },
    },
    data: { deliveredAt: new Date() },
  });
  return { delivered: count };
}

export async function unreadCount(userId: string) {
  const count = await prisma.message.count({
    where: {
      readAt: null,
      senderId: { not: userId },
      conversation: { OR: [{ aId: userId }, { bId: userId }] },
    },
  });
  // والمجموعاتُ في الشارة نفسها (القاعدة ٢١٥): رقمُ المحادثات يقول كم ينتظر.
  const { unreadCount: groupUnread } = await import("./groups");
  return { unread: count + (await groupUnread(userId)) };
}

/**
 * كنس ما تجاوز ثلاثين يوماً.
 *
 * حذفٌ فعليّ من القاعدة لا إخفاءٌ في الاستعلام: «لا نحتفظ بها» تعني
 * ألّا تبقى صفوفها. والمحادثة التي لم يبقَ فيها شيء تذهب معها — صفٌّ
 * فارغ يبقي اسم من حادثتَ وتاريخَه بلا سبب.
 */
export async function sweepOld(): Promise<number> {
  const cutoff = new Date(Date.now() - MESSAGE_KEEP_DAYS * 86_400_000);

  // الملفات أولاً: حذف الرسالة يُفرغ `mediaId` ويترك بكسلاتها في الدلو.
  // ويُحذف ما جُمعت ملفّاتُه وحده، وما بلا ملفّ: لو حُذفت القديمةُ كلُّها وجُمع ٥٠٠ ملفٍّ
  // فقط لبقي ما زاد في الدلو بلا رسالةٍ تدلّ عليه (القاعدة ٤٢٤). والباقي في الدورة التالية.
  const orphans = await prisma.message.findMany({
    where: { createdAt: { lt: cutoff }, mediaId: { not: null } },
    select: { id: true, mediaId: true },
    take: 500,
  });

  const withFiles = await prisma.message.deleteMany({ where: { id: { in: orphans.map((row) => row.id) } } });
  const bare = await prisma.message.deleteMany({ where: { createdAt: { lt: cutoff }, mediaId: null } });
  const count = withFiles.count + bare.count;
  await prisma.conversation.deleteMany({
    where: { messages: { none: {} }, createdAt: { lt: cutoff } },
  });

  const ids = orphans.map((row) => row.mediaId).filter((id): id is string => !!id);
  if (ids.length > 0) {
    const { dropMedia } = await import("./media");
    await dropMedia(ids);
  }
  return count;
}

export type { Sent };
