import * as Sentry from "@sentry/react-native";
import PostHog from "posthog-react-native";
import * as Updates from "expo-updates";
import type { ComponentType } from "react";

/**
 * الأعطالُ والاستعمال (القاعدة ٥١٠): Sentry يقول ما سقط وأين، وPostHog أيُّ شاشةٍ تُفتح.
 *
 * **بلا بياناتٍ شخصيّة**: معرّفُ الحساب وحده يُربط بهما — لا اسمَ ولا بريدَ ولا نصَّ لحظةٍ
 * ولا رسالةٍ ولا موقع. والشاشةُ باسم مسارها لا بمعرّفاتها (`/u/[id]` لا `/u/ck…`)، وما
 * بعد «?» في عنوان طلبٍ يُحذف من آثار Sentry: فيه نصُّ البحث وإحداثيّاتُ الأماكن.
 * ولا تسجيلَ جلسات ولا التقاطَ لمسات ولا صورَ شاشة.
 *
 * المفتاحان عامّان بطبعهما (يُدمجان في كلّ تطبيق) فهما في `eas.json` وملفّات التحديث،
 * وفراغُ أحدهما يُطفئه وحده. وفي نسخة التطوير على الجهاز (`__DEV__`) لا يُرسَل شيء.
 */

const DSN = process.env.EXPO_PUBLIC_SENTRY_DSN ?? "";
const PH_KEY = process.env.EXPO_PUBLIC_POSTHOG_KEY ?? "";
const PH_HOST = process.env.EXPO_PUBLIC_POSTHOG_HOST ?? "https://us.i.posthog.com";

const on = !__DEV__;

/** يحذف ما بعد «?» و«#» من عنوان. */
function bare(url: unknown): unknown {
  return typeof url === "string" ? url.split(/[?#]/)[0] : url;
}

let started = false;

/** يُنادى مرّةً في أعلى `_layout.tsx` قبل أيّ رسم. */
export function initTelemetry(): void {
  if (started) return;
  started = true;
  if (!on || !DSN) return;
  try {
    Sentry.init({
      dsn: DSN,
      environment: Updates.channel || "production",
      sendDefaultPii: false,
      attachScreenshot: false,
      attachViewHierarchy: false,
      enableAutoSessionTracking: true,
      tracesSampleRate: 0.1,
      beforeBreadcrumb(crumb) {
        // ما يُكتب في الطرفيّة قد يحمل نصّاً كتبه المستخدم.
        if (crumb.category === "console") return null;
        if (crumb.data && "url" in crumb.data) crumb.data = { ...crumb.data, url: bare(crumb.data.url) };
        return crumb;
      },
      beforeSend(event) {
        if (event.request?.url) event.request.url = bare(event.request.url) as string;
        if (event.request) delete event.request.data;
        if (event.user) event.user = { id: event.user.id };
        return event;
      },
    });
  } catch {
    // عطلُ الأداة لا يُسقط التطبيق.
  }
}

let ph: PostHog | null = null;

function posthog(): PostHog | null {
  if (!on || !PH_KEY) return null;
  if (!ph) {
    try {
      /*
        المخزنُ في الذاكرة لا على الملفّات: مخزنُ PostHog على الملفّات (`persistence: "file"`)
        ينادي `writeAsStringAsync` القديمة، وexpo-file-system في SDK 58 يرميها خطأً مع كلّ حدث —
        فلا يُحفظ شيءٌ ويمتلئ Sentry بالخطأ نفسه (و`customStorage` لا يُستعمل مع «file»). والذاكرةُ
        تكفي لقياس الاستعمال؛ ثمنُها أنّ معرّفَ الزائر يتجدّد مع كلّ إقلاعٍ بارد — ومن دخل يُربط بمعرّفه.
      */
      ph = new PostHog(PH_KEY, {
        host: PH_HOST,
        captureNativeAppLifecycleEvents: true,
        enableSessionReplay: false,
        persistence: "memory",
      });
    } catch {
      return null;
    }
  }
  return ph;
}

/** يربط الأداتين بالحساب النشط بمعرّفه وحده، أو يفكّهما بالخروج. */
export function identify(userId: string | null): void {
  try {
    if (userId) {
      if (on && DSN) Sentry.setUser({ id: userId });
      posthog()?.identify(userId);
    } else {
      if (on && DSN) Sentry.setUser(null);
      posthog()?.reset();
    }
  } catch {
    // لا شيء.
  }
}

/** الشاشةُ باسم مسارها في الشجرة (`(tabs)/u/[id]`) لا بمعرّفاتها. */
export function screen(name: string): void {
  try {
    posthog()?.screen(name || "/");
  } catch {
    // لا شيء.
  }
}

/** يلفّ الجذر: حدودُ أعطال React ولمساتُ Sentry. */
export const wrapRoot = <P extends Record<string, unknown>>(component: ComponentType<P>) =>
  on && DSN ? Sentry.wrap(component) : component;
