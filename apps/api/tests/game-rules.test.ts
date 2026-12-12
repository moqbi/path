import { describe, expect, it } from "vitest";
import { balootBid, balootDeal, balootLegal, balootPlay, balootProjectsOf, type BalootState } from "../src/services/game-rules";
import { ludoMove, ludoMoves, ludoNew, ludoRoll, LUDO_HOME, beginners, BEGIN_PASS_MS } from "../src/services/game-rules";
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
  xoMatch,
  pickLetter,
  scoreLetters,
  startsWithLetter,
  jackMoves,
  jackNew,
  jackPlay,
  type JackState,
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
  it("ما ردّه الحكَمُ صفرٌ ولو بدأ بالحرف", () => {
    const out = scoreLetters("ج", [["جميل", "جمل", "جرجير", "جبنة", "جدة"]], [[true, true, true, false, true]]);
    expect(out[0]).toEqual([10, 10, 10, 0, 10]);
  });
  it("حرفٌ جديدٌ لم يُلعب", () => {
    expect(pickLetter(["ا"], () => 0)).toBe("ب");
  });
});

describe("جاكارو", () => {
  const blank = (hand: string[]): JackState => {
    const state = jackNew(() => 0.5);
    state.hands = [hand, [], [], []];
    return state;
  };
  it("لا يخرج حجرٌ إلا بالآس أو الشايب", () => {
    expect(jackMoves(blank(["5S"]), "5S")).toEqual([]);
    expect(jackMoves(blank(["KS"]), "KS").every((m) => m.label === "أخرج")).toBe(true);
  });
  it("الإخراجُ ثمّ الخطوات ثمّ الضرب", () => {
    let state = blank(["AS", "3H", "3D", "3C"]);
    state = jackPlay(state, 0, jackMoves(state, "AS")[0], ["أ", "ب", "ج", "د"]);
    expect(state.marbles[0][0]).toEqual({ at: "track", t: 0 });
    expect(state.turn).toBe(1);
    state.turn = 0;
    // حجرٌ للخصم على بعد ثلاث خطوات يُضرب.
    state.marbles[1][0] = { at: "track", t: 64 - 16 + 3 };
    const hit = jackMoves(state, "3H").find((m) => m.kill);
    expect(hit?.kill).toEqual({ s: 1, i: 0 });
    state = jackPlay(state, 0, hit!, ["أ", "ب", "ج", "د"]);
    expect(state.marbles[1][0].at).toBe("yard");
  });
  it("الدخولُ إلى البيت بالعدّ تماماً", () => {
    const state = blank(["2S", "6S"]);
    state.marbles[0][0] = { at: "track", t: 62 };
    expect(jackMoves(state, "2S")[0].to).toEqual({ at: "lane", t: 0, k: 0 });
    expect(jackMoves(state, "6S")).toEqual([]);
  });
  it("الحجرُ على بدايته محميّ لا يُقفز فوقه", () => {
    const state = blank(["5S"]);
    state.marbles[0][0] = { at: "track", t: 14 };
    state.marbles[1][0] = { at: "track", t: 0 };
    expect(jackMoves(state, "5S")).toEqual([]);
  });
  it("يفوز الفريقُ حين يدخل لوناه البيت", () => {
    const state = blank(["2S"]);
    state.marbles[0] = [0, 1, 2].map((k) => ({ at: "lane" as const, t: 0, k: k + 1 })).concat({ at: "track", t: 62 });
    state.marbles[2] = [0, 1, 2, 3].map((k) => ({ at: "lane" as const, t: 0, k }));
    const next = jackPlay(state, 0, jackMoves(state, "2S")[0], ["أ", "ب", "ج", "د"]);
    expect(next.over).toBe(0);
  });
});


describe("لودو", () => {
  const names = ["أ", "ب", "ج", "د"];
  it("باثنين لونان متقابلان، والإخراجُ بأيّ رقم", () => {
    const s = ludoNew(2);
    expect(s.colors).toEqual([0, 2]);
    expect(ludoMoves(s, 5)).toEqual([0, 1, 2, 3].map((i) => ({ i, to: 0 })));
    expect(ludoMoves(s, 6).length).toBe(4);
  });
  it("بلا حركة يمضي الدور، والستّةُ تعطي رميةً أخرى", () => {
    const s = ludoNew(2);
    s.pos[0] = [LUDO_HOME, LUDO_HOME, LUDO_HOME, 53];
    const a = ludoRoll(s, 5, names);
    expect(a.turn).toBe(1);
    const b = ludoRoll(ludoNew(2), 6, names);
    expect(b.roll).toBe(6);
    const c = ludoMove(b, 0, names)!;
    expect(c.pos[0][0]).toBe(0);
    expect(c.turn).toBe(0);
  });
  it("الضربُ يُرجع حجرَ الخصم ويعطي رمية، والخانةُ الآمنة لا ضربَ فيها", () => {
    const s = ludoNew(2);
    // لونُ ٠ على ٤٩ نسبيّاً = خانة ٤٩، ولونُ ٢ على ٢٣ نسبيّاً = (٢٦+٢٣)%٥٢ = ٤٩.
    s.pos[0][0] = 46;
    s.pos[2][0] = 23;
    const r = ludoRoll(s, 3, names);
    const m = ludoMove(r, 0, names)!;
    expect(m.pos[2][0]).toBe(-1);
    expect(m.turn).toBe(0);
    // خانةُ ٣٤ نجمة: لا ضرب.
    const t = ludoNew(2);
    t.pos[0][0] = 31;
    t.pos[2][0] = 8;
    const u = ludoMove(ludoRoll(t, 3, names), 0, names)!;
    expect(u.pos[2][0]).toBe(8);
  });
  it("الوصولُ بالعدّ تماماً، وثلاثُ ستّاتٍ تُضيّع الدور، والأربعةُ تفوز", () => {
    const s = ludoNew(2);
    s.pos[0] = [LUDO_HOME, LUDO_HOME, LUDO_HOME, 53];
    expect(ludoMoves(s, 4)).toEqual([]);
    const win = ludoMove(ludoRoll(s, 3, names), 3, names)!;
    expect(win.over).toBe(0);
    const t = ludoNew(2);
    t.pos[0][0] = 10;
    t.sixes = 2;
    const lost = ludoRoll(t, 6, names);
    expect(lost.turn).toBe(1);
    expect(lost.roll).toBeNull();
  });
});


const seeded = (seed: number) => () => {
  seed = (seed * 9301 + 49297) % 233280;
  return seed / 233280;
};
const N = ["أ", "ب", "ج", "د"];

describe("البلوت", () => {
  it("يوزّع خمساً لكلٍّ وورقةً مكشوفة", () => {
    const s = balootDeal(0, [0, 0], [], seeded(1));
    expect(s.hands.every((h) => h.length === 5)).toBe(true);
    expect(s.face).toBeTruthy();
    expect(s.deck.length).toBe(11);
    expect(s.bidTurn).toBe(1);
  });

  it("الصن يغلب الحكم، ومن اشترى يكمل ثماني", () => {
    let s = balootDeal(0, [0, 0], [], seeded(2)) as BalootState;
    const face = s.face!;
    s = balootBid(s, "hokm", face.slice(-1), N)!;
    expect(s.hokmBy).toBe(1);
    expect(balootBid(s, "hokm", face.slice(-1), N)).toBeNull();
    s = balootBid(s, "sun", undefined, N)!;
    expect(s.mode).toBe("sun");
    expect(s.buyer).toBe(2);
    expect(s.hands[2]).toContain(face);
    expect(s.hands.every((h) => h.length === 8)).toBe(true);
    expect(s.turn).toBe(1);
  });

  it("أربعُ «بس» في الدورين توزيعٌ جديد", () => {
    let s = balootDeal(0, [10, 4], [], seeded(3));
    for (let k = 0; k < 4; k++) s = balootBid(s, "pass", undefined, N)!;
    expect(s.phase).toBe("bid2");
    for (let k = 0; k < 4; k++) s = balootBid(s, "pass", undefined, N)!;
    expect(s.phase).toBe("bid1");
    expect(s.dealer).toBe(1);
    expect(s.score).toEqual([10, 4]);
  });

  it("يلزم النوع، وفي الحكم الدق والتعلية", () => {
    const s = balootDeal(0, [0, 0], [], seeded(4));
    Object.assign(s, {
      phase: "play",
      mode: "hokm",
      trump: "H",
      buyer: 1,
      turn: 2,
      hands: [[], [], ["7S", "9H", "QH", "AD"], []],
      trick: [{ seat: 0, card: "AS" }, { seat: 1, card: "10H" }],
    });
    // معه سبيت: يلزمه السبيت.
    expect(balootLegal(s)).toEqual([0]);
    s.hands[2] = ["9H", "QH", "AD"];
    // ما معه سبيت، والخصم داق بالعشرة: يعلّي بالتسعة وحدها.
    expect(balootLegal(s)).toEqual([0]);
    // الأكلُ مع خويك: ما يلزمه يدق.
    s.trick = [{ seat: 0, card: "AS" }, { seat: 1, card: "7S" }];
    expect(balootLegal(s)).toEqual([0, 1, 2]);
  });

  it("المشاريع: سرا وخمسين ومية وأربعمية وبلوت", () => {
    expect(balootProjectsOf(["7S", "8S", "9S", "AH"], 0, "sun", null).map((p) => p.name)).toEqual(["سرا"]);
    expect(balootProjectsOf(["JS", "QS", "KS", "AS"], 0, "sun", null).map((p) => p.name)).toEqual(["خمسين"]);
    expect(balootProjectsOf(["AS", "AH", "AD", "AC"], 0, "sun", null)[0]).toMatchObject({ name: "أربعمية", value: 200 });
    expect(balootProjectsOf(["AS", "AH", "AD", "AC"], 0, "hokm", "S")[0]).toMatchObject({ name: "مية", value: 100 });
    expect(balootProjectsOf(["KH", "QH", "7S"], 0, "hokm", "H").map((p) => p.name)).toEqual(["بلوت"]);
  });

  it("جولةٌ كاملة تُحسب ويُوزَّع بعدها", () => {
    const random = seeded(7);
    let s = balootDeal(0, [0, 0], [], random);
    s = balootBid(s, "sun", undefined, N, random)!;
    for (let t = 0; t < 32; t++) s = balootPlay(s, balootLegal(s)[0], N, random)!;
    expect(s.rounds).toHaveLength(1);
    const r = s.rounds[0];
    expect(r.mode).toBe("sun");
    expect(s.score[0] + s.score[1]).toBeGreaterThanOrEqual(26);
    expect(s.phase).toBe("bid1");
    expect(s.dealer).toBe(1);
  });
});

describe("من يبدأ اللعبة الجماعيّة (القاعدة ٥٦٤)", () => {
  const at = new Date("2026-12-11T12:00:00Z");
  const players = [
    { seat: 0, userId: "host", createdAt: new Date(at.getTime() - 60_000) },
    { seat: 1, userId: "b", createdAt: at },
    { seat: 2, userId: "c", createdAt: at },
  ];
  it("المُنشئُ وحده في أوّل عشر دقائق من آخر انضمام", () => {
    const r = beginners(players, at.getTime() + 5 * 60_000);
    expect(r.ids).toEqual(["host"]);
    expect(r.nextAt).toBe(at.getTime() + BEGIN_PASS_MS);
  });
  it("ينتقل إلى من بعده مقعداً مقعداً", () => {
    expect(beginners(players, at.getTime() + BEGIN_PASS_MS + 1).ids).toEqual(["host", "b"]);
    const all = beginners(players, at.getTime() + 3 * BEGIN_PASS_MS);
    expect(all.ids).toEqual(["host", "b", "c"]);
    expect(all.nextAt).toBeNull();
  });
  it("انضمامٌ جديد يعيد العدّ", () => {
    const joined = [...players, { seat: 3, userId: "d", createdAt: new Date(at.getTime() + BEGIN_PASS_MS) }];
    expect(beginners(joined, at.getTime() + BEGIN_PASS_MS + 1).ids).toEqual(["host"]);
  });
});

describe("اكس او من خمس جولات (القاعدة ٥٧٥)", () => {
  it("تستمرّ حتى تُحسم", () => {
    expect(xoMatch(1, 0, 1)).toEqual({ over: false, winner: null });
    expect(xoMatch(2, 1, 3)).toEqual({ over: false, winner: null });
  });
  it("تُحسم بثلاث", () => {
    expect(xoMatch(3, 0, 3)).toEqual({ over: true, winner: "host" });
    expect(xoMatch(1, 3, 4)).toEqual({ over: true, winner: "guest" });
  });
  it("بعد الخامسة الأكثرُ فوزاً، والتساوي تعادل", () => {
    expect(xoMatch(2, 1, 5)).toEqual({ over: true, winner: "host" });
    expect(xoMatch(2, 2, 5)).toEqual({ over: true, winner: null });
  });
});
