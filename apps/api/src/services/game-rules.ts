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
/**
 * اكس او من خمس جولات (القاعدة ٥٧٥) — **بقرار المالك**: تنتهي الجولةُ فتبدأ التي بعدها وحدها، ومن فاز
 * بأكثر يفوز. وتُحسم مبكراً حين يبلغ أحدُهما ثلاثاً — لا يلحقه الآخرُ فيما بقي. والتعادلُ جولةٌ تُعدّ.
 * `round` رقمُ الجولة التي انتهت للتوّ، والفوزان بعدها.
 */
export const XO_ROUNDS = 5;
export function xoMatch(hostWins: number, guestWins: number, round: number) {
  const need = Math.floor(XO_ROUNDS / 2) + 1;
  const over = hostWins >= need || guestWins >= need || round >= XO_ROUNDS;
  return { over, winner: !over || hostWins === guestWins ? null : hostWins > guestWins ? ("host" as const) : ("guest" as const) };
}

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
    // الإخراجُ بأيّ رقم (بقرار المالك): الحجرُ يخرج إلى خانة بدايته.
    if (p === -1) {
      out.push({ i, to: 0 });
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

// ── البلوت (القاعدة ٥٥٣) ──────────────────────────────────────────────

/**
 * البلوت السعوديّ لأربعة في فريقين (٠ و٢ ضدّ ١ و٣)، ٣٢ ورقة من السبعة إلى الآس.
 * التوزيعُ خمسٌ لكلٍّ وورقةٌ مكشوفة (المشترى)، ثمّ الشراء دورين: في الأوّل «حكم» بنوع
 * المكشوفة أو «صن»، وفي الثاني «صن» أو «حكم» بنوعٍ آخر. **الصن يغلب الحكم**: من قال حكم
 * يبقى لمن بعده أن يقول صن. ومن اشترى يأخذ المكشوفة وورقتين، والباقون ثلاثاً.
 * والمشاريعُ تُحسب وحدها عند اكتمال الأوراق (سرا، خمسين، مية، أربعمية، بلوت)، ويأخذ مشاريعَه
 * الفريقُ صاحبُ أعلى مشروع. **ولا دبل في هذه النسخة.** والجولةُ ١٥٢.
 */
export const BALOOT_SUITS = ["S", "H", "D", "C"] as const;
const BALOOT_RANKS = ["7", "8", "9", "10", "J", "Q", "K", "A"];
/** ترتيبُ القوّة من الأضعف: الصن وغيرُ الحكم، ثمّ الحكم. */
const PLAIN_ORDER = ["7", "8", "9", "J", "Q", "K", "10", "A"];
const TRUMP_ORDER = ["7", "8", "Q", "K", "10", "A", "9", "J"];
const PLAIN_POINTS: Record<string, number> = { A: 11, "10": 10, K: 4, Q: 3, J: 2, "9": 0, "8": 0, "7": 0 };
const TRUMP_POINTS: Record<string, number> = { J: 20, "9": 14, A: 11, "10": 10, K: 4, Q: 3, "8": 0, "7": 0 };
export const BALOOT_TARGET = 152;
export const SUIT_NAMES: Record<string, string> = { S: "سبيت", H: "هاص", D: "ديمن", C: "شريا" };

export type BalootBid = "pass" | "hokm" | "sun";
export type BalootProject = { seat: number; name: string; value: number; top: number; cards: string[]; belote?: boolean };
export type BalootRound = { mode: "sun" | "hokm"; buyer: number; points: [number, number]; raw: [number, number]; note: string };
export type BalootState = {
  dealer: number;
  phase: "bid1" | "bid2" | "play";
  hands: string[][];
  deck: string[];
  face: string | null;
  /** من يتكلّم في الشراء. */
  bidTurn: number;
  /** كلامُ كلّ مقعدٍ في دور الشراء الحاليّ. */
  bids: (string | null)[];
  /** من قال حكم وينتظر من بعده: صن أو بس. */
  hokmBy: number | null;
  hokmSuit: string | null;
  mode: "sun" | "hokm" | null;
  trump: string | null;
  buyer: number | null;
  trick: { seat: number; card: string }[];
  lastTrick: { seat: number; card: string }[] | null;
  lastWinner: number | null;
  turn: number;
  tricks: [number, number];
  raw: [number, number];
  projects: BalootProject[];
  score: [number, number];
  rounds: BalootRound[];
  over: number | null;
  log: string;
};

export const balootTeam = (seat: number) => seat % 2;
const suitOf = (card: string) => card.slice(-1);
const rankOfCard = (card: string) => card.slice(0, -1);

function balootDeck(random: () => number) {
  const deck = BALOOT_SUITS.flatMap((suit) => BALOOT_RANKS.map((rank) => rank + suit));
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

const sortHand = (hand: string[]) =>
  hand.sort((a, b) => BALOOT_SUITS.indexOf(suitOf(a) as never) - BALOOT_SUITS.indexOf(suitOf(b) as never) || BALOOT_RANKS.indexOf(rankOfCard(a)) - BALOOT_RANKS.indexOf(rankOfCard(b)));

/** توزيعٌ جديد: خمسٌ لكلٍّ وورقةٌ مكشوفة، والكلامُ لمن بعد الموزّع. */
export function balootDeal(dealer: number, score: [number, number] = [0, 0], rounds: BalootRound[] = [], random = Math.random): BalootState {
  const deck = balootDeck(random);
  const hands = [0, 1, 2, 3].map(() => sortHand(deck.splice(0, 5)));
  const face = deck.pop()!;
  const first = (dealer + 1) % 4;
  return {
    dealer,
    phase: "bid1",
    hands,
    deck,
    face,
    bidTurn: first,
    bids: [null, null, null, null],
    hokmBy: null,
    hokmSuit: null,
    mode: null,
    trump: null,
    buyer: null,
    trick: [],
    lastTrick: null,
    lastWinner: null,
    turn: first,
    tricks: [0, 0],
    raw: [0, 0],
    projects: [],
    score,
    rounds,
    over: null,
    log: "",
  };
}

export const balootNew = (random = Math.random) => balootDeal(3, [0, 0], [], random);

/** ما يقدر يقوله من عليه الكلام. */
export function balootBidOptions(state: BalootState): { bid: BalootBid; suit?: string }[] {
  if (state.phase === "play" || state.over !== null) return [];
  if (state.hokmBy !== null) return [{ bid: "pass" }, { bid: "sun" }];
  const faceSuit = suitOf(state.face ?? "AS");
  if (state.phase === "bid1") return [{ bid: "pass" }, { bid: "hokm", suit: faceSuit }, { bid: "sun" }];
  return [{ bid: "pass" }, { bid: "sun" }, ...BALOOT_SUITS.filter((s) => s !== faceSuit).map((suit) => ({ bid: "hokm" as const, suit }))];
}

/** المشاريع في يدٍ من ثماني أوراق: الأربعُ أوّلاً ثمّ التسلسلات ممّا بقي. */
export function balootProjectsOf(hand: string[], seat: number, mode: "sun" | "hokm", trump: string | null): BalootProject[] {
  const found: BalootProject[] = [];
  const used = new Set<string>();
  for (const rank of ["A", "K", "Q", "J", "10"]) {
    const four = hand.filter((c) => rankOfCard(c) === rank);
    if (four.length !== 4) continue;
    if (rank === "A" && mode === "sun") found.push({ seat, name: "أربعمية", value: 200, top: 8, cards: four });
    else found.push({ seat, name: "مية", value: 100, top: BALOOT_RANKS.indexOf(rank), cards: four });
    four.forEach((c) => used.add(c));
  }
  for (const suit of BALOOT_SUITS) {
    const idx = hand
      .filter((c) => suitOf(c) === suit && !used.has(c))
      .map((c) => BALOOT_RANKS.indexOf(rankOfCard(c)))
      .sort((a, b) => a - b);
    let run: number[] = [];
    const flush = () => {
      if (run.length >= 3) {
        const len = run.length;
        const value = len >= 5 ? 100 : len === 4 ? 50 : 20;
        found.push({ seat, name: len >= 5 ? "مية" : len === 4 ? "خمسين" : "سرا", value, top: run[len - 1], cards: run.map((i) => BALOOT_RANKS[i] + suit) });
      }
      run = [];
    };
    for (const i of idx) {
      if (run.length && i !== run[run.length - 1] + 1) flush();
      run.push(i);
    }
    flush();
  }
  if (mode === "hokm" && trump && hand.includes("K" + trump) && hand.includes("Q" + trump))
    found.push({ seat, name: "بلوت", value: 20, top: 0, cards: ["K" + trump, "Q" + trump], belote: true });
  return found;
}

/** الفريقُ صاحبُ أعلى مشروع (بلا البلوت) — وبالتساوي الأقربُ إلى أوّل لاعب. */
function projectWinner(state: BalootState): number | null {
  const scored = state.projects.filter((p) => !p.belote);
  if (!scored.length) return null;
  const first = (state.dealer + 1) % 4;
  const order = (seat: number) => (seat - first + 4) % 4;
  const best = [...scored].sort((a, b) => b.value - a.value || b.top - a.top || order(a.seat) - order(b.seat))[0];
  return balootTeam(best.seat);
}

function completeDeal(state: BalootState, buyer: number, mode: "sun" | "hokm", trump: string | null, names: string[]) {
  state.buyer = buyer;
  state.mode = mode;
  state.trump = trump;
  state.hands[buyer].push(state.face!);
  state.face = null;
  for (let k = 0; k < 4; k++) {
    const seat = (state.dealer + 1 + k) % 4;
    const n = seat === buyer ? 2 : 3;
    state.hands[seat].push(...state.deck.splice(0, n));
    sortHand(state.hands[seat]);
  }
  state.phase = "play";
  state.turn = (state.dealer + 1) % 4;
  state.projects = [0, 1, 2, 3].flatMap((seat) => balootProjectsOf(state.hands[seat], seat, mode, trump));
  state.log = mode === "sun" ? `${names[buyer] ?? ""} اشترى صن` : `${names[buyer] ?? ""} اشترى حكم ${SUIT_NAMES[trump!]}`;
}

/** يتكلّم من عليه الكلام. يُرجع حالاً جديدة أو `null` إن كان الكلامُ غير مسموح. */
export function balootBid(prev: BalootState, bid: BalootBid, suit: string | undefined, names: string[], random = Math.random): BalootState | null {
  if (prev.phase === "play" || prev.over !== null) return null;
  const allowed = balootBidOptions(prev).some((o) => o.bid === bid && (bid !== "hokm" || o.suit === suit));
  if (!allowed) return null;
  const state: BalootState = JSON.parse(JSON.stringify(prev));
  const seat = state.bidTurn;
  const who = names[seat] ?? "";
  state.bids[seat] = bid === "hokm" ? "hokm" : bid;
  if (bid === "sun") {
    completeDeal(state, seat, "sun", null, names);
    return state;
  }
  if (bid === "hokm") {
    state.hokmBy = seat;
    state.hokmSuit = suit!;
    state.log = `${who} قال حكم ${SUIT_NAMES[suit!]}`;
  } else state.log = `${who}: بس`;
  // من بقي له كلامٌ في هذا الدور.
  const spoken = state.bids.filter((b) => b !== null).length;
  if (spoken < 4) {
    state.bidTurn = (seat + 1) % 4;
    return state;
  }
  if (state.hokmBy !== null) {
    completeDeal(state, state.hokmBy, "hokm", state.hokmSuit, names);
    return state;
  }
  if (state.phase === "bid1") {
    state.phase = "bid2";
    state.bids = [null, null, null, null];
    state.bidTurn = (state.dealer + 1) % 4;
    state.log = "ما أحد شرى — الدور الثاني";
    return state;
  }
  const next = balootDeal((state.dealer + 1) % 4, state.score, state.rounds, random);
  next.log = "ما أحد شرى — توزيعٌ جديد";
  return next;
}

const beats = (state: BalootState, a: string, b: string, led: string) => {
  // هل الورقةُ a أقوى من b في لمّةٍ نوعُها led؟
  const trump = state.mode === "hokm" ? state.trump : null;
  const ta = suitOf(a) === trump, tb = suitOf(b) === trump;
  if (ta !== tb) return ta;
  if (ta && tb) return TRUMP_ORDER.indexOf(rankOfCard(a)) > TRUMP_ORDER.indexOf(rankOfCard(b));
  if (suitOf(a) !== suitOf(b)) return suitOf(a) === led;
  return PLAIN_ORDER.indexOf(rankOfCard(a)) > PLAIN_ORDER.indexOf(rankOfCard(b));
};

function trickWinner(state: BalootState) {
  const led = suitOf(state.trick[0].card);
  let best = state.trick[0];
  for (const t of state.trick.slice(1)) if (beats(state, t.card, best.card, led)) best = t;
  return best.seat;
}

/** أرقامُ الأوراق التي يقدر يلعبها من عليه الدور. */
export function balootLegal(state: BalootState): number[] {
  if (state.phase !== "play" || state.over !== null) return [];
  const hand = state.hands[state.turn];
  const all = hand.map((_, i) => i);
  if (!state.trick.length) return all;
  const led = suitOf(state.trick[0].card);
  const same = all.filter((i) => suitOf(hand[i]) === led);
  const trump = state.mode === "hokm" ? state.trump : null;
  const highestTrump = () => {
    const ts = state.trick.filter((t) => suitOf(t.card) === trump).map((t) => t.card);
    return ts.sort((a, b) => TRUMP_ORDER.indexOf(rankOfCard(b)) - TRUMP_ORDER.indexOf(rankOfCard(a)))[0] ?? null;
  };
  const above = (idx: number[], top: string | null) =>
    top ? idx.filter((i) => TRUMP_ORDER.indexOf(rankOfCard(hand[i])) > TRUMP_ORDER.indexOf(rankOfCard(top))) : idx;
  if (!trump) return same.length ? same : all;
  if (led === trump) {
    if (!same.length) return all;
    const higher = above(same, highestTrump());
    return higher.length ? higher : same;
  }
  if (same.length) return same;
  const trumps = all.filter((i) => suitOf(hand[i]) === trump);
  if (!trumps.length) return all;
  // الأكلُ مع خويك: ما يلزمك تدق.
  if (trickWinner(state) === (state.turn + 2) % 4) return all;
  const top = highestTrump();
  if (!top) return trumps;
  const higher = above(trumps, top);
  return higher.length ? higher : all;
}

const cardPoints = (state: BalootState, card: string) =>
  state.mode === "hokm" && suitOf(card) === state.trump ? TRUMP_POINTS[rankOfCard(card)] : PLAIN_POINTS[rankOfCard(card)];

/** تحويلُ الأبناط إلى نقاط: الصن ضعفٌ على عشرة، والحكم على عشرة والخمسةُ تنزل. */
const convert = (mode: "sun" | "hokm", raw: number) => (mode === "sun" ? Math.round((raw * 2) / 10) : Math.floor((raw + 4) / 10));

function scoreRound(state: BalootState, names: string[]): BalootRound {
  const mode = state.mode!;
  const buyerTeam = balootTeam(state.buyer!);
  const raw: [number, number] = [state.raw[0], state.raw[1]];
  const projectTeam = projectWinner(state);
  const proj: [number, number] = [0, 0];
  for (const p of state.projects) {
    if (p.belote) proj[balootTeam(p.seat)] += p.value;
    else if (balootTeam(p.seat) === projectTeam) proj[projectTeam] += p.value;
  }
  const total: [number, number] = [raw[0] + proj[0], raw[1] + proj[1]];
  let points: [number, number];
  let note: string;
  const kaboot = state.tricks[0] === 8 ? 0 : state.tricks[1] === 8 ? 1 : null;
  if (kaboot !== null) {
    points = [0, 0];
    points[kaboot] = (mode === "sun" ? 44 : 25) + convert(mode, proj[kaboot]);
    note = "كبوت";
  } else if (total[buyerTeam] > total[1 - buyerTeam]) {
    const other = 1 - buyerTeam;
    points = [0, 0];
    points[other] = convert(mode, total[other]);
    points[buyerTeam] = convert(mode, total[0] + total[1]) - points[other];
    note = "";
  } else {
    points = [0, 0];
    points[1 - buyerTeam] = convert(mode, total[0] + total[1]);
    note = "خسرانة";
  }
  void names;
  return { mode, buyer: state.buyer!, points, raw: total, note };
}

/**
 * يلعب من عليه الدور الورقةَ رقم `index` من يده. تكتمل اللمّة فيأكلها أقواها، وبعد
 * الثامنة تُحسب الجولة ويُوزَّع من جديد — أو تنتهي اللعبة إن بلغ فريقٌ ١٥٢.
 */
export function balootPlay(prev: BalootState, index: number, names: string[], random = Math.random): BalootState | null {
  if (!balootLegal(prev).includes(index)) return null;
  const state: BalootState = JSON.parse(JSON.stringify(prev));
  const seat = state.turn;
  const [card] = state.hands[seat].splice(index, 1);
  state.trick.push({ seat, card });
  state.log = "";
  if (state.trick.length < 4) {
    state.turn = (seat + 1) % 4;
    return state;
  }
  const winner = trickWinner(state);
  const team = balootTeam(winner);
  state.raw[team] += state.trick.reduce((sum, t) => sum + cardPoints(state, t.card), 0);
  state.tricks[team] += 1;
  state.lastTrick = state.trick;
  state.lastWinner = winner;
  state.trick = [];
  state.turn = winner;
  state.log = `${names[winner] ?? ""} أكل اللمّة`;
  if (state.tricks[0] + state.tricks[1] < 8) return state;

  state.raw[team] += 10; // الأرض
  const round = scoreRound(state, names);
  const score: [number, number] = [state.score[0] + round.points[0], state.score[1] + round.points[1]];
  const rounds = [...state.rounds, round].slice(-12);
  const summary = `الجولة: ${num(round.points[0])} لكم مقابل ${num(round.points[1])}${round.note ? ` — ${round.note}` : ""}`;
  if ((score[0] >= BALOOT_TARGET || score[1] >= BALOOT_TARGET) && score[0] !== score[1]) {
    return { ...state, score, rounds, over: score[0] > score[1] ? 0 : 1, log: summary, lastTrick: state.lastTrick };
  }
  const next = balootDeal((state.dealer + 1) % 4, score, rounds, random);
  next.lastTrick = state.lastTrick;
  next.lastWinner = state.lastWinner;
  next.log = summary;
  return next;
}

/**
 * من يبدأ اللعبةَ الجماعيّة (القاعدة ٥٦٤) — **بقرار المالك**: مُنشئُها (المقعد صفر). وإن غاب
 * انتقل الحقُّ إلى من جلس بعده: كلُّ عشر دقائق من آخر انضمامٍ يُفتح لمقعدٍ آخر بترتيب جلوسهم —
 * فلا تعلق طاولةٌ بلاعبٍ لا يفتح التطبيق. وما يُفتح لمقعدٍ يبقى مفتوحاً له.
 */
export const BEGIN_PASS_MS = 10 * 60_000;
export function beginners(players: { seat: number; userId: string; createdAt: Date }[], now = Date.now()) {
  const seats = [...players].sort((a, b) => a.seat - b.seat);
  if (!seats.length) return { ids: [] as string[], nextAt: null as number | null };
  const last = Math.max(...seats.map((p) => p.createdAt.getTime()));
  const steps = Math.max(0, Math.floor((now - last) / BEGIN_PASS_MS));
  const open = Math.min(seats.length, steps + 1);
  return {
    ids: seats.slice(0, open).map((p) => p.userId),
    nextAt: open < seats.length ? last + open * BEGIN_PASS_MS : null,
  };
}
