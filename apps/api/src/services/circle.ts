import { prisma } from "@athar/db";
import { forgetNotifications } from "./notifications";
import { push } from "./push";
import { CIRCLE_CAP, cleanInterests } from "@athar/shared";
import { interestCatalog } from "./interests";
import { badRequest, forbidden, notFound } from "../lib/errors";
import { blockedWith, circleIds } from "./visibility";

/** ما يُعرض عن شخصٍ في قائمة أو بطاقة. */
const PERSON = {
  id: true,
  memberNo: true,
  /// حسابٌ مفتوح: تُقرأ بطاقتُه ولحظاتُه العامّة بلا صداقة (القاعدة ٣٢ب).
  isOpen: true,
  name: true,
  handle: true,
  city: true,
  isPlus: true,
  isLite: true,
  lastSeenAt: true,
  // وضعُ التخفّي — يُقرأ ليُحجب به الحضور ثمّ يُحذف من الردّ (`maskPresence`).
  hideOnline: true,
  avatarMediaId: true,
  // الصنف الملبوس يُقرأ كاملاً: من ضغط صورةً وأعجبه إطارُها يرى اسمه
  // وسعره من مكانه، فلا يبحث عنه في المتجر.
  frame: { select: { id: true, name: true, kind: true, spec: true, mediaId: true, frameHole: true, fit: true, priceCoins: true, plusOnly: true } },
  charm: { select: { id: true, name: true, kind: true, spec: true, mediaId: true, fit: true, priceCoins: true, plusOnly: true, exclusiveTag: { select: { name: true, bg: true, fg: true } } } },
  tag: { select: { name: true, bg: true, fg: true } },
} as const;

/** الدائرة: أصدقاؤك، والطلبات الواردة، وما بقي من السقف. */
export async function circle(userId: string) {
  const ids = await circleIds(userId);

  const [members, requests, groups, placed] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: ids } },
      select: { ...PERSON, role: true, adminScope: true },
      orderBy: { name: "asc" },
    }),
    prisma.friendship.findMany({
      where: { addresseeId: userId, status: "PENDING" },
      orderBy: { createdAt: "desc" },
      select: { id: true, createdAt: true, note: true, requester: { select: PERSON } },
    }),
    prisma.friendGroup.findMany({
      where: { ownerId: userId },
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, _count: { select: { members: true } } },
    }),
    /*
      تصنيفُ كل صديق مع الدائرة نفسها.

      الشاشة تعرض لكل صفٍّ تصنيفه الحالي، فسؤالٌ لكلّ صديقٍ على حدة
      يعني مئةً وخمسين طلباً لشاشةٍ واحدة.
    */
    prisma.groupMember.findMany({
      where: { group: { ownerId: userId } },
      select: { userId: true, groupId: true },
    }),
  ]);

  const groupOf = new Map(placed.map((row) => [row.userId, row.groupId]));

  return {
    /*
      `staff`: حسابُ الإدارة ومن له اللوحة كلّها لا يُحظر (القاعدة ٣١٨)، فلا يُعرض
      عليه «حظر» في صفّه — والدورُ نفسُه لا يخرج في الردّ. والإزالةُ تبقى.
    */
    members: members.map(({ role, adminScope, ...member }) => ({
      ...member,
      staff: role === "ADMIN" || adminScope === "ALL",
      groupId: groupOf.get(member.id) ?? null,
    })),
    requests,
    groups: groups.map((g) => ({ id: g.id, name: g.name, count: g._count.members })),
    cap: CIRCLE_CAP,
    left: Math.max(0, CIRCLE_CAP - (await circleSize(userId))),
  };
}

/**
 * المقترحون: من يجمعك بهم صديقٌ مشترك — لا بحث بالاسم ولا بالبريد.
 *
 * وهذا قرار منتَج لا تبسيط: لا اكتشاف عام في آثار، فمن لا يعرفك لا يجدك.
 */
export async function suggestions(userId: string) {
  const [all, blocked, open] = await Promise.all([
    circleIds(userId),
    blockedWith(userId),
    prisma.user.findMany({ where: { isOpen: true }, select: { id: true } }),
  ]);
  // الحسابُ المفتوح ليس جسراً (القاعدة ٢٢١): آلافٌ أضافوه لا يصيرون «أصدقاء
  // أصدقاء» بعضهم لبعض — وإلّا صار اقتراحاً لغرباء، وهو الاستكشاف بعينه.
  // ولا يُقترح على صاحبه أحد.
  const openIds = new Set(open.map((row) => row.id));
  if (openIds.has(userId)) return [];
  const ids = all.filter((id) => !openIds.has(id));
  if (ids.length === 0) return [];

  const theirs = await prisma.friendship.findMany({
    where: {
      status: "ACCEPTED",
      OR: [{ requesterId: { in: ids } }, { addresseeId: { in: ids } }],
    },
    select: { requesterId: true, addresseeId: true },
  });

  // «أصدقائي» كلُّهم لا الجسورُ وحدها: الحسابُ المفتوح يُقصى من الجسور لا من
  // دائرتي — وكان يُقصى منهما فيُقترح عليّ وهو صديقي.
  const mine = new Set([...all, userId, ...blocked]);
  const counts = new Map<string, number>();
  for (const row of theirs) {
    for (const id of [row.requesterId, row.addresseeId]) {
      if (mine.has(id)) continue;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }

  // الطلبات المعلّقة في الاتجاهين لا تُقترح ثانيةً.
  const pending = await prisma.friendship.findMany({
    where: {
      status: "PENDING",
      OR: [{ requesterId: userId }, { addresseeId: userId }],
    },
    select: { requesterId: true, addresseeId: true },
  });
  for (const row of pending) {
    counts.delete(row.requesterId);
    counts.delete(row.addresseeId);
  }

  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20);
  if (top.length === 0) return [];

  const people = await prisma.user.findMany({
    where: { id: { in: top.map(([id]) => id) } },
    select: PERSON,
  });

  const mutual = new Map(top);
  return people
    .map((person) => ({ ...person, mutual: mutual.get(person.id) ?? 0 }))
    .sort((a, b) => b.mutual - a.mutual);
}

/**
 * ملفّ شخص.
 *
 * خارج الدائرة لا يُعرض إلا من يجمعك به صديقٌ مشترك أو طلبٌ معلّق —
 * والغريب تماماً «غير موجود»، فلا يُتصفَّح الناس في آثار.
 */
export async function userProfile(viewerId: string, id: string) {
  const person = await prisma.user.findUnique({
    where: { id },
    select: {
      ...PERSON,
      bio: true,
      createdAt: true,
      coverMediaId: true,
      coverY: true,
      coverX: true,
      coverZoom: true,
      background: { select: { spec: true, mediaId: true, palette: true, coverMediaId: true } },
    },
  });
  if (!person) throw notFound("لا يوجد هذا الحساب");
  // الحسابُ الموقوف «غير موجود» لغير صاحبه (القاعدة ٥٤٨).
  if (id !== viewerId && (await prisma.user.count({ where: { id, deactivatedAt: { not: null } } }))) throw notFound("لا يوجد هذا الحساب");

  const [ids, blocked] = await Promise.all([circleIds(viewerId), blockedWith(viewerId)]);
  if (blocked.includes(id)) throw notFound("لا يوجد هذا الحساب");

  const friend = ids.includes(id) || id === viewerId;
  if (friend) {
    /*
      ما يملكه من أصناف — لشاشة الإهداء وحدها.

      «لا يُهدى ما يملكه أصلاً»، فلا بدّ أن تعرف الشاشة ما عنده قبل أن
      تعرضه. ومعرّفات الأصناف لا أكثر: لا سعرَ ولا تاريخَ شراء.
    */
    const owns = await prisma.purchase.findMany({
      // ما انتهت مدّتُه لا يُعدّ مِلكاً: يُهدى له من جديد.
      where: { userId: id, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
      select: { itemId: true },
    });
    /*
      الاهتمامات (القاعدة ٣٧٤) للصديق وحده: المشتركةُ بينكما أوّلاً ثمّ ما يحبّه هو
      ولا تحبّه أنت. لا تُرسل لغير صديق — الاهتمامُ ليس باباً إلى غريب (القاعدة ٢).
    */
    const [mine, theirs, { index }] = await Promise.all([
      prisma.user.findUnique({ where: { id: viewerId }, select: { interests: true } }),
      prisma.user.findUnique({ where: { id }, select: { interests: true } }),
      interestCatalog(),
    ]);
    const myInterests = new Set(cleanInterests(mine?.interests ?? [], index));
    const theirInterests = cleanInterests(theirs?.interests ?? [], index);
    const interests = {
      shared: theirInterests.filter((one) => myInterests.has(one)),
      theirs: theirInterests.filter((one) => !myInterests.has(one)),
      mineCount: myInterests.size,
    };
    return {
      person,
      friend: true as const,
      mutual: 0,
      pending: null,
      owned: owns.map((row) => row.itemId),
      interests,
    };
  }

  const [theirs, pending] = await Promise.all([
    circleIds(id),
    prisma.friendship.findFirst({
      where: {
        status: "PENDING",
        OR: [
          { requesterId: viewerId, addresseeId: id },
          { requesterId: id, addresseeId: viewerId },
        ],
      },
      select: { id: true, requesterId: true },
    }),
  ]);

  const set = new Set(theirs);
  const mutual = ids.filter((one) => set.has(one)).length;

  /*
    البطاقة تُقرأ لكلّ حسابٍ قائم — بقرار المالك.

    من أعطى رابطه أعطى بطاقته: صورةٌ واسمٌ ورقمُ عضوية، بلا لحظةٍ ولا
    محادثة حتى تُقبل الإضافة. وهذا ليس استكشافاً عامّاً (القاعدة ٢):
    لا بحثَ بالاسم ولا بالبريد ولا قائمةَ تُتصفَّح — يصلها من يصلها
    برابطٍ أعطاه صاحبه أو من قائمةٍ كان فيها.

    وكان الشرط `mutual === 0` يُخفيها، فمن حذف صديقاً لا يجمعه به أحد
    وجد صفحةَ «غير موجود» مكان من كان صديقَه أمسِ، ولا بابَ إلى إعادته.
  */
  // من يتابعني وأنا حسابٌ مفتوح تُقرأ لحظاتُه عندي (القاعدة ٢٧٨)، فلا يُرسم ملفُّه مقفولاً.
  const follower = Boolean(
    await prisma.friendship.findFirst({
      where: { status: "ACCEPTED", follow: true, requesterId: id, addresseeId: viewerId },
      select: { id: true },
    }),
  );
  return { person, friend: false as const, follower, mutual, pending, owned: [] as string[] };
}

/**
 * رقمُ عضويّةٍ إلى معرّف حساب — لرابط المشاركة (`/u/<رقم>`) حين يفتح التطبيق
 * (القاعدة ٢٢٥). البطاقةُ تُقرأ لكلّ حسابٍ قائم (القاعدة ٢٠)، فلا يكشف هذا
 * شيئاً فوقها. والمحجوبُ «غير موجود» كالرقم الذي لا صاحب له.
 */
export async function idByMemberNo(viewerId: string, memberNo: number) {
  const person = await prisma.user.findUnique({ where: { memberNo }, select: { id: true } });
  if (!person) throw notFound("لا يوجد هذا الحساب");
  if ((await blockedWith(viewerId)).includes(person.id)) throw notFound("لا يوجد هذا الحساب");
  return { id: person.id };
}

// ───────────────────────────── الكتابة ─────────────────────────────

/** عدد من في دائرة شخص. */
async function circleSize(userId: string): Promise<number> {
  // المتابعةُ لا تأخذ خانةً من السقف (القاعدة ٢٦٣): مَن تابع حسابَ الإدارة
  // تبقى له ١٥٠ صديقاً كاملة.
  return prisma.friendship.count({
    where: { status: "ACCEPTED", follow: false, OR: [{ requesterId: userId }, { addresseeId: userId }] },
  });
}

/**
 * السقف يُفحص للطرفين لا للطالب وحده.
 *
 * فحصُ جانبٍ واحد يجعل الدائرة تتجاوز مئةً وخمسين من الجهة الأخرى: من
 * امتلأت دائرته لا يُقبل فيها أحد ولو كان هو المدعوّ.
 */
async function assertRoomForBoth(a: string, b: string) {
  // الحسابُ المفتوح لا سقفَ لجانبه (القاعدة ٢٢١): حسابُ الدعم والأخبار يقبل
  // الآلاف. والطرفُ الآخر يبقى على سقفه — إضافتُه تأخذ خانةً من دائرته.
  const open = await prisma.user.findMany({
    where: { id: { in: [a, b] }, isOpen: true },
    select: { id: true },
  });
  const uncapped = new Set(open.map((row) => row.id));
  const [sizeA, sizeB] = await Promise.all([
    uncapped.has(a) ? 0 : circleSize(a),
    uncapped.has(b) ? 0 : circleSize(b),
  ]);
  if (sizeA >= CIRCLE_CAP || sizeB >= CIRCLE_CAP) {
    throw badRequest(`الدائرة مكتملة — ${CIRCLE_CAP} صديقاً هو السقف`);
  }
}

/**
 * طلب صداقة — من بطاقةِ من وصلتَ إليه.
 *
 * ولا يُشترط صديقٌ مشترك: من فتح بطاقةً يرسل طلباً، وصاحبُها هو من
 * يقبل أو يدع. والحارسُ هو القبول لا الوصول — ومن حذف صديقاً يستطيع
 * أن يعيده، وذلك ما لم يكن ممكناً حين كان الشرط قائماً.
 */
export async function requestFriend(userId: string, targetId: string, source?: "DISCOVER") {
  if (targetId === userId) throw badRequest("لا يمكنك إضافة نفسك");

  const blocked = await blockedWith(userId);
  if (blocked.includes(targetId)) throw notFound("لا يوجد هذا الحساب");

  const target = await prisma.user.findUnique({
    where: { id: targetId },
    select: { id: true, isOpen: true, deactivatedAt: true },
  });
  if (!target || target.deactivatedAt) throw notFound("لا يوجد هذا الحساب");

  // متابعةُ الحساب المفتوح لا تأخذ خانةً (القاعدة ٢٦٣)، فلا يُسأل السقف.
  if (!target.isOpen) await assertRoomForBoth(userId, targetId);

  // طلبٌ قادمٌ من الطرف الآخر يُقبل بالطلب المقابل: لا يُنشأ طلبان.
  const incoming = await prisma.friendship.findUnique({
    where: { requesterId_addresseeId: { requesterId: targetId, addresseeId: userId } },
    select: { id: true, status: true, follow: true },
  });
  if (incoming) {
    if (incoming.status === "PENDING") return acceptFriend(userId, incoming.id);
    // الحسابُ المفتوح يُضيف متابِعَه صديقاً: المتابعةُ تصير صداقةً من الجهتين
    // ومعها خانةٌ من سقف المتابِع (القاعدة ٢٦٣).
    if (incoming.follow) {
      await prisma.friendship.update({ where: { id: incoming.id }, data: { follow: false } });
    }
    return { status: "ACCEPTED" as const };
  }

  const row = await prisma.friendship.upsert({
    where: { requesterId_addresseeId: { requesterId: userId, addresseeId: targetId } },
    create: { requesterId: userId, addresseeId: targetId, source: source ?? null },
    update: {},
    select: { id: true },
  });

  // الحسابُ المفتوح يقبل بنفسه (القاعدة ٢٢١): لا أحدَ يقبل آلاف الطلبات بيده،
  // وطلبٌ معلّقٌ عند حساب الدعم بابٌ مغلقٌ في وجه من يسأل.
  if (target.isOpen) return followOpen(userId, row.id);

  // الطلبُ يصل في الحال لا بعد انقضاء خبيئة إشعارات صاحبه.
  forgetNotifications(targetId);
  const who = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
  void push({
    userId: targetId,
    kind: "FRIEND",
    title: "طلب صداقة جديد",
    body: `${who?.name ?? "شخص"} يبغى يكون من دائرتك`,
    path: "/circle",
  });

  return { status: "PENDING" as const };
}

/**
 * قبول طلب.
 *
 * ويُكتب سطرٌ في خطّ كلٍّ منهما: «صار صديقاً لفلان» حدثٌ في حياة
 * الدائرة، ويراه كلٌّ في صفحته لا في صفحة الآخر.
 */
export async function acceptFriend(userId: string, friendshipId: string) {
  const friendship = await prisma.friendship.findUnique({
    where: { id: friendshipId },
    select: { id: true, requesterId: true, addresseeId: true, status: true, source: true },
  });
  if (!friendship || friendship.addresseeId !== userId) throw notFound("لا يوجد هذا الطلب");
  if (friendship.status === "ACCEPTED") return { status: "ACCEPTED" as const };

  // طلبٌ جاء من «اكتشف العالم» يُقبل والطرفان مؤهّلان الآن (القاعدة ٥٠٣): عمرٌ صُحّح أو منعٌ
  // بعد الإرسال يُسقطه — الأهليّةُ تُفحص في كلّ باب لا عند الإرسال وحده.
  if (friendship.source === "DISCOVER") {
    const { accessOf } = await import("./world");
    const [mine, theirs] = await Promise.all([accessOf(userId), accessOf(friendship.requesterId)]);
    if (mine !== "ok" || theirs !== "ok") throw forbidden("لا يمكن قبول هذا الطلب الآن");
  }

  await assertRoomForBoth(friendship.requesterId, friendship.addresseeId);

  const [me, other] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { name: true, isOpen: true } }),
    prisma.user.findUnique({ where: { id: friendship.requesterId }, select: { name: true, isOpen: true } }),
  ]);

  // ولا يُكتب في خطّ الحساب المفتوح «أصبح صديق فلان» لكل من أضافه: آلافُ
  // الأسطر تدفن أخباره. والسطرُ يبقى في خطّ من أضافه.
  const lines = [];
  if (!me?.isOpen) {
    lines.push(
      prisma.moment.create({
        // والصديقُ إشارةٌ لا نصٌّ وحده: اسمُه في السطر رابطٌ إلى ملفّه.
        data: {
          authorId: userId,
          kind: "FRIEND_ADDED",
          text: other?.name ?? null,
          tags: { create: { userId: friendship.requesterId } },
        },
      }),
    );
  }
  if (!other?.isOpen) {
    lines.push(
      prisma.moment.create({
        data: {
          authorId: friendship.requesterId,
          kind: "FRIEND_ADDED",
          text: me?.name ?? null,
          tags: { create: { userId } },
        },
      }),
    );
  }

  await prisma.$transaction([
    prisma.friendship.update({ where: { id: friendshipId }, data: { status: "ACCEPTED", acceptedAt: new Date() } }),
    ...lines,
  ]);

  return { status: "ACCEPTED" as const };
}

/**
 * متابعةُ الحساب المفتوح (القاعدة ٢٦٣): تُقبل في الحال بلا سطر «أصبح صديق»
 * في خطّ أحدهما — ليست صداقة — ولا تأخذ خانةً من السقف.
 */
async function followOpen(userId: string, friendshipId: string) {
  await prisma.friendship.update({
    where: { id: friendshipId },
    data: { status: "ACCEPTED", follow: true, acceptedAt: new Date() },
  });
  forgetNotifications(userId);
  return { status: "ACCEPTED" as const };
}

/** تُرفض الطلبات بالحذف: لا حالة «مرفوض» تُبقي أثراً لمن رفض من. */
export async function ignoreFriend(userId: string, friendshipId: string) {
  const friendship = await prisma.friendship.findUnique({
    where: { id: friendshipId },
    select: { addresseeId: true, requesterId: true, status: true, source: true },
  });
  if (!friendship || friendship.addresseeId !== userId) throw notFound("لا يوجد هذا الطلب");
  if (friendship.status === "ACCEPTED") throw badRequest("الصداقة مقبولة");

  await prisma.friendship.delete({ where: { id: friendshipId } });
  // رفضُ طلبٍ من الاكتشاف يُحفظ: لا يرسل صاحبُه ثانيةً ثلاثين يوماً (القاعدة ٥٠٤).
  if (friendship.source === "DISCOVER") {
    await prisma.discoverDecline.upsert({
      where: { requesterId_addresseeId: { requesterId: friendship.requesterId, addresseeId: userId } },
      create: { requesterId: friendship.requesterId, addresseeId: userId },
      update: { createdAt: new Date() },
    });
  }
  return { ok: true };
}

/**
 * إخراج صديق من الدائرة.
 * حذفٌ للصفّ لا حالة «سابق»: الدائرة سجلّ من فيها الآن، لا أرشيف من مرّ.
 */
export async function removeFriend(userId: string, friendId: string) {
  await prisma.friendship.deleteMany({
    where: {
      OR: [
        { requesterId: userId, addresseeId: friendId },
        { requesterId: friendId, addresseeId: userId },
      ],
    },
  });
  return { ok: true };
}

/**
 * التصنيف يملكه صاحبه وحده: تصنيفك لشخصٍ «عائلة» لا يراه هو ولا غيره،
 * وهو الفرق بين تنظيمٍ لنفسك وتسميةٍ تُلصق بالناس.
 */
/**
 * «دوائر منفصلة» لمشتركي آثار+ (القاعدة ٥٧٩) — **بقرار المالك**: إنشاءُ تصنيفٍ وإضافةُ صديقٍ إليه وحدهما.
 * وما بُني قبلُ لا يُمسّ — لا بانتهاء الاشتراك ولا لمن أنشأه قبل القاعدة: تصنيفاتُه وأعضاؤها باقون، ولحظاتُه
 * الموجّهة إليها تبقى لهم وحدهم، وله أن ينشر إليها ويُخرج منها ويحذفها. فلا لحظةَ تتّسع بنفسها أبداً:
 * حذفُ تصنيفٍ يُغلق لحظاتِه على صاحبها (القاعدة ٢٥٥) ولا يفتحها.
 */
async function requireCircles(userId: string) {
  const me = await prisma.user.findUnique({ where: { id: userId }, select: { isPlus: true } });
  if (!me?.isPlus) throw forbidden("دوائر منفصلة لمشتركي آثار+");
}

export async function createGroup(userId: string, name: string) {
  const clean = name.trim().slice(0, 20);
  if (!clean) throw badRequest("اكتب اسم التصنيف");
  await requireCircles(userId);

  const last = await prisma.friendGroup.findFirst({
    where: { ownerId: userId },
    orderBy: { sortOrder: "desc" },
    select: { sortOrder: true },
  });

  const group = await prisma.friendGroup.upsert({
    where: { ownerId_name: { ownerId: userId, name: clean } },
    create: { ownerId: userId, name: clean, sortOrder: (last?.sortOrder ?? 0) + 1 },
    update: {},
    select: { id: true, name: true },
  });
  return group;
}

export async function deleteGroup(userId: string, groupId: string) {
  await prisma.friendGroup.deleteMany({ where: { id: groupId, ownerId: userId } });
  return { ok: true };
}

/** نقل صديق إلى تصنيف، أو إخراجه منها كلها بقيمة فارغة. */
export async function setFriendGroup(userId: string, friendId: string, groupId: string | null) {
  const circle = await circleIds(userId);
  if (!circle.includes(friendId)) throw forbidden("ليس من أصدقائك");

  const mine = await prisma.friendGroup.findMany({
    where: { ownerId: userId },
    select: { id: true },
  });
  const ids = mine.map((group) => group.id);

  // الإخراجُ مفتوح، والإضافةُ لآثار+ — والفحصُ قبل الحذف فلا يُخرَج من تصنيفه ثمّ يُردّ.
  if (groupId) await requireCircles(userId);
  await prisma.groupMember.deleteMany({ where: { userId: friendId, groupId: { in: ids } } });
  if (groupId && ids.includes(groupId)) {
    await prisma.groupMember.create({ data: { groupId, userId: friendId } });
  }
  return { ok: true };
}

/** الحظر: لا يرى أحدهما الآخر ولا يتفاعل معه، والصداقة تُفكّ إن وُجدت. */
export async function blockUser(userId: string, targetId: string) {
  if (targetId === userId) throw badRequest("لا يمكنك حظر نفسك");
  // المشرفُ لا يُحظر (القاعدة ٣١٨): بابُ الدعم والإشراف لا يُغلق من طرفٍ واحد.
  const target = await prisma.user.findUnique({ where: { id: targetId }, select: { role: true, adminScope: true } });
  if (target?.role === "ADMIN" || target?.adminScope === "ALL") throw forbidden("لا يمكن حظر حساب الإدارة");

  await prisma.$transaction([
    prisma.block.upsert({
      where: { blockerId_blockedId: { blockerId: userId, blockedId: targetId } },
      create: { blockerId: userId, blockedId: targetId },
      update: {},
    }),
    prisma.friendship.deleteMany({
      where: {
        OR: [
          { requesterId: userId, addresseeId: targetId },
          { requesterId: targetId, addresseeId: userId },
        ],
      },
    }),
  ]);
  return { ok: true };
}

export async function unblockUser(userId: string, targetId: string) {
  await prisma.block.deleteMany({ where: { blockerId: userId, blockedId: targetId } });
  return { ok: true };
}

/** المحظورون — لقائمة «المحظورون» في الخصوصية. */
export async function blockedList(userId: string) {
  const rows = await prisma.block.findMany({
    where: { blockerId: userId },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true, blocked: { select: PERSON } },
  });
  return rows.map((row) => ({ ...row.blocked, blockedAt: row.createdAt }));
}
