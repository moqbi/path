/**
 * ثغرةُ «اشترك» في الويب (القاعدة ٥٧٨): كان إجراءٌ في الويب يكتب آثار+ ويودع ٣٠٠٠ نقطة بلا أيّ دفع،
 * ولا يترك سجلّاً. هذا السكربت **يقرأ ولا يكتب** افتراضاً: يسرد كلَّ حسابٍ عليه `plusUntil` وليس له
 * مصدرٌ مسجّل — لا حدثُ فوترة ولا اشتراكُ هواوي ولا هديّةٌ تمّت ولا منحٌ من اللوحة في السجلّ — ومعه
 * رصيدُه ونقاطٌ لا مصدرَ لها (تقديرٌ: الرصيدُ + ما صُرف − ما دخل مسجّلاً).
 *
 * التشغيل على الخادم من جذر المستودع:
 *
 *   set -a; . ./.env; set +a
 *   cd apps/api && npx tsx scripts/free-plus-audit.ts            # السرد وحده
 *   cd apps/api && npx tsx scripts/free-plus-audit.ts --end=42   # يُنهي آثار+ لعضويّة ٤٢ الآن (endPlus)
 *
 * `--end` لا يعمل إلا على من انتهى `plusUntil` عنده (أوقفه المشرفُ من اللوحة): يُكمل ما يفعله الكنس —
 * يُطفئ `isPlus` فيذهب الوسم، ويثبّت الصورة المتحرّكة، وينزع أصناف المشتركين. ولا يسحب نقاطاً.
 *
 * حدود: سجلُّ الإشراف يُكنس بعد ستّين يوماً (القاعدة ١٩٩)، فمنحٌ من اللوحة أقدمُ من ذلك يظهر هنا مشتبهاً
 * — راجع القائمة بعينك. وحساباتُ البذرة التجريبيّة (`@athar.test`) تظهر كذلك.
 */
import { prisma } from "@athar/db";
import { endPlus } from "../src/services/plus";

const endArg = process.argv.find((arg) => arg.startsWith("--end="))?.slice(6);

async function main() {
  if (endArg) {
    const user = await prisma.user.findUnique({
      where: { memberNo: Number(endArg) },
      select: { id: true, name: true, isPlus: true, plusUntil: true },
    });
    if (!user) throw new Error(`لا حساب برقم ${endArg}`);
    if (!user.plusUntil || user.plusUntil > new Date()) {
      throw new Error(`اشتراك ${user.name} قائم حتى ${user.plusUntil?.toISOString() ?? "—"} — أوقفه من اللوحة أوّلاً`);
    }
    await endPlus(user.id);
    const after = await prisma.user.findUnique({ where: { id: user.id }, select: { isPlus: true } });
    console.log(`${user.name} (${endArg}): isPlus ${user.isPlus} → ${after?.isPlus}`);
    return;
  }

  const users = await prisma.user.findMany({
    where: { plusUntil: { not: null } },
    select: { id: true, memberNo: true, name: true, email: true, isPlus: true, plusUntil: true, coins: true, createdAt: true },
    orderBy: { memberNo: "asc" },
  });
  const ids = users.map((u) => u.id);
  const [billing, huawei, gifts, logs, topUps, grants, buys, stickerBuys] = await Promise.all([
    prisma.billingEvent.findMany({ where: { appUserId: { in: ids } }, select: { appUserId: true }, distinct: ["appUserId"] }),
    prisma.huaweiSubscription.findMany({ where: { userId: { in: ids } }, select: { userId: true }, distinct: ["userId"] }),
    prisma.plusGift.findMany({ where: { recipientId: { in: ids }, status: "DONE" }, select: { recipientId: true }, distinct: ["recipientId"] }),
    prisma.moderationLog.findMany({
      where: { targetId: { in: ids }, action: { in: ["PLUS_GRANTED", "PLUS_SET"] } },
      select: { targetId: true },
      distinct: ["targetId"],
    }),
    prisma.coinTopUp.groupBy({ by: ["userId"], where: { userId: { in: ids } }, _sum: { coins: true } }),
    prisma.coinGrant.groupBy({ by: ["userId"], where: { userId: { in: ids } }, _sum: { coins: true } }),
    prisma.purchase.findMany({ where: { OR: [{ userId: { in: ids } }, { giftedById: { in: ids } }] }, select: { userId: true, giftedById: true, paidCoins: true } }),
    prisma.stickerPurchase.findMany({ where: { OR: [{ userId: { in: ids } }, { giftedById: { in: ids } }] }, select: { userId: true, giftedById: true, paidCoins: true } }),
  ]);
  const has = new Set([
    ...billing.map((r) => r.appUserId),
    ...huawei.map((r) => r.userId),
    ...gifts.map((r) => r.recipientId),
    ...logs.map((r) => r.targetId),
  ]);
  const inflow = new Map<string, number>();
  for (const r of [...topUps, ...grants]) inflow.set(r.userId, (inflow.get(r.userId) ?? 0) + (r._sum.coins ?? 0));
  const spent = new Map<string, number>();
  for (const r of [...buys, ...stickerBuys]) {
    const payer = r.giftedById ?? r.userId;
    spent.set(payer, (spent.get(payer) ?? 0) + r.paidCoins);
  }

  const suspects = users.filter((u) => !has.has(u.id));
  let unexplained = 0;
  console.log(`حساباتٌ عليها آثار+ بلا مصدرٍ مسجّل: ${suspects.length} (من ${users.length} عليها plusUntil)\n`);
  console.log("عضوية | الاسم | البريد | مشترك الآن | ينتهي | الرصيد | نقاط بلا مصدر (تقدير)");
  for (const u of suspects) {
    const extra = Math.max(0, u.coins + (spent.get(u.id) ?? 0) - (inflow.get(u.id) ?? 0));
    unexplained += extra;
    console.log(
      [u.memberNo, u.name, u.email ?? "—", u.isPlus ? "نعم" : "لا", u.plusUntil?.toISOString().slice(0, 10), u.coins, extra].join(" | "),
    );
  }
  console.log(`\nمجموعُ النقاط بلا مصدرٍ مسجّل عند المشتبهين: ${unexplained}`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
