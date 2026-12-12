import { prisma, type GameKind } from "@athar/db";
import { notFound } from "../lib/errors";
import { circleIds } from "./visibility";

/**
 * إحصاءاتُ الألعاب (القاعدة ٥٥١): لكلّ حسابٍ ما لعبه وما فاز وخسر وتعادل، لعبةً لعبة، وترتيبُه بين
 * أصدقائه في كلٍّ منها، وآخرُ نتائجه — تُشتقّ من `Game` ولا تُخزَّن (كالقاعدة ٢٥).
 *
 * **لصاحبها ولأصدقائه وحدهم**: غيرُهما «غير موجود» (القاعدة ٢٣ب) — الملفُّ المقفول لا يكشف شيئاً
 * (القاعدة ٢٠). **والترتيبُ بأسماء من يعرفهم القارئ**: صاحبُ الإحصاءات يرى أصدقاءه، والصديقُ يرى
 * صاحبَها ونفسَه وأصدقاءهما المشتركين وحدهم — لا اسمَ من دائرةٍ ليست دائرتَه.
 *
 * اكس او وكونكت فور تُعدّ بجولاتها (`hostWins`/`guestWins`/`draws`)، والجماعيّةُ وجاكارو باللعبة.
 * والمقياسُ في الترتيب الفوزُ، إلا «إنسان حيوان جماد» فمجموعُ نقاطها.
 */

type Row = {
  id: string;
  kind: GameKind;
  hostId: string;
  guestId: string | null;
  winnerId: string | null;
  hostWins: number;
  guestWins: number;
  draws: number;
  updatedAt: Date;
  players: { userId: string; seat: number; score: number }[];
};

type Tally = { played: number; won: number; lost: number; draw: number; points: number; best: number };
const empty = (): Tally => ({ played: 0, won: 0, lost: 0, draw: 0, points: 0, best: 0 });

const KINDS: GameKind[] = ["XO", "CONNECT4", "DOTS", "LETTERS", "JACKAROO", "LUDO", "BALOOT"];
const DUEL = (kind: GameKind) => kind === "XO" || kind === "CONNECT4";

function seated(row: Row, uid: string) {
  if (DUEL(row.kind)) return row.hostId === uid || row.guestId === uid;
  return row.players.some((p) => p.userId === uid);
}

/** الفائزون في اللعبة: واحدٌ، أو فريقُه في جاكارو بأربعة. */
function winnersOf(row: Row): Set<string> {
  if (!row.winnerId) return new Set();
  if ((row.kind === "JACKAROO" || row.kind === "BALOOT") && row.players.length === 4) {
    const seat = row.players.find((p) => p.userId === row.winnerId)?.seat;
    if (seat !== undefined) return new Set(row.players.filter((p) => p.seat % 2 === seat % 2).map((p) => p.userId));
  }
  return new Set([row.winnerId]);
}

function add(t: Tally, row: Row, uid: string) {
  if (DUEL(row.kind)) {
    const host = row.hostId === uid;
    const won = host ? row.hostWins : row.guestWins;
    const lost = host ? row.guestWins : row.hostWins;
    t.played += won + lost + row.draws;
    t.won += won;
    t.lost += lost;
    t.draw += row.draws;
    return;
  }
  t.played += 1;
  const wins = winnersOf(row);
  if (!wins.size) t.draw += 1;
  else if (wins.has(uid)) t.won += 1;
  else t.lost += 1;
  const score = row.players.find((p) => p.userId === uid)?.score ?? 0;
  t.points += score;
  t.best = Math.max(t.best, score);
}

/**
 * نقاطُ الخبرة (القاعدة ٥٥٧) — **بقرار المالك** تظهر في «أنا» وملفّ الصديق وشاشة النتيجة. تُشتقّ من
 * الألعاب المنتهية ولا تُخزَّن: ٢٥ للفوز، و١٥ للتعادل، و١٠ لمن لعب وخسر — لكلّ جولةٍ في لعبتي الاثنين،
 * ولكلّ لعبةٍ في غيرهما. **ولا مستويات**: مؤجَّلةٌ (ما هو مؤقت في CLAUDE.md).
 */
export const XP = { win: 25, draw: 15, loss: 10 };
export function xpOf(row: Row, uid: string) {
  const t = empty();
  add(t, row, uid);
  return t.won * XP.win + t.draw * XP.draw + t.lost * XP.loss;
}
const XP_SELECT = {
  id: true, kind: true, hostId: true, guestId: true, winnerId: true, hostWins: true, guestWins: true, draws: true, updatedAt: true,
  players: { select: { userId: true, seat: true, score: true } },
} as const;

/** مجموعُ نقاط خبرة كلّ حسابٍ من ألعابه المنتهية. */
export async function xpTotals(userIds: string[]): Promise<Record<string, number>> {
  const ids = [...new Set(userIds)].slice(0, 8);
  const out: Record<string, number> = Object.fromEntries(ids.map((id) => [id, 0]));
  if (!ids.length) return out;
  const rows = (await prisma.game.findMany({
    where: { status: "DONE", OR: [{ hostId: { in: ids } }, { guestId: { in: ids } }, { players: { some: { userId: { in: ids } } } }] },
    take: 20000,
    select: XP_SELECT,
  })) as Row[];
  for (const row of rows) for (const id of ids) if (seated(row, id)) out[id] += xpOf(row, id);
  return out;
}

/** ما كسبه كلُّ لاعبٍ في هذه اللعبة ومجموعُه — لشاشة النتيجة. */
export async function xpForGame(row: Row) {
  const people = DUEL(row.kind) ? [row.hostId, ...(row.guestId ? [row.guestId] : [])] : row.players.map((p) => p.userId);
  const totals = await xpTotals(people);
  return Object.fromEntries(people.map((id) => [id, { gain: xpOf(row, id), total: totals[id] ?? 0 }]));
}

const metric = (kind: GameKind, t: Tally) => (kind === "LETTERS" ? t.points : t.won);

export type RecentResult = {
  result: "WIN" | "LOSS" | "DRAW";
  /** الخصمُ أو بقيّةُ اللاعبين — بأسماء من يعرفهم القارئ، و`null` لغيرهم. */
  with: (string | null)[];
  mine?: number;
  theirs?: number;
  score?: number;
  place?: number;
  of: number;
  at: string;
};

export async function gameStats(viewerId: string, targetId: string) {
  const self = viewerId === targetId;
  const [target, targetCircle, viewerCircle] = await Promise.all([
    prisma.user.findFirst({ where: { id: targetId, deactivatedAt: null }, select: { id: true, name: true } }),
    circleIds(targetId),
    self ? Promise.resolve<string[]>([]) : circleIds(viewerId),
  ]);
  if (!target) throw notFound("غير موجود");
  if (!self && !targetCircle.includes(viewerId)) throw notFound("غير موجود");

  // من تُذكر أسماؤهم في الترتيب.
  const known = new Set<string>([targetId, viewerId]);
  if (self) for (const id of targetCircle) known.add(id);
  else {
    const mine = new Set(viewerCircle);
    for (const id of targetCircle) if (mine.has(id)) known.add(id);
  }
  const ids = [...known].slice(0, 400);

  const rows = (await prisma.game.findMany({
    where: {
      status: "DONE",
      OR: [{ hostId: { in: ids } }, { guestId: { in: ids } }, { players: { some: { userId: { in: ids } } } }],
    },
    orderBy: { updatedAt: "desc" },
    take: 5000,
    select: {
      id: true,
      kind: true,
      hostId: true,
      guestId: true,
      winnerId: true,
      hostWins: true,
      guestWins: true,
      draws: true,
      updatedAt: true,
      players: { select: { userId: true, seat: true, score: true } },
    },
  })) as Row[];

  // tallies[kind][userId]
  const tallies = new Map<GameKind, Map<string, Tally>>(KINDS.map((k) => [k, new Map()]));
  for (const row of rows) {
    const people = DUEL(row.kind) ? [row.hostId, ...(row.guestId ? [row.guestId] : [])] : row.players.map((p) => p.userId);
    for (const uid of people) {
      if (!known.has(uid)) continue;
      const map = tallies.get(row.kind)!;
      const t = map.get(uid) ?? empty();
      add(t, row, uid);
      map.set(uid, t);
    }
  }

  const people = await prisma.user.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true, avatarMediaId: true },
  });
  const byId = new Map(people.map((p) => [p.id, p]));
  const nameOf = (id: string | null | undefined) => (id && known.has(id) ? byId.get(id)?.name ?? null : null);

  const total = empty();
  const kinds = KINDS.map((kind) => {
    const map = tallies.get(kind)!;
    const mine = map.get(targetId) ?? empty();
    total.played += mine.played;
    total.won += mine.won;
    total.lost += mine.lost;
    total.draw += mine.draw;
    if (!mine.played) return null;

    const board = [...map.entries()]
      .filter(([, t]) => t.played > 0)
      .sort((a, b) => metric(kind, b[1]) - metric(kind, a[1]) || b[1].played - a[1].played)
      .map(([id, t]) => ({ id, name: byId.get(id)?.name ?? "", avatarMediaId: byId.get(id)?.avatarMediaId ?? null, value: metric(kind, t) }));
    const rank = board.findIndex((b) => b.id === targetId) + 1;

    const recent: RecentResult[] = rows
      .filter((row) => row.kind === kind && seated(row, targetId))
      .slice(0, 5)
      .map((row) => {
        const wins = winnersOf(row);
        const result: RecentResult["result"] = !wins.size ? "DRAW" : wins.has(targetId) ? "WIN" : "LOSS";
        if (DUEL(kind)) {
          const host = row.hostId === targetId;
          const other = host ? row.guestId : row.hostId;
          const m = host ? row.hostWins : row.guestWins;
          const o = host ? row.guestWins : row.hostWins;
          return { result: m > o ? "WIN" : m < o ? "LOSS" : "DRAW", with: [nameOf(other)], mine: m, theirs: o, of: 2, at: row.updatedAt.toISOString() };
        }
        const sorted = [...row.players].sort((a, b) => b.score - a.score);
        const me = row.players.find((p) => p.userId === targetId);
        return {
          result,
          with: row.players.filter((p) => p.userId !== targetId).map((p) => nameOf(p.userId)),
          score: me?.score ?? 0,
          place: sorted.findIndex((p) => p.userId === targetId) + 1,
          of: row.players.length,
          at: row.updatedAt.toISOString(),
        };
      });

    return {
      kind,
      played: mine.played,
      won: mine.won,
      lost: mine.lost,
      draw: mine.draw,
      points: mine.points,
      best: mine.best,
      rank,
      of: board.length,
      board: board.slice(0, 10),
      recent,
    };
  }).filter((k): k is NonNullable<typeof k> => k !== null);

  // بينكما: ما جمع القارئَ وصاحبَ الإحصاءات على طاولة.
  let together: { played: number; mine: number; theirs: number; draw: number } | null = null;
  if (!self) {
    together = { played: 0, mine: 0, theirs: 0, draw: 0 };
    for (const row of rows) {
      if (!seated(row, viewerId) || !seated(row, targetId)) continue;
      if (DUEL(row.kind)) {
        const viewerHost = row.hostId === viewerId;
        together.mine += viewerHost ? row.hostWins : row.guestWins;
        together.theirs += viewerHost ? row.guestWins : row.hostWins;
        together.draw += row.draws;
        together.played += row.hostWins + row.guestWins + row.draws;
        continue;
      }
      const wins = winnersOf(row);
      together.played += 1;
      // في جاكارو قد يكونان في فريقٍ واحد — يفوزان معاً، ولا يُحسب ذلك لأحدهما على الآخر.
      const v = wins.has(viewerId);
      const t = wins.has(targetId);
      if (v && !t) together.mine += 1;
      else if (t && !v) together.theirs += 1;
      else together.draw += 1;
    }
  }

  const xp = rows.filter((row) => seated(row, targetId)).reduce((sum, row) => sum + xpOf(row, targetId), 0);
  return { user: target, total, together, kinds, xp };
}

/**
 * نتيجةُ لعبةٍ لاعبٍ بعينه — بطاقتُها الأفقيّة في الكتاب والمعرض (القاعدة ٥٧٧). اكس او وكونكت فور
 * بجولاتهما، والجماعيّةُ بمركزه ونقاطه. و`others` معرّفاتٌ: من يُسمّى منها يقرّره من ينادي.
 */
export type GameOutcome = {
  kind: GameKind;
  result: "WIN" | "LOSS" | "DRAW";
  mine?: number;
  theirs?: number;
  score?: number;
  place?: number;
  of: number;
  others: string[];
};
export const OUTCOME_SELECT = {
  id: true, kind: true, hostId: true, guestId: true, winnerId: true, hostWins: true, guestWins: true, draws: true, updatedAt: true,
  status: true,
  players: { select: { userId: true, seat: true, score: true } },
} as const;

export function outcomeOf(row: Row, uid: string): GameOutcome {
  if (DUEL(row.kind)) {
    const host = row.hostId === uid;
    const other = host ? row.guestId : row.hostId;
    const mine = host ? row.hostWins : row.guestWins;
    const theirs = host ? row.guestWins : row.hostWins;
    return {
      kind: row.kind,
      result: mine > theirs ? "WIN" : mine < theirs ? "LOSS" : "DRAW",
      mine,
      theirs,
      of: 2,
      others: other ? [other] : [],
    };
  }
  const wins = winnersOf(row);
  const sorted = [...row.players].sort((a, b) => b.score - a.score);
  const me = row.players.find((p) => p.userId === uid);
  return {
    kind: row.kind,
    result: !wins.size ? "DRAW" : wins.has(uid) ? "WIN" : "LOSS",
    score: me?.score ?? 0,
    place: sorted.findIndex((p) => p.userId === uid) + 1,
    of: row.players.length,
    others: row.players.filter((p) => p.userId !== uid).map((p) => p.userId),
  };
}
