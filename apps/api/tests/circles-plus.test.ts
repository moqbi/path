import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * «دوائر منفصلة» لآثار+ (القاعدة ٥٧٩): الإنشاءُ والإضافةُ للمشترك وحده، والإخراجُ للجميع —
 * وغيرُ المشترك لا يُمسّ ما بناه: لا يُخرَج صديقٌ من تصنيفه حين تُردّ الإضافة.
 */
let plus = false;
let members: { groupId: string; userId: string }[] = [];

vi.mock("../src/services/notifications", () => ({ forgetNotifications: vi.fn() }));
vi.mock("../src/services/push", () => ({ push: vi.fn() }));
vi.mock("../src/services/interests", () => ({ interestCatalog: vi.fn() }));
vi.mock("../src/services/visibility", () => ({ blockedWith: async () => [], circleIds: async () => ["friend"] }));
vi.mock("@athar/db", () => ({
  prisma: {
    user: { findUnique: async () => ({ isPlus: plus }) },
    friendGroup: {
      findFirst: async () => null,
      findMany: async () => [{ id: "family" }, { id: "work" }],
      upsert: async () => ({ id: "new", name: "جديد" }),
    },
    groupMember: {
      deleteMany: async ({ where }: { where: { userId: string; groupId: { in: string[] } } }) => {
        members = members.filter((m) => !(m.userId === where.userId && where.groupId.in.includes(m.groupId)));
      },
      create: async ({ data }: { data: { groupId: string; userId: string } }) => {
        members.push(data);
      },
    },
  },
}));

const { createGroup, setFriendGroup } = await import("../src/services/circle");

describe("دوائر منفصلة لآثار+", () => {
  beforeEach(() => {
    members = [{ groupId: "family", userId: "friend" }];
  });

  it("غيرُ المشترك لا يُنشئ تصنيفاً", async () => {
    plus = false;
    await expect(createGroup("me", "العائلة")).rejects.toThrow("آثار+");
  });

  it("غيرُ المشترك لا يُضيف، ويبقى الصديقُ في تصنيفه القديم", async () => {
    plus = false;
    await expect(setFriendGroup("me", "friend", "work")).rejects.toThrow("آثار+");
    expect(members).toEqual([{ groupId: "family", userId: "friend" }]);
  });

  it("غيرُ المشترك يُخرج من التصنيف", async () => {
    plus = false;
    await setFriendGroup("me", "friend", null);
    expect(members).toEqual([]);
  });

  it("المشتركُ يُنشئ ويُضيف", async () => {
    plus = true;
    await expect(createGroup("me", "العائلة")).resolves.toMatchObject({ id: "new" });
    await setFriendGroup("me", "friend", "work");
    expect(members).toEqual([{ groupId: "work", userId: "friend" }]);
  });
});
