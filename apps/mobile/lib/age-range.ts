import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";
import { api } from "./api";
import { getItem, setItem } from "./store";

/**
 * نطاقُ العمر من آبل (Declared Age Range — القاعدة ٥١١).
 *
 * يُسأل عند فتح «اكتشف العالم» — العمرُ يعني شيئاً هناك وحده — مرّةً لكلّ حسابٍ كلَّ ستّة
 * أشهر: من رفض لا تُعاد عليه النافذةُ غداً. والختمُ يُكتب **قبل** السؤال (كطلب التقييم —
 * القاعدة ١٠٤ب): نافذةٌ ابتلعها النظام لا تُعاد في الفتح التالي.
 *
 * والوحدةُ **اختياريّة** (القاعدة ١٢٤): بناءٌ بلاها، أو iOS قبل ٢٦، أو أندرويد، لا يسأل شيئاً
 * ويبقى تاريخُ الميلاد وحده. والخادمُ يحكم: النطاقُ يُغلق ولا يفتح.
 */
type Result =
  | { status: "sharing"; low?: number; high?: number; declaration: string }
  | { status: "declined" | "unavailable" | "error"; message?: string };

type Native = { request(): Promise<Result> };
const native = Platform.OS === "ios" ? requireOptionalNativeModule<Native>("AgeRange") : null;

const ASK_EVERY = 180 * 86_400_000;
const key = (userId: string) => `athr.agerange.${userId}`;

export const ageRangeAvailable = native != null;

/** يسأل إن حان وقتُه؛ يردّ `true` إن كُتب شيءٌ على الخادم فيُعاد جلبُ الحال. */
export async function askAgeRange(userId: string): Promise<boolean> {
  if (!native) return false;
  try {
    const last = Number((await getItem(key(userId))) ?? 0);
    if (last && Date.now() - last < ASK_EVERY) return false;
    await setItem(key(userId), String(Date.now()));
    const result = await native.request();
    if (result.status !== "sharing") return false;
    await api("/v1/me/age-range", {
      method: "PUT",
      body: JSON.stringify({
        low: result.low ?? null,
        high: result.high ?? null,
        declaration: result.declaration,
      }),
    });
    return true;
  } catch {
    return false;
  }
}
