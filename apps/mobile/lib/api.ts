import { randomUUID } from "expo-crypto";
import { deleteItem, getItem, setItem } from "./store";
import { NetworkError, reportOffline, reportOnline } from "./network";
import { DEV_FEATURES } from "./dev-features";
import { Platform } from "react-native";
import * as Device from "expo-device";

/**
 * بابُ الخادم الوحيد.
 *
 * لا Prisma ولا قاعدة هنا: الجهاز في يد مستخدم، وكل ما يُقرأ ويُكتب يمرّ
 * بـHTTPS إلى `apps/api`. والتوكن في المخزن الآمن لا في `AsyncStorage`:
 * الأخير نصٌّ عاديّ يُقرأ من جهازٍ مكسور الحماية.
 *
 * والتجديد يجري مرةً واحدة مهما تزامنت الطلبات: خمسة طلبات تنتهي صلاحيتها
 * معاً كانت تُطلق خمسة تجديدات، وأوّلُها يُبطل البقية فتُقرأ سرقةً.
 */
const BASE = process.env.EXPO_PUBLIC_API_URL ?? "http://127.0.0.1:4000";

const ACCESS = "athr.access";
const REFRESH = "athr.refresh";

/**
 * نسخةٌ من توكن الوصول في الذاكرة.
 *
 * المخزن الآمن يُقرأ بوعد، و`<Image>` لا ينتظر وعداً: مصدرُها يُبنى
 * وقت الرسم فيلزم أن يكون التوكن حاضراً في تلك اللحظة. والمخزن يبقى
 * هو المرجع على القرص — هذه مرآةٌ له تعيش مع العملية وتموت بموتها.
 */
let access: string | null = null;
const watchers = new Set<() => void>();

export const currentAccess = () => access;

/** تشترك الصور فيه لتُعيد المحاولة بتوكنٍ جديد بعد التجديد. */
export function watchAccess(fn: () => void): () => void {
  watchers.add(fn);
  return () => watchers.delete(fn);
}

function setAccess(token: string | null) {
  access = token;
  for (const fn of watchers) fn();
}

export const saveTokens = async (accessToken: string, refreshToken: string) => {
  setAccess(accessToken);
  await Promise.all([
    setItem(ACCESS, accessToken),
    setItem(REFRESH, refreshToken),
  ]);
};

/** يُبدَّل الحسابُ النشط: توكنُ تجديده وحده، والوصولُ يُطلب به من جديد. */
export const adoptRefreshToken = async (refreshToken: string) => {
  setAccess(null);
  await Promise.all([deleteItem(ACCESS), setItem(REFRESH, refreshToken)]);
};

export const clearTokens = async () => {
  setAccess(null);
  await Promise.all([
    deleteItem(ACCESS),
    deleteItem(REFRESH),
  ]);
};

/** عند الإقلاع: تُملأ المرآة من القرص مرّةً واحدة. */
export async function primeAccess(): Promise<void> {
  setAccess(await getItem(ACCESS));
}

let refreshing: Promise<boolean> | null = null;

async function renew(): Promise<boolean> {
  if (refreshing) return refreshing;

  refreshing = (async () => {
    const token = await getItem(REFRESH);
    if (!token) return false;

    const response = await fetch(`${BASE}/v1/auth/refresh`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ refreshToken: token }),
    });
    /*
      الخروجُ لما يقوله الخادم وحده (القاعدة ٤٢٨): ٤٠١ «انتهت الجلسة». أمّا ٥٠٢ والخادمُ
      يُعاد تشغيلُه مع كلّ نشر، أو ٤٢٩، أو ٥٠٠ عابر — فكان يمحو التوكن فيخرج صاحبُه، وهذا
      ما أخرج المشرفين. الآن تبقى الجلسةُ ويُعاد التجديدُ في الطلب التالي.
    */
    if (response.status === 401 || response.status === 403) {
      await clearTokens();
      return false;
    }
    if (!response.ok) return false;

    const data = (await response.json()) as { accessToken: string; refreshToken: string };
    await saveTokens(data.accessToken, data.refreshToken);
    return true;
  })();

  try {
    return await refreshing;
  } finally {
    refreshing = null;
  }
}

/**
 * معرّفُ هذا الجهاز لتطبيقنا — عشوائيٌّ يُولَد مرّةً ويُحفظ في المخزن الآمن،
 * ويُرسل مع كل طلب (`x-device-id`) لكشف الحسابات المرتبطة في اللوحة
 * (القاعدة ١٩٤). لا يُشتقّ من عتاد الجهاز ولا يعرفه تطبيقٌ غيرنا، وعلى
 * الآيفون يبقى في سلسلة المفاتيح بعد حذف التطبيق — فالحسابُ الثاني بعد
 * إعادة التثبيت يُعرف أنّه من الجهاز نفسه.
 */
const DEVICE = "athr.device";
let device: string | null = null;
async function deviceId(): Promise<string> {
  if (device) return device;
  const saved = await getItem(DEVICE).catch(() => null);
  if (saved) return (device = saved);
  const fresh = randomUUID();
  await setItem(DEVICE, fresh).catch(() => undefined);
  return (device = fresh);
}

/**
 * اسمُ الجهاز كما يقرؤه صاحبُه في «الأجهزة وسجل الدخول» (القاعدة ٥٤٠):
 * «iPhone 15 Pro - iOS 26.1». ترويسةٌ فلا يُكتب فيها إلا اللاتينيّ.
 */
const DEVICE_NAME = [Device.modelName, [Device.osName, Device.osVersion].filter(Boolean).join(" ")]
  .filter(Boolean)
  .join(" - ")
  .replace(/[^\x20-\x7e]/g, "")
  .slice(0, 60);

/**
 * `timeout` لطلبٍ يعمل فيه الخادمُ طويلاً (القاعدة ٥٧٥): اعتمادُ مقطعٍ يقصّه ويضغطه ويطبع فلترَه بـffmpeg
 * قد يتجاوز عشرين ثانية، فكانت المهلةُ تقطعه وتُعلن «لا يوجد اتصال» وهو يعمل. والسقفُ دون مئة ثانية —
 * Cloudflare يقطع ما فوقها.
 */
export type ApiInit = RequestInit & { timeout?: number };

export async function api<T>(path: string, options: ApiInit = {}, retry = true): Promise<T> {
  const { timeout, ...init } = options;
  const token = access ?? (await getItem(ACCESS));
  if (token && !access) setAccess(token);

  /*
    مهلةٌ لكلّ طلب (القاعدة ٣٢١): `fetch` في React Native بلا مهلة، فطلبٌ في شبكةٍ
    ميّتة كان يعلق دقيقةً وأكثر والشاشةُ تدور. والرفعُ أطول: ملفٌّ على شبكةٍ بطيئة
    يحتاج وقته. ومهلةٌ انقضت أو طلبٌ لم يخرج فشلُ شبكة — يُعلَن ويُستعاد منه.
  */
  const abort = new AbortController();
  const cut = setTimeout(() => abort.abort(), timeout ?? (init.body instanceof FormData ? 120_000 : 20_000));
  const outer = init.signal;
  if (outer) {
    if (outer.aborted) abort.abort();
    else outer.addEventListener("abort", () => abort.abort());
  }

  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
    /*
       بلا مخبأ: `no-store` يجعل `fetch` يُلحق بالطلب ختماً زمنياً فلا
       يُعاد جوابٌ قديم من مخبأ النظام — كان السحبُ للتحديث يدور ولا يأتي
       بجديد حتى يُغلق التطبيق. والخادمُ يقولها أيضاً في ترويسته.
    */
    cache: "no-store",
    ...init,
    headers: {
      ...(init.body instanceof FormData ? {} : { "content-type": "application/json" }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      "x-device-id": await deviceId(),
      ...(DEVICE_NAME ? { "x-device-name": DEVICE_NAME } : {}),
      "x-platform": Platform.OS,
      /*
        درجةُ أنواع اللحظات التي يرسمها هذا البناء (القاعدة ٢٢٦): الخادمُ
        يحجب عن نسخةٍ قديمة ما لا تعرفه، وإلّا رسمته بطاقةً فارغة. نوعٌ جديد
        يرفعها ويُضاف في `apps/api/src/lib/client-kinds.ts` بدرجته.
      */
      "x-moment-kinds": "8",
      // الألعابُ التي يرسمها هذا البناء (القاعدة ٥٤٣) — الخادمُ لا يعرض في النافذة غيرَها.
      "x-game-kinds": "XO,CONNECT4,DOTS,LETTERS,JACKAROO,LUDO,BALOOT",
      // بطاقةُ نتيجة اللعبة في الكتاب والمعرض (القاعدة ٥٧٧): نسخةٌ قبلها لا تُعطى الألعابَ هناك.
      "x-archive-games": "1",
      // صنفُ «المعرض» في المتجر (القاعدة ٣٤٨) لمن يعرف رسمَه — نسخةُ التطوير وحدها الآن.
      ...(DEV_FEATURES ? { "x-store-kinds": "gallery,book" } : {}),
      ...init.headers,
    },
    signal: abort.signal,
  });
  } catch (error) {
    // إلغاءٌ طلبه صاحبُ الطلب ليس انقطاعاً.
    if (outer?.aborted) throw error;
    reportOffline();
    throw new NetworkError();
  } finally {
    clearTimeout(cut);
  }
  reportOnline();

  if (response.status === 401 && retry && (await renew())) {
    return api<T>(path, options, false);
  }

  const data = await response.json().catch(() => ({}));
  // الحالةُ مع الخطأ: من يقرؤه يفرّق «جلستك انتهت» (٤٠١) من «الخادم يُعاد تشغيلُه» (٥٠٢).
  if (!response.ok) {
    throw Object.assign(new Error((data as { error?: string }).error ?? "تعذّر الاتصال"), { status: response.status });
  }
  return data as T;
}

/** يحتاجه بناءُ عناوين الملفات والخطّ الحيّ. */
export const baseUrl = BASE;

/** تجديدٌ مقصود — تستدعيه الصورة حين تُردّ بـ401. */
export const renewAccess = renew;
