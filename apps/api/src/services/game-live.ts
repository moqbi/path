import { prisma } from "@athar/db";
import { push } from "../lib/hub";

/**
 * الخطُّ الحيّ للألعاب (القاعدة ٥٤٥).
 *
 * بعد كلّ فعلٍ يغيّر اللعبة يصل لاعبيها كلَّهم حدثُ `game` على `/v1/live` — **معرّفُ
 * اللحظة وحده، لا الحال**: الحالُ تُقرأ من `/v1/games/:id` بشروط القارئ (`viewGame`)، فلا
 * يخرج حرفٌ أو إجابةٌ أو ورقةٌ في حدثٍ لمن لا يحقّ له. والفاعلُ نفسُه يصله الحدث كذلك:
 * جهازُه الآخر يتزامن.
 *
 * والدفعُ تسريعٌ لا مرجع (كالرسائل في `hub`): من ليس على الخطّ يقرأ الحال بالسؤال كما كان.
 * والفشلُ يُبلع — فعلٌ كُتب لا يُفشله إخبارٌ لم يصل.
 */
export async function announceGame(momentId: string): Promise<void> {
  try {
    const game = await prisma.game.findUnique({
      where: { momentId },
      select: { hostId: true, guestId: true, players: { select: { userId: true } } },
    });
    if (!game) return;
    const ids = new Set<string>([game.hostId]);
    if (game.guestId) ids.add(game.guestId);
    for (const p of game.players) ids.add(p.userId);
    const data = { momentId, at: Date.now() };
    for (const id of ids) push(id, "game", data);
  } catch (error) {
    console.error("✗ خط الألعاب", error);
  }
}
