import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * انتهاءُ آثار+ (القاعدتان ١٤٩ و٥٧٨): من تجاوز `plusUntil` يُنهى — ومن نزعه المشرفُ من اللوحة يُنهى
 * في الحال ولو كان له حدثُ فوترة، ومن اشترك من المتجر وحده ينتظر مهلة التجديد. والإنهاءُ يُطفئ
 * `isPlus` (فيذهب وسمُ «داعم» وكلُّ ما يُفحص به) وينزع أصناف المشتركين وختمَ الرصيد.
 */
const now = Date.now();
type U = {
  id: string;
  isPlus: boolean;
  plusUntil: Date | null;
  plusCreditAt: Date | null;
  frameId: string | null;
  charmId: string | null;
  backgroundId: string | null;
  avatarMediaId: string | null;
};
let users: U[] = [];
let billing: { appUserId: string }[] = [];
let logs: { action: string; targetId: string; createdAt: Date }[] = [];
const PLUS_ONLY = new Set(["frame-plus"]);

vi.mock("sharp", () => ({ default: () => ({}) }));
vi.mock("@athar/storage", () => ({ cloudReady: () => false, getObject: vi.fn(), putObject: vi.fn() }));
vi.mock("../src/services/media", () => ({ dropMedia: vi.fn() }));
vi.mock("../src/services/plus-gift", () => ({ resumeGift: async () => false }));
vi.mock("../src/services/upload", () => ({ baseMime: (m: string) => m, isAnimated: () => false }));
vi.mock("@athar/db", () => ({
  prisma: {
    user: {
      findMany: async ({ where }: { where: { id?: { in: string[] } } }) =>
        users.filter(
          (u) => (!where.id || where.id.in.includes(u.id)) && u.isPlus && u.plusUntil && u.plusUntil.getTime() < Date.now(),
        ),
      findUnique: async ({ where }: { where: { id: string } }) => {
        const u = users.find((one) => one.id === where.id);
        if (!u) return null;
        return {
          avatarMediaId: u.avatarMediaId,
          frame: u.frameId ? { plusOnly: PLUS_ONLY.has(u.frameId) } : null,
          charm: u.charmId ? { plusOnly: PLUS_ONLY.has(u.charmId) } : null,
          background: u.backgroundId ? { plusOnly: PLUS_ONLY.has(u.backgroundId) } : null,
        };
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<U> }) => {
        const u = users.find((one) => one.id === where.id)!;
        Object.assign(u, data);
        return u;
      },
    },
    billingEvent: {
      findMany: async ({ where }: { where: { appUserId: { in: string[] } } }) =>
        billing.filter((b) => where.appUserId.in.includes(b.appUserId)),
    },
    moderationLog: {
      findMany: async ({ where }: { where: { action: string; targetId: { in: string[] } } }) =>
        logs.filter((l) => l.action === where.action && where.targetId.in.includes(l.targetId)),
    },
    media: { findUnique: async () => null },
  },
}));

const { expirePlus, lapsedNow } = await import("../src/services/plus");

const base = (id: string, until: number, extra: Partial<U> = {}): U => ({
  id,
  isPlus: true,
  plusUntil: new Date(until),
  plusCreditAt: new Date(now - 86_400_000),
  frameId: null,
  charmId: null,
  backgroundId: null,
  avatarMediaId: null,
  ...extra,
});

describe("انتهاء آثار+", () => {
  beforeEach(() => {
    users = [];
    billing = [];
    logs = [];
  });

  it("من لا حدثَ فوترةٍ له يُنهى حين يمضي موعده", async () => {
    users = [base("free", now - 60_000), base("active", now + 86_400_000)];
    expect(await lapsedNow(["free", "active"])).toEqual(["free"]);
  });

  it("المشتركُ من المتجر ينتظر مهلة التجديد، والنزعُ من اللوحة لا ينتظرها", async () => {
    const revokedAt = now - 30_000;
    users = [base("store", now - 60_000), base("revoked", revokedAt - 1000)];
    billing = [{ appUserId: "store" }, { appUserId: "revoked" }];
    logs = [{ action: "PLUS_REVOKED", targetId: "revoked", createdAt: new Date(revokedAt) }];
    expect(await lapsedNow(["store", "revoked"])).toEqual(["revoked"]);
  });

  it("نزعٌ قديم لا يُنهي اشتراكاً جُدّد بعده", async () => {
    users = [base("renewed", now - 60_000)];
    billing = [{ appUserId: "renewed" }];
    logs = [{ action: "PLUS_REVOKED", targetId: "renewed", createdAt: new Date(now - 40 * 86_400_000) }];
    expect(await lapsedNow(["renewed"])).toEqual([]);
  });

  it("الإنهاءُ يُطفئ isPlus وينزع أصناف المشتركين وختمَ الرصيد، ويُبقي ما ليس لهم", async () => {
    users = [base("u", now - 60_000, { frameId: "frame-plus", charmId: "charm-normal" })];
    expect(await expirePlus()).toBe(1);
    const u = users[0];
    expect(u.isPlus).toBe(false);
    expect(u.plusCreditAt).toBeNull();
    expect(u.frameId).toBeNull();
    expect(u.charmId).toBe("charm-normal");
  });
});
