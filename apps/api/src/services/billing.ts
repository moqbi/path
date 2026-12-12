import { prisma } from "@athar/db";
import { endPlus } from "./plus";
import { applyLite, isLiteEvent } from "./lite";
import { completeGift, giftPlanOfSku } from "./plus-gift";
import { PLUS_COINS, PLUS_ENTITLEMENT } from "@athar/shared";
import { env } from "../env";

/**
 * آثار+ من المتجرين عبر RevenueCat.
 *
 * الدفع لا يمرّ بخادمنا: يشتري المستخدم من App Store أو Google Play،
 * وRevenueCat يجمع الإيصالين ويرسل لنا حدثاً. ونحن لا نثق بما يقوله
 * التطبيق عن نفسه («اشتريتُ، فعّل لي») — الخادم لا يصدّق إلا الحدث
 * الموقّع القادم من RevenueCat.
 *
 * وهذا يمنع أيضاً ما كان قائماً: زرٌّ يفعّل الاشتراك مجّاناً بطلبٍ واحد.
 */

/** ما يعنينا من حمولة الحدث — والبقية تُتجاهل بلا خطأ. */
export type RevenueCatEvent = {
  id?: string;
  type?: string;
  app_user_id?: string;
  original_app_user_id?: string;
  aliases?: string[];
  entitlement_ids?: string[] | null;
  expiration_at_ms?: number | null;
  event_timestamp_ms?: number;
  environment?: string;
  store?: string;
  /// للشراء غير المتجدّد (باقة نقاط): معرّف المنتج في المتجر وثمنه.
  product_id?: string;
  /// لتغيير الباقة (`PRODUCT_CHANGE`): المنتجُ الذي انتقل إليه.
  new_product_id?: string;
  price_in_purchased_currency?: number | null;
  price?: number | null;
  transferred_from?: string[];
  transferred_to?: string[];
};

/** حدثُ اختبار: بيئةُ Sandbox أو متجرُ RevenueCat التجريبيّ (القاعدة ٤٩١). */
export function isSandbox(event: RevenueCatEvent): boolean {
  return event.environment === "SANDBOX" || event.store === "TEST_STORE";
}

/** ما يُكتب مع كلّ حدثٍ في `BillingEvent` فتفرّق التحليلاتُ الحقيقيَّ من التجريبيّ. */
export function eventMeta(event: RevenueCatEvent) {
  return { sandbox: isSandbox(event), productId: event.product_id ?? null };
}

/** أنواعٌ تُسقط الاشتراك فوراً مهما قال تاريخ الانتهاء. */
const ENDS_NOW = new Set(["EXPIRATION", "SUBSCRIPTION_PAUSED"]);

/** الدورة التي يُودَع فيها رصيد آثار+ — شهرٌ، مهما كانت مدّة الفاتورة. */
const CREDIT_DAYS = 30;

/**
 * `app_user_id` هو معرّف المستخدم عندنا — يُضبط بـ`Purchases.logIn` في
 * التطبيق. ومن لم يُعرَّف بعد يأتي بمعرّفٍ مجهولٍ من RevenueCat يبدأ
 * بـ`$RCAnonymousID:`، فيُبحث في الأسماء البديلة عن معرّفٍ نعرفه.
 */
async function resolveUser(event: RevenueCatEvent): Promise<string | null> {
  const candidates = [
    event.app_user_id,
    event.original_app_user_id,
    ...(event.aliases ?? []),
    ...(event.transferred_to ?? []),
  ].filter((id): id is string => typeof id === "string" && !id.startsWith("$RCAnonymousID:"));

  for (const id of candidates) {
    const found = await prisma.user.findUnique({ where: { id }, select: { id: true } });
    if (found) return found.id;
  }
  return null;
}

/**
 * يطبّق حدثاً واحداً.
 *
 * والحالة تُقرأ من `expiration_at_ms` لا من نوع الحدث: «ألغى» تعني
 * أوقف التجديد التلقائي ويبقى مشتركاً إلى نهاية مدّته — ومن يحذف
 * اشتراكه من الحدث نفسه يسلب الناس ما دفعوا ثمنه.
 */
export async function applyEvent(event: RevenueCatEvent): Promise<{ ok: string }> {
  const eventId = event.id;
  const type = event.type ?? "UNKNOWN";

  // فحصٌ مبكّر بلا كتابة: التسليم «مرّةً على الأقل».
  if (eventId) {
    const seen = await prisma.billingEvent.findUnique({ where: { id: eventId }, select: { id: true } });
    if (seen) return { ok: "مكرّر" };
  }

  if (type === "TEST") return { ok: "تجربة" };

  /*
    شراءٌ تجريبيّ لا يفتح اشتراكاً في الإنتاج.

    المشروع الواحد في RevenueCat يجمع المتجر التجريبي والمتجرين
    الحقيقيين، فحدثٌ من `TEST_STORE` أو بيئةِ `SANDBOX` يصل بنفس الترويسة
    إلى نفس الباب. وقبولُه في الإنتاج يعني أنّ نسخةً تجريبية تفتح آثار+
    لحسابٍ حقيقيّ بضغطةٍ في نافذةٍ وهمية.

    وفي التطوير يُقبل — وإلا لم يُختبر المسار أصلاً قبل أن يوجد حساب آبل.
  */
  const sandbox = isSandbox(event);
  if (sandbox && !env.ALLOW_SANDBOX_BILLING) {
    console.log(`↷ حدث فوترةٍ تجريبيّ مُهمَل (${type})`);
    return { ok: "حدثٌ تجريبيّ — مُهمَل في الإنتاج" };
  }

  const userId = await resolveUser(event);
  if (!userId) return { ok: "لا حساب لهذا المعرّف" };

  /*
    باقة نقاط: شراءٌ لا يتجدّد، فلا استحقاق فيه ولا تاريخ انتهاء.

    ويُفصل هنا قبل منطق الاشتراك لأنّ حمولته تصل بلا `entitlement_ids`
    وبلا `expiration_at_ms` — فلو مرّت على ما تحت لقُرئت «اشتراكٌ منتهٍ»
    فأُوقف آثار+ لمن اشترى نقاط.
  */
  if (type === "NON_RENEWING_PURCHASE") {
    // إهداءُ آثار+ منتجٌ يُستهلك كالنقاط، ويُعرف بمعرّفه (القاعدة ٢٣٤).
    const gift = giftPlanOfSku(event.product_id);
    return gift ? completeGift(event, userId, gift) : topUp(event, userId);
  }

  const until = event.expiration_at_ms ? new Date(event.expiration_at_ms) : null;
  const active = !ENDS_NOW.has(type) && Boolean(until) && until!.getTime() > Date.now();

  /*
    تغييرُ الباقة في مجموعة الاشتراك (القاعدة ٥٨٣): النزولُ من آثار+ إلى لايت يبدأ عند التجديد،
    فحدثُه الآن خبرٌ لا يغيّر شيئاً — والتجديدُ بمنتج لايت يصل بعده ويفعّله. والترقيةُ فوريّة فتمرّ.
  */
  if (type === "PRODUCT_CHANGE" && event.new_product_id && /(^|_)lite(_|$)/.test(event.new_product_id)) {
    if (eventId) await prisma.billingEvent.create({ data: { id: eventId, type, appUserId: event.app_user_id ?? userId, at: new Date(event.event_timestamp_ms ?? Date.now()), ...eventMeta(event) } }).catch(() => {});
    return { ok: "نزولٌ إلى لايت — يبدأ مع التجديد" };
  }

  // «آثار لايت» (القاعدة ٥٨٣): استحقاقٌ ثانٍ بجانب آثار+، وحالُه في حقلين له.
  if (isLiteEvent(event)) {
    try {
      if (eventId) await prisma.billingEvent.create({ data: { id: eventId, type, appUserId: event.app_user_id ?? userId, at: new Date(event.event_timestamp_ms ?? Date.now()), ...eventMeta(event) } });
    } catch {
      return { ok: "مكرّر" };
    }
    return { ok: await applyLite(userId, active, until) };
  }

  // استحقاقٌ آخر لا يعنينا.
  const ids = event.entitlement_ids ?? [];
  if (ids.length > 0 && !ids.includes(PLUS_ENTITLEMENT)) return { ok: "استحقاق آخر" };

  /*
    حدثٌ متأخّر لا يُطفئ اشتراكاً أحدث منه (القاعدة ١٩٦): RevenueCat يعيد
    إرسال ما فشل ولا يضمن الترتيب، فحدثُ دورةٍ مضت يصل بعد تجديد الدورة
    التالية — وبلا هذا الشرط يُقرأ «منتهياً» فيُنهى الاشتراكُ القائم وتُثبَّت
    صورتُه بلا رجعة. فما يقول انتهاءً قبل `plusUntil` المحفوظ يُكتب سجلاً
    ويُترك.
  */
  if (!active && type !== "TRANSFER") {
    const now = await prisma.user.findUnique({
      where: { id: userId },
      select: { isPlus: true, plusUntil: true },
    });
    const stored = now?.isPlus && now.plusUntil ? now.plusUntil.getTime() : 0;
    const said = until?.getTime() ?? 0;
    if (stored > Date.now() && stored > said) {
      console.log(`↷ حدث ${type} متأخّر عن اشتراكٍ أحدث — مُهمَل`);
      return { ok: "حدثٌ أقدم من الاشتراك القائم" };
    }
  }

  /*
    التحويل بين حسابين: من انتقل منه الاشتراك يفقده، ومن انتقل إليه
    يأخذه. والطرف الأول يُعالَج هنا لأنه لا يصله حدثٌ خاصّ به.
  */
  const from = (event.transferred_from ?? []).filter((id) => !id.startsWith("$RCAnonymousID:"));
  if (type === "TRANSFER" && from.length > 0) {
    await prisma.user.updateMany({
      where: { id: { in: from } },
      data: { isPlus: false, plusUntil: null },
    });
    for (const id of from) await endPlus(id).catch(() => {});
  }

  await prisma.$transaction(async (tx) => {
    // الصفّ أولاً: اصطدامُ القيد يوقف المعاملة كلها، فلا يُودَع رصيدٌ مرّتين.
    if (eventId) {
      await tx.billingEvent.create({
        data: {
          id: eventId,
          type,
          appUserId: event.app_user_id ?? userId,
          at: new Date(event.event_timestamp_ms ?? Date.now()),
          ...eventMeta(event),
        },
      });
    }

    /*
      أوّل إيداعٍ يجري هنا، وما بعده يجري مع الكنس الدوريّ
      (`dripPlusCredit`): الوعد «١٠٠٠ نقطة شهرياً» لا «مع كل فاتورة» —
      ومن اشترك سنوياً يفوتر مرّةً واحدة، فربطُ الرصيد بالفاتورة كان
      يعطيه دفعةً واحدة بدل اثنتي عشرة.
    */
    const row = await tx.user.findUnique({
      where: { id: userId },
      select: { plusCreditAt: true, plusGiftUntil: true },
    });
    const first = active && !row?.plusCreditAt;
    /*
      هديّةٌ بدأت لا يقصّرها اشتراكٌ من المتجر بعدها (القاعدة ٢٣٤): التاريخُ
      أبعدُ الاثنين. وما لم يبدأ من الهدايا محفوظٌ في `plusGiftDays` لا يُمسّ هنا.
    */
    const giftEnd = row?.plusGiftUntil && row.plusGiftUntil.getTime() > Date.now() ? row.plusGiftUntil : null;
    const plusUntil = active && until ? (giftEnd && giftEnd > until ? giftEnd : until) : null;

    await tx.user.update({
      where: { id: userId },
      data: {
        isPlus: active,
        plusUntil,
        ...(first ? { coins: { increment: PLUS_COINS }, plusCreditAt: new Date() } : null),
        // ومن أُوقف يُنسى ختمُه، فيبدأ عند عودته دورةً جديدة لا يكملها.
        ...(active ? null : { plusCreditAt: null }),
      },
    });
  });

  // وما انتهى يُنهى كلُّه: الصورة المتحرّكة، وأصناف المشتركين، ونافذة التجديد.
  if (!active) await endPlus(userId);

  return { ok: active ? "فُعّل آثار+" : "أُوقف آثار+" };
}


/**
 * يودع نقاط باقةٍ اشتُريت من المتجر.
 *
 * الباقة تُعرف بـ`sku` — معرّف المنتج في المتجرين — لا بما يقوله
 * التطبيق عن عددها: من يملك أن يكتب الطلب يملك أن يكتب «مليون».
 * وباقةٌ لا نعرف معرّفها تُردّ بلا إيداع ويبقى الحدث مكتوباً، فيظهر
 * في السجلّ أنّ منتجاً بيع بلا مقابلٍ عندنا.
 *
 * و`eventId` مفتاحٌ فريد على صفّ الشحن: التسليم «مرّةً على الأقل»،
 * فإعادةُ إرسال الحدث نفسه تصطدم بالقيد ولا تودع مرّتين.
 */
async function topUp(event: RevenueCatEvent, userId: string): Promise<{ ok: string }> {
  const eventId = event.id;
  if (!eventId) return { ok: "شحنٌ بلا معرّف حدث — مُهمَل" };

  const sku = event.product_id ?? "";
  const pack = sku
    ? await prisma.coinPack.findFirst({ where: { sku }, select: { id: true, coins: true, priceHalalas: true } })
    : null;

  if (!pack) {
    console.log(`↷ شراءٌ غير متجدّد بمنتجٍ لا باقةَ له: ${sku || "بلا معرّف"}`);
    return { ok: "لا باقةَ بهذا المعرّف" };
  }

  const paid = Math.round(
    (event.price_in_purchased_currency ?? event.price ?? pack.priceHalalas / 100) * 100,
  );

  try {
    await prisma.$transaction(async (tx) => {
      await tx.coinTopUp.create({
        data: { userId, packId: pack.id, coins: pack.coins, paidHalalas: paid, eventId, sandbox: isSandbox(event) },
      });
      await tx.billingEvent.create({
        data: {
          id: eventId,
          type: "NON_RENEWING_PURCHASE",
          appUserId: event.app_user_id ?? userId,
          at: new Date(event.event_timestamp_ms ?? Date.now()),
          ...eventMeta(event),
        },
      });
      await tx.user.update({ where: { id: userId }, data: { coins: { increment: pack.coins } } });
    });
  } catch {
    // اصطدام القيد الفريد = حدثٌ وصل مرّتين، وهذا متوقّع لا خطأ.
    return { ok: "مكرّر" };
  }

  return { ok: `أُودع ${pack.coins} نقاط` };
}

/**
 * منحةُ نقاط من اللوحة — تمرّ بنفس السجلّ فلا رصيدَ بلا أثرٍ يدلّ عليه.
 */
export async function grantCoins(
  userId: string,
  coins: number,
  by: string,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.coinTopUp.create({
      data: {
        userId,
        coins,
        paidHalalas: 0,
        eventId: `admin:${by}:${Date.now()}:${userId}`,
        source: "ADMIN",
      },
    });
    await tx.user.update({ where: { id: userId }, data: { coins: { increment: coins } } });
  });
}

/**
 * يودع دورة الرصيد لمن استحقّها.
 *
 * يجري مع الكنس الدوريّ لا بمهمّةٍ مجدولة على خادمٍ لا نملكه، وبدفعاتٍ
 * محدودة كي لا يطول الطلب. والختم يتقدّم شهراً لا يُضبط على اللحظة:
 * خادمٌ نام يومين يُعطي صاحبه ما فاته لا يبتلعه.
 */
export async function dripPlusCredit(limit = 200): Promise<number> {
  const due = new Date(Date.now() - CREDIT_DAYS * 86_400_000);

  const rows = await prisma.user.findMany({
    where: {
      isPlus: true,
      plusUntil: { gt: new Date() },
      plusCreditAt: { lt: due },
    },
    select: { id: true, plusCreditAt: true },
    take: limit,
  });

  for (const row of rows) {
    const next = new Date((row.plusCreditAt?.getTime() ?? Date.now()) + CREDIT_DAYS * 86_400_000);
    await prisma.user.update({
      where: { id: row.id },
      data: { coins: { increment: PLUS_COINS }, plusCreditAt: next },
    });
  }

  if (rows.length > 0) console.log(`↑ أُودع رصيد آثار+ لـ${rows.length}`);
  return rows.length;
}

/** ومن انتهى اشتراكه يُنسى ختمُه، فيبدأ عند عودته دورةً جديدة. */
export async function forgetCycle(userId: string): Promise<void> {
  await prisma.user.update({ where: { id: userId }, data: { plusCreditAt: null } });
}
