import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/db";
/** معرّفات الدائرة (المقبولون) بلا صاحبها — نسخةٌ هنا حتى لا تُجرّ
 * دائرةُ الويب كاملةً إلى اللوحة لأجل سطرين. */
async function circleIds(userId: string): Promise<string[]> {
  const rows = await prisma.friendship.findMany({
    where: { status: "ACCEPTED", OR: [{ requesterId: userId }, { addresseeId: userId }] },
    select: { requesterId: true, addresseeId: true },
  });
  return rows.map((row) => (row.requesterId === userId ? row.addresseeId : row.requesterId));
}

/**
 * الحظر يعمل في الاتجاهين: من حظرتَه ومن حظرك كلاهما يختفي عنك.
 * حظرٌ من طرف واحد يترك المحظور يقرأ ويعلّق، وهذا ليس حظراً.
 */
export const blockedWith = cache(async (userId: string): Promise<string[]> => {
  const rows = await prisma.block.findMany({
    where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
    select: { blockerId: true, blockedId: true },
  });
  return rows.map((row) => (row.blockerId === userId ? row.blockedId : row.blockerId));
});

/**
 * من يتابع الحسابَ المفتوح يُقرأ عنده (القاعدتان ٢٧٨ و٢٧٩) — بقرار المالك:
 * المتابعةُ لا تأخذ خانةً ولا تجعله صديقاً (القاعدة ٢٦٣)، لكنّ ما يكتبه
 * المتابِعُ لدائرته — لحظاتٍ وقصصاً ونوت — يصل إلى الإدارة التي أضافها.
 */
async function followerIds(userId: string): Promise<string[]> {
  const rows = await prisma.friendship.findMany({
    where: { status: "ACCEPTED", follow: true, addresseeId: userId },
    select: { requesterId: true },
  });
  return rows.map((row) => row.requesterId);
}

/** من تراه لحظاتُهم وقصصُهم ونوتُهم: دائرتك ومتابِعوك ناقص المحظورين، ومعك أنت. */
export async function visibleAuthors(userId: string): Promise<string[]> {
  const [ids, followers, blocked] = await Promise.all([
    circleIds(userId),
    followerIds(userId),
    blockedWith(userId),
  ]);
  const hidden = new Set(blocked);
  return [...new Set([...ids, ...followers])].filter((id) => !hidden.has(id)).concat(userId);
}

/**
 * شرط رؤية اللحظة: كاتبها في دائرتك، وجمهورها يشملك.
 * لحظاتك أنت تُرى كلها مهما كان جمهورها — أنت من اختاره.
 */
export async function visibleWhere(userId: string) {
  const authors = await visibleAuthors(userId);

  return {
    authorId: { in: authors },
    OR: [
      { authorId: userId },
      { audience: "CIRCLE" as const },
      {
        audience: "GROUP" as const,
        audienceGroup: { members: { some: { userId } } },
      },
      { audience: "PICKED" as const, viewers: { some: { userId } } },
      // الكلُّ ما عدا تصنيفاً: من ليس فيه. وتصنيفٌ حُذف لا يفتحها لأحد (القاعدة ٢٥٥).
      { audience: "EXCEPT" as const, audienceGroup: { members: { none: { userId } } } },
    ],
  };
}

/** هل يرى فلانٌ هذه اللحظة؟ نفس الشرط أعلاه لصفٍّ واحد. */
export async function canSeeMoment(userId: string, momentId: string): Promise<boolean> {
  const where = await visibleWhere(userId);
  const found = await prisma.moment.findFirst({ where: { id: momentId, ...where }, select: { id: true } });
  return Boolean(found);
}

/**
 * هل يستطيع فلانٌ التفاعل مع لحظة صاحبها؟
 * صاحب اللحظة قد يحصر التفاعل في تصنيف من دائرته — «من يمكنه التفاعل معك».
 */
export async function canInteract(userId: string, authorId: string): Promise<boolean> {
  if (userId === authorId) return true;

  const author = await prisma.user.findUnique({
    where: { id: authorId },
    select: { interactGroupId: true },
  });
  if (!author?.interactGroupId) return true;

  const member = await prisma.groupMember.findFirst({
    where: { groupId: author.interactGroupId, userId },
    select: { id: true },
  });
  return Boolean(member);
}


/**
 * من يرى هذا الملف.
 *
 * منقولةٌ حرفاً من `apps/api/src/services/visibility.ts`: معرّف الملف
 * ليس صلاحية، ومن يحصل عليه كان يقرأ به أيّ صورةٍ في القاعدة — صورةَ
 * لحظةٍ خاصة أو رسالةً بين اثنين — بلا حساب أصلاً.
 *
 * والفحص من جهة ما عُلِّق عليه الملف: صاحبه يراه دائماً، وصنف المتجر
 * للجميع، والصورة والغلاف لمن لا يحجبه حظر، واللحظة بقواعد جمهورها،
 * والقصة لدائرة صاحبها ما لم تنتهِ، والرسالة لطرفَي محادثتها.
 */
export async function canSeeMedia(userId: string, mediaId: string): Promise<boolean> {
  const media = await prisma.media.findUnique({
    where: { id: mediaId },
    select: {
      ownerId: true,
      storeItem: { select: { id: true } },
      // صورةُ الإعلان وغلافُ الثيم للجميع كصورة الصنف (القاعدتان ٢٧٢ و٢٨٨).
      storePromo: { select: { id: true } },
      storeCover: { select: { id: true } },
      storeHallWall: { select: { id: true } },
      storeHallFloor: { select: { id: true } },
      storeHallFrame: { select: { id: true } },
      storeBookPaper: { select: { id: true } },
      storeBookEnd: { select: { id: true } },
      sticker: { select: { id: true } },
      broadcast: { select: { id: true } },
      // صورةُ المود للجميع (القاعدة ٤٨٤).
      mood: { select: { id: true } },
      // صورةُ الشارة للجميع كصورة الصنف (القاعدة ٥٢٣).
      badge: { select: { id: true } },
      // صورُ تصميم الألعاب للجميع كصورة الصنف (القاعدة ٥٥٩).
      gameAsset: { select: { kind: true } },
      siteImage: { select: { key: true } },
      avatarOf: { select: { id: true } },
      coverOf: { select: { id: true } },
      moment: { select: { id: true } },
      // والصورُ بعد الأولى بقواعد لحظتها (القاعدة ٣٤٣).
      momentPhoto: { select: { momentId: true } },
      // مقطعُ اللحظة بقواعد لحظته (القاعدة ٤٣٤).
      momentVideo: { select: { id: true } },
      // مقطعٌ بين صور اللحظة (القاعدة ٥٤٢) بقواعد لحظته.
      momentPhotoVideo: { select: { momentId: true } },
      storyOf: { select: { authorId: true, expiresAt: true } },
      messageOf: { select: { conversation: { select: { aId: true, bId: true } } } },
    },
  });
  if (!media) return false;
  if (media.ownerId === userId) return true;
  // والملصقُ للجميع كصورة الصنف (القاعدة ٢٩١).
  if (media.storeItem || media.storePromo || media.storeCover || media.storeHallWall || media.storeHallFloor || media.storeHallFrame || media.storeBookPaper || media.storeBookEnd || media.sticker || media.broadcast || media.mood || media.badge || media.gameAsset || media.siteImage) return true;

  if (media.messageOf) {
    const { aId, bId } = media.messageOf.conversation;
    return aId === userId || bId === userId;
  }

  if (media.moment) return canSeeMoment(userId, media.moment.id);
  if (media.momentPhoto) return canSeeMoment(userId, media.momentPhoto.momentId);
  if (media.momentVideo) return canSeeMoment(userId, media.momentVideo.id);
  if (media.momentPhotoVideo) return canSeeMoment(userId, media.momentPhotoVideo.momentId);

  if (media.storyOf) {
    if (media.storyOf.expiresAt <= new Date()) return false;
    // ومتابِعُ الحساب المفتوح كصديقه هنا (القاعدة ٢٧٩).
    const circle = await visibleAuthors(userId);
    return circle.includes(media.storyOf.authorId);
  }

  const profileOf = media.avatarOf?.id ?? media.coverOf?.id;
  if (profileOf) {
    const blocked = await blockedWith(userId);
    return !blocked.includes(profileOf);
  }

  return false;
}
