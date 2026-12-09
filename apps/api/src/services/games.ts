import { prisma, type GameKind } from "@athar/db";
import { badRequest, conflict, notFound } from "../lib/errors";
import { canSeeMoment } from "./visibility";
import { push } from "./push";

/**
 * الألعابُ داخل اللحظة (القاعدة ٥٤١).
 *
 * اللعبةُ لحظةٌ بنوع `GAME` لدائرة صاحبها، وحالُها صفٌّ في `Game`: المضيفُ صاحبُها،
 * وأوّلُ من يراها وينضمّ خصمُه. بالدور: كلٌّ يلعب حين يفتح التطبيق، والآخر يصله
 * «دورك». **ولا خادمَ حيّ**: الجوّالُ يسأل عن الحال ما دامت البطاقةُ على الشاشة.
 *
 * والحركةُ تُكتب بشرط «اللوحةُ ما قرأتُها والدورُ دوري» (`updateMany`) — ضغطتان
 * معاً من جهازين لا تكتبان حركتين.
 *
 * **والإتاحةُ من اللوحة** (`GameSetting`): مطفأة، أو للمشرفين، أو لهم ولمختبرين
 * بأرقام عضويّتهم، أو للجميع. ومن لا تُتاح له لا يُنشئ ولا ينضمّ — الجوّالُ يقول
 * «قريباً»، والخادمُ يرفض إن وصله الطلبُ بيد.
 */

export const GAMES: { kind: GameKind; name: string; players: number }[] = [{ kind: "XO", name: "اكس او", players: 2 }];

const LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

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

/** ما يُتاح لصاحب الطلب — قائمةُ النافذة، و`open: false` يفتح «قريباً». */
export async function gameAccess(userId: string) {
  const open = await allowed(userId);
  return {
    open: open.size > 0,
    games: GAMES.filter((game) => open.has(game.kind)).map(({ kind, name, players }) => ({ kind, name, players })),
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
  updatedAt: true,
  host: { select: PLAYER },
  guest: { select: PLAYER },
} as const;

async function stateOf(momentId: string) {
  const game = await prisma.game.findUnique({ where: { momentId }, select: GAME_SELECT });
  if (!game) throw notFound("اللعبة غير موجودة");
  return game;
}

/** اللعبةُ لمن يرى لحظتها وحده — «غير موجودة» لغيره (القاعدة ٢٣ب). */
async function seen(userId: string, momentId: string) {
  if (!(await canSeeMoment(userId, momentId))) throw notFound("اللعبة غير موجودة");
}

export async function getGame(userId: string, momentId: string) {
  await seen(userId, momentId);
  const [game, open] = await Promise.all([stateOf(momentId), allowed(userId)]);
  return { ...game, canPlay: open.has(game.kind) };
}

/** تنشر لعبةً جديدة لدائرتك كلّها. */
export async function startGame(userId: string, kind: GameKind) {
  await requireGame(userId, kind);
  // لعبتان مفتوحتان على الأكثر بلا خصم: لحظاتٌ تنتظر لا يلعبها أحد ضجيجٌ في الخطّ.
  const waiting = await prisma.game.count({ where: { hostId: userId, status: "WAITING" } });
  if (waiting >= 2) throw badRequest("عندك لعبتان تنتظران لاعباً — انتظر من ينضمّ أوّلاً");
  const moment = await prisma.moment.create({
    data: {
      authorId: userId,
      kind: "GAME",
      audience: "CIRCLE",
      game: { create: { kind, hostId: userId, starterId: userId } },
    },
    select: { id: true },
  });
  return { momentId: moment.id };
}

export async function joinGame(userId: string, momentId: string) {
  await seen(userId, momentId);
  const game = await prisma.game.findUnique({ where: { momentId }, select: { id: true, kind: true, hostId: true, guestId: true, status: true } });
  if (!game) throw notFound("اللعبة غير موجودة");
  await requireGame(userId, game.kind);
  if (game.hostId === userId) throw badRequest("هذي لعبتك — بانتظار خصم");
  if (game.guestId === userId) return stateOf(momentId);
  // الأوّلُ يأخذ المقعد: الشرطُ «لا خصمَ بعد» في الكتابة نفسها.
  const taken = await prisma.game.updateMany({
    where: { id: game.id, guestId: null, status: "WAITING" },
    data: { guestId: userId, status: "PLAYING", turnId: game.hostId },
  });
  if (!taken.count) throw conflict("سبقك أحد — المقعد اكتمل");
  const guest = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
  void push({
    userId: game.hostId,
    kind: "GAME",
    title: "اكس او — دورك",
    body: `${guest?.name ?? "صديقك"} انضمّ إلى لعبتك`,
    path: `/m/${momentId}`,
  });
  return stateOf(momentId);
}

function judge(board: string) {
  for (const line of LINES) {
    const [a, b, c] = line;
    if (board[a] !== "." && board[a] === board[b] && board[a] === board[c]) return { mark: board[a], line };
  }
  return board.includes(".") ? null : { mark: "=", line: [] as number[] };
}

export async function playMove(userId: string, momentId: string, cell: number) {
  if (!Number.isInteger(cell) || cell < 0 || cell > 8) throw badRequest("خانة غير صالحة");
  await seen(userId, momentId);
  const game = await prisma.game.findUnique({ where: { momentId } });
  if (!game) throw notFound("اللعبة غير موجودة");
  if (game.status !== "PLAYING" || !game.guestId) throw badRequest("اللعبة ما بدأت أو انتهت");
  if (game.turnId !== userId) throw badRequest("مو دورك");
  if (game.board[cell] !== ".") throw badRequest("الخانة مأخوذة");
  const mark = userId === game.hostId ? "X" : "O";
  const board = game.board.slice(0, cell) + mark + game.board.slice(cell + 1);
  const result = judge(board);
  const other = userId === game.hostId ? game.guestId : game.hostId;

  const data = !result
    ? { board, turnId: other }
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

  const me = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
  const name = me?.name ?? "صديقك";
  void push({
    userId: other,
    kind: "GAME",
    title: !result ? "اكس او — دورك" : result.mark === "=" ? "اكس او — تعادل" : `اكس او — فاز ${name}`,
    body: !result ? `${name} لعب حركته` : "اطلب جولة ثانية من اللعبة",
    path: `/m/${momentId}`,
  });
  return stateOf(momentId);
}

/** جولةٌ ثانية بين اللاعبين أنفسهم: يبدأها من لم يبدأ السابقة، والنتيجةُ تتراكم. */
export async function rematch(userId: string, momentId: string) {
  await seen(userId, momentId);
  const game = await prisma.game.findUnique({ where: { momentId } });
  if (!game) throw notFound("اللعبة غير موجودة");
  if (userId !== game.hostId && userId !== game.guestId) throw badRequest("الجولة للاعبَيها");
  if (game.status !== "DONE" || !game.guestId) throw badRequest("الجولة ما انتهت");
  const starter = game.starterId === game.hostId ? game.guestId : game.hostId;
  const wrote = await prisma.game.updateMany({
    where: { id: game.id, status: "DONE", round: game.round },
    data: { board: ".........", status: "PLAYING", turnId: starter, starterId: starter, winnerId: null, winLine: [], round: { increment: 1 } },
  });
  if (wrote.count && starter !== userId) {
    const me = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
    void push({ userId: starter, kind: "GAME", title: "اكس او — جولة ثانية", body: `${me?.name ?? "صديقك"} يبغى ثأر — دورك تبدأ`, path: `/m/${momentId}` });
  }
  return stateOf(momentId);
}
