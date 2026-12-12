import { Prisma, prisma, type GameKind } from "@athar/db";
import { badRequest, conflict, notFound } from "../lib/errors";
import { guard } from "../lib/moderation";
import { canSeeMoment } from "./visibility";
import { push } from "./push";
import { say, saysOf } from "./game-says";
import { xpForGame } from "./game-stats";
import {
  C4_EMPTY,
  DOTS_BOXES,
  DOTS_EDGES,
  DOTS_EMPTY,
  LETTER_CATEGORIES,
  boxCounts,
  drawEdge,
  dropCell,
  judgeC4,
  judgeXO,
  xoMatch,
  XO_ROUNDS,
  pickLetter,
  scoreLetters,
  jackCanPlay,
  jackMoves,
  jackNew,
  jackOwner,
  jackPlay,
  jackTeam,
  ludoMove,
  balootBid,
  balootBidOptions,
  balootLegal,
  balootNew,
  balootPlay,
  balootTeam,
  type BalootBid,
  type BalootState,
  ludoMoves,
  ludoNew,
  ludoRoll,
  type JackState,
  type LudoState,
  beginners,
} from "./game-rules";
import { randomInt } from "node:crypto";
import { judgeWords } from "../lib/word-judge";

/**
 * الألعابُ داخل اللحظة (القاعدتان ٥٤١ و٥٤٣).
 *
 * اللعبةُ لحظةٌ بنوع `GAME` لدائرة صاحبها، وحالُها صفٌّ في `Game`. **ولا خادمَ حيّ**:
 * الجوّالُ يسأل عن الحال ما دامت البطاقةُ على الشاشة، ومن جاء دورُه يصله «دورك».
 *
 * - **لعبتا اثنين** (اكس او، كونكت فور): المضيفُ `hostId` وأوّلُ من ينضمّ `guestId`،
 *   واللوحةُ نصٌّ في `board`.
 * - **لعبتا الجماعة** (النقاط والمربعات، إنسان حيوان جماد): من اثنين إلى أربعة في
 *   `GamePlayer` بمقاعدهم — المضيفُ المقعد صفر — وأيُّ جالسٍ يبدأ حين يكتمل اثنان.
 *
 * وكلُّ كتابةٍ بشرط «ما قرأتُه ما زال كما هو» (`updateMany`) — ضغطتان معاً من جهازين
 * لا تكتبان حركتين.
 *
 * **والإتاحةُ من اللوحة** (`GameSetting`): مطفأة، أو للمشرفين، أو لهم ولمختبرين
 * بأرقام عضويّتهم، أو للجميع.
 */

export const GAMES: { kind: GameKind; name: string; min: number; max: number }[] = [
  { kind: "XO", name: "اكس او", min: 2, max: 2 },
  { kind: "CONNECT4", name: "كونكت فور", min: 2, max: 2 },
  { kind: "DOTS", name: "النقاط والمربعات", min: 2, max: 4 },
  { kind: "LETTERS", name: "إنسان حيوان جماد", min: 2, max: 4 },
  { kind: "JACKAROO", name: "جاكارو", min: 2, max: 4 },
  { kind: "LUDO", name: "لودو", min: 2, max: 4 },
  { kind: "BALOOT", name: "بلوت", min: 4, max: 4 },
];
const META = new Map(GAMES.map((game) => [game.kind, game]));
const PAIR = (kind: GameKind) => kind === "XO" || kind === "CONNECT4";
const nameOf = (kind: GameKind) => META.get(kind)?.name ?? "لعبة";

/** وقتُ كلّ لاعبٍ في «إنسان حيوان جماد» من ساعة يكشف الحرف، ومعه مهلةٌ لبطء الشبكة. */
export const LETTERS_SECONDS = 60;
const LETTERS_GRACE_MS = 8_000;
/** الجولةُ كلُّها: من لم يكشف الحرف خلالها خرج منها بصفر — لا ينتظر الجميعُ غائباً. */
const LETTERS_ROUND_MS = 15 * 60_000;

/** الإتاحةُ نصف دقيقةٍ في الذاكرة: اللوحةُ مشروعٌ آخر لا يمسح خبيئتنا (كالقاعدة ٣٧٥). */
let cache: { at: number; rows: Map<GameKind, { access: string; testers: number[] }> } | null = null;
async function settings() {
  if (cache && Date.now() - cache.at < 30_000) return cache.rows;
  const rows = await prisma.gameSetting.findMany();
  cache = { at: Date.now(), rows: new Map(rows.map((row) => [row.kind, { access: row.access, testers: row.testers }])) };
  return cache.rows;
}

async function allowed(userId: string): Promise<Set<GameKind>> {
  const [rows, user] = await Promise.all([
    settings(),
    prisma.user.findUnique({ where: { id: userId }, select: { role: true, adminScope: true, memberNo: true } }),
  ]);
  const out = new Set<GameKind>();
  if (!user) return out;
  const staff = user.role === "ADMIN" || user.adminScope === "ALL";
  for (const game of GAMES) {
    const row = rows.get(game.kind);
    const access = row?.access ?? "OFF";
    if (
      access === "ALL" ||
      (access === "STAFF" && staff) ||
      (access === "TESTERS" && (staff || (row?.testers ?? []).includes(user.memberNo)))
    ) {
      out.add(game.kind);
    }
  }
  return out;
}

/**
 * ما يُتاح لصاحب الطلب — قائمةُ النافذة، و`open: false` يفتح «قريباً». ونسخةٌ لا تعرف
 * إلا اكس او (`known`) لا تُعطى غيرَها: كانت سترسم لوحةَ غيرها تسعَ خانات.
 */
export async function gameAccess(userId: string, known: GameKind[] = ["XO"]) {
  const open = await allowed(userId);
  const games = GAMES.filter((game) => open.has(game.kind) && known.includes(game.kind));
  return {
    open: games.length > 0,
    games: games.map(({ kind, name, min, max }) => ({ kind, name, players: max, min, max })),
  };
}

async function requireGame(userId: string, kind: GameKind) {
  if (!(await allowed(userId)).has(kind)) throw badRequest("الألعاب راح تتاح قريباً");
}

const PLAYER = {
  id: true,
  name: true,
  avatarMediaId: true,
  frame: { select: { spec: true, mediaId: true, frameHole: true, fit: true } },
} as const;

export const GAME_SELECT = {
  id: true,
  kind: true,
  board: true,
  status: true,
  turnId: true,
  winnerId: true,
  winLine: true,
  round: true,
  hostWins: true,
  guestWins: true,
  draws: true,
  state: true,
  endsAt: true,
  closedAt: true,
  updatedAt: true,
  host: { select: PLAYER },
  guest: { select: PLAYER },
  players: {
    orderBy: { seat: "asc" },
    select: { seat: true, score: true, answers: true, submittedAt: true, createdAt: true, user: { select: PLAYER } },
  },
} as const;


type GameRow = Prisma.GameGetPayload<{ select: typeof GAME_SELECT }>;
type Sheet = { startedAt?: string; words?: string[]; points?: number[]; valid?: boolean[] | null };
type LettersState = { letter?: string; used?: string[] };

/**
 * ما يراه القارئ من اللعبة. في «إنسان حيوان جماد» **الحرفُ لمن كشفه** والإجاباتُ
 * بعد الجولة — وإلّا قرأ اللاعبُ الحرفَ من ردٍّ قبل أن يبدأ وقتُه، أو نسخ إجاباتِ غيره.
 * ولكلّ لاعبٍ وقتُه الذي بقي، وللنقاط عددُ مربّعات كلّ مقعد.
 */
export function viewGame(game: GameRow, viewerId: string) {
  const done = game.status === "DONE";
  const mine = game.players.find((p) => p.user.id === viewerId);
  const mySheet = (mine?.answers ?? {}) as Sheet;
  const state = (game.state ?? {}) as LettersState & { boxes?: string };
  const deadline = (sheet: Sheet) => (sheet.startedAt ? new Date(sheet.startedAt).getTime() + LETTERS_SECONDS * 1000 : null);
  const letters = game.kind === "LETTERS";

  const players = game.players.map((p) => {
    const sheet = (p.answers ?? {}) as Sheet;
    const own = p.user.id === viewerId;
    return {
      seat: p.seat,
      score: p.score,
      submitted: Boolean(p.submittedAt),
      started: Boolean(sheet.startedAt),
      words: letters && (done || own) ? (sheet.words ?? []) : undefined,
      points: letters && done ? (sheet.points ?? []) : undefined,
      // ما ردّه الحكَم يُعلَّم في النتيجة (القاعدة ٥٤٤).
      valid: letters && done ? (sheet.valid ?? null) : undefined,
      team: game.kind === "JACKAROO" || game.kind === "BALOOT" ? p.seat % 2 : undefined,
      user: p.user,
    };
  });

  const { state: _state, players: _players, ...rest } = game;
  const begin =
    game.status === "WAITING" && !PAIR(game.kind)
      ? beginners(game.players.map((p) => ({ seat: p.seat, userId: p.user.id, createdAt: p.createdAt })))
      : null;
  const revealed = done || Boolean(mySheet.startedAt);
  const myDeadline = deadline(mySheet);
  const dotsBoxes = state.boxes ?? DOTS_BOXES;
  return {
    ...rest,
    players,
    // من يحقّ له «ابدأ» الآن، ومتى ينتقل إلى المقعد التالي (القاعدة ٥٦٤).
    beginBy: begin?.ids,
    beginNextAt: begin?.nextAt ?? undefined,
    // آخرُ جولةٍ انتهت في اكس او (القاعدة ٥٧٥) فتُرى لحظةً والتاليةُ بدأت، وعددُ جولات المباراة.
    lastRound: game.kind === "XO" ? ((state as { lastRound?: unknown }).lastRound ?? null) : undefined,
    rounds: game.kind === "XO" ? XO_ROUNDS : undefined,
    jack: game.kind === "JACKAROO" ? jackView(game, viewerId) : undefined,
    ludo: game.kind === "LUDO" ? ludoView(game, viewerId) : undefined,
    baloot: game.kind === "BALOOT" ? balootView(game, viewerId) : undefined,
    boxes: game.kind === "DOTS" ? dotsBoxes : undefined,
    boxCounts: game.kind === "DOTS" ? boxCounts(dotsBoxes, Math.max(players.length, 1)) : undefined,
    letter: letters && revealed && game.status !== "WAITING" ? (state.letter ?? null) : null,
    categories: letters ? LETTER_CATEGORIES : undefined,
    seconds: letters ? LETTERS_SECONDS : undefined,
    myLeft:
      letters && myDeadline && !mine?.submittedAt && !done ? Math.max(0, Math.round((myDeadline - Date.now()) / 1000)) : null,
  };
}

/** لاعبُ كلّ لون: بأربعةٍ لكلٍّ لونُه، وباثنين لكلٍّ لونان متقابلان (٠ و٢، ١ و٣). */
function colorUsers(players: { seat: number; user: { id: string } }[]) {
  const seats = [...players].sort((a, b) => a.seat - b.seat);
  return [0, 1, 2, 3].map((color) => seats[color % Math.max(seats.length, 1)]?.user.id ?? "");
}

/**
 * ما يراه القارئ من جاكارو: الأحجارُ للجميع، **والأوراقُ لصاحبها وحده** — ومن غيره عددُها.
 * ومن عليه الدور تُحسب له حركاتُ كلّ ورقة هنا، فلا يحمل الجوّالُ قواعدَ اللعبة.
 */
function jackView(game: GameRow, viewerId: string) {
  const state = game.state as JackState | null;
  if (!state?.marbles) return null;
  const users = colorUsers(game.players);
  const mine = [0, 1, 2, 3].filter((color) => users[color] === viewerId);
  const myTurn = game.status === "PLAYING" && state.over === null && users[state.turn] === viewerId;
  return {
    v: game.board,
    marbles: state.marbles,
    turn: state.turn,
    over: state.over,
    log: state.log,
    last: state.last ?? null,
    deck: state.deck.length,
    counts: state.hands.map((hand) => hand.length),
    owner: jackOwner(state, state.turn),
    hands: mine.map((color) => ({ color, cards: state.hands[color] })),
    moves: myTurn ? state.hands[state.turn].map((card) => jackMoves(state, card)) : null,
    burn: myTurn && !jackCanPlay(state),
  };
}

/**
 * ما يراه القارئ من لودو (القاعدة ٥٥٢): المواضعُ والنرد للجميع، ومن عليه الدور ورمى تصله
 * الأحجارُ التي تتحرّك ومواضعُها بعدها — فلا يحمل الجوّالُ القواعد. `seats` لاعبُ كلّ لون.
 */
function ludoView(game: GameRow, viewerId: string) {
  const state = game.state as LudoState | null;
  if (!state?.pos) return null;
  const seats = [...game.players].sort((a, b) => a.seat - b.seat);
  const myTurn = game.status === "PLAYING" && state.over === null && seats[state.turn]?.user.id === viewerId;
  return {
    v: game.board,
    colors: state.colors,
    pos: state.pos,
    turn: state.turn,
    roll: state.roll,
    die: state.die,
    log: state.log,
    last: state.last,
    over: state.over,
    canRoll: myTurn && state.roll === null,
    moves: myTurn && state.roll !== null ? ludoMoves(state, state.roll) : null,
  };
}

/**
 * ما يراه القارئ من البلوت (القاعدة ٥٥٣): الأوراقُ لصاحبها وحده ومن غيره عددُها، والمكشوفةُ
 * والكلامُ واللمّةُ والنتيجةُ للجميع. ومن عليه الدور تصله أوراقُه المسموحة أو ما يقدر يقوله.
 */
function balootView(game: GameRow, viewerId: string) {
  const state = game.state as BalootState | null;
  if (!state?.hands) return null;
  const seats = [...game.players].sort((a, b) => a.seat - b.seat);
  const mySeat = seats.findIndex((p) => p.user.id === viewerId);
  const live = game.status === "PLAYING" && state.over === null;
  const bidding = state.phase !== "play";
  const myTurn = live && mySeat >= 0 && (bidding ? state.bidTurn : state.turn) === mySeat;
  return {
    v: game.board,
    seat: mySeat >= 0 ? mySeat : null,
    phase: state.phase,
    dealer: state.dealer,
    face: state.face,
    bidTurn: state.bidTurn,
    bids: state.bids,
    hokmBy: state.hokmBy,
    mode: state.mode,
    trump: state.trump,
    buyer: state.buyer,
    turn: state.turn,
    trick: state.trick,
    lastTrick: state.lastTrick,
    lastWinner: state.lastWinner,
    tricks: state.tricks,
    projects: state.phase === "play" ? state.projects.map(({ seat, name, value, belote }) => ({ seat, name, value, belote: Boolean(belote) })) : [],
    score: state.score,
    rounds: state.rounds,
    over: state.over,
    log: state.log,
    counts: state.hands.map((h) => h.length),
    hand: mySeat >= 0 ? state.hands[mySeat] : [],
    legal: myTurn && !bidding ? balootLegal(state) : null,
    options: myTurn && bidding ? balootBidOptions(state) : null,
  };
}

async function stateOf(momentId: string, viewerId: string) {
  const game = await prisma.game.findUnique({ where: { momentId }, select: GAME_SELECT });
  if (!game) throw notFound("اللعبة غير موجودة");
  // نقاطُ الخبرة لشاشة النتيجة (القاعدة ٥٥٧)، والرسائلُ الجاهزة عند الصور.
  const xp =
    game.status === "DONE"
      ? await xpForGame({
          id: game.id, kind: game.kind, hostId: game.host.id, guestId: game.guest?.id ?? null, winnerId: game.winnerId,
          hostWins: game.hostWins, guestWins: game.guestWins, draws: game.draws, updatedAt: game.updatedAt,
          players: game.players.map((p) => ({ userId: p.user.id, seat: p.seat, score: p.score })),
        }).catch(() => undefined)
      : undefined;
  return { ...viewGame(game, viewerId), xp, says: saysOf(game.id) };
}

/** رسالةٌ جاهزة من الجالسين وحدهم (القاعدة ٥٥٧). */
export async function sayInGame(userId: string, momentId: string, phrase: number) {
  await seen(userId, momentId);
  const game = await prisma.game.findUnique({ where: { momentId }, select: { id: true, hostId: true, guestId: true, players: { select: { userId: true } } } });
  if (!game) throw notFound("اللعبة غير موجودة");
  const seated = game.hostId === userId || game.guestId === userId || game.players.some((p) => p.userId === userId);
  if (!seated) throw badRequest("الرسائلُ للاعبين");
  say(game.id, userId, phrase);
  return stateOf(momentId, userId);
}

/** اللعبةُ لمن يرى لحظتها وحده — «غير موجودة» لغيره (القاعدة ٢٣ب). */
async function seen(userId: string, momentId: string) {
  if (!(await canSeeMoment(userId, momentId))) throw notFound("اللعبة غير موجودة");
}

async function nameOfUser(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
  return user?.name ?? "صديقك";
}

function bell(userId: string, kind: GameKind, title: string, body: string, momentId: string) {
  void push({ userId, kind: "GAME", title: `${nameOf(kind)} — ${title}`, body, path: `/m/${momentId}` });
}

export async function getGame(userId: string, momentId: string) {
  await seen(userId, momentId);
  await settleLetters(momentId);
  const [game, open] = await Promise.all([stateOf(momentId, userId), allowed(userId)]);
  return { ...game, canPlay: open.has(game.kind) };
}

/** تنشر لعبةً جديدة لدائرتك كلّها. */
export async function startGame(userId: string, kind: GameKind) {
  await requireGame(userId, kind);
  // لعبتان مفتوحتان على الأكثر بلا خصم: لحظاتٌ تنتظر لا يلعبها أحد ضجيجٌ في الخطّ.
  const waiting = await prisma.game.count({ where: { hostId: userId, status: "WAITING" } });
  if (waiting >= 2) throw badRequest("عندك لعبتان تنتظران لاعباً — انتظر من ينضمّ أوّلاً");
  const board =
    kind === "CONNECT4" ? C4_EMPTY : kind === "DOTS" ? DOTS_EMPTY : kind === "LETTERS" ? "" : kind === "JACKAROO" || kind === "LUDO" || kind === "BALOOT" ? "0" : ".........";
  const moment = await prisma.moment.create({
    data: {
      authorId: userId,
      kind: "GAME",
      audience: "CIRCLE",
      game: {
        create: {
          kind,
          hostId: userId,
          starterId: userId,
          board,
          state: kind === "DOTS" ? { boxes: DOTS_BOXES } : kind === "LETTERS" ? { used: [] } : undefined,
          ...(PAIR(kind) ? {} : { players: { create: { userId, seat: 0 } } }),
        },
      },
    },
    select: { id: true },
  });
  return { momentId: moment.id };
}

export async function joinGame(userId: string, momentId: string) {
  await seen(userId, momentId);
  const game = await prisma.game.findUnique({
    where: { momentId },
    select: { id: true, kind: true, hostId: true, guestId: true, status: true, players: { select: { userId: true, seat: true } } },
  });
  if (!game) throw notFound("اللعبة غير موجودة");
  await requireGame(userId, game.kind);
  if (game.hostId === userId) throw badRequest("هذي لعبتك — بانتظار من ينضمّ");
  const name = await nameOfUser(userId);

  if (PAIR(game.kind)) {
    if (game.guestId === userId) return stateOf(momentId, userId);
    // الأوّلُ يأخذ المقعد: الشرطُ «لا خصمَ بعد» في الكتابة نفسها.
    const taken = await prisma.game.updateMany({
      where: { id: game.id, guestId: null, status: "WAITING" },
      data: { guestId: userId, status: "PLAYING", turnId: game.hostId },
    });
    if (!taken.count) throw conflict("سبقك أحد — المقعد اكتمل");
    bell(game.hostId, game.kind, "دورك", `${name} انضمّ إلى لعبتك`, momentId);
    return stateOf(momentId, userId);
  }

  if (game.players.some((p) => p.userId === userId)) return stateOf(momentId, userId);
  if (game.status !== "WAITING") throw badRequest("بدأت اللعبة — العب معهم في لعبةٍ ثانية");
  const max = META.get(game.kind)?.max ?? 4;
  if (game.players.length >= max) throw conflict("اكتملت المقاعد");
  const seat = Math.max(...game.players.map((p) => p.seat)) + 1;
  try {
    // المقعدُ فريدٌ في اللعبة: اثنان معاً على المقعد نفسه — يكتب أحدُهما ويُردّ الآخر.
    await prisma.gamePlayer.create({ data: { gameId: game.id, userId, seat } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw conflict("سبقك أحد — حاول ثانية");
    throw error;
  }
  for (const p of game.players) bell(p.userId, game.kind, "لاعبٌ جديد", `${name} انضمّ — اضغط «ابدأ» متى اكتملتم`, momentId);
  return stateOf(momentId, userId);
}

/** جولةٌ جديدة في «إنسان حيوان جماد»: حرفٌ لم يُلعب، ومهلةُ الجولة كلّها. */
function lettersRound(state: LettersState | null) {
  const used = state?.used ?? [];
  const letter = pickLetter(used);
  return {
    status: "PLAYING" as const,
    turnId: null,
    winnerId: null,
    endsAt: new Date(Date.now() + LETTERS_ROUND_MS),
    state: { letter, used: [...used, letter] },
  };
}

/** يبدأ مُنشئُ اللعبة الجماعيّة حين يكتمل اثنان، وإن غاب فمن بعده بالدور (القاعدة ٥٦٤). */
export async function beginGame(userId: string, momentId: string) {
  await seen(userId, momentId);
  const game = await prisma.game.findUnique({
    where: { momentId },
    select: { id: true, kind: true, status: true, state: true, players: { orderBy: { seat: "asc" }, select: { userId: true, seat: true, createdAt: true } } },
  });
  if (!game) throw notFound("اللعبة غير موجودة");
  if (PAIR(game.kind)) throw badRequest("هذي اللعبة تبدأ بانضمام الخصم");
  if (!game.players.some((p) => p.userId === userId)) throw badRequest("البدءُ للجالسين");
  if (game.status === "WAITING" && !beginners(game.players).ids.includes(userId)) {
    throw badRequest(`${await nameOfUser(game.players[0].userId)} أنشأ اللعبة ويبدأها — وإن غاب ينتقل البدء لمن بعده`);
  }
  if (game.status !== "WAITING") throw badRequest("بدأت اللعبة");
  if (game.players.length < 2) throw badRequest("تحتاج لاعباً ثانياً على الأقلّ");
  // جاكارو فريقان: اثنان (لكلٍّ لونان) أو أربعة.
  if (game.kind === "JACKAROO" && game.players.length === 3) throw badRequest("جاكارو باثنين أو أربعة — انتظر رابعاً");
  if (game.kind === "BALOOT" && game.players.length !== 4) throw badRequest("البلوت بأربعة — انتظر حتى يكتملوا");
  const first = game.players[0];
  const data =
    game.kind === "DOTS"
      ? { status: "PLAYING" as const, turnId: first.userId, starterId: first.userId }
      : game.kind === "JACKAROO"
        ? { status: "PLAYING" as const, turnId: first.userId, starterId: first.userId, board: "1", state: jackNew() }
        : game.kind === "LUDO"
          ? { status: "PLAYING" as const, turnId: first.userId, starterId: first.userId, board: "1", state: ludoNew(game.players.length) }
          : game.kind === "BALOOT"
            ? (() => {
                const state = balootNew();
                return { status: "PLAYING" as const, turnId: game.players[state.bidTurn].userId, starterId: first.userId, board: "1", state };
              })()
            : lettersRound(game.state as LettersState | null);
  const wrote = await prisma.game.updateMany({ where: { id: game.id, status: "WAITING" }, data });
  if (!wrote.count) throw conflict("بدأها غيرك");
  const name = await nameOfUser(userId);
  for (const p of game.players) {
    if (p.userId === userId) continue;
    const body =
      game.kind === "BALOOT"
        ? `${name} وزّع — الكلام على المشترى`
        : game.kind === "DOTS" || game.kind === "JACKAROO" || game.kind === "LUDO"
        ? p.userId === first.userId
          ? "دورك تبدأ"
          : `${name} بدأ اللعبة`
        : "اكشف الحرف — عندك دقيقة من ساعة تكشفه";
    bell(p.userId, game.kind, "بدأت", body, momentId);
  }
  return stateOf(momentId, userId);
}

/**
 * لعبةٌ ما انضمّ إليها أحد تنتهي وتُحذف لحظتُها بعد ربع ساعة (القاعدة ٥٧٦) — **بقرار المالك**: كانت الجلسةُ تبقى
 * مفتوحةً في الخطّ بلا نهاية. «ما انضمّ أحد» = بلا خصمٍ في لعبتَي الاثنين، وبلا مقعدٍ غيرِ مقعد صاحبها في
 * الجماعيّة — والشرطُ في الحذف نفسه، فمن جلس في آخر لحظةٍ لا تُحذف لعبتُه. والحذفُ من اللحظة يأخذ اللعبةَ
 * وتفاعلاتِها وتعليقاتِها (`Cascade`). يجري مع كنس الخمس دقائق.
 */
export const ABANDON_MINUTES = 15;
export async function sweepAbandoned() {
  const cutoff = new Date(Date.now() - ABANDON_MINUTES * 60_000);
  const lonely = { status: "WAITING" as const, guestId: null, createdAt: { lt: cutoff }, players: { none: { seat: { gt: 0 } } } };
  const stale = await prisma.game.findMany({ where: lonely, select: { momentId: true }, take: 200 });
  if (!stale.length) return 0;
  const gone = await prisma.moment.deleteMany({ where: { id: { in: stale.map((g) => g.momentId) }, game: { is: lonely } } });
  if (gone.count) console.log(`[الألعاب] حُذفت ${gone.count} لعبة ما انضمّ لها أحد خلال ${ABANDON_MINUTES} دقيقة`);
  return gone.count;
}

// ── الحركة ─────────────────────────────────────────────────────────────

export async function playMove(userId: string, momentId: string, cell: number) {
  await seen(userId, momentId);
  const game = await prisma.game.findUnique({ where: { momentId }, include: { players: { orderBy: { seat: "asc" } } } });
  if (!game) throw notFound("اللعبة غير موجودة");
  if (game.status !== "PLAYING") throw badRequest("اللعبة ما بدأت أو انتهت");
  if (game.kind === "LETTERS") throw badRequest("هذي اللعبة بالإجابات لا بالحركات");
  if (game.kind === "JACKAROO") throw badRequest("جاكارو بالأوراق — حدّث التطبيق");
  if (game.kind === "LUDO") throw badRequest("لودو بالنرد — حدّث التطبيق");
  if (game.kind === "BALOOT") throw badRequest("البلوت بالأوراق — حدّث التطبيق");
  if (game.turnId !== userId) throw badRequest("مو دورك");
  if (game.kind === "DOTS") return dotsMove(userId, momentId, game, cell);

  if (!game.guestId) throw badRequest("اللعبة ما بدأت");
  const mark = userId === game.hostId ? "X" : "O";
  let at = cell;
  if (game.kind === "CONNECT4") {
    // الخليّةُ هنا عمود: القطعةُ تسقط إلى أدناه.
    if (!Number.isInteger(cell) || cell < 0 || cell > 6) throw badRequest("عمود غير صالح");
    at = dropCell(game.board, cell);
    if (at < 0) throw badRequest("العمود ممتلئ");
  } else {
    if (!Number.isInteger(cell) || cell < 0 || cell > 8) throw badRequest("خانة غير صالحة");
    if (game.board[cell] !== ".") throw badRequest("الخانة مأخوذة");
  }
  const board = game.board.slice(0, at) + mark + game.board.slice(at + 1);
  const result = game.kind === "CONNECT4" ? judgeC4(board, at) : judgeXO(board);
  const other = userId === game.hostId ? game.guestId : game.hostId;

  /*
    اكس او من خمس جولات (القاعدة ٥٧٥): نتيجةُ الجولة لا تُنهي اللعبة حتى تُحسم — اللوحةُ تُفرغ والجولةُ
    التاليةُ تبدأ في الحال، يبدؤها من لم يبدأ السابقة. واللوحةُ المنتهية تُحفظ في `state.lastRound` فتُرى
    لحظةً عند الطرفين. والتعادلُ جولةٌ تُعدّ.
  */
  if (game.kind === "XO" && result) {
    const hostWins = game.hostWins + (result.mark !== "=" && userId === game.hostId ? 1 : 0);
    const guestWins = game.guestWins + (result.mark !== "=" && userId === game.guestId ? 1 : 0);
    const match = xoMatch(hostWins, guestWins, game.round);
    const lastRound = { board, line: result.mark === "=" ? [] : result.line, winnerId: result.mark === "=" ? null : userId, round: game.round };
    const tally = {
      ...(result.mark === "=" ? { draws: { increment: 1 } } : userId === game.hostId ? { hostWins: { increment: 1 } } : { guestWins: { increment: 1 } }),
    };
    const starter = game.starterId === game.hostId ? game.guestId : game.hostId;
    const data = match.over
      ? {
          board,
          turnId: null,
          status: "DONE" as const,
          winnerId: match.winner === "host" ? game.hostId : match.winner === "guest" ? game.guestId : null,
          winLine: lastRound.line,
          state: { lastRound },
          ...tally,
        }
      : {
          board: ".........",
          turnId: starter,
          starterId: starter,
          winLine: [],
          round: { increment: 1 },
          state: { lastRound },
          ...tally,
        };
    const wrote = await prisma.game.updateMany({ where: { id: game.id, board: game.board, turnId: userId }, data });
    if (!wrote.count) throw conflict("تغيّرت اللوحة — حدّث وحاول");
    const name = await nameOfUser(userId);
    const score = `${hostWins}–${guestWins}`;
    bell(
      other,
      game.kind,
      match.over ? (match.winner ? (match.winner === (userId === game.hostId ? "host" : "guest") ? `فاز ${name}` : "فزت") : "تعادل") : starter === other ? "جولة جديدة — دورك" : "جولة جديدة",
      match.over ? `النتيجة ${score} — شوفها وانشرها` : `${result.mark === "=" ? "تعادل" : `${name} فاز بالجولة`} · ${score}`,
      momentId,
    );
    return stateOf(momentId, userId);
  }

  const data = !result
    ? // في كونكت فور آخرُ قطعةٍ تُعلَّم فيعرف الخصمُ أين لعب صاحبُه.
      { board, turnId: other, winLine: game.kind === "CONNECT4" ? [at] : [] }
    : result.mark === "="
      ? { board, turnId: null, status: "DONE" as const, winnerId: null, winLine: [], draws: { increment: 1 } }
      : {
          board,
          turnId: null,
          status: "DONE" as const,
          winnerId: userId,
          winLine: result.line,
          ...(userId === game.hostId ? { hostWins: { increment: 1 } } : { guestWins: { increment: 1 } }),
        };
  const wrote = await prisma.game.updateMany({ where: { id: game.id, board: game.board, turnId: userId }, data });
  if (!wrote.count) throw conflict("تغيّرت اللوحة — حدّث وحاول");

  const name = await nameOfUser(userId);
  bell(
    other,
    game.kind,
    !result ? "دورك" : result.mark === "=" ? "تعادل" : `فاز ${name}`,
    !result ? `${name} لعب حركته` : "شوف النتيجة وانشرها من اللعبة",
    momentId,
  );
  return stateOf(momentId, userId);
}

type FullGame = Prisma.GameGetPayload<{ include: { players: true } }>;

async function dotsMove(userId: string, momentId: string, game: FullGame, edge: number) {
  if (!Number.isInteger(edge) || edge < 0 || edge >= DOTS_EDGES) throw badRequest("ضلع غير صالح");
  if (game.board[edge] !== ".") throw badRequest("الضلع مرسوم");
  const seats = game.players;
  const me = seats.find((p) => p.userId === userId);
  if (!me) throw badRequest("مو من اللاعبين");
  const boxes = ((game.state ?? {}) as { boxes?: string }).boxes ?? DOTS_BOXES;
  const step = drawEdge(game.board, boxes, edge, me.seat);
  // من أغلق مربّعاً يلعب ثانيةً، وإلّا فالمقعدُ التالي.
  const next = step.closed ? me : seats[(seats.indexOf(me) + 1) % seats.length];

  let winner: (typeof seats)[number] | null = null;
  if (step.done) {
    const counts = boxCounts(step.boxes, seats.length);
    const best = Math.max(...counts);
    const top = seats.filter((p) => counts[p.seat] === best);
    winner = top.length === 1 ? top[0] : null;
  }

  const wrote = await prisma.$transaction(async (tx) => {
    const res = await tx.game.updateMany({
      where: { id: game.id, board: game.board, turnId: userId },
      data: step.done
        ? {
            board: step.board,
            state: { boxes: step.boxes },
            turnId: null,
            status: "DONE",
            winnerId: winner?.userId ?? null,
            winLine: [edge],
            ...(winner ? {} : { draws: { increment: 1 } }),
          }
        : { board: step.board, state: { boxes: step.boxes }, turnId: next.userId, winLine: [edge] },
    });
    // نقطةُ اللاعب في النقاط جولةٌ ربحها — والمربّعاتُ تُعدّ من اللوحة.
    if (res.count && winner) await tx.gamePlayer.update({ where: { id: winner.id }, data: { score: { increment: 1 } } });
    return res.count;
  });
  if (!wrote) throw conflict("تغيّرت اللوحة — حدّث وحاول");

  const name = await nameOfUser(userId);
  if (step.done) {
    const winnerName = winner ? await nameOfUser(winner.userId) : "";
    for (const p of seats) {
      if (p.userId === userId) continue;
      const title = !winner ? "تعادل" : winner.userId === p.userId ? "فزت!" : `فاز ${winnerName}`;
      bell(p.userId, game.kind, title, "شوف النتيجة وانشرها من اللعبة", momentId);
    }
  } else if (next.userId !== userId) {
    bell(next.userId, game.kind, "دورك", `${name} رسم ضلعاً`, momentId);
  }
  return stateOf(momentId, userId);
}

// ── إنسان حيوان جماد ───────────────────────────────────────────────────

/** يكشف الحرفَ لصاحبه ويبدأ دقيقتَه — مرّةً واحدة، فالخروجُ والعودةُ لا يُعيدانها. */
export async function revealLetter(userId: string, momentId: string) {
  await seen(userId, momentId);
  await settleLetters(momentId);
  const game = await prisma.game.findUnique({
    where: { momentId },
    select: { id: true, kind: true, status: true, players: { where: { userId }, select: { id: true, answers: true } } },
  });
  if (!game || game.kind !== "LETTERS") throw notFound("اللعبة غير موجودة");
  if (game.status !== "PLAYING") throw badRequest("الجولة ما بدأت أو انتهت");
  const me = game.players[0];
  if (!me) throw badRequest("مو من اللاعبين");
  if (!(me.answers as Sheet | null)?.startedAt) {
    await prisma.gamePlayer.updateMany({
      where: { id: me.id, answers: { equals: Prisma.DbNull } },
      data: { answers: { startedAt: new Date().toISOString() } },
    });
  }
  return stateOf(momentId, userId);
}

const WORD_MAX = 30;

export async function submitAnswers(userId: string, momentId: string, words: string[]) {
  await seen(userId, momentId);
  const game = await prisma.game.findUnique({
    where: { momentId },
    select: { id: true, kind: true, status: true, players: { select: { id: true, userId: true, answers: true, submittedAt: true } } },
  });
  if (!game || game.kind !== "LETTERS") throw notFound("اللعبة غير موجودة");
  if (game.status !== "PLAYING") throw badRequest("انتهت الجولة");
  const me = game.players.find((p) => p.userId === userId);
  if (!me) throw badRequest("مو من اللاعبين");
  if (me.submittedAt) return stateOf(momentId, userId);
  const sheet = (me.answers ?? {}) as Sheet;
  if (!sheet.startedAt) throw badRequest("اكشف الحرف أوّلاً");
  if (Date.now() > new Date(sheet.startedAt).getTime() + LETTERS_SECONDS * 1000 + LETTERS_GRACE_MS) throw badRequest("انتهى وقتك");

  const clean = LETTER_CATEGORIES.map((_, i) => (words[i] ?? "").replace(/\s+/g, " ").trim().slice(0, WORD_MAX));
  // الإجاباتُ تُعرض للاعبين بعد الجولة — فتمرّ بقائمة الكلمات كأيّ نصٍّ يقرؤه غيرُ صاحبه (القاعدة ٢٨٧).
  await guard(clean.join(" "));
  // الحكَمُ يُسأل حين يسلّم صاحبُها لا عند الحساب: الحسابُ يجري مع كلّ سؤالٍ عن الحال.
  const letter = ((await prisma.game.findUnique({ where: { id: game.id }, select: { state: true } }))?.state as LettersState | null)?.letter ?? "";
  const valid = await judgeWords(letter, clean);
  await prisma.gamePlayer.updateMany({
    where: { id: me.id, submittedAt: null },
    data: { answers: { startedAt: sheet.startedAt, words: clean, valid }, submittedAt: new Date() },
  });
  await settleLetters(momentId);
  return stateOf(momentId, userId);
}

/**
 * تُحسب الجولةُ حين يسلّم الجميع، أو يمضي وقتُ كلّ من كشف، أو تنقضي الجولة كلُّها —
 * عند أوّل سؤالٍ بعدها لا بمهمّةٍ مجدولة. والحسابُ مرّة: الشرطُ «ما زالت تُلعب» في الكتابة.
 */
async function settleLetters(momentId: string) {
  const game = await prisma.game.findUnique({
    where: { momentId },
    select: { id: true, kind: true, status: true, round: true, endsAt: true, state: true, players: { orderBy: { seat: "asc" } } },
  });
  if (!game || game.kind !== "LETTERS" || game.status !== "PLAYING") return;
  const now = Date.now();
  const late = (p: (typeof game.players)[number]) => {
    const sheet = (p.answers ?? {}) as Sheet;
    return sheet.startedAt ? now > new Date(sheet.startedAt).getTime() + LETTERS_SECONDS * 1000 + LETTERS_GRACE_MS : false;
  };
  const roundOver = game.endsAt ? now > game.endsAt.getTime() : false;
  const everyoneDone = game.players.every((p) => p.submittedAt || late(p));
  if (!roundOver && !everyoneDone) return;

  const letter = ((game.state ?? {}) as LettersState).letter ?? "";
  const sheets = game.players.map((p) => (p.submittedAt ? (((p.answers ?? {}) as Sheet).words ?? []) : []));
  const points = scoreLetters(
    letter,
    sheets,
    game.players.map((p) => ((p.answers ?? {}) as Sheet).valid ?? null),
  );
  const totals = points.map((row) => row.reduce((a, b) => a + b, 0));
  const best = Math.max(...totals);
  const top = game.players.filter((_, i) => totals[i] === best);
  const winner = best > 0 && top.length === 1 ? top[0] : null;

  const done = await prisma.$transaction(async (tx) => {
    const res = await tx.game.updateMany({
      where: { id: game.id, status: "PLAYING", round: game.round },
      data: { status: "DONE", endsAt: null, winnerId: winner?.userId ?? null, ...(winner ? {} : { draws: { increment: 1 } }) },
    });
    if (!res.count) return false;
    for (const [i, p] of game.players.entries()) {
      const sheet = (p.answers ?? {}) as Sheet;
      await tx.gamePlayer.update({
        where: { id: p.id },
        data: {
          score: { increment: totals[i] },
          answers: { startedAt: sheet.startedAt ?? null, words: sheets[i], points: points[i], valid: sheet.valid ?? null },
        },
      });
    }
    return true;
  });
  if (done) {
    for (const [i, p] of game.players.entries())
      bell(p.userId, "LETTERS", "انتهت الجولة", `حرف «${letter}» — جبت ${totals[i]} نقطة. شوف إجابات الكل`, momentId);
  }
}

/** جولةٌ ثانية بين اللاعبين أنفسهم، والنتيجةُ تتراكم. */
export async function rematch(userId: string, momentId: string) {
  await seen(userId, momentId);
  const game = await prisma.game.findUnique({ where: { momentId }, include: { players: { orderBy: { seat: "asc" } } } });
  if (!game) throw notFound("اللعبة غير موجودة");
  if (game.status !== "DONE") throw badRequest("الجولة ما انتهت");
  // بعد «إنهاء ونشر النتيجة» لا جولةَ ثانية — اللعبُ من جديد لعبةٌ جديدة (القاعدة ٥٤٤).
  if (game.closedAt) throw badRequest("انتهت اللعبة — انشر لعبة جديدة");
  if (game.kind === "JACKAROO" || game.kind === "LUDO" || game.kind === "BALOOT") throw badRequest("انشر لعبة جديدة");
  const name = await nameOfUser(userId);

  if (PAIR(game.kind)) {
    if (userId !== game.hostId && userId !== game.guestId) throw badRequest("الجولة للاعبَيها");
    if (!game.guestId) throw badRequest("الجولة ما انتهت");
    // يبدأها من لم يبدأ السابقة.
    const starter = game.starterId === game.hostId ? game.guestId : game.hostId;
    const wrote = await prisma.game.updateMany({
      where: { id: game.id, status: "DONE", round: game.round },
      data: {
        board: game.kind === "CONNECT4" ? C4_EMPTY : ".........",
        status: "PLAYING",
        turnId: starter,
        starterId: starter,
        winnerId: null,
        winLine: [],
        round: { increment: 1 },
      },
    });
    if (wrote.count && starter !== userId) bell(starter, game.kind, "جولة ثانية", `${name} يبغى ثأر — دورك تبدأ`, momentId);
    return stateOf(momentId, userId);
  }

  if (!game.players.some((p) => p.userId === userId)) throw badRequest("الجولة للاعبيها");
  if (game.kind === "DOTS") {
    // يبدأ الجولةَ المقعدُ التالي لمن بدأ السابقة.
    const seats = game.players;
    const prev = seats.findIndex((p) => p.userId === game.starterId);
    const starter = seats[(prev + 1) % seats.length];
    const wrote = await prisma.game.updateMany({
      where: { id: game.id, status: "DONE", round: game.round },
      data: {
        board: DOTS_EMPTY,
        state: { boxes: DOTS_BOXES },
        status: "PLAYING",
        turnId: starter.userId,
        starterId: starter.userId,
        winnerId: null,
        winLine: [],
        round: { increment: 1 },
      },
    });
    if (wrote.count)
      for (const p of seats)
        if (p.userId !== userId) bell(p.userId, game.kind, "جولة ثانية", p.userId === starter.userId ? "دورك تبدأ" : `${name} بدأ جولة ثانية`, momentId);
    return stateOf(momentId, userId);
  }

  const wrote = await prisma.$transaction(async (tx) => {
    const res = await tx.game.updateMany({
      where: { id: game.id, status: "DONE", round: game.round },
      data: { ...lettersRound(game.state as LettersState | null), round: { increment: 1 } },
    });
    if (res.count) await tx.gamePlayer.updateMany({ where: { gameId: game.id }, data: { answers: Prisma.DbNull, submittedAt: null } });
    return res.count;
  });
  if (wrote)
    for (const p of game.players)
      if (p.userId !== userId) bell(p.userId, game.kind, "جولة جديدة", "اكشف الحرف — عندك دقيقة من ساعة تكشفه", momentId);
  return stateOf(momentId, userId);
}

// ── جاكارو ─────────────────────────────────────────────────────────────

/**
 * يلعب صاحبُ الدور ورقتَه (`card`) بحركتها (`move` — رقمُها في قائمة حركاتها كما ردّها
 * الخادم)، أو يحرقها (`move: -1`) حين لا حركةَ له بأيّ ورقة. `v` نسخةُ اللوحة التي رآها:
 * حركتان معاً على نسخةٍ واحدة تُكتب إحداهما وتُردّ الأخرى.
 */
export async function jackMove(userId: string, momentId: string, card: number, move: number, v: string) {
  await seen(userId, momentId);
  const game = await prisma.game.findUnique({ where: { momentId }, select: GAME_SELECT });
  if (!game || game.kind !== "JACKAROO") throw notFound("اللعبة غير موجودة");
  if (game.status !== "PLAYING") throw badRequest("اللعبة ما بدأت أو انتهت");
  const state = game.state as JackState | null;
  if (!state?.marbles) throw badRequest("اللعبة ما بدأت");
  if (game.board !== v) throw conflict("تغيّرت اللوحة — حدّث وحاول");
  const users = colorUsers(game.players);
  if (users[state.turn] !== userId) throw badRequest("مو دورك");
  const hand = state.hands[state.turn];
  if (!Number.isInteger(card) || card < 0 || card >= hand.length) throw badRequest("ورقة غير صالحة");
  let chosen = null;
  if (move === -1) {
    if (jackCanPlay(state)) throw badRequest("عندك حركة — ما تقدر تحرق");
  } else {
    chosen = jackMoves(state, hand[card])[move] ?? null;
    if (!chosen) throw badRequest("حركة غير صالحة");
  }
  const names = await Promise.all(users.map((id) => nameOfUser(id)));
  const next = jackPlay(state, card, chosen, names);
  const over = next.over;
  const winners = over === null ? [] : [...new Set([0, 1, 2, 3].filter((c) => jackTeam(c) === over).map((c) => users[c]))];
  const nextTurn = over === null ? users[next.turn] : null;

  const wrote = await prisma.$transaction(async (tx) => {
    const res = await tx.game.updateMany({
      where: { id: game.id, board: v, status: "PLAYING" },
      data: {
        board: String(Number(v) + 1),
        state: next as unknown as Prisma.InputJsonValue,
        turnId: nextTurn,
        ...(over === null ? {} : { status: "DONE" as const, winnerId: winners[0] ?? null }),
      },
    });
    if (res.count && winners.length)
      await tx.gamePlayer.updateMany({ where: { gameId: game.id, userId: { in: winners } }, data: { score: { increment: 1 } } });
    return res.count;
  });
  if (!wrote) throw conflict("تغيّرت اللوحة — حدّث وحاول");

  if (over !== null) {
    for (const id of new Set(users)) if (id !== userId) bell(id, "JACKAROO", winners.includes(id) ? "فزتم!" : "انتهت", next.log, momentId);
  } else if (nextTurn && nextTurn !== userId) {
    bell(nextTurn, "JACKAROO", "دورك", next.log, momentId);
  }
  return stateOf(momentId, userId);
}

// ── لودو ───────────────────────────────────────────────────────────────

/**
 * لودو (القاعدة ٥٥٢): من عليه الدور يرمي (`roll`) — **والنردُ على الخادم** (`randomInt`)
 * لا يرسله الجوّال — ثمّ يحرّك حجراً (`move`) من الأحجار التي ردّها الخادم. `v` نسخةُ
 * اللوحة التي رآها: فعلان معاً على نسخةٍ واحدة يُكتب أحدُهما ويُردّ الآخر.
 */
export async function ludoAction(userId: string, momentId: string, action: "roll" | "move", token: number | undefined, v: string) {
  await seen(userId, momentId);
  const game = await prisma.game.findUnique({ where: { momentId }, select: GAME_SELECT });
  if (!game || game.kind !== "LUDO") throw notFound("اللعبة غير موجودة");
  if (game.status !== "PLAYING") throw badRequest("اللعبة ما بدأت أو انتهت");
  const state = game.state as LudoState | null;
  if (!state?.pos) throw badRequest("اللعبة ما بدأت");
  if (game.board !== v) throw conflict("تغيّرت اللوحة — حدّث وحاول");
  const seats = [...game.players].sort((a, b) => a.seat - b.seat);
  if (seats[state.turn]?.user.id !== userId) throw badRequest("مو دورك");
  const names = seats.map((p) => p.user.name);

  let next: LudoState | null;
  if (action === "roll") {
    if (state.roll !== null) throw badRequest("رميت — حرّك حجراً");
    next = ludoRoll(state, randomInt(1, 7), names);
  } else {
    if (state.roll === null) throw badRequest("ارمِ النرد أوّلاً");
    if (token === undefined || !Number.isInteger(token)) throw badRequest("اختر حجراً");
    next = ludoMove(state, token, names);
    if (!next) throw badRequest("هذا الحجر ما يتحرّك بهذي الرمية");
  }
  const over = next.over;
  const winner = over === null ? null : seats[over]?.user.id ?? null;
  const turnUser = over === null ? seats[next.turn]?.user.id ?? null : null;

  const wrote = await prisma.$transaction(async (tx) => {
    const res = await tx.game.updateMany({
      where: { id: game.id, board: v, status: "PLAYING" },
      data: {
        board: String(Number(v) + 1),
        state: next as unknown as Prisma.InputJsonValue,
        turnId: turnUser,
        ...(over === null ? {} : { status: "DONE" as const, winnerId: winner }),
      },
    });
    if (res.count && winner) await tx.gamePlayer.updateMany({ where: { gameId: game.id, userId: winner }, data: { score: { increment: 1 } } });
    return res.count;
  });
  if (!wrote) throw conflict("تغيّرت اللوحة — حدّث وحاول");

  if (over !== null) {
    for (const p of seats) if (p.user.id !== userId) bell(p.user.id, "LUDO", p.user.id === winner ? "فزت!" : "انتهت", next.log, momentId);
  } else if (turnUser && turnUser !== userId && turnUser !== game.turnId) {
    // الجرسُ حين ينتقل الدورُ إلى غيره وحده — لا مع كلّ رمية.
    bell(turnUser, "LUDO", "دورك", next.log, momentId);
  }
  return stateOf(momentId, userId);
}

// ── البلوت ─────────────────────────────────────────────────────────────

/**
 * البلوت (القاعدة ٥٥٣): من عليه الكلام يشتري أو يقول بس (`bid`)، ومن عليه الدور يلعب ورقةً
 * برقمها في يده (`play`). `v` نسخةُ اللوحة التي رآها: فعلان معاً على نسخةٍ واحدة يُكتب أحدُهما.
 */
export async function balootAction(
  userId: string,
  momentId: string,
  input: { action: "bid"; bid: BalootBid; suit?: string; v: string } | { action: "play"; card: number; v: string },
) {
  await seen(userId, momentId);
  const game = await prisma.game.findUnique({ where: { momentId }, select: GAME_SELECT });
  if (!game || game.kind !== "BALOOT") throw notFound("اللعبة غير موجودة");
  if (game.status !== "PLAYING") throw badRequest("اللعبة ما بدأت أو انتهت");
  const state = game.state as BalootState | null;
  if (!state?.hands) throw badRequest("اللعبة ما بدأت");
  if (game.board !== input.v) throw conflict("تغيّرت اللوحة — حدّث وحاول");
  const seats = [...game.players].sort((a, b) => a.seat - b.seat);
  const names = seats.map((p) => p.user.name);
  const bidding = state.phase !== "play";
  const seat = bidding ? state.bidTurn : state.turn;
  if (seats[seat]?.user.id !== userId) throw badRequest("مو دورك");

  let next: BalootState | null;
  if (input.action === "bid") {
    if (!bidding) throw badRequest("انتهى الشراء — العب ورقة");
    next = balootBid(state, input.bid, input.suit, names);
    if (!next) throw badRequest("ما تقدر تقولها الآن");
  } else {
    if (bidding) throw badRequest("الشراء ما انتهى");
    next = balootPlay(state, input.card, names);
    if (!next) throw badRequest("هذي الورقة ما تنلعب الآن");
  }
  const over = next.over;
  const winners = over === null ? [] : seats.filter((p) => balootTeam(p.seat) === over).map((p) => p.user.id);
  const nextSeat = next.phase === "play" ? next.turn : next.bidTurn;
  const turnUser = over === null ? seats[nextSeat]?.user.id ?? null : null;

  const wrote = await prisma.$transaction(async (tx) => {
    const res = await tx.game.updateMany({
      where: { id: game.id, board: input.v, status: "PLAYING" },
      data: {
        board: String(Number(input.v) + 1),
        state: next as unknown as Prisma.InputJsonValue,
        turnId: turnUser,
        ...(over === null ? {} : { status: "DONE" as const, winnerId: winners[0] ?? null }),
      },
    });
    if (res.count && winners.length)
      await tx.gamePlayer.updateMany({ where: { gameId: game.id, userId: { in: winners } }, data: { score: { increment: 1 } } });
    return res.count;
  });
  if (!wrote) throw conflict("تغيّرت اللوحة — حدّث وحاول");

  if (over !== null) {
    for (const p of seats) if (p.user.id !== userId) bell(p.user.id, "BALOOT", winners.includes(p.user.id) ? "فزتم!" : "انتهت", next.log, momentId);
  } else if (turnUser && turnUser !== userId) {
    bell(turnUser, "BALOOT", "دورك", next.log || "دورك في البلوت", momentId);
  }
  return stateOf(momentId, userId);
}

// ── إنهاء ونشر النتيجة ────────────────────────────────────────────────

/**
 * «إنهاء ونشر النتيجة» (القاعدة ٥٤٤): بعد الجولة يُقفل أيُّ لاعبٍ اللعبة فتبقى بطاقتُها
 * في الخطّ بنتيجتها عند الجميع، ويصل لاعبيها الخبر. ومن أراد اللعب ثانيةً ينشر لعبةً جديدة.
 */
export async function finishGame(userId: string, momentId: string) {
  await seen(userId, momentId);
  const game = await prisma.game.findUnique({ where: { momentId }, select: GAME_SELECT });
  if (!game) throw notFound("اللعبة غير موجودة");
  const seated = PAIR(game.kind) ? [game.host.id, game.guest?.id].filter(Boolean) : game.players.map((p) => p.user.id);
  if (!seated.includes(userId)) throw badRequest("الإنهاءُ للاعبين");
  if (game.status !== "DONE") throw badRequest("الجولة ما انتهت");
  if (game.closedAt) return stateOf(momentId, userId);
  const wrote = await prisma.game.updateMany({ where: { id: game.id, status: "DONE", closedAt: null }, data: { closedAt: new Date() } });
  if (wrote.count) {
    const name = await nameOfUser(userId);
    const winner = game.winnerId ? await nameOfUser(game.winnerId) : null;
    const body = winner ? `الفائز: ${winner} — ${name} نشر النتيجة` : `تعادل — ${name} نشر النتيجة`;
    for (const id of new Set(seated)) if (id !== userId) bell(id as string, game.kind, "انتهت اللعبة", body, momentId);
  }
  return stateOf(momentId, userId);
}
