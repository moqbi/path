import { describe, expect, it, vi } from "vitest";

/**
 * إحصاءاتُ الألعاب (القاعدة ٥٥١): لصاحبها ولأصدقائه وحدهم، والترتيبُ بأسماء من يعرفهم القارئ.
 * القاعدةُ جدولٌ في الذاكرة — الاختبارُ يفحص المنطق لا Postgres.
 */
const users = ["a", "b", "c", "d"].map((id) => ({ id, name: id.toUpperCase(), avatarMediaId: null, deactivatedAt: null }));
// a صديقُ b وc، وb صديقُ d — فd ليس صديقاً مشتركاً بين a وb.
const friendship = [
  { requesterId: "a", addresseeId: "b", status: "ACCEPTED", follow: false },
  { requesterId: "a", addresseeId: "c", status: "ACCEPTED", follow: false },
  { requesterId: "b", addresseeId: "c", status: "ACCEPTED", follow: false },
  { requesterId: "b", addresseeId: "d", status: "ACCEPTED", follow: false },
];
const at = new Date("2026-12-01T10:00:00Z");
const games = [
  // b ضدّ a: فاز b جولتين وa جولة.
  { id: "g1", kind: "XO", hostId: "b", guestId: "a", winnerId: "b", hostWins: 2, guestWins: 1, draws: 0, updatedAt: at, players: [] },
  // b ضدّ d: فاز d.
  { id: "g2", kind: "XO", hostId: "d", guestId: "b", winnerId: "d", hostWins: 3, guestWins: 0, draws: 0, updatedAt: at, players: [] },
  // إنسان حيوان جماد: b ثمّ c ثمّ a.
  {
    id: "g3", kind: "LETTERS", hostId: "b", guestId: null, winnerId: "b", hostWins: 0, guestWins: 0, draws: 0, updatedAt: at,
    players: [{ userId: "b", seat: 0, score: 45 }, { userId: "c", seat: 1, score: 30 }, { userId: "a", seat: 2, score: 20 }],
  },
];

vi.mock("@athar/db", () => ({
  prisma: {
    user: {
      findFirst: async ({ where }: { where: { id: string } }) => users.find((u) => u.id === where.id) ?? null,
      findMany: async ({ where }: { where: { id: { in: string[] } } }) => users.filter((u) => where.id.in.includes(u.id)),
    },
    friendship: {
      findMany: async ({ where }: { where: { OR: { requesterId?: string }[] } }) => {
        const me = where.OR[0].requesterId!;
        return friendship.filter((f) => f.requesterId === me || (f.addresseeId === me && !f.follow));
      },
    },
    game: {
      findMany: async ({ where }: { where: { OR: [{ hostId: { in: string[] } }] } }) => {
        const ids = where.OR[0].hostId.in;
        return games.filter((g) => ids.includes(g.hostId) || (g.guestId && ids.includes(g.guestId)) || g.players.some((p) => ids.includes(p.userId)));
      },
    },
  },
}));

const { gameStats } = await import("../src/services/game-stats");

describe("إحصاءات الألعاب", () => {
  it("غيرُ الصديق لا يراها", async () => {
    await expect(gameStats("d", "a")).rejects.toThrow();
  });

  it("يعدّ جولات اكس او ونقاط الجماعيّة", async () => {
    const s = await gameStats("b", "b");
    const xo = s.kinds.find((k) => k.kind === "XO")!;
    expect(xo).toMatchObject({ played: 6, won: 2, lost: 4 });
    const letters = s.kinds.find((k) => k.kind === "LETTERS")!;
    expect(letters).toMatchObject({ played: 1, won: 1, best: 45, rank: 1 });
  });

  it("الصديقُ يرى الترتيبَ بأسماء المشتركين وحدهم، و«بينكما»", async () => {
    const s = await gameStats("a", "b");
    const xo = s.kinds.find((k) => k.kind === "XO")!;
    // d ليس صديقاً لـa: لا يدخل الترتيب ولا يُسمّى في النتائج.
    expect(xo.board.map((p) => p.id).sort()).toEqual(["a", "b"]);
    expect(xo.recent.find((r) => r.result === "LOSS")?.with).toEqual([null]);
    expect(s.together).toMatchObject({ mine: 1, theirs: 3, played: 4 });
  });
});

import { xpOf } from "../src/services/game-stats";
describe("نقاط الخبرة", () => {
  it("٢٥ للفوز و١٥ للتعادل و١٠ للخسارة", () => {
    const base = { id: "g", hostId: "a", guestId: "b", winnerId: "a", updatedAt: new Date(), players: [] };
    expect(xpOf({ ...base, kind: "XO", hostWins: 2, guestWins: 1, draws: 1 } as never, "a")).toBe(2 * 25 + 15 + 10);
    expect(xpOf({ ...base, kind: "XO", hostWins: 2, guestWins: 1, draws: 1 } as never, "b")).toBe(25 + 15 + 2 * 10);
    const team = { ...base, kind: "BALOOT", hostWins: 0, guestWins: 0, draws: 0, winnerId: "a", players: [0, 1, 2, 3].map((seat) => ({ userId: "abcd"[seat], seat, score: 0 })) };
    expect(xpOf(team as never, "c")).toBe(25);
    expect(xpOf(team as never, "b")).toBe(10);
  });
});
