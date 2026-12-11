import { prisma, type GameKind } from "@athar/db";
import { GAME_HEX, GAME_SLOTS, type GameSlot } from "@athar/shared";

/**
 * تصميمُ اللعبة كما رفعه المشرف (القاعدة ٥٥٩): معرّفاتُ الملفّات لكلّ خانة. التطبيقُ يجلبها بتوكنه
 * ويرسلها للطاولة `data:` — والصورُ للجميع كصورة الصنف (`gameAsset` في `canSeeMedia`).
 * دقيقةٌ في الذاكرة: يُسأل مع كلّ فتحِ طاولة، والتغييرُ نادر.
 */
type Design = Partial<Record<GameSlot, string>> & { colors?: string[]; accent?: string };
const cache = new Map<string, { at: number; value: Design }>();

/** ومعها ألوانُ اللاعبين ولونُ اللمسة (القاعدة ٥٦٠) — ما فسد منها لا يُرسل. */
export async function designOf(kind: GameKind): Promise<Design> {
  const hit = cache.get(kind);
  if (hit && Date.now() - hit.at < 60_000) return hit.value;
  const [rows, setting] = await Promise.all([
    prisma.gameAsset.findMany({ where: { kind }, select: { slot: true, mediaId: true } }),
    prisma.gameSetting.findUnique({ where: { kind }, select: { colors: true, accent: true } }),
  ]);
  const allowed = new Set(GAME_SLOTS[kind] ?? []);
  const value: Design = {};
  for (const row of rows) if (allowed.has(row.slot as GameSlot)) value[row.slot as GameSlot] = row.mediaId;
  if (setting?.colors.length === 4 && setting.colors.every((c) => GAME_HEX.test(c))) value.colors = setting.colors;
  if (setting?.accent && GAME_HEX.test(setting.accent)) value.accent = setting.accent;
  cache.set(kind, { at: Date.now(), value });
  return value;
}
