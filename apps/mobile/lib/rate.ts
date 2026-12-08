import { useEffect } from "react";
import { Platform } from "react-native";
import * as StoreReview from "expo-store-review";
import { getItem, setItem } from "./store";
import { fetchNotices } from "./notices";
import { showRateCard } from "../components/rate-card";

/**
 * طلبُ التقييم في المتجرين.
 *
 * ونافذةُ النظام لا شاشةٌ نرسمها: آبل تمنع أن نسأل «أعجبك التطبيق؟»
 * ثمّ نوجّه من قال نعم وحده إلى التقييم — وهذا سببُ ردٍّ في المراجعة.
 * و`requestReview` تعرض نافذة المتجر نفسها، **ولا نعرف أظهرها النظام
 * أم لا**: آبل تسمح بثلاث مرّاتٍ في السنة وتبتلع ما زاد بصمت. فالشروط
 * هنا احتياطٌ فوق احتياط، لا استبدالٌ لحدّها.
 *
 * **وأوّلُ سؤالٍ بعد خمس دقائق من التسجيل** — **بقرار المالك**، ونقضاً لـ«أسبوعٌ وثلاثُ لحظات»
 * في القاعدة ١٠٤ب: يُعدّ من `createdAt` الحساب لا من أوّل فتحٍ على الجهاز، ويُسأل والتطبيقُ
 * مفتوح (`useRatePrompt`) أو بعد نشر لحظةٍ إن حلّ موعدُه. **وما بعده كلَّ أربعة أشهر**: آبل تعرض
 * النافذةَ ثلاثاً في السنة على الأكثر وتبتلع ما زاد، وقوقل وهواوي يحدّانها بأنفسهما — فلا يُطلب
 * أكثرُ ممّا يُعرض.
 *
 * والفشل يُبتلع كلّه: سؤالٌ لم يُعرض لا يُعطّل نشراً تمّ.
 */
const FIRST_SEEN = "athar.rate.first";
const ASKED_AT = "athar.rate.asked";

const DAY = 86_400_000;
/** خمسُ دقائق بعد التسجيل، وأربعةُ أشهر بين سؤالٍ وسؤال. */
const FIRST_AFTER = 5 * 60_000;
const AGAIN_DAYS = 120;

const num = async (key: string): Promise<number> => {
  const raw = await getItem(key);
  const value = Number(raw);
  return Number.isFinite(value) ? value : 0;
};

/** يُنادى عند الإقلاع: يختم أوّل مرّةٍ فُتح فيها التطبيق ولا يزيد. */
export async function markFirstSeen(): Promise<void> {
  try {
    if (!(await getItem(FIRST_SEEN))) await setItem(FIRST_SEEN, String(Date.now()));
  } catch {
    // ختمٌ لم يُكتب يؤجّل السؤال لا أكثر.
  }
}

/** متى يحلّ السؤالُ التالي لهذا الحساب — `null` إن لم يُعرف تاريخُ تسجيله. */
async function dueAt(createdAt: string | null | undefined): Promise<number | null> {
  const asked = await num(ASKED_AT);
  if (asked) return asked + AGAIN_DAYS * DAY;
  const born = createdAt ? Date.parse(createdAt) : NaN;
  return Number.isFinite(born) ? born + FIRST_AFTER : null;
}

/** يسأل الآن إن حلّ الموعد. */
async function askIfDue(createdAt: string | null | undefined): Promise<void> {
  // الويب معاينةُ تطويرٍ لا متجرَ لها.
  if (Platform.OS === "web") return;
  try {
    const due = await dueAt(createdAt);
    if (due === null || Date.now() < due) return;

    // `hasAction` تقول إنّ للجهاز وجهةً أصلاً — محاكٍ بلا متجرٍ ليس له.
    if (!(await StoreReview.isAvailableAsync())) return;
    if (!(await StoreReview.hasAction())) return;

    // والختمُ يُكتب قبل الطلب: نافذةٌ ابتلعها النظام لا تُعاد غداً.
    await setItem(ASKED_AT, String(Date.now()));
    // بطاقةُ اللوحة إن فُعّلت (القاعدة ٥٣٢)، وزرُّها يطلب النافذةَ نفسها — وإلّا النافذةُ وحدها.
    const card = (await fetchNotices())?.rate;
    if (card) return showRateCard(card);
    await StoreReview.requestReview();
  } catch {
    // سؤالٌ لم يُعرض لا يُعطّل ما قبله.
  }
}

/** بعد نشر لحظة — يُسأل إن حلّ موعدُه. */
export async function maybeAskToRate(createdAt?: string | null): Promise<void> {
  await askIfDue(createdAt);
}

/**
 * يسأل والتطبيقُ مفتوح حين يحلّ الموعد: بعد خمس دقائق من التسجيل، ثمّ كلَّ أربعة أشهر.
 * موعدٌ أبعدُ من ساعةٍ لا يُنتظر بمؤقّت — الإقلاعُ القادم يحسبه من جديد.
 */
export function useRatePrompt(createdAt: string | null | undefined): void {
  useEffect(() => {
    if (!createdAt || Platform.OS === "web") return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let alive = true;
    void dueAt(createdAt).then((due) => {
      if (!alive || due === null) return;
      const wait = due - Date.now();
      if (wait > 60 * 60_000) return;
      timer = setTimeout(() => void askIfDue(createdAt), Math.max(1500, wait));
    });
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [createdAt]);
}
