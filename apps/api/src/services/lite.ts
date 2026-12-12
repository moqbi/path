import { prisma } from "@athar/db";
import { LITE_ENTITLEMENT, PLUS_ENTITLEMENT } from "@athar/shared";

/**
 * «آثار لايت» (القاعدة ٥٨٣) — **بقرار المالك**: باقةٌ أخفّ من آثار+ في مجموعة الاشتراك نفسها عند آبل.
 *
 * مزاياها كلُّها تُقرأ ساعةَ الاستعمال من `liteOn()` — لا شيءَ يُكتب على الحساب ويُنسى بعد الانتهاء:
 * الوسمُ الفضّيّ، والإيموجي الحرّ، ووضعُ التخفّي، والرسالةُ الصوتيّة ٦٠ ثانية، والأرشيفُ سنة، وخصمُ
 * المتجر ١٠٪. والصورةُ المتحرّكة لآثار+ وحده — **بقرار المالك**.
 *
 * وآثار+ فوقها في كلّ شيء: من له الاثنان تُقرأ له مزايا آثار+.
 */

type LiteRow = { isLite?: boolean | null; liteUntil?: Date | null };
type TierRow = LiteRow & { isPlus?: boolean | null };

/** لايت قائمٌ الآن — الصلاحيةُ من التاريخ لا من العلامة وحدها، فلا ينتظر انتهاؤه الكنس. */
export function liteOn(row: LiteRow | null | undefined): boolean {
  return Boolean(row?.isLite && row.liteUntil && row.liteUntil.getTime() > Date.now());
}

/** مستوى الاشتراك: `plus` فوق `lite` فوق `free`. */
export function tierOf(row: TierRow | null | undefined): "plus" | "lite" | "free" {
  if (row?.isPlus) return "plus";
  return liteOn(row) ? "lite" : "free";
}

/** ما يُقرأ من الحساب لمعرفة مستواه — يُنشر في كلّ `select` يحتاجه. */
export const TIER_SELECT = { isPlus: true, isLite: true, liteUntil: true } as const;

/** مستوى حسابٍ بمعرّفه. */
export async function tierOfUser(userId: string): Promise<"plus" | "lite" | "free"> {
  const row = await prisma.user.findUnique({ where: { id: userId }, select: TIER_SELECT });
  return tierOf(row);
}

/**
 * مفتاحُ اللوحة («lite.open» في `SiteText`): الباقةُ مخفيّةٌ حتى تعتمد آبل منتجَيها — **بقرار المالك**.
 * والمالكُ وممنوحُ اللوحة كلّها يرونها قبله ليجرّبوها. نصفُ دقيقةٍ في الذاكرة كمفتاح «من كان هنا».
 */
let flag: { open: boolean; at: number } | null = null;
export async function liteOpen(): Promise<boolean> {
  if (flag && Date.now() - flag.at < 30_000) return flag.open;
  const row = await prisma.siteText.findUnique({ where: { key: "lite.open" } }).catch(() => null);
  flag = { open: row?.value === "1", at: Date.now() };
  return flag.open;
}

/** هل الحدثُ للايت: باستحقاقه، أو بمعرّف منتجه إن جاء بلا استحقاق. */
export function isLiteEvent(event: { entitlement_ids?: string[] | null; product_id?: string; new_product_id?: string }): boolean {
  const ids = event.entitlement_ids ?? [];
  if (ids.includes(PLUS_ENTITLEMENT)) return false;
  if (ids.includes(LITE_ENTITLEMENT)) return true;
  const product = event.new_product_id || event.product_id || "";
  return /(^|_)lite(_|$)/.test(product);
}

/**
 * يكتب حالَ لايت من حدث RevenueCat — والحالةُ من `expiration_at_ms` كآثار+: «ألغى» يبقى إلى نهاية مدّته.
 * وحدثٌ متأخّر لا يُطفئ اشتراكاً أحدث منه (كالقاعدة ١٩٦).
 */
export async function applyLite(
  userId: string,
  active: boolean,
  until: Date | null,
): Promise<string> {
  const row = await prisma.user.findUnique({ where: { id: userId }, select: { isLite: true, liteUntil: true, isPlus: true, plusUntil: true } });
  if (!row) return "لا حساب";
  if (!active) {
    const stored = row.isLite && row.liteUntil ? row.liteUntil.getTime() : 0;
    if (stored > Date.now() && stored > (until?.getTime() ?? 0)) return "حدثٌ أقدم من لايت القائم";
  }
  await prisma.user.update({
    where: { id: userId },
    data: { isLite: active, liteUntil: active ? until : null },
  });
  /*
    النزولُ من آثار+ إلى لايت يبدأ عند تجديد لايت، وآبل لا ترسل لآثار+ انتهاءً في المجموعة نفسها —
    فبلا هذا يبقى آثار+ يومين بمهلة الكنس. فلايت قائمٌ وآثار+ تجاوز موعده = آثار+ انتهى.
  */
  // يُستورد هنا لا في أعلى الملف: الحصّةُ الأولى من الخدمات تقرأ `liteOn` وحده، و`plus` يجرّ البيئةَ كلَّها معه.
  if (active && row.isPlus && row.plusUntil && row.plusUntil.getTime() <= Date.now()) {
    const { endPlus } = await import("./plus");
    await endPlus(userId);
  }
  return active ? "فُعّل لايت" : "أُوقف لايت";
}

/** الكنس: من تجاوز `liteUntil` بمهلة المتجر — يُطفأ `isLite` (المزايا تُقرأ من التاريخ أصلاً). */
export async function expireLite(): Promise<number> {
  const edge = new Date(Date.now() - 2 * 86_400_000);
  const { count } = await prisma.user.updateMany({
    where: { isLite: true, liteUntil: { lt: edge } },
    data: { isLite: false },
  });
  if (count > 0) console.log(`↓ انتهى لايت لـ${count}`);
  return count;
}
