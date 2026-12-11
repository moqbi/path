/**
 * صفحةُ العرض الحيّ (القاعدة ٥٥٤): الطاولةُ نفسها بمضيفٍ محلّيّ بدل التطبيق — القواعدُ هي قواعدُ
 * الخادم نفسها (`apps/api/src/services/game-rules.ts`) تجري في المتصفّح، والمقاعدُ الأخرى لاعبون
 * آليّون. للمشاهدة وحدها: لا حساب ولا خادم ولا أسماءَ حقيقيّة.
 */
import {
  C4_EMPTY, DOTS_BOXES, DOTS_EMPTY, LETTER_CATEGORIES, balootBid, balootBidOptions, balootLegal, balootNew, balootPlay,
  boxCounts, boxEdges, drawEdge, dropCell, edgeBoxes, jackCanPlay, jackMoves, jackNew, jackOwner, jackPlay, judgeC4,
  judgeXO, ludoMove, ludoMoves, ludoNew, ludoRoll, scoreLetters, type BalootState, type JackState, type LudoState,
} from "../../../api/src/services/game-rules";
import type { FromHost, ToHost } from "../store";
import { PHRASES } from "../ui";
import type { Game, Kind, Person } from "../types";

const P: Person[] = [
  { id: "me", name: "أنت", avatarMediaId: null },
  { id: "b1", name: "سارة", avatarMediaId: null },
  { id: "b2", name: "فهد", avatarMediaId: null },
  { id: "b3", name: "نورة", avatarMediaId: null },
];
const NAMES = P.map((p) => p.name);
let deliver: (m: FromHost) => void = () => {};
export const connect = (fn: (m: FromHost) => void) => (deliver = fn);

type Engine = { game: Game; jack?: JackState; ludo?: LudoState; baloot?: BalootState; words?: string[][]; v: number };
let e: Engine;
let timer: number | null = null;
const wait = (ms: number, fn: () => void) => {
  if (timer) clearTimeout(timer);
  timer = window.setTimeout(fn, ms);
};

function base(kind: Kind, seats: number): Game {
  return {
    id: `demo-${kind}-${Date.now()}`, kind, board: ".........", status: "PLAYING", turnId: "me", winnerId: null, winLine: [],
    round: 1, hostWins: 0, guestWins: 0, draws: 0, host: P[0], guest: seats >= 2 ? P[1] : null, closedAt: null, canPlay: true,
    players: P.slice(0, seats).map((user, seat) => ({ seat, score: 0, submitted: false, started: false, user, team: kind === "JACKAROO" || kind === "BALOOT" ? seat % 2 : undefined })),
  };
}

// ── الحالُ كما يردّها الخادم ─────────────────────────────────────────
const said: { userId: string; text: string; id: string; at: number }[] = [];
const BASE_XP: Record<string, number> = { me: 1976, b1: 2310, b2: 845, b3: 1420 };
function view(): Game {
  const g = { ...e.game, board: e.game.board };
  const now = Date.now();
  g.says = said.filter((x) => now - x.at < 8000).map((x) => ({ userId: x.userId, text: x.text, id: x.id, left: 8000 - (now - x.at) }));
  if (g.status === "DONE") {
    const ids = (g.players?.length ? g.players.map((p) => p.user.id) : [g.host.id, g.guest?.id ?? ""]).filter(Boolean);
    const winTeam = g.players?.find((p) => p.user.id === g.winnerId)?.team;
    g.xp = Object.fromEntries(ids.map((id) => {
      const team = g.players?.find((p) => p.user.id === id)?.team;
      const won = id === g.winnerId || (winTeam !== undefined && team === winTeam);
      const gain = !g.winnerId ? 15 : won ? 25 : 10;
      return [id, { gain, total: (BASE_XP[id] ?? 500) + gain }];
    }));
  }
  if (e.jack) {
    const s = e.jack;
    const myTurn = g.status === "PLAYING" && s.over === null && s.turn === 0;
    g.jack = {
      v: String(e.v), marbles: s.marbles, turn: s.turn, over: s.over, log: s.log, last: s.last ?? null, deck: s.deck.length,
      counts: s.hands.map((x) => x.length), owner: jackOwner(s, s.turn), hands: [{ color: 0, cards: s.hands[0] }],
      moves: myTurn ? s.hands[0].map((c) => jackMoves(s, c)) : null, burn: myTurn && !jackCanPlay(s),
    };
  }
  if (e.ludo) {
    const s = e.ludo;
    const myTurn = g.status === "PLAYING" && s.over === null && s.turn === 0;
    g.ludo = { v: String(e.v), colors: s.colors, pos: s.pos, turn: s.turn, roll: s.roll, die: s.die, log: s.log, last: s.last, over: s.over, canRoll: myTurn && s.roll === null, moves: myTurn && s.roll !== null ? ludoMoves(s, s.roll) : null };
  }
  if (e.baloot) {
    const s = e.baloot;
    const bidding = s.phase !== "play";
    const myTurn = g.status === "PLAYING" && s.over === null && (bidding ? s.bidTurn : s.turn) === 0;
    g.baloot = {
      v: String(e.v), seat: 0, phase: s.phase, dealer: s.dealer, face: s.face, bidTurn: s.bidTurn, bids: s.bids, hokmBy: s.hokmBy, mode: s.mode,
      trump: s.trump, buyer: s.buyer, turn: s.turn, trick: s.trick, lastTrick: s.lastTrick, lastWinner: s.lastWinner, tricks: s.tricks,
      projects: s.phase === "play" ? s.projects.map(({ seat, name, value, belote }) => ({ seat, name, value, belote: Boolean(belote) })) : [],
      score: s.score, rounds: s.rounds, over: s.over, log: s.log, counts: s.hands.map((x) => x.length), hand: s.hands[0],
      legal: myTurn && !bidding ? balootLegal(s) : null, options: myTurn && bidding ? balootBidOptions(s) : null,
    };
  }
  return g;
}
function push(celebrate = false) {
  e.v++;
  deliver({ type: "state", game: view(), live: true });
  if (celebrate) deliver({ type: "celebrate" });
}
function done(winnerId: string | null) {
  e.game.status = "DONE";
  e.game.winnerId = winnerId;
  e.game.turnId = null;
  if (e.game.players) for (const p of e.game.players) if (p.user.id === winnerId || (winnerId && p.team !== undefined && p.team === e.game.players.find((x) => x.user.id === winnerId)?.team)) p.score++;
  push(true);
}

// ── الألعاب ───────────────────────────────────────────────────────────
export function start(kind: Kind) {
  if (timer) clearTimeout(timer);
  const seats = kind === "XO" || kind === "CONNECT4" || kind === "DOTS" ? 2 : kind === "LETTERS" ? 3 : 4;
  e = { game: base(kind, seats), v: 1 };
  if (kind === "CONNECT4") e.game.board = C4_EMPTY;
  if (kind === "DOTS") { e.game.board = DOTS_EMPTY; e.game.boxes = DOTS_BOXES; e.game.boxCounts = [0, 0]; }
  if (kind === "LETTERS") { e.game.categories = LETTER_CATEGORIES; e.game.seconds = 60; e.game.letter = null; }
  if (kind === "JACKAROO") e.jack = jackNew();
  if (kind === "LUDO") e.ludo = ludoNew(4);
  if (kind === "BALOOT") {
    e.baloot = balootNew();
    // للعرض: الصكّةُ قريبةٌ من نهايتها فيُرى الفوزُ في جولة.
    e.baloot.score = [136, 118];
  }
  push();
  botTurn();
}

const xoBot = (b: string, me: string, them: string) => {
  const free = [...b].map((c, i) => (c === "." ? i : -1)).filter((i) => i >= 0);
  for (const m of [me, them]) for (const i of free) if (judgeXO(b.slice(0, i) + m + b.slice(i + 1))?.mark === m) return i;
  return free.includes(4) ? 4 : free[Math.floor(Math.random() * free.length)];
};

function xoPlay(cell: number, who: "me" | "b1") {
  const mark = who === "me" ? "X" : "O";
  const g = e.game;
  if (g.kind === "XO") {
    g.board = g.board.slice(0, cell) + mark + g.board.slice(cell + 1);
    const j = judgeXO(g.board);
    if (j) {
      g.winLine = j.line;
      if (j.mark === "=") { g.draws++; return done(null); }
      if (who === "me") g.hostWins++; else g.guestWins++;
      return done(who);
    }
  } else {
    const at = dropCell(g.board, cell);
    if (at < 0) return;
    g.board = g.board.slice(0, at) + mark + g.board.slice(at + 1);
    g.winLine = [at];
    const j = judgeC4(g.board, at);
    if (j) {
      g.winLine = j.line;
      if (j.mark === "=") { g.draws++; return done(null); }
      if (who === "me") g.hostWins++; else g.guestWins++;
      return done(who);
    }
  }
  g.turnId = who === "me" ? "b1" : "me";
  push();
  botTurn();
}

function dotsPlay(edge: number, seat: number) {
  const g = e.game;
  const r = drawEdge(g.board, g.boxes!, edge, seat);
  g.board = r.board;
  g.boxes = r.boxes;
  g.winLine = [edge];
  g.boxCounts = boxCounts(r.boxes, 2);
  if (r.done) {
    const [a, b] = g.boxCounts;
    return done(a === b ? null : a > b ? "me" : "b1");
  }
  if (!r.closed) g.turnId = seat === 0 ? "b1" : "me";
  push();
  botTurn();
}

const BOT_WORDS: Record<string, string[][]> = {
  س: [["سالم", "سنجاب", "سدر", "سرير", "سوريا"], ["سعد", "سمكة", "سفرجل", "سيارة", "السودان"]],
  م: [["محمد", "ماعز", "موز", "مكتب", "مصر"], ["مريم", "مها", "مشمش", "مفتاح", "المغرب"]],
  ب: [["بدر", "بقرة", "بصل", "باب", "البحرين"], ["بشرى", "بطة", "برتقال", "بيت", "بريطانيا"]],
  ر: [["رامي", "رنة", "رمان", "ريشة", "روسيا"], ["ريم", "راكون", "ريحان", "رف", "رومانيا"]],
};

function lettersReveal() {
  const g = e.game;
  const letters = Object.keys(BOT_WORDS);
  g.letter = letters[Math.floor(Math.random() * letters.length)];
  g.myLeft = 60;
  g.players![0].started = true;
  g.players![1].started = true;
  g.players![2].started = true;
  push();
  wait(2500, () => { g.players![1].submitted = true; push(); });
}
function lettersSubmit(words: string[]) {
  const g = e.game;
  const bots = BOT_WORDS[g.letter!];
  const sheets = [words, bots[0], bots[1]];
  const pts = scoreLetters(g.letter!, sheets);
  g.players!.forEach((p, i) => {
    p.submitted = true;
    p.words = sheets[i];
    p.points = pts[i];
    p.score = pts[i].reduce((a, b) => a + b, 0);
  });
  const top = Math.max(...g.players!.map((p) => p.score));
  const best = g.players!.filter((p) => p.score === top);
  g.status = "DONE";
  g.winnerId = best.length === 1 ? best[0].user.id : null;
  push(true);
}

function jackStep(card: number, move: number) {
  const s = e.jack!;
  const chosen = move === -1 ? null : jackMoves(s, s.hands[s.turn][card])[move];
  e.jack = jackPlay(s, card, chosen ?? null, NAMES);
  if (e.jack.over !== null) {
    const winner = P.find((_, i) => i % 2 === e.jack!.over)!;
    return done(winner.id);
  }
  push();
  botTurn();
}

function ludoStep(action: "roll" | "move", token?: number) {
  let s = e.ludo!;
  s = action === "roll" ? ludoRoll(s, 1 + Math.floor(Math.random() * 6), NAMES) : ludoMove(s, token!, NAMES) ?? s;
  e.ludo = s;
  if (s.over !== null) return done(P[s.over].id);
  push();
  botTurn();
}

function balootStep(next: BalootState | null) {
  if (!next) return;
  e.baloot = next;
  if (next.over !== null) return done(next.over === 0 ? "me" : "b1");
  push();
  botTurn();
}

function botTurn() {
  const g = e.game;
  if (g.status !== "PLAYING") return;
  if ((g.kind === "XO" || g.kind === "CONNECT4") && g.turnId === "b1")
    return wait(800, () => {
      if (g.kind === "XO") xoPlay(xoBot(g.board, "O", "X"), "b1");
      else {
        const cols = [0, 1, 2, 3, 4, 5, 6].filter((c) => dropCell(g.board, c) >= 0);
        const win = (m: string) => cols.find((c) => { const at = dropCell(g.board, c); const b = g.board.slice(0, at) + m + g.board.slice(at + 1); return judgeC4(b, at)?.mark === m; });
        xoPlay(win("O") ?? win("X") ?? cols[Math.floor(Math.random() * cols.length)], "b1");
      }
    });
  if (g.kind === "DOTS" && g.turnId === "b1")
    return wait(700, () => {
      const free = [...g.board].map((c, i) => (c === "." ? i : -1)).filter((i) => i >= 0);
      const sides = (box: number, b: string) => boxEdges(box).filter((x) => b[x] !== ".").length;
      const closes = free.find((x) => edgeBoxes(x).some((box) => sides(box, g.board) === 3));
      const safe = free.filter((x) => edgeBoxes(x).every((box) => sides(box, g.board) < 2));
      dotsPlay(closes ?? (safe.length ? safe[Math.floor(Math.random() * safe.length)] : free[0]), 1);
    });
  if (e.jack && e.jack.turn !== 0 && e.jack.over === null)
    return wait(900, () => {
      const s = e.jack!;
      const hand = s.hands[s.turn];
      const pick = hand.findIndex((c) => jackMoves(s, c).length);
      if (pick < 0) jackStep(0, -1);
      else jackStep(pick, Math.floor(Math.random() * jackMoves(s, hand[pick]).length));
    });
  if (e.ludo && e.ludo.turn !== 0 && e.ludo.over === null)
    return wait(700, () => {
      const s = e.ludo!;
      if (s.roll === null) ludoStep("roll");
      else ludoStep("move", ludoMoves(s, s.roll)[0]?.i ?? 0);
    });
  if (e.baloot && e.baloot.over === null) {
    const s = e.baloot;
    const bidding = s.phase !== "play";
    const seat = bidding ? s.bidTurn : s.turn;
    if (seat === 0) return;
    return wait(bidding ? 900 : 750, () => {
      if (bidding) {
        const opts = balootBidOptions(s);
        const r = Math.random();
        const o = r < 0.62 ? opts[0] : opts[Math.min(opts.length - 1, 1 + Math.floor(Math.random() * (opts.length - 1)))];
        balootStep(balootBid(s, o.bid, o.suit, NAMES));
      } else {
        const legal = balootLegal(s);
        balootStep(balootPlay(s, legal[Math.floor(Math.random() * legal.length)], NAMES));
      }
    });
  }
}

export function host(msg: ToHost) {
  if (msg.type === "act") {
    const b = (msg.body ?? {}) as any;
    const g = e.game;
    const ok = () => deliver({ type: "result", id: msg.id, ok: true });
    window.setTimeout(() => {
      if (msg.path === "say") {
        const at = Date.now();
        said.push({ userId: "me", text: PHRASES[b.phrase], id: `me:${at}`, at });
        push();
        const bot = (g.players?.[1]?.user.id ?? g.guest?.id) || "b1";
        window.setTimeout(() => {
          const t = Date.now();
          said.push({ userId: bot, text: PHRASES[[6, 4, 5, 1][Math.floor(Math.random() * 4)]], id: `${bot}:${t}`, at: t });
          deliver({ type: "state", game: view(), live: true });
        }, 1700);
      } else if (msg.path === "finish") { g.closedAt = new Date().toISOString(); push(); }
      else if (msg.path === "move" && (g.kind === "XO" || g.kind === "CONNECT4")) xoPlay(b.cell, "me");
      else if (msg.path === "move" && g.kind === "DOTS") dotsPlay(b.cell, 0);
      else if (msg.path === "reveal") lettersReveal();
      else if (msg.path === "answers") lettersSubmit(b.words);
      else if (msg.path === "jack") jackStep(b.card, b.move);
      else if (msg.path === "ludo") ludoStep(b.action, b.token);
      else if (msg.path === "baloot") balootStep(b.action === "bid" ? balootBid(e.baloot!, b.bid, b.suit, NAMES) : balootPlay(e.baloot!, b.card, NAMES));
      ok();
    }, 160);
  } else if (msg.type === "new") start(msg.kind as Kind);
  else if (msg.type === "ready") deliver({ type: "init", me: "me", top: 0, bottom: 0 });
}

/** للعرض وحده: ينهي الجولة بفوزك فيُرى مشهدُ الفوز في أيّ لعبة. */
export function winNow() {
  const g = e.game;
  if (g.status !== "PLAYING") return;
  if (g.kind === "XO" || g.kind === "CONNECT4") g.hostWins++;
  done("me");
}
