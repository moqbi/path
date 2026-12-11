import { prisma, type GameKind } from "@athar/db";
import { GAME_SLOTS, type GameSlot } from "@athar/shared";

/**
 * تصميمُ اللعبة كما رفعه المشرف (القاعدة ٥٥٩): معرّفاتُ الملفّات لكلّ خانة. التطبيقُ يجلبها بتوكنه
 * ويرسلها للطاولة `data:` — والصورُ للجميع كصورة الصنف (`gameAsset` في `canSeeMedia`).
 * دقيقةٌ في الذاكرة: يُسأل مع كلّ فتحِ طاولة، والتغييرُ نادر.
 */
const cache = new Map<string, { at: number; value: Partial<Record<GameSlot, string>> }>();

export async function designOf(kind: GameKind): Promise<Partial<Record<GameSlot, string>>> {
  const hit = cache.get(kind);
  if (hit && Date.now() - hit.at < 60_000) return hit.value;
  const rows = await prisma.gameAsset.findMany({ where: { kind }, select: { slot: true, mediaId: true } });
  const allowed = new Set(GAME_SLOTS[kind] ?? []);
  const value: Partial<Record<GameSlot, string>> = {};
  for (const row of rows) if (allowed.has(row.slot as GameSlot)) value[row.slot as GameSlot] = row.mediaId;
  cache.set(kind, { at: Date.now(), value });
  return value;
}
