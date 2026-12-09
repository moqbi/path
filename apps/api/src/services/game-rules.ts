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
 * نقاطُ الجولة: لكلّ خانةٍ عشرٌ لإجابةٍ صحيحة الحرف لم يكتبها غيرُه، وخمسٌ لمكرّرة،
 * وصفرٌ لفارغةٍ أو بغير الحرف. **ولا قاموسَ يحكم**: الكلمةُ صحيحةٌ بحرفها، والدائرةُ
 * ترى الإجابات كلَّها بعد الجولة — حَكَمُها أهلُها.
 */
export function scoreLetters(letter: string, sheets: string[][]) {
  const folded = sheets.map((words) => LETTER_CATEGORIES.map((_, i) => (startsWithLetter(words[i] ?? "", letter) ? foldWord(words[i]) : "")));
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
