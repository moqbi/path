/**
 * قواعدُ الألعاب نقيّةً — بلا قاعدةٍ ولا شبكة، فتُختبر وحدها (القاعدتان ٥٤١ و٥٤٣).
 */

// ── اكس او ─────────────────────────────────────────────────────────────

const XO_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

/** فائزٌ بخطّه، أو «=» تعادلٌ بلوحةٍ ممتلئة، أو `null` والجولةُ مستمرّة. */
export function judgeXO(board: string) {
  for (const line of XO_LINES) {
    const [a, b, c] = line;
    if (board[a] !== "." && board[a] === board[b] && board[a] === board[c]) return { mark: board[a], line };
  }
  return board.includes(".") ? null : { mark: "=", line: [] as number[] };
}

// ── أربعة في صف (كونكت فور) ────────────────────────────────────────────

export const C4_COLS = 7;
export const C4_ROWS = 6;
export const C4_EMPTY = ".".repeat(C4_COLS * C4_ROWS);

/** أدنى خانةٍ فارغة في العمود — الصفُّ صفرٌ في الأعلى. `-1` والعمودُ ممتلئ. */
export function dropCell(board: string, col: number) {
  for (let row = C4_ROWS - 1; row >= 0; row--) {
    const cell = row * C4_COLS + col;
    if (board[cell] === ".") return cell;
  }
  return -1;
}

/** هل صنعت الخانةُ الأخيرة أربعةً؟ يُفحص حولها وحدها في الاتجاهات الأربعة. */
export function judgeC4(board: string, last: number) {
  const mark = board[last];
  const row = Math.floor(last / C4_COLS);
  const col = last % C4_COLS;
  for (const [dr, dc] of [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ]) {
    const line = [last];
    for (const sign of [1, -1]) {
      let r = row + dr * sign;
      let c = col + dc * sign;
      while (r >= 0 && r < C4_ROWS && c >= 0 && c < C4_COLS && board[r * C4_COLS + c] === mark) {
        line.push(r * C4_COLS + c);
        r += dr * sign;
        c += dc * sign;
      }
    }
    if (line.length >= 4) return { mark, line: line.sort((a, b) => a - b) };
  }
  return board.includes(".") ? null : { mark: "=", line: [] as number[] };
}

// ── النقاط والمربعات ───────────────────────────────────────────────────

/** أربعةُ مربّعاتٍ في أربعة (خمسُ نقاطٍ في خمس): أربعون ضلعاً وستّةَ عشرَ مربّعاً. */
export const DOTS_SIZE = 4;
const H = (DOTS_SIZE + 1) * DOTS_SIZE; // الأفقيّة: ٢٠
export const DOTS_EDGES = H * 2;
export const DOTS_EMPTY = ".".repeat(DOTS_EDGES);
export const DOTS_BOXES = ".".repeat(DOTS_SIZE * DOTS_SIZE);

/** أضلاعُ المربّع (r,c): الأعلى والأسفل أفقيّان، واليمين واليسار عموديّان. */
export function boxEdges(box: number) {
  const r = Math.floor(box / DOTS_SIZE);
  const c = box % DOTS_SIZE;
  return [r * DOTS_SIZE + c, (r + 1) * DOTS_SIZE + c, H + r * (DOTS_SIZE + 1) + c, H + r * (DOTS_SIZE + 1) + c + 1];
}

/** المربّعاتُ التي يمسّها الضلع — واحدٌ على الحافّة واثنان في الداخل. */
export function edgeBoxes(edge: number) {
  const out: number[] = [];
  if (edge < H) {
    const r = Math.floor(edge / DOTS_SIZE);
    const c = edge % DOTS_SIZE;
    if (r > 0) out.push((r - 1) * DOTS_SIZE + c);
    if (r < DOTS_SIZE) out.push(r * DOTS_SIZE + c);
  } else {
    const v = edge - H;
    const r = Math.floor(v / (DOTS_SIZE + 1));
    const c = v % (DOTS_SIZE + 1);
    if (c > 0) out.push(r * DOTS_SIZE + c - 1);
    if (c < DOTS_SIZE) out.push(r * DOTS_SIZE + c);
  }
  return out;
}

/** يرسم الضلعَ لصاحب المقعد ويُغلق ما اكتمل: من أغلق مربّعاً يلعب ثانيةً. */
export function drawEdge(board: string, boxes: string, edge: number, seat: number) {
  const nextBoard = board.slice(0, edge) + String(seat) + board.slice(edge + 1);
  let nextBoxes = boxes;
  let closed = 0;
  for (const box of edgeBoxes(edge)) {
    if (nextBoxes[box] !== ".") continue;
    if (boxEdges(box).every((e) => nextBoard[e] !== ".")) {
      nextBoxes = nextBoxes.slice(0, box) + String(seat) + nextBoxes.slice(box + 1);
      closed++;
    }
  }
  return { board: nextBoard, boxes: nextBoxes, closed, done: !nextBoxes.includes(".") };
}

/** عددُ مربّعات كلّ مقعد. */
export function boxCounts(boxes: string, seats: number) {
  const out = Array.from({ length: seats }, () => 0);
  for (const ch of boxes) if (ch !== ".") out[Number(ch)]++;
  return out;
}

// ── إنسان حيوان جماد ───────────────────────────────────────────────────

export const LETTER_CATEGORIES = ["إنسان", "حيوان", "نبات", "جماد", "بلاد"];
/** حروفٌ تُلعب: الثاء والذال والضاد والظاء والغين قليلةُ الأسماء فتُترك. */
export const LETTERS_POOL = "ابتجحخدرزسشصطعفقكلمنهوي".split("");

/** طيٌّ للمقارنة: الهمزاتُ ألف، والتاءُ المربوطة هاء، والألفُ المقصورة ياء، وبلا تشكيلٍ ولا «ال». */
export function foldWord(raw: string) {
  let word = raw
    .normalize("NFKC")
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  if (word.startsWith("ال") && word.length > 3) word = word.slice(2);
  return word;
}

/** يبدأ بالحرف بعد طيّ «ال»: «الأسد» و«أسد» سواءٌ على الألف. */
export function startsWithLetter(word: string, letter: string) {
  const folded = foldWord(word);
  return folded.length > 1 && folded[0] === foldWord(letter)[0];
}

/**
 * نقاطُ الجولة: لكلّ خانةٍ عشرٌ لإجابةٍ صحيحة لم يكتبها غيرُه، وخمسٌ لمكرّرة، وصفرٌ
 * لفارغةٍ أو بغير الحرف **أو ما ردّه الحكَم** (`valid` — القاعدة ٥٤٤): «جبنة» تبدأ
 * بالجيم وليست جماداً. وبلا حكَمٍ يبقى الحرفُ وحده هو الشرط.
 */
export function scoreLetters(letter: string, sheets: string[][], valid: (boolean[] | null | undefined)[] = []) {
  const folded = sheets.map((words, p) =>
    LETTER_CATEGORIES.map((_, i) =>
      startsWithLetter(words[i] ?? "", letter) && valid[p]?.[i] !== false ? foldWord(words[i]) : "",
    ),
  );
  return folded.map((words) =>
    words.map((word, i) => {
      if (!word) return 0 as number;
      const twins = folded.filter((other) => other[i] === word).length;
      return (twins > 1 ? 5 : 10) as number;
    }),
  );
}

/** حرفٌ لم يُلعب في هذه اللعبة، وبعد أن تنفد يعود من أوّلها. */
export function pickLetter(used: string[], random = Math.random) {
  const left = LETTERS_POOL.filter((letter) => !used.includes(letter));
  const pool = left.length ? left : LETTERS_POOL;
  return pool[Math.floor(random() * pool.length)];
}

// ── جاكارو ─────────────────────────────────────────────────────────────

/**
 * جاكارو (القاعدة ٥٤٤): أربعةُ ألوانٍ في فريقين — اللونُ وما يقابله (٠ و٢، ١ و٣).
 * المسارُ أربعٌ وستّون خانة، وبدايةُ كلّ لونٍ على رُبعه، وبيتُه أربعُ خاناتٍ بعد دورةٍ كاملة.
 * الحجرُ يُعرف بـ`t` خطواتِه من بدايته، فالدورةُ لكلّ لونٍ من صفرٍ إلى ٦٣.
 */
export const JACK_TRACK = 64;
export const JACK_START = [8, 24, 40, 56];
const JACK_RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const JACK_SUITS = ["S", "H", "D", "C"];

export type JackMarble = { at: "yard" | "track" | "lane"; t: number; k?: number };
export type JackState = {
  deck: string[];
  hands: string[][];
  marbles: JackMarble[][];
  /** اللونُ الذي عليه الدور. */
  turn: number;
  /** الفريقُ الفائز، أو `null`. */
  over: number | null;
  /** سطرُ آخر حركة. */
  log: string;
  /** آخرُ حجرٍ تحرّك — يُعلَّم فيعرف من عاد أين لُعب. */
  last?: { s: number; i: number } | null;
};
export type JackMove = {
  s: number;
  i: number;
  to?: { at: "track" | "lane"; t: number; k?: number };
  kill?: { s: number; i: number };
  swap?: { s: number; i: number };
  label: string;
};

export const jackTeam = (color: number) => color % 2;
const rankOf = (card: string) => card.slice(0, -1);

function shuffled(random: () => number) {
  const deck = JACK_SUITS.flatMap((suit) => JACK_RANKS.map((rank) => rank + suit));
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function deal(state: JackState, random: () => number) {
  for (let s = 0; s < 4; s++)
    for (let n = 0; n < 4; n++) {
      if (!state.deck.length) state.deck = shuffled(random);
      state.hands[s].push(state.deck.pop()!);
    }
}

export function jackNew(random = Math.random): JackState {
  const state: JackState = {
    deck: shuffled(random),
    hands: [[], [], [], []],
    marbles: [0, 1, 2, 3].map(() => [0, 1, 2, 3].map(() => ({ at: "yard" as const, t: 0 }))),
    turn: 0,
    over: null,
    log: "",
    last: null,
  };
  deal(state, random);
  return state;
}

const finished = (state: JackState, color: number) => state.marbles[color].every((m) => m.at === "lane");
/** من أدخل أحجارَه الأربعة يلعب بأحجار شريكه. */
export const jackOwner = (state: JackState, color: number) => (finished(state, color) ? (color + 2) % 4 : color);
const cellOf = (s: number, m: JackMarble) => (JACK_START[s] + m.t) % JACK_TRACK;

function occupant(state: JackState, cell: number) {
  for (let s = 0; s < 4; s++)
    for (let i = 0; i < 4; i++) {
      const m = state.marbles[s][i];
      if (m.at === "track" && cellOf(s, m) === cell) return { s, i, m };
    }
  return null;
}

/** حجرٌ على خانة بدايته محميّ: لا يُضرب ولا يُقفز فوقه. */
function blocked(state: JackState, s: number, from: number, steps: number) {
  const dir = Math.sign(steps);
  for (let d = 1; d < Math.abs(steps); d++) {
    const o = occupant(state, (JACK_START[s] + from + dir * d + JACK_TRACK * 2) % JACK_TRACK);
    if (o && o.m.t === 0 && o.s !== s) return true;
  }
  return false;
}

function land(state: JackState, s: number, i: number, t: number): JackMove | null {
  const o = occupant(state, (JACK_START[s] + t) % JACK_TRACK);
  if (o && (o.s === s ? o.i !== i : true)) {
    if (jackTeam(o.s) === jackTeam(s) || o.m.t === 0) return null;
    return { s, i, to: { at: "track", t }, kill: { s: o.s, i: o.i }, label: "" };
  }
  return { s, i, to: { at: "track", t }, label: "" };
}

function step(state: JackState, s: number, i: number, steps: number): JackMove | null {
  const m = state.marbles[s][i];
  const laneFree = (from: number, to: number) => {
    for (let j = from; j <= to; j++) if (state.marbles[s].some((o) => o.at === "lane" && o.k === j)) return false;
    return true;
  };
  if (m.at === "yard") return null;
  if (m.at === "lane") {
    if (steps < 0) return null;
    const k = (m.k ?? 0) + steps;
    if (k > 3 || !laneFree((m.k ?? 0) + 1, k)) return null;
    return { s, i, to: { at: "lane", t: 0, k }, label: "" };
  }
  if (steps < 0) {
    if (blocked(state, s, m.t, steps)) return null;
    return land(state, s, i, (m.t + steps + JACK_TRACK) % JACK_TRACK);
  }
  const t = m.t + steps;
  if (t >= JACK_TRACK) {
    // الدخولُ إلى البيت بالعدّ تماماً، ولا يُقفز فوق حجرٍ في البيت.
    const k = t - JACK_TRACK;
    if (k > 3 || !laneFree(0, k) || blocked(state, s, m.t, JACK_TRACK - m.t)) return null;
    return { s, i, to: { at: "lane", t: 0, k }, label: "" };
  }
  if (blocked(state, s, m.t, steps)) return null;
  return land(state, s, i, t);
}

function out(state: JackState, s: number, i: number): JackMove | null {
  if (state.marbles[s][i].at !== "yard") return null;
  const o = occupant(state, JACK_START[s]);
  if (o && jackTeam(o.s) === jackTeam(s)) return null;
  return { s, i, to: { at: "track", t: 0 }, kill: o ? { s: o.s, i: o.i } : undefined, label: "أخرج" };
}

/** ما تجيزه الورقةُ للّون الذي عليه الدور. */
export function jackMoves(state: JackState, card: string): JackMove[] {
  const s = jackOwner(state, state.turn);
  const rank = rankOf(card);
  const values = rank === "A" ? [1, 11] : rank === "K" ? [13] : rank === "Q" ? [12] : rank === "J" ? [] : rank === "4" ? [-4] : [Number(rank)];
  const moves: JackMove[] = [];
  for (let i = 0; i < 4; i++) {
    if (rank === "A" || rank === "K") {
      const o = out(state, s, i);
      if (o) moves.push(o);
    }
    for (const v of values) {
      const mv = step(state, s, i, v);
      if (mv) moves.push({ ...mv, label: v < 0 ? "٤ للخلف" : String(v) });
    }
    const m = state.marbles[s][i];
    if (rank === "J" && m.at === "track" && m.t > 0)
      for (let o = 0; o < 4; o++)
        if (jackTeam(o) !== jackTeam(s))
          for (let j = 0; j < 4; j++) {
            const other = state.marbles[o][j];
            if (other.at === "track" && other.t > 0) moves.push({ s, i, swap: { s: o, i: j }, label: "تبادل" });
          }
  }
  return moves;
}

export const jackCanPlay = (state: JackState) => state.hands[state.turn].some((card) => jackMoves(state, card).length > 0);

/**
 * يلعب اللونُ الذي عليه الدور الورقةَ `card` بالحركة `move`، أو يحرقها (`null`) حين لا
 * حركةَ له بأيّ ورقة. يُرجع حالاً جديدة — والأصلُ لا يُمسّ.
 */
export function jackPlay(prev: JackState, card: number, move: JackMove | null, names: string[], random = Math.random): JackState {
  const state: JackState = JSON.parse(JSON.stringify(prev));
  const color = state.turn;
  const [played] = state.hands[color].splice(card, 1);
  const who = names[color] ?? "";
  if (!move) {
    state.log = `${who} حرق ${played} — ما فيه حركة`;
    state.last = null;
  } else if (move.swap) {
    const a = state.marbles[move.s][move.i];
    const b = state.marbles[move.swap.s][move.swap.i];
    const pa = cellOf(move.s, a);
    const pb = cellOf(move.swap.s, b);
    a.t = (pb - JACK_START[move.s] + JACK_TRACK) % JACK_TRACK;
    b.t = (pa - JACK_START[move.swap.s] + JACK_TRACK) % JACK_TRACK;
    state.log = `${who} بادل حجراً بالولد`;
    state.last = { s: move.s, i: move.i };
  } else {
    let note = "";
    if (move.kill) {
      state.marbles[move.kill.s][move.kill.i] = { at: "yard", t: 0 };
      note = " وأرجع حجراً لبيته";
    }
    state.marbles[move.s][move.i] =
      move.to!.at === "lane" ? { at: "lane", t: 0, k: move.to!.k } : { at: "track", t: move.to!.t };
    const what = move.to!.at === "lane" ? " ودخّل حجراً البيت" : move.label === "أخرج" ? " وأخرج حجراً" : "";
    state.log = `${who} لعب ${played}${what}${note}`;
    state.last = { s: move.s, i: move.i };
  }
  for (const team of [0, 1]) if (finished(state, team) && finished(state, team + 2)) state.over = team;
  if (state.over === null) {
    state.turn = (color + 1) % 4;
    if (state.hands.every((hand) => !hand.length)) deal(state, random);
  }
  return state;
}

// ── لودو (القاعدة ٥٥٢) ────────────────────────────────────────────────

/**
 * لودو الكلاسيكيّة: ٥٢ خانة حول صليب، ولكلّ لونٍ أربعةُ أحجارٍ وبدايةٌ على بعد ١٣ من سابقه.
 * موضعُ الحجر نسبةٌ من بداية لونه: `-1` في الحوش، و٠–٥٠ على المسار، و٥١–٥٥ عمودُ البيت،
 * و٥٦ وصل. الستّةُ تُخرج وتعطي رميةً أخرى — وثلاثُ ستّاتٍ متتالية تُضيّع الدور — والضربُ
 * يُرجع حجرَ الخصم إلى حوشه ويعطي رميةً أخرى، ومثلُه الوصول. والوصولُ بالعدّ تماماً.
 * والخاناتُ الآمنة: بداياتُ الألوان ونجومُها (٨ بعد كلّ بداية) — لا ضربَ فيها.
 */
export const LUDO_TRACK = 52;
export const LUDO_HOME = 56;
const LUDO_START = [0, 13, 26, 39];
export const LUDO_SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
const num = (n: number) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);

export type LudoState = {
  /** لونُ كلّ مقعدٍ بترتيب المقاعد: باثنين لونان متقابلان. */
  colors: number[];
  /** مواضعُ أحجار كلّ لون (٤ ألوان دائماً — ما لا لاعبَ له يبقى في حوشه). */
  pos: number[][];
  /** رقمُ المقعد الذي عليه الدور. */
  turn: number;
  /** الرميةُ التي تنتظر حركة، أو `null` قبل الرمي. */
  roll: number | null;
  /** آخرُ ما ظهر على النرد — يبقى ظاهراً بعد الحركة. */
  die: number;
  sixes: number;
  log: string;
  last: { c: number; i: number; from: number; to: number } | null;
  /** المقعدُ الفائز. */
  over: number | null;
};

export const ludoColors = (seats: number) => (seats === 2 ? [0, 2] : seats === 3 ? [0, 1, 2] : [0, 1, 2, 3]);

export function ludoNew(seats: number): LudoState {
  return {
    colors: ludoColors(seats),
    pos: [0, 1, 2, 3].map(() => [-1, -1, -1, -1]),
    turn: 0,
    roll: null,
    die: 0,
    sixes: 0,
    log: "",
    last: null,
    over: null,
  };
}

/** الخانةُ المطلقة على المسار لموضعٍ نسبيّ، أو `null` لما ليس على المسار. */
export const ludoCell = (color: number, p: number) => (p >= 0 && p <= 50 ? (LUDO_START[color] + p) % LUDO_TRACK : null);

/** ما تجيزه الرميةُ لأحجار اللون: رقمُ الحجر وموضعُه بعدها. */
export function ludoMoves(state: LudoState, roll: number): { i: number; to: number }[] {
  const color = state.colors[state.turn];
  const out: { i: number; to: number }[] = [];
  state.pos[color].forEach((p, i) => {
    if (p === -1) {
      if (roll === 6) out.push({ i, to: 0 });
      return;
    }
    if (p >= LUDO_HOME) return;
    const to = p + roll;
    if (to <= LUDO_HOME) out.push({ i, to });
  });
  return out;
}

function nextTurn(state: LudoState) {
  state.turn = (state.turn + 1) % state.colors.length;
  state.sixes = 0;
}

/**
 * يرمي من عليه الدور: `value` من الخادم. بلا حركة — أو بثالث ستّة — يمضي الدور،
 * وإلا تنتظر الرميةُ حركته.
 */
export function ludoRoll(prev: LudoState, value: number, names: string[]): LudoState {
  const state: LudoState = JSON.parse(JSON.stringify(prev));
  const who = names[state.turn] ?? "";
  state.die = value;
  state.last = null;
  if (value === 6) state.sixes += 1;
  if (value === 6 && state.sixes >= 3) {
    state.log = `${who} رمى ستّة ثالثة — ضاع الدور`;
    state.roll = null;
    nextTurn(state);
    return state;
  }
  if (!ludoMoves(state, value).length) {
    state.log = `${who} رمى ${num(value)} — ما فيه حركة`;
    state.roll = null;
    if (value === 6) state.log = `${who} رمى ٦ — ما فيه حركة، ويرمي مرة ثانية`;
    else nextTurn(state);
    return state;
  }
  state.roll = value;
  state.log = `${who} رمى ${num(value)}`;
  return state;
}

/** يحرّك حجرَه `i` بالرمية المنتظرة. يُرجع حالاً جديدة — والأصلُ لا يُمسّ. */
export function ludoMove(prev: LudoState, i: number, names: string[]): LudoState | null {
  if (prev.roll === null) return null;
  const move = ludoMoves(prev, prev.roll).find((m) => m.i === i);
  if (!move) return null;
  const state: LudoState = JSON.parse(JSON.stringify(prev));
  const color = state.colors[state.turn];
  const who = names[state.turn] ?? "";
  const from = state.pos[color][i];
  state.pos[color][i] = move.to;
  state.last = { c: color, i, from, to: move.to };
  const roll = state.roll!;
  state.roll = null;

  let bonus = roll === 6;
  let note = from === -1 ? " وأخرج حجراً" : "";
  const cell = ludoCell(color, move.to);
  if (cell !== null && !LUDO_SAFE.has(cell)) {
    for (const other of state.colors) {
      if (other === color) continue;
      state.pos[other].forEach((p, j) => {
        if (ludoCell(other, p) === cell) {
          state.pos[other][j] = -1;
          bonus = true;
          note = " وضرب حجراً";
        }
      });
    }
  }
  if (move.to === LUDO_HOME) {
    bonus = true;
    note = " ووصّل حجراً";
  }
  state.log = `${who} لعب ${num(roll)}${note}`;
  if (state.pos[color].every((p) => p === LUDO_HOME)) {
    state.over = state.turn;
    state.log = `${who} وصّل أحجاره الأربعة`;
    return state;
  }
  if (!bonus) nextTurn(state);
  return state;
}
