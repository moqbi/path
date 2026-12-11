import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { blockedWith } from "@/lib/visibility";

/**
 * وجوهُ اللحظة في صفّين (القاعدة ٥٢٦) — نسخةُ `withFaces` في `apps/api/src/services/feed.ts`
 * حرفاً بحرف: من تفاعل بوجهه، ثمّ من علّق بلا تفاعل بفقاعة التعليق، ثمّ من شاهد باهتاً — للجميع.
 * ثلاثةَ عشر في البطاقة و`people` عددُهم كلّهم لـ«+N». والمحجوبُ في الاتجاهين خارجها، وصاحبُها
 * لا يُعدّ، وفي سؤالٍ «إجاباتُه لصاحبه وحده» لا يُقال لغيره من أجاب.
 */
export type Face = {
  id: string;
  name: string;
  avatarMediaId: string | null;
  reaction: { kind: string; emoji: string | null } | null;
  commented: boolean;
};

const FACE_COUNT = 13;

type Touch = { momentId: string; userId: string; kind: string | null; emoji: string | null; src: number; at: Date };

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
export async function withFaces<T extends { id: string; author: { id: string }; answersPrivate?: boolean }>(
  moments: T[],
  viewerId: string,
): Promise<(T & { faces: Face[]; people: number; saved: boolean; savers: number; answers?: number; answerLocked?: boolean })[]> {
  if (!moments.length) return [];
  const ids = moments.map((m) => m.id);
  const [touches, blocked, saves, counts] = await Promise.all([
    prisma.$queryRaw<Touch[]>`
      SELECT r."momentId", r."userId", r.kind::text AS kind, r.emoji, 0 AS src, r."createdAt" AS at
        FROM "Reaction" r WHERE r."momentId" IN (${Prisma.join(ids)})
      UNION ALL
      SELECT c."momentId", c."userId", NULL, NULL, 1, MIN(c."createdAt")
        FROM "Comment" c WHERE c."momentId" IN (${Prisma.join(ids)}) GROUP BY c."momentId", c."userId"
      UNION ALL
      SELECT v."momentId", v."userId", NULL, NULL, 2, v."seenAt"
        FROM "View" v WHERE v."momentId" IN (${Prisma.join(ids)})`,
    blockedWith(viewerId),
    // في مفضّلة القارئ؟ (القاعدة ٥٢٥) — لعلامة الحفظ في أسفل البطاقة.
    prisma.momentSave.findMany({ where: { userId: viewerId, momentId: { in: ids } }, select: { momentId: true } }),
    // كم حفظها — عددٌ بلا أسماء، للجميع (القاعدة ٥٤٦).
    prisma.momentSave.groupBy({ by: ["momentId"], where: { momentId: { in: ids } }, _count: { _all: true } }),
  ]);
  const savedIds = new Set(saves.map((row) => row.momentId));
  const saversOf = new Map(counts.map((row) => [row.momentId, row._count._all]));
  const byMoment = new Map<string, Touch[]>();
  for (const row of touches) (byMoment.get(row.momentId) ?? byMoment.set(row.momentId, []).get(row.momentId)!).push(row);
  const ordered = moments.map((moment) =>
    orderTouches(byMoment.get(moment.id) ?? [], new Set([moment.author.id, ...blocked]), Boolean(moment.answersPrivate) && moment.author.id !== viewerId),
  );
  const userIds = [...new Set(ordered.flatMap((list) => list.slice(0, FACE_COUNT).map((one) => one.userId)))];
  const users = userIds.length
    ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true, avatarMediaId: true } })
    : [];
  const userById = new Map(users.map((user) => [user.id, user]));
  return moments.map((moment, index) => {
    const list = ordered[index]!;
    const faces = list.slice(0, FACE_COUNT).flatMap((one) => {
      const user = userById.get(one.userId);
      return user ? [{ ...user, reaction: one.reaction, commented: one.commented }] : [];
    });
    const out = { ...moment, faces, people: list.length, saved: savedIds.has(moment.id), savers: saversOf.get(moment.id) ?? 0 };
    // السؤال (القاعدة ٥٣٧) — نسخةُ `withFaces` في الخادم حرفاً بحرف.
    const asked = moment as T & { kind?: string; bestAnswer?: { user: { id: string } } | null };
    if (asked.kind !== "QUESTION") return out;
    const rows = byMoment.get(moment.id) ?? [];
    const answers = rows.filter((row) => row.src === 1 && row.userId !== moment.author.id).length;
    const mine = moment.author.id === viewerId;
    const answered = rows.some((row) => row.src === 1 && row.userId === viewerId);
    const answerLocked = !mine && !moment.answersPrivate && !answered;
    const best = asked.bestAnswer ?? null;
    const showBest = best && (mine || (!moment.answersPrivate && answered) || best.user.id === viewerId);
    return { ...out, answers, answerLocked, bestAnswer: showBest ? best : null };
  });
}
