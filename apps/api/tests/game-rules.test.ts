import { describe, expect, it } from "vitest";
import {
  C4_EMPTY,
  DOTS_BOXES,
  DOTS_EMPTY,
  boxEdges,
  drawEdge,
  dropCell,
  edgeBoxes,
  judgeC4,
  judgeXO,
  pickLetter,
  scoreLetters,
  startsWithLetter,
} from "../src/services/game-rules";

describe("اكس او", () => {
  it("يجد الخطّ والتعادل", () => {
    expect(judgeXO("XXX......")?.line).toEqual([0, 1, 2]);
    expect(judgeXO("XOXXOOOXX")?.mark).toBe("=");
    expect(judgeXO("X........")).toBeNull();
  });
});

describe("كونكت فور", () => {
  it("تسقط القطعةُ إلى أدنى خانة", () => {
    expect(dropCell(C4_EMPTY, 3)).toBe(38);
    let board = C4_EMPTY;
    for (let i = 0; i < 6; i++) {
      const cell = dropCell(board, 0);
      board = board.slice(0, cell) + "X" + board.slice(cell + 1);
    }
    expect(dropCell(board, 0)).toBe(-1);
  });
  it("أربعةٌ أفقيّة وقطريّة", () => {
    let board = C4_EMPTY;
    for (const col of [0, 1, 2, 3]) {
      const cell = dropCell(board, col);
      board = board.slice(0, cell) + "X" + board.slice(cell + 1);
    }
    expect(judgeC4(board, 38)?.line).toEqual([35, 36, 37, 38]);
    // قطر: (5,0) (4,1) (3,2) (2,3)
    const diag = [35, 29, 23, 17];
    let d = C4_EMPTY;
    for (const cell of diag) d = d.slice(0, cell) + "O" + d.slice(cell + 1);
    expect(judgeC4(d, 23)?.line).toEqual([17, 23, 29, 35]);
    expect(judgeC4(d.replace(/O/, "."), 23)).toBeNull();
  });
});

describe("النقاط والمربعات", () => {
  it("الضلعُ يعرف مربّعاته والمربّعُ أضلاعه", () => {
    for (let box = 0; box < 16; box++) for (const edge of boxEdges(box)) expect(edgeBoxes(edge)).toContain(box);
    expect(edgeBoxes(0)).toEqual([0]);
    expect(edgeBoxes(4)).toEqual([0, 4]);
  });
  it("إغلاقُ مربّعٍ يُحسب لمن أغلقه", () => {
    let board = DOTS_EMPTY;
    let boxes = DOTS_BOXES;
    const [a, b, c, d] = boxEdges(5);
    for (const edge of [a, b, c]) ({ board, boxes } = drawEdge(board, boxes, edge, 0));
    const last = drawEdge(board, boxes, d, 1);
    expect(last.closed).toBe(1);
    expect(last.boxes[5]).toBe("1");
    expect(last.done).toBe(false);
  });
});

describe("إنسان حيوان جماد", () => {
  it("الحرفُ بعد طيّ الهمزة و«ال»", () => {
    expect(startsWithLetter("أسد", "ا")).toBe(true);
    expect(startsWithLetter("الأسد", "ا")).toBe(true);
    expect(startsWithLetter("نمر", "ا")).toBe(false);
  });
  it("عشرٌ للفريدة وخمسٌ للمكرّرة وصفرٌ لغير الحرف", () => {
    const out = scoreLetters("س", [
      ["سارة", "سمكة", "", "سيارة", "سوريا"],
      ["سارة", "سنجاب", "سدر", "كرسي", "السعودية"],
    ]);
    expect(out[0]).toEqual([5, 10, 0, 10, 10]);
    expect(out[1]).toEqual([5, 10, 10, 0, 10]);
  });
  it("حرفٌ جديدٌ لم يُلعب", () => {
    expect(pickLetter(["ا"], () => 0)).toBe("ب");
  });
});
