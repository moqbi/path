import { describe, expect, it } from "vitest";
import { groupNotes, namesLine, type Note } from "../src/services/notifications";

const person = (id: string) => ({ id, name: id, avatarMediaId: null });
const note = (id: string, who: string, minutes: number, extra: Partial<Note> = {}): Note => ({
  id,
  kind: "REACTION",
  at: new Date(Date.UTC(2026, 11, 11, 12, 0) - minutes * 60_000),
  text: `${who} تفاعل مع لحظتك`,
  href: "moment:m1",
  person: person(who),
  reaction: "HEART",
  group: "r:m1",
  ...extra,
});

describe("الإشعارات المجمّعة (القاعدة ٥٦٥)", () => {
  it("تفاعلاتُ اللحظة الواحدة صفٌّ واحد بأسمائه ووجوهه", () => {
    const rows = groupNotes([
      note("r-1", "Sara", 1),
      note("r-2", "Noura", 2, { reaction: "LAUGH" }),
      note("r-3", "Omar", 3),
      note("r-4", "Reem", 4, { reaction: "WOW" }),
      note("t-1", "Lina", 5, { kind: "TAG", group: undefined, text: "Lina أشار إليك في لحظة" }),
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0].text).toBe("Sara وNoura و٢ غيرهم تفاعلوا مع لحظتك");
    expect(rows[0].ids).toEqual(["r-1", "r-2", "r-3", "r-4"]);
    expect(rows[0].faces.map((f) => f.reaction)).toEqual(["HEART", "LAUGH", "WOW"]);
    expect(rows[1].text).toBe("Lina أشار إليك في لحظة");
  });
  it("الواحدُ يبقى بنصّه، والشخصُ لا يُعدّ مرّتين", () => {
    expect(groupNotes([note("r-1", "Sara", 1)])[0].text).toBe("Sara تفاعل مع لحظتك");
    const twice = groupNotes([note("r-1", "Sara", 1), note("cr-1", "Sara", 2)]);
    expect(twice[0].count).toBe(1);
  });
  it("الأسماء", () => {
    expect(namesLine(["A", "B"], 2)).toBe("A وB");
    expect(namesLine(["A", "B", "C"], 3)).toBe("A وB وشخص آخر");
  });
});
