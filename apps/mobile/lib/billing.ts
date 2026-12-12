import { Platform, Linking } from "react-native";
import { LITE_ENTITLEMENT, PLUS_ENTITLEMENT } from "@athar/shared";
import { api } from "./api";
import { CONSUMABLE, HW, SUBSCRIPTION, hms, huawei, hwProblem } from "./huawei";

/**
 * الدفع عبر المتجرين — RevenueCat بينهما وبيننا.
 *
 * ولا يُصدَّق العميل: شراؤُه يُفعّل آثار+ حين يصل حدثُ RevenueCat إلى
 * الخادم (`/v1/webhooks/revenuecat`)، لا حين تعود الشاشة بنتيجة. فما
 * هنا واجهةُ شراءٍ لا منحُ صلاحية.
 *
 * والحزمة أصليّة (`react-native-purchases`) فلا تعمل في معاينة الويب
 * ولا في Expo Go — ولهذا تُستورد عند الطلب لا في أعلى الملف: استيرادٌ
 * ثابت يُسقط المعاينة كلها على شاشةٍ بيضاء.
 */
const STORE_KEY = Platform.select({
  ios: process.env.EXPO_PUBLIC_RC_IOS_KEY,
  android: process.env.EXPO_PUBLIC_RC_ANDROID_KEY,
  default: undefined,
});

/**
 * متجر RevenueCat التجريبي — بديلٌ مؤقّت حتى يُفتح حساب آبل للمطوّرين.
 *
 * فآبل تطلب ملف `.p8` من App Store Connect لربط متجرها، وهو لا يوجد قبل
 * الاشتراك ($99). والمتجر التجريبي يشتري بنافذةٍ وهمية ويُصدر أحداثاً
 * حقيقية إلى خادمنا (`store: "TEST_STORE"`, `environment: "SANDBOX"`)،
 * فيُختبر المسار كلّه: الشراء، والحدث، والتفعيل.
 *
 * ومفتاح المتجر الحقيقي يسبقه دائماً: يوم يوجد `appl_`/`goog_` يُستعمل
 * هو، ويبقى هذا للتطوير وحده.
 *
 * **ولا يُقبل في نسخةٍ مُصدَرة ولو وُجد في البيئة**: حزمة RevenueCat
 * تكشف المفتاح التجريبي في بناء الإصدار وتُغلق التطبيق بنفسها
 * («Wrong API Key … The app will close now») — حمايةً لبيانات الشراء
 * التجريبية. فالشرط `__DEV__` لا ترفٌ: بدونه تُقفل الشاشة الأولى على
 * كل من يفتح النسخة. وحذفُه من ملفّ البناء وحده لا يكفي حارساً.
 */
const TEST_KEY = __DEV__ ? process.env.EXPO_PUBLIC_RC_TEST_KEY : undefined;

const KEY = STORE_KEY || TEST_KEY;

/** أمضبوطٌ الدفع في هذه النسخة؟ عليه يتوقّف شكل شاشة الاشتراك. */
export const billingReady = (): boolean => huawei() || (Platform.OS !== "web" && Boolean(KEY));

/** أهو المتجر التجريبي؟ تقوله الشاشة صراحةً فلا يُحسب شراءٌ حقيقياً. */
export const testStore = (): boolean => !huawei() && billingReady() && !STORE_KEY;

/*
  دفعُ هواوي (القاعدة ٤٤٦) — لا RevenueCat: لا يدعم متجرَ هواوي. الجهازُ يفتح نافذةَ هواوي،
  وما تردّه يُرسل إلى خادمنا (`/v1/billing/huawei`) فيتحقّق منه عند هواوي ويودع ويستهلك.
  والمعرّفاتُ في هواوي `athar_plus_monthly_sub`/`athar_plus_yearly_sub` — هواوي لا تقبل معرّفَ منتجٍ
  حُذف، والأوّلان أُنشئا «مستهلكاً» ثمّ حُذفا. والقديمان يُسألان بعدهما احتياطاً، والأوّلُ الموجودُ لكلّ مدّةٍ يُعرض.
  والخادمُ يحكم بنوع الشراء (اشتراك) لا بالمعرّف.
*/
const HW_PLANS = ["athar_plus_monthly_sub", "athar_plus_yearly_sub", "athar_plus_monthly", "athar_plus_yearly"];
let hwUser: string | null = null;

async function hwDeliver(data: string, type: number): Promise<{ ok: string; plus?: boolean }> {
  return api<{ ok: string; plus?: boolean }>("/v1/billing/huawei", {
    method: "POST",
    body: JSON.stringify({ data, type }),
  });
}

/**
 * ما دُفع ولم يصل خادمَنا — انقطعت الشبكةُ بعد نافذة الدفع، أو أُغلق التطبيق — يُكمل هنا:
 * النقاطُ غيرُ المستهلكة والاشتراكاتُ القائمة. والخادمُ لا يودع الطلبَ مرّتين.
 */
async function hwRecover(type: number): Promise<boolean> {
  if (!hms) return false;
  const list = await hms.owned(type).catch(() => []);
  let plus = false;
  for (const one of list) {
    const res = await hwDeliver(one.data, type).catch(() => null);
    if (res?.plus) plus = true;
  }
  return plus;
}

async function hwPurchase(productId: string, type: number): Promise<{ done: boolean; cancelled: boolean; plus: boolean }> {
  if (!hms) throw new Error("خدمات هواوي غير متاحة");
  const state = await hms.iapReady();
  if (state !== "ok") throw new Error(hwProblem(state));
  const result = await hms.buy(productId, type, hwUser ?? "");
  if (result.code === HW.CANCEL) return { done: false, cancelled: true, plus: false };
  // مملوكٌ ولم يصل: يُكمل من قائمة المملوك بدل أن يُردّ.
  if (result.code === HW.OWNED) return { done: true, cancelled: false, plus: await hwRecover(type) };
  if (result.code !== HW.OK || !result.data) {
    // نصُّ هواوي مع الرقم: «غيرُ متاح» وحدها لا تقول أيَّ إعدادٍ ناقص عندهم.
    const why = result.message?.trim();
    throw new Error(why ? `${hwProblem(result.code)}\n(${result.code}: ${why})` : hwProblem(result.code));
  }
  const res = await hwDeliver(result.data, type);
  return { done: true, cancelled: false, plus: Boolean(res.plus) };
}

type Purchases = typeof import("react-native-purchases").default;

let sdk: Purchases | null = null;
let openedFor: string | null = null;

async function load(): Promise<Purchases | null> {
  if (!billingReady()) return null;
  if (!sdk) sdk = (await import("react-native-purchases")).default;
  return sdk;
}

/**
 * يربط المشتري بحسابه عندنا.
 *
 * `appUserID` هو معرّف المستخدم في قاعدتنا — به يصل الحدث إلى صاحبه.
 * وبدونه يشتري RevenueCat لمعرّفٍ مجهول (`$RCAnonymousID:…`) فلا نعرف
 * لمن نفعّل.
 */
export async function startBilling(userId: string): Promise<void> {
  if (huawei()) {
    if (hwUser === userId) return;
    hwUser = userId;
    void hwRecover(CONSUMABLE).then(() => hwRecover(SUBSCRIPTION)).catch(() => {});
    return;
  }
  const purchases = await load();
  if (!purchases || openedFor === userId) return;

  if (openedFor) {
    await purchases.logIn(userId);
  } else {
    await purchases.configure({ apiKey: KEY!, appUserID: userId });
  }
  openedFor = userId;
}

/** يُنسى المشتري عند الخروج، وإلا اشترى التالي على حساب الأول. */
export async function stopBilling(): Promise<void> {
  hwUser = null;
  const purchases = await load();
  if (!purchases || !openedFor) return;
  await purchases.logOut().catch(() => {});
  openedFor = null;
}

export type Plan = {
  id: string;
  /** الباقةُ: آثار+ أو «آثار لايت» (القاعدة ٥٨٣). */
  tier: "plus" | "lite";
  /** السعر بعملة المشتري وبصيغة متجره — لا نكتبه نحن. */
  price: string;
  yearly: boolean;
  /**
   * ما يعادل الشهر في السنويّ («٨٫٣٣ ر.س»)، كما يحسبه المتجر.
   * آبل تطلب أن يُعرض السعرُ والمدّةُ معاً (3.1.2) — وسعرُ الشهر في
   * باقةٍ سنوية يُقال بجانب سعرها لا بدلاً منه.
   */
  perMonth: string | null;
};

/**
 * الباقات كما يقولها المتجر.
 *
 * السعر يُقرأ من المتجر لا من الكود: ريالٌ عندنا ودولارٌ عند غيرنا،
 * والضريبة والتقريب يختلفان بين بلدٍ وآخر — ورقمٌ مكتوب في الشاشة
 * يخالف ما يُخصم فعلاً سببُ رفضٍ في المراجعة.
 */
type Package = Awaited<ReturnType<Purchases["getOfferings"]>>["all"][string]["availablePackages"][number];

/*
  الحزمُ تُحفظ حين تُقرأ لتُشترى منها: كان الشراءُ يسأل المتجرَ عن العروض
  ثانيةً مع كل ضغطة، فتمضي ثوانٍ بين اللمسة ونافذة آبل بلا أثرٍ على الشاشة.
*/
let cached: Package[] = [];

export async function plans(): Promise<Plan[]> {
  if (huawei() && hms) {
    const list = await hms.products(HW_PLANS, SUBSCRIPTION);
    const seen = new Set<boolean>();
    return HW_PLANS.flatMap((id) => {
      const one = list.find((item) => item.productId === id);
      if (!one) return [];
      const yearly = id.includes("yearly") || one.period === "P1Y";
      if (seen.has(yearly)) return [];
      seen.add(yearly);
      return [
        {
          id,
          tier: "plus" as const,
          price: one.price,
          yearly,
          perMonth: yearly ? `${(one.micros / 12 / 1e6).toFixed(2)} ${one.currency}` : null,
        },
      ];
    });
  }
  const purchases = await load();
  if (!purchases) return [];

  const offerings = await purchases.getOfferings();
  /*
    «آثار لايت» (القاعدة ٥٨٣): حزمتاه في عرضٍ اسمه `lite` في RevenueCat، أو في العرض الحاليّ نفسه —
    ويُعرف بمعرّف منتجه (`athar_lite_monthly`/`athar_lite_yearly`). ومعرّفُ الحزمة في عرض لايت
    يتكرّر مع آثار+ (`$rc_monthly`)، فحزمةُ لايت تُعرف بمعرّف منتجها.
  */
  const isLite = (item: Package) => /(^|_)lite(_|$)/.test(item.product.identifier);
  const current = offerings.current?.availablePackages ?? [];
  const extra = (offerings.all?.lite?.availablePackages ?? []).filter((item) => !current.some((one) => one.product.identifier === item.product.identifier));
  const packages = [...current, ...extra];
  cached = packages;

  return packages.map((item) => ({
    id: isLite(item) ? item.product.identifier : item.identifier,
    tier: isLite(item) ? ("lite" as const) : ("plus" as const),
    price: item.product.priceString,
    yearly: item.packageType === "ANNUAL",
    perMonth: item.packageType === "ANNUAL" ? (item.product.pricePerMonthString ?? null) : null,
  }));
}

/** يشتري باقةً ويردّ هل صار الاستحقاق فعّالاً عند المتجر. */
export async function buy(planId: string): Promise<{ active: boolean; cancelled: boolean }> {
  if (huawei()) {
    const result = await hwPurchase(planId, SUBSCRIPTION);
    return { active: result.plus, cancelled: result.cancelled };
  }
  const purchases = await load();
  // بلا متجرٍ لا شراء — وكان يردّ «لم يُلغَ» فتقول الشاشة «تمّ الشراء».
  if (!purchases) throw new Error("المتجر غير متاح في هذه النسخة");

  const match = (one: Package) => one.product.identifier === planId || (one.identifier === planId && !/(^|_)lite(_|$)/.test(one.product.identifier));
  let item = cached.find(match);
  if (!item) {
    await plans();
    item = cached.find(match);
  }
  if (!item) throw new Error("الباقة غير موجودة في المتجر — تحقّق من العرض في RevenueCat");

  try {
    const { customerInfo } = await purchases.purchasePackage(item);
    const lite = /(^|_)lite(_|$)/.test(item.product.identifier);
    return { active: Boolean(customerInfo.entitlements.active[lite ? LITE_ENTITLEMENT : PLUS_ENTITLEMENT]), cancelled: false };
  } catch (problem) {
    // إلغاءُ المشتري لنافذة الدفع ليس خطأً يُعرض له.
    const cancelled = Boolean((problem as { userCancelled?: boolean }).userCancelled);
    if (cancelled) return { active: false, cancelled: true };
    throw new Error(purchaseProblem(problem));
  }
}

/**
 * سببُ الفشل بلسان صاحبه: رموزُ RevenueCat تُقرأ للمطوّر لا للمشتري.
 * وأشيعُها «الإيصال مستعملٌ» — حسابُ آبل نفسه اشترك من حسابٍ آخر في آثار.
 */
function purchaseProblem(problem: unknown): string {
  // الأرقامُ من `PURCHASES_ERROR_CODE` في حزمة RevenueCat.
  const code = String((problem as { code?: string | number }).code ?? "");
  const text = problem instanceof Error ? problem.message : "";
  if (code === "7")
    return "حسابُ آبل هذا مشتركٌ من حسابٍ آخر في آثار. ادخل بذلك الحساب، أو استعد المشتريات منه.";
  if (code === "6") return "أنت مشتركٌ في هذه الباقة أصلاً. اضغط «استعادة المشتريات» إن لم يظهر اشتراكك.";
  if (code === "20") return "الدفعُ بانتظار الموافقة — يُفعَّل الاشتراك حين يكتمل.";
  if (code === "10") return "تعذّر الاتصال بالمتجر — تحقّق من الإنترنت وأعد المحاولة.";
  if (code === "3") return "الشراء غير مسموح على هذا الجهاز (قيود الاستخدام).";
  return text || "تعذّر الشراء";
}

/**
 * باقة نقاط: شراءٌ يُستهلك، لا اشتراكٌ يتجدّد.
 *
 * ويُشترى بمعرّف المنتج مباشرةً (`purchaseStoreProduct`) لا بحزمةٍ من
 * عرضٍ: العروض في RevenueCat مبنيّةٌ للاشتراك، والباقات تُضاف وتُحذف من
 * لوحتنا — فربطُها بعرضٍ هناك يعني تعديلين لكل تغيير.
 *
 * ولا يُفتح الرصيد هنا: الجهاز يشتري، والخادم يودع حين يصله حدثُ
 * RevenueCat. فما يردّه هذا هو «تمّ الشراء» لا «وصل الرصيد».
 */
export async function buyCoins(sku: string): Promise<{ bought: boolean; cancelled: boolean }> {
  if (huawei()) {
    const result = await hwPurchase(sku, CONSUMABLE);
    return { bought: result.done, cancelled: result.cancelled };
  }
  const purchases = await load();
  if (!purchases) return { bought: false, cancelled: false };

  // أندرويد يجلب الاشتراكات افتراضاً، والباقةُ والهديةُ منتجان يُستهلكان؛ وآبل تتجاهل النوع.
  const products = await purchases.getProducts([sku], "NON_SUBSCRIPTION" as never);
  const product = products.find((one) => one.identifier === sku) ?? products[0];
  if (!product) return { bought: false, cancelled: false };

  try {
    await purchases.purchaseStoreProduct(product);
    return { bought: true, cancelled: false };
  } catch (problem) {
    const cancelled = Boolean((problem as { userCancelled?: boolean }).userCancelled);
    if (cancelled) return { bought: false, cancelled: true };
    throw problem;
  }
}

/**
 * إهداءُ آثار+ (القاعدة ٢٣٤): منتجٌ يُستهلك كباقة النقاط، والخادمُ يُتمّ الهديةَ
 * حين يصله الحدث — فما يردّه هذا «تمّ الشراء» لا «وصلت الهدية».
 */
export const buyGift = buyCoins;

/** أسعارُ منتجاتٍ بعينها كما يقولها المتجر — ما لا يجده المتجرُ لا يُعرض. */
export async function prices(skus: string[]): Promise<Record<string, string>> {
  if (huawei() && hms) {
    if (skus.length === 0) return {};
    const list = await hms.products(skus, CONSUMABLE).catch(() => []);
    return Object.fromEntries(list.map((one) => [one.productId, one.price]));
  }
  const purchases = await load();
  if (!purchases || skus.length === 0) return {};
  const products = await purchases.getProducts(skus, "NON_SUBSCRIPTION" as never).catch(() => []);
  return Object.fromEntries(products.map((one) => [one.identifier, one.priceString]));
}

/**
 * الاستعادة — شرط متجر آبل: من غيّر جهازه أو حذف التطبيق يستعيد ما
 * دفع بلا أن يدفع ثانيةً.
 */
export async function restore(): Promise<boolean> {
  if (huawei()) {
    await hwRecover(CONSUMABLE).catch(() => false);
    return hwRecover(SUBSCRIPTION);
  }
  const purchases = await load();
  if (!purchases) return false;
  const info = await purchases.restorePurchases();
  return Boolean(info.entitlements.active[PLUS_ENTITLEMENT] || info.entitlements.active[LITE_ENTITLEMENT]);
}

/**
 * الإلغاء يجري في المتجر لا عندنا.
 *
 * لا آبل ولا جوجل تسمحان بإلغاء اشتراكٍ من داخل التطبيق، وزرٌّ يوهم
 * بذلك يترك صاحبه يُخصم منه شهراً آخر وهو يظنّ أنّه ألغى. فيُفتح
 * الرابط الذي يعطيه المتجر نفسه.
 */
export async function openManage(): Promise<void> {
  if (huawei() && hms) {
    if (await hms.manage().catch(() => false)) return;
  }
  const purchases = await load();
  const info = await purchases?.getCustomerInfo();
  const url =
    info?.managementURL ??
    (Platform.OS === "ios"
      ? "https://apps.apple.com/account/subscriptions"
      : "https://play.google.com/store/account/subscriptions");
  await Linking.openURL(url);
}
