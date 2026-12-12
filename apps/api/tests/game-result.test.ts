import { describe, expect, it } from "vitest";
import { outcomeOf } from "../src/services/game-stats";
import { gameLead } from "../src/lib/book-story";

const base = { id: "g", hostId: "h", guestId: "o", winnerId: null, hostWins: 0, guestWins: 0, draws: 0, updatedAt: new Date(), players: [] };

describe("بطاقة نتيجة اللعبة (القاعدة ٥٧٧)", () => {
  it("اكس او بجولاتها من جهة المضيف والضيف", () => {
    const row = { ...base, kind: "XO" as const, hostWins: 3, guestWins: 1 };
    expect(outcomeOf(row, "h")).toMatchObject({ result: "WIN", mine: 3, theirs: 1, others: ["o"] });
    expect(outcomeOf(row, "o")).toMatchObject({ result: "LOSS", mine: 1, theirs: 3, others: ["h"] });
  });

  it("الجماعيّة بالمركز", () => {
    const row = {
      ...base,
      kind: "DOTS" as const,
      winnerId: "b",
      players: [
        { userId: "h", seat: 0, score: 3 },
        { userId: "b", seat: 1, score: 6 },
        { userId: "c", seat: 2, score: 1 },
      ],
    };
    expect(outcomeOf(row, "h")).toMatchObject({ result: "LOSS", place: 2, of: 3, score: 3 });
  });

  it("جملةُ الراوي بالأسماء والنتيجة والصيغة", () => {
    const card = { kind: "XO", result: "WIN" as const, mine: 3, theirs: 1, of: 2, with: ["نورة"] };
    expect(gameLead(card)).toBe("لعبت اكس او مع نورة، وفزت ٣–١.");
    expect(gameLead({ ...card, result: "LOSS", mine: 1, theirs: 3 }, "FEMALE")).toBe("لعبتِ اكس او مع نورة، وخسرتِ ١–٣.");
    expect(gameLead({ kind: "LUDO", result: "DRAW", of: 3, with: [null, null] })).toBe("لعبت لودو مع ٢ لاعبين، وانتهت بالتعادل.");
  });
});
