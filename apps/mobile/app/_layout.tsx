import { Spinner } from "../components/spinner";
import { useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { Animated, AppState, Appearance, I18nManager, Platform, View, StyleSheet, useWindowDimensions } from "react-native";
import { MediaImage } from "../components/media-image";
import { enableLegacyHeaderAppearance, Stack, usePathname, useRouter, useSegments } from "expo-router";
import { setCurrentPath, shakeX } from "../lib/shake";
import * as Notifications from "expo-notifications";
import { onPush, type PushData } from "../lib/push-open";
import { enablePush } from "../lib/push";
import { SafeAreaInsetsContext, SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { BleedContext, DuoContext, EdgeContext, SideContext, useEdges } from "../lib/pane";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import {
  IBMPlexSansArabic_400Regular,
  IBMPlexSansArabic_500Medium,
  IBMPlexSansArabic_600SemiBold,
  IBMPlexSansArabic_700Bold,
} from "@expo-google-fonts/ibm-plex-sans-arabic";
import { Tajawal_400Regular, Tajawal_700Bold } from "@expo-google-fonts/tajawal";
import { Montserrat_500Medium, Montserrat_700Bold } from "@expo-google-fonts/montserrat";
import { useSession } from "../lib/session";
import { useShareIn } from "../lib/share-in";
import { useQuickActions } from "../lib/quick-actions";
import { claimSavedInviter, watchInviteLinks } from "../lib/invite-ref";
import { primeAccess } from "../lib/api";
import { markFirstSeen, useRatePrompt } from "../lib/rate";
import { watchCity } from "../lib/arrive";
import { Suspended } from "../components/suspended";
import { PhotoViewer } from "../components/photo-viewer";
import { VideoViewer } from "../components/video-viewer";
import { PlaceVisitors } from "../components/place-visitors";
import { ReactSheet } from "../components/react-sheet";
import { EditSheet } from "../components/edit-sheet";
import { ShareMomentSheet } from "../components/share-moment-sheet";
import { MoodSheet } from "../components/mood-sheet";
import { GamesSheet } from "../components/games-sheet";
import { AddSheet, openAddSheet } from "../components/add-sheet";
import { SearchSheet } from "../components/search-sheet";
import { InterestsSheet } from "../components/interests-sheet";
import { GameStatsSheet } from "../components/game-stats-sheet";
import { BadgeSheet } from "../components/badge-sheet";
import { FacesSheet } from "../components/faces";
import { CommentReactSheet } from "../components/comment-react-sheet";
import { AccountsSheet, SwitchToast } from "../components/accounts-sheet";
import { DEV_FEATURES } from "../lib/dev-features";
import { OfflineBanner } from "../components/offline-banner";
import { isNetworkError } from "../lib/network";
import { CreateSheet, NoteSheet } from "../components/note-sheet";
import { openNote } from "../lib/status-notes";
import { Tour } from "../components/tour";
import { applyTheme, colors, themeStore, veil } from "../theme/tokens";
import { dismissOpen } from "../lib/swipe-open";
import { Launch, UpdateWait, useLaunch } from "../components/launch";
import { useFreshUpdate, useResumeUpdate } from "../lib/fresh-update";
import { StorePromo } from "../components/store-promo";
import { BroadcastCard, openBroadcast } from "../components/broadcast-card";
import { RateCard } from "../components/rate-card";
import { UpdatePrompt } from "../components/update-prompt";
import { checkHuaweiUpdate } from "../lib/huawei";
import { identify, initTelemetry, screen, wrapRoot } from "../lib/telemetry";

// الأعطالُ والاستعمال قبل أوّل رسم (القاعدة ٥١٠).
initTelemetry();

// رؤوسُ المكدّس كما كانت قبل SDK 58 (القاعدة ٤٠١): رأسُ آبل ٢٦ الشفّافُ الجديد يعلو الشاشة
// وإن كانت رؤوسُنا مرسومةً بأيدينا — فلا يقع شيءٌ تحته ولا يأخذ ضغطةً من أزرارها.
enableLegacyHeaderAppearance();

/*
  شريطُ آبل داكن — **بقرار المالك** (القاعدة ٢٦١): زجاجُه يتبع مظهرَ التطبيق، و`app.json`
  يثبّته فاتحاً. فيُقلب المظهرُ داكناً هنا (`overrideUserInterfaceStyle`) بلا بناء،
  وشاشاتُنا بألوانٍ مكتوبة لا تتبعه — يتبعه ما يرسمه النظام: الشريطُ والكيبوردُ
  ونوافذُ التنبيه وشريطُ الحالة. وأندرويد على شريطه المرسوم فلا يُمسّ.
*/
if (Platform.OS === "ios") Appearance.setColorScheme?.("dark");

/**
 * العربية من اليمين — قراراً لا إعداداً، وفي البيئات الثلاث معاً.
 *
 * آثار عربيّ الواجهة كلها، فالاتجاه يُفرض ولا يُترك للغة الجهاز: من
 * جهازُه بالإنجليزية يفتح تطبيقاً عربياً، لا تطبيقاً عربياً مقلوباً.
 *
 * وثلاثة أبواب لا باب واحد:
 * - `I18nManager` للجهاز، ويحتاج إعادة تشغيلٍ أولى لتُقلب الشاشة.
 * - `direction: "rtl"` على جذر الشجرة: يقلبها فوراً بلا انتظار إعادة
 *   التشغيل، وهو ما يقرؤه Yoga في الترتيب.
 * - `dir="rtl"` على المستند في معاينة الويب: `I18nManager` هناك قشرةٌ
 *   فارغة (`isRTL` ثابتٌ على false في react-native-web)، فبدونها تُرسم
 *   المعاينة يساراً-يميناً بينما الجهاز يمينٌ-يسار — وهذا ما كان يجعل
 *   كل صفٍّ يُكتب معكوساً (`row-reverse`) ليبدو صحيحاً في المعاينة
 *   وينقلب على الجهاز.
 * وشريط التبويبات يتبع هذه الأبواب نفسها: أصنافه في حاويةٍ داخلية
 * (`flexDirection: row`) لا نملك نمطها، فلا يُقلب بنمطٍ نمرّره — يُقلب
 * باتجاه المستند على الويب وبـ`I18nManager` على الجهاز.
 *
 * **و`left`/`right` تبقى يساراً ويميناً** (`swapLeftAndRightInRTL(false)`):
 * React Native يقلب الاثنين — ومعهما `textAlign` — من نفسه حين يكون
 * الاتجاه من اليمين، وهذا قلبٌ ثانٍ فوق قلب Yoga. والشجرة كلّها مكتوبةٌ
 * على مقاس الويب، حيث `right: 20` في نمطٍ على جذرٍ `rtl` يمينٌ حقيقيّ لا
 * يُقلب. فبالقلب التلقائي طار زرّ النشر إلى اليسار وطارت أصنافه معه خارج
 * الشاشة (فلا يظهر إلا واحد)، وطار بابا العدسات، وانزاح نصّ «تعديل
 * الملف» و«إكسسواراتي» و«الخصوصية» إلى اليسار.
 *
 * وإطفاؤه هنا لا في كل ملفّ: البديل كتابة `start`/`end` في ستّين موضعاً،
 * وهي لا تعني شيئاً في معاينة الويب فينفرط ما بين البيئتين.
 */
I18nManager.allowRTL(true);
I18nManager.forceRTL(true);
// `react-native-web` قشرةٌ ناقصة: لا `swapLeftAndRightInRTL` فيها أصلاً،
// ونداؤُها هناك يرمي قبل أن يُضبط اتجاه المستند في السطر التالي — فتسقط
// المعاينة كلّها. والقلب لا يوجد على الويب فلا شيء يُطفأ.
I18nManager.swapLeftAndRightInRTL?.(false);

if (Platform.OS === "web" && typeof document !== "undefined") {
  document.documentElement.dir = "rtl";
  document.documentElement.lang = "ar";
}

const client = new QueryClient({
  defaultOptions: {
    queries: {
      // شبكةُ الجوّال تتقطّع: محاولةٌ واحدة إضافية تكفي، والمزيد يُبقي
      // الشاشة دوّارةً بلا خبر. وفشلُ الشبكة يوقف الاستعلامَ حتى يعود
      // الاتصال (`onlineManager` ← `lib/network.ts`) فيُستأنف وحده (القاعدة ٣٢١).
      retry: (count, error) => (isNetworkError(error) ? count < 3 : count < 1),
      retryDelay: (count) => Math.min(1000 * 2 ** count, 8000),
      staleTime: 30_000,
      refetchOnWindowFocus: false,
    },
  },
});

function Gate() {
  const { me, ready, restore } = useSession();
  const segments = useSegments();
  const router = useRouter();

  // ما شُورك من الاستديو أو يوتيوب يفتح شاشةَ النشر جاهزةً به (القاعدة ٣٠٦).
  useShareIn(Boolean(me));

  // اختصاراتُ الضغط المطوّل على الأيقونة تفتح شاشةَ النشر بنوعها (القاعدة ٣٧٠).
  useQuickActions(Boolean(me));

  // طلبُ التقييم بعد خمس دقائق من التسجيل ثمّ كلَّ أربعة أشهر (القاعدة ١٠٤ب).
  useRatePrompt(me?.createdAt);

  // رابطُ ملفٍّ فُتح قبل التسجيل يقول من دعاه (القاعدة ٢٤٣).
  useEffect(() => watchInviteLinks(), []);

  useEffect(() => {
    void primeAccess().then(restore);
    // ختمُ أوّل فتحٍ لطلب التقييم: يُكتب مرّةً ولا يزيد (`lib/rate.ts`).
    void markFirstSeen();
  }, [restore]);

  /*
    تبديلُ الحساب (القاعدة ٣١٦): ما في الذاكرة من استعلاماتٍ للحساب السابق —
    خطُّه وأصدقاؤه ومحادثاتُه — يُمحى، وإلّا رُسم لحظةً تحت اسم الآخر.
  */
  // الأداتان على الحساب النشط بمعرّفه وحده، وتتبدّلان معه (القاعدة ٥١٠).
  useEffect(() => {
    let current = useSession.getState().me?.id ?? null;
    identify(current);
    return useSession.subscribe((state) => {
      const id = state.me?.id ?? null;
      if (id !== current) identify((current = id));
    });
  }, []);

  useEffect(() => {
    let last = useSession.getState().me?.id ?? null;
    // اشتراكٌ في المخزن لا أثرٌ بعد الرسم: يجري لحظةَ يتبدّل الحساب قبل أن يُرسم
    // بشيءٍ من الأوّل. و`resetQueries` لا `clear`: الأخيرةُ تمحو الذاكرة وتترك
    // الشاشاتِ المركّبة على ما في أيديها بلا جلب — فكان محتوى الحساب الثاني
    // لا ينزل حتى يُسحب للتحديث. الأولى تُفرغ وتُعيد جلبَ المركّب في الحال.
    return useSession.subscribe((state) => {
      const id = state.me?.id ?? null;
      if (last && id && last !== id) {
        void client.cancelQueries();
        void client.resetQueries();
      }
      if (id) last = id;
    });
  }, []);

  useEffect(() => {
    if (!ready) return;
    const inApp = segments[0] === "(tabs)" || segments[0] === "m" || segments[0] === "u";
    if (!me && inApp) router.replace("/login");
    /*
      الاهتماماتُ بعد الدخول (القاعدة ٣٧٤): من لم يخترها ولم يتخطّها يُؤخذ إليها —
      و«تم تسجيل الدخول بـ…» لمن جاء من شاشة الدخول وحده. وخادمٌ قديمٌ لا يرسل
      الحقل (`undefined`) فلا يُؤخذ أحدٌ إلى شاشةٍ لا تُحفظ.
    */
    const pickInterests = Boolean(me) && me?.interestsAt === null;
    if (me && segments[0] === "login") router.replace(pickInterests ? "/interests?welcome=1" : "/");
    else if (pickInterests && inApp) router.replace("/interests");
  }, [me, ready, segments, router]);

  /*
    التنبيهات تُسجَّل بعد الدخول لا عند الإقلاع: إذنٌ يُطلب قبل أن
    يُعطى المستخدمُ شيئاً يُرفض بلا تفكير — ورفضُه في آبل لا يُسأل بعده
    ثانيةً (كإذن الموقع، القاعدة ٦٨).
  */
  useEffect(() => {
    if (!me) return;
    void enablePush();
    // ومن دخل وفي جهازه رابطُ داعٍ يُربط به — الخادمُ يقبله لحسابٍ جديد وحده.
    void claimSavedInviter();
  }, [me?.id]);

  /*
    وفتحُ التطبيق في مدينةٍ أخرى يكتب لحظةَ الوصول — بلا أن يُطلب إذنٌ
    من أجلها، وبلا خدمةٍ تعمل في الخلفيّة.
  */
  useEffect(() => {
    if (!me) return;
    return watchCity();
  }, [me?.id]);

  /*
    والعودةُ من الخلفيّة تسأل عن صاحب الجلسة: اشتراكٌ انتهى وهو مغلق،
    أو صنفٌ أُهدي إليه، يُرى حين يعود لا حين يُغلق التطبيق ويفتحه.
  */
  useEffect(() => {
    if (!me) return;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void useSession.getState().refresh();
    });
    return () => sub.remove();
  }, [me?.id]);

  /*
    وجلسةٌ تبقى مفتوحةً بلا خلفيّةٍ ولا إغلاق لا تسمع بانتهاء اشتراكها:
    الخادم يطفئ `isPlus` بكنسٍ كل خمس دقائق (القاعدة ١٤٩)، فمن انتهى
    اشتراكه وتطبيقُه مفتوحٌ أمامه يبقى يرى النجمة ووسم «داعم» ومزايا
    آثار+ كلَّها حتى يُغلق التطبيق ويعيد فتحه — والوسمُ خصوصاً يُقرأ
    كذباً بعد الانتهاء. فتُسأل الجلسةُ من نفسها كلَّ خمس دقائق أيضاً.
  */
  useEffect(() => {
    if (!me) return;
    const timer = setInterval(() => void useSession.getState().refresh(), 5 * 60 * 1000);
    return () => clearInterval(timer);
  }, [me?.id]);

  /*
    الثيم يُلبَس هنا: ألوانُ الحساب تُكتب في `colors` فتتبدّل الشجرة
    كلّها (القاعدة ٧٢). و`useSyncExternalStore` يُعيد بناءها حين
    تتبدّل — والمكوّنات تقرأ المرجع نفسه فلا تعرف أنّ شيئاً جرى.
  */
  const skin = useSyncExternalStore(themeStore.subscribe, themeStore.get, themeStore.get);
  const backdrop = me?.background?.mediaId ?? null;
  useEffect(() => {
    applyTheme(me?.background?.palette ?? null, Boolean(backdrop));
  }, [me?.background?.palette, backdrop]);

  /*
    وضغطةُ التنبيه تفتح موضعَه: رسالةً أو لحظةً أو الأصدقاء. ومن فتح
    تنبيهاً ووجد نفسه في الخط الزمنيّ يسأل «أين ما نبّهني؟».
  */
  useEffect(() => {
    const open = (response: Notifications.NotificationResponse) =>
      route(response.notification.request.content.data as PushData | undefined);
    const route = (data: PushData | undefined) => {
      const path = data?.path;
      // تنبيهُ المشرف (القاعدة ٣٦٣): بطاقتُه في الجذر، ومسارُه «/» لجوّالٍ لا يعرفها.
      if (typeof data?.broadcast === "string") {
        openBroadcast(data.broadcast);
        return;
      }
      // «من حولك» نافذةٌ في الجذر لا شاشة (القاعدة ٢٨٢): تُفتح على الرادار مباشرةً.
      if (path === "/nearby") openAddSheet("near");
      // جرسُ النوت (القاعدة ٣١٩): النوتُ نافذةٌ في الجذر لا شاشة.
      else if (typeof path === "string" && path.startsWith("/notes/")) {
        void client.invalidateQueries({ queryKey: ["statusNotes"] });
        openNote(path.slice("/notes/".length));
      }
      // جرسُ الصباح (القاعدة ٢٩٠): البطاقةُ قبله فارغةٌ ومخبّأة، فتُسأل من جديد.
      else if (path === "/") {
        void client.invalidateQueries({ queryKey: ["memories"] });
        void client.invalidateQueries({ queryKey: ["weekly"] });
        router.push(path as never);
      }
      else if (typeof path === "string" && path.startsWith("/")) router.push(path as never);
    };
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    // تنبيهُ هواوي يأتي رابطاً لا ضغطةً على `expo-notifications` (القاعدة ٤٤٦).
    const offHw = onPush(route);
    /*
      وتطبيقٌ مغلقٌ يُفتح بالضغطة نفسها: المستمعُ يُركَّب بعدها فلا يسمعها، فتُقرأ
      آخرُ ضغطةٍ ثمّ تُمسح — وإلّا أعادت فتحَ موضعها مع كلّ إقلاع.
    */
    void Notifications.getLastNotificationResponseAsync()
      .then((last) => {
        if (!last) return;
        open(last);
        return Notifications.clearLastNotificationResponseAsync();
      })
      .catch(() => {});
    return () => {
      sub.remove();
      offHw();
    };
  }, [router]);

  /*
    والتنبيهُ الواصل والتطبيقُ مفتوح يجلب ما نبّه عليه في الحال: المحادثةُ
    تُجلب كلّ ثماني ثوانٍ، فكانت الرسالةُ تظهر في الشريط ثمّ في المحادثة
    بعدها. و«dm» يجمع المحادثات وشارتها والمجموعات.
  */
  useEffect(() => {
    const sub = Notifications.addNotificationReceivedListener((notification) => {
      const path = notification.request.content.data?.path;
      if (typeof path !== "string") return;
      if (path.startsWith("/dm/") || path.startsWith("/group/")) {
        void client.invalidateQueries({ queryKey: ["dm"] });
      } else if (path.startsWith("/m/")) {
        void client.invalidateQueries({ queryKey: ["moment", path.slice(3)] });
        // حركةُ الخصم في لعبة (القاعدة ٥٤٤): تُجلب ساعةَ يصل «دورك» لا مع السؤال التالي.
        void client.invalidateQueries({ queryKey: ["game", path.slice(3)] });
        void client.invalidateQueries({ queryKey: ["feed"] });
        void client.invalidateQueries({ queryKey: ["me", "moments"] });
      }
      else if (path === "/") {
        void client.invalidateQueries({ queryKey: ["memories"] });
        void client.invalidateQueries({ queryKey: ["weekly"] });
      }
      void client.invalidateQueries({ queryKey: ["notes"] });
    });
    return () => sub.remove();
  }, []);

  /*
    الموقوف مؤقّتاً يرى سبب وقفه لا تطبيقاً يردّ خطأً مع كل ضغطة.

    والفحص هنا لا في كل شاشة: الحقل يأتي مع `/v1/me` أصلاً، فلا
    استعلامَ زائد — وشرطٌ واحد في الجذر أوثق من ثلاثين شرطاً موزّعة
    يُنسى أحدها.
  */
  const held =
    me?.suspendedUntil && new Date(me.suspendedUntil) > new Date() ? me.suspendedUntil : null;
  if (held) return <Suspended until={held} reason={me?.suspendedReason ?? null} />;

  // قبل أن نعرف: لا شاشةَ دخولٍ تومض لمن هو داخلٌ أصلاً.
  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.groundSolid }}>
        <Spinner color={colors.clay} />
      </View>
    );
  }

  /*
    مكدّسٌ لا `Slot`.

    `Slot` يعرض الشاشة الحاليّة بلا تاريخ: `canGoBack()` يردّ «لا» دائماً،
    فكلُّ رجوعٍ كان يسقط على الوجهة المكتوبة في الرأس — ومعظمها «/» —
    فيرجع من أيّ شاشةٍ إلى اللحظات لا إلى ما قبلها. والمكدّس يحفظ الطريق،
    ومعه تعمل إيماءةُ الرجوع من الحافة وزرُّ الرجوع في أندرويد.
  */
  return (
    <>
    {/*
      صورةُ الثيم خلف الشاشات كلّها وفوقها حجابٌ من أرضيته (٧٠٪) — كما تُلبَس
      على `.shell` في الويب (القاعدة ٤٧). والشاشاتُ تُرسم على `colors.ground`
      الشفّافة حين تكون صورة، فتُرى من تحتها.
    */}
    {backdrop ? (
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <MediaImage mediaId={backdrop} style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: veil() }]} />
      </View>
    ) : null}
    <Stack
      // مفتاحُ الثيم: تبديلُه يُعيد بناء المكدّس بألوانه الجديدة.
      key={skin}
      // الشاشةُ العاديّة تُحشى بحافّتَي الآيفون المُدار (القاعدة ٤٦٨).
      screenLayout={({ route, children }) => <EdgeScreen route={route}>{children}</EdgeScreen>}
      screenOptions={{
        headerShown: false,
        /*
          الرجوعُ بالسحب من الحافّة في كل شاشة مكدّس (القاعدة ٢١٧) — صريحٌ هنا
          لا متروكٌ لافتراضٍ يختلف بين إصدار وآخر. والسحبُ من وسط الشاشة لا:
          يتنازع وصفوفَ السحب في المحادثات والتعليقات (القاعدة ٢١٣).
        */
        gestureEnabled: true,
        fullScreenGestureEnabled: false,
        /*
          الاتجاه يُعاد فرضُه على حاوية كل شاشة.

          الجذر يحمله، لكنّ الوراثة لم تصل إلى كل شجرةٍ على الجهاز: صفوف
          `flexWrap` في «إكسسواراتي» كانت ترتصّ من اليسار، ونصوصٌ معها —
          والمعاينة على الويب تعرضها صحيحة، فلا يُكشف إلا على جهاز.
          وتكراره هنا لا يضرّ حيث وصلت الوراثة، ويحسمها حيث لم تصل.
        */
        contentStyle: { backgroundColor: colors.ground, direction: "rtl" },
      }}
    >
      {/*
        القصةُ طبقةٌ شفّافة فوق ما قبلها: سحبُها إلى أسفل يكشف الشاشةَ التي
        فُتحت منها تحتها — شاشةٌ عاديّة تحتها أرضيةٌ مصمتة لا شيء.
      */}
      <Stack.Screen
        name="stories/[id]"
        options={{
          presentation: "transparentModal",
          animation: "fade",
          contentStyle: { backgroundColor: "transparent", direction: "rtl" },
        }}
      />
      {/* النوتُ الجديدة تصعد من الأسفل فوق ما قبلها (القاعدة ٢٦٩). */}
      {/* الاهتماماتُ تظهر بذوبانٍ بعد الدخول (القاعدة ٣٧٤). */}
      <Stack.Screen name="interests" options={{ animation: "fade" }} />
      {/*
        النشرُ نافذةٌ تطفو فوق ما فُتحت منه لا صفحة (القاعدة ٤٩٩) — كالمود والسؤال. ولا سحبَ
        يُغلقها: الإغلاقُ بـ«×» أو بالضغط خارجها، ويسأل إن كان فيها ما يضيع.
      */}
      {/* اللحظةُ نافذةٌ تصعد فوق ما فُتحت منه (القاعدة ٥٢٥)، وسحبُها إلى أسفل يُغلقها. */}
      <Stack.Screen
        name="m/[id]"
        options={{
          presentation: "transparentModal",
          animation: "slide_from_bottom",
          contentStyle: { backgroundColor: "transparent", direction: "rtl" },
        }}
      />
      <Stack.Screen
        name="compose"
        options={{
          presentation: "transparentModal",
          animation: "fade",
          gestureEnabled: false,
          contentStyle: { backgroundColor: "transparent", direction: "rtl" },
        }}
      />
      <Stack.Screen name="note/new" options={{ presentation: "fullScreenModal", animation: "slide_from_bottom" }} />
      {/* والقصّةُ الجديدة كاميرا بملء الشاشة تصعد كذلك (القاعدة ٢٧٠). */}
      <Stack.Screen name="stories/new" options={{ presentation: "fullScreenModal", animation: "slide_from_bottom", gestureEnabled: false }} />
      {/*
        والكاميرا كذلك: تُفتح فوق نافذة النشر، وما يُدفع فوق نافذةٍ تعرضه آبل نافذةً تُسحب إلى أسفل —
        فكان سحبُ الإضاءة العموديّ يُغلقها. نافذةٌ بملء الشاشة لا تُسحب، والإغلاقُ بـ«×».
      */}
      <Stack.Screen name="camera" options={{ presentation: "fullScreenModal", animation: "slide_from_bottom", gestureEnabled: false }} />
      {/* الطاولةُ بملء الشاشة (القاعدة ٥٤٥) شاشةٌ في المكدّس لا نافذة — فالسحبُ من الحافّة يُرجعها كأيّ شاشة. */}
      {/* لعبةٌ لا صفحة (القاعدة ٥٦١): لا رجوعَ بالسحب — الخروجُ بزرّها ويُسأل عنه وسط الجولة */}
      <Stack.Screen name="game/[id]" options={{ gestureEnabled: false, fullScreenGestureEnabled: false }} />
    </Stack>
    <PathWatch />
    {/* نافذةُ الصورة هنا لا في البطاقة: لا جدَّ لها يلتقط سحبتها. */}
    <PhotoViewer />
    <VideoViewer />
    {/* «من كان هنا» لصاحب لحظة المكان — في الجذر للسبب نفسه. */}
    <PlaceVisitors />
    {/* ولوحةُ التفاعل نافذةٌ زجاجيّة كذلك (القاعدة ٢٤٧). */}
    <ReactSheet />
    <EditSheet />
    <ShareMomentSheet />
    <MoodSheet />
    <GamesSheet />
    <AddSheet />
    <SearchSheet />
    <InterestsSheet />
    <GameStatsSheet />
    <BadgeSheet />
    <FacesSheet />
    <CommentReactSheet />
    <AccountsSheet />
    <SwitchToast />
    {/* «ما فيه اتصال» زجاجٌ في أعلى الشاشة (القاعدة ٣٢١). */}
    {DEV_FEATURES ? <OfflineBanner /> : null}
    {/* النوت ونافذةُ «قصة أو نوت» — في الجذر للسبب نفسه (القاعدة ٢٦٩). */}
    <NoteSheet />
    <CreateSheet />
    {/* الجولةُ طبقةٌ فوق المكدّس كلّه، لمن دخل وحده. */}
    {me ? <Tour key={me.id} /> : null}
    {/* بطاقةُ إعلان الصنف — بعد الجولة لا معها (القاعدة ٢٦٧). */}
    {me ? <StorePromo key={`promo-${me.id}`} /> : null}
    {/* وبطاقةُ تنبيه المشرف فوقهما: فُتحت بضغطةٍ قصدها صاحبُها (القاعدة ٣٦٣). */}
    {me ? <BroadcastCard /> : null}
    {me ? <RateCard /> : null}
    {me ? <UpdatePrompt /> : null}
    </>
  );
}

function RootLayout() {
  /*
    خطوط العلامة قبل أوّل حرف.

    بلا هذا يرسم أندرويد بـRoboto وآبل بـSF Pro، فيخرج التطبيق بثلاثة
    وجوهٍ على ثلاث شاشات — والعلامةُ لا تُترك لخطٍّ يختاره الجهاز.
    والأوزان مذكورةٌ بأعيانها: كلُّ وزنٍ ملفٌّ وعائلةٌ مستقلّة، وما لا
    يُحمَّل هنا يسقط نصّه إلى خطّ النظام (`theme/fonts.ts`).

    والفشل (`error`) لا يحبس الشاشة: خطٌّ لم يُفكّ خيرٌ منه تطبيقٌ لا
    يُفتح — يُرسم بخطّ النظام ويُقرأ.
  */
  const [fontsReady, fontsError] = useFonts({
    IBMPlexSansArabic_400Regular,
    IBMPlexSansArabic_500Medium,
    IBMPlexSansArabic_600SemiBold,
    IBMPlexSansArabic_700Bold,
    Tajawal_400Regular,
    Tajawal_700Bold,
    Montserrat_500Medium,
    Montserrat_700Bold,
  });

  /*
    شاشةُ الانطلاق المتحرّكة فوق كل شيء — حتى فوق انتظار الخطوط — فلا
    يومض بين شاشة النظام وبينها ورقٌ فارغ. والتطبيقُ يُحمَّل تحتها.
  */
  const [launching, endLaunch] = useLaunch();
  // ومعها سؤالُ التحديث: ما دام جارياً تبقى الشاشةُ الداكنة فوق التطبيق (القاعدة ٢٧٥).
  const updating = useFreshUpdate();
  useResumeUpdate();
  // فحصُ AppGallery بعد شاشة الانطلاق — قبل الدخول وبعده (القاعدة ٤٥٥).
  useEffect(() => {
    if (!launching) checkHuaweiUpdate();
  }, [launching]);
  // تحت الحركة لا بعدها: حين تذوب الحركةُ تنكشف الأرضُ الداكنة لا التطبيقُ لحظةً ثمّ يُقطع.
  const intro = (
    <>
      {updating ? <UpdateWait /> : null}
      {launching ? <Launch onDone={endLaunch} /> : null}
    </>
  );

  // وفي موضعٍ ثابتٍ من الشجرة: لو تبدّل أبوه حين تجهز الخطوط لبدأت الحركةُ من أوّلها.
  return (
    <View style={{ flex: 1 }}>
      {!fontsReady && !fontsError ? (
        <View style={{ flex: 1, backgroundColor: colors.groundSolid }} />
      ) : (
        <App />
      )}
      {intro}
    </View>
  );
}

/** يكتب المسارَ الظاهر لـ`go()` فلا تُفتح الشاشةُ فوق نفسها (القاعدة ٤٩٩). */
function PathWatch() {
  const path = usePathname();
  useEffect(() => setCurrentPath(path), [path]);
  // الشاشةُ باسمها في الشجرة لا بمعرّفاتها (القاعدة ٥١٠).
  const segments = useSegments();
  const name = segments.join("/");
  useEffect(() => screen(name), [name]);
  return null;
}

function App() {
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={client}>
        {/*
          لمسةٌ خارج صفٍّ مسحوبٍ مفتوح تطويه (القاعدة ٢١٣). في طور الالتقاط
          لأنّ الجذر أوّلُ من يُسأل، ويردّ «لا» دائماً فلا يأخذ اللمسة من أحد.
        */}
        <View
          style={{ flex: 1, direction: "rtl" }}
          onStartShouldSetResponderCapture={(event) => {
            dismissOpen(event.nativeEvent.pageX, event.nativeEvent.pageY);
            return false;
          }}
        >
          {/* الهزّةُ تُحرّك ما على الشاشة كلَّه (القاعدة ٤٩٩). */}
          <Animated.View style={{ flex: 1, transform: [{ translateX: shakeX }] }}>
            <SideSafe>
              <Gate />
            </SideSafe>
          </Animated.View>
        </View>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

/**
 * الآيفونُ المُدار يضع حسّاسَ الكاميرا على حافّةٍ جانبيّة، والآيبادُ لا (القاعدة ٤٦٨).
 * **لا هامشَ حول التطبيق كلّه** — **بقرار المالك**: شريطان بلون الرأس على الجانبين كانا
 * يُقرآن فراغاً في كلّ شاشةٍ وحول الخريطة. فالخلفيّاتُ والرؤوسُ والأغلفةُ والخرائطُ تصل
 * الحافّة، وما يُقرأ ويُلمس يبتعد عنها: الحافّتان في `EdgeContext`، والشاشةُ العاديّة
 * تُحشى بهما في المكدّس (`EdgeScreen`)، وما يرسم نفسَه بملء الشاشة يقرؤهما بنفسه.
 * **والأعلى ١٢ على الأقلّ**: آبل تُخفي شريطَ الحالة في الآيفون المُدار فيصير الهامشُ
 * صفراً، فكان الرأسُ لاصقاً بأعلى الشاشة وأقراصُه تُقرأ أكبرَ منه.
 * والشجرةُ واحدةٌ في الاتجاهين: فرعٌ يتبدّل بالدوران يُعيد بناء التطبيق فتضيع حالُه.
 */
function SideSafe({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  /*
    **والمحتوى لا يبتعد عن الحافّتين** — **بقرار المالك** (القاعدة ٤٧٠): كان يبتعد بقدر حسّاس
    الكاميرا (نحو ٦٠) فبقيت العناصرُ في مكانها والفراغُ داخل الشاشة لا خارجها. فالحافّتان
    صفرٌ والآليّةُ باقيةٌ إن احتيج إليها: ما يُقرأ يبدأ من حشوته المعتادة (١٦–٢٠).
  */
  // والمُدارُ أعلاه ٢٠ لا ١٢ (القاعدة ٤٧١): الشعارُ وأقراصُ الرأس كانت لاصقةً بأعلى الشاشة.
  const { width, height } = useWindowDimensions();
  /*
    **إلّا الشاشةَ القائمة** — **بقرار المالك** (القاعدة ٥١٤): الآيفونُ والآيبادُ قائمَين بلا هامشٍ
    جانبيّ أصلاً، ومن له هامشٌ فيها فهو iPhone Duo مطويّاً — شريطُ الحالة والتبويباتُ عمودٌ في جانب
    الشاشة. فالشاشاتُ **بجانب العمود لا تحته** (`DuoContext`): كلُّ شاشةٍ تُحشى بحشوةٍ حقيقيّة بلون
    الأرضيّة فيأخذ زجاجُ الشريط لونَها. **والجذرُ نفسُه لا يُحشى**: الشريطُ يجلس في حافّة متحكّم
    التبويبات، فحشوُ ما يحمله أدخلَ الشريطَ إلى الشاشة فوق المحتوى. والمُدارُ على القاعدة ٤٧٠.
  */
  const portrait = height >= width;
  const padLeft = portrait ? Math.round(insets.left) : 0;
  const padRight = portrait ? Math.round(insets.right) : 0;
  const duo = useMemo(
    () => (padLeft || padRight ? { left: padLeft, right: padRight } : NO_SIDES),
    [padLeft, padRight],
  );
  const minTop = width > height ? 20 : 12;
  // وما حُشي لا يُحشى ثانيةً تحته.
  const adjusted = useMemo(
    () => ({
      ...insets,
      top: Math.max(insets.top, minTop),
      left: padLeft ? 0 : insets.left,
      right: padRight ? 0 : insets.right,
    }),
    [insets, minTop, padLeft, padRight],
  );
  return (
    <SafeAreaInsetsContext.Provider value={adjusted}>
      <SideContext.Provider value={padLeft + padRight}>
        <DuoContext.Provider value={duo}>
          <EdgeContext.Provider value={NO_SIDES}>{children}</EdgeContext.Provider>
        </DuoContext.Provider>
      </SideContext.Provider>
    </SafeAreaInsetsContext.Provider>
  );
}

/**
 * ما يرسم نفسَه بملء الشاشة ويبتعد عن الحافّتين بنفسه (القاعدة ٤٦٨) — وما سواه يُحشى
 * هنا بهما، ورأسُه يخرج إليهما بهامشٍ سالب (`BleedContext`).
 */
const FULL_BLEED = new Set([
  "(tabs)",
  "u/[id]",
  "m/[id]",
  "dm/[id]",
  "together/[id]",
  "map",
  "world",
  "me/hall/[year]",
  "login",
  "interests",
  "note/new",
  "compose",
  "recap/[year]",
  "stories/[id]",
  "stories/new",
  "camera",
  "game/[id]",
]);

function EdgeScreen({ route, children }: { route: { name: string }; children: ReactNode }) {
  const edges = useEdges();
  const duo = useContext(DuoContext);
  const full = FULL_BLEED.has(route.name);
  // iPhone Duo مطويّاً: الشاشةُ بجانب العمود (القاعدة ٥١٤) — والتبويباتُ تحشو كلٌّ شاشتَها بنفسها.
  if ((duo.left || duo.right) && route.name !== "(tabs)") {
    return (
      <View
        style={{ flex: 1, paddingLeft: duo.left, paddingRight: duo.right, backgroundColor: colors.groundSolid }}
      >
        {/* ما حُشي هنا لا يُحشى ثانيةً — «آثارنا» تقرأ `Timeline` الذي يحشو نفسَه في التبويب. */}
        <DuoContext.Provider value={NO_SIDES}>{children}</DuoContext.Provider>
      </View>
    );
  }
  return (
    <BleedContext.Provider value={full ? NO_SIDES : edges}>
      <EdgeContext.Provider value={full ? edges : NO_SIDES}>
        <View style={{ flex: 1, paddingLeft: full ? 0 : edges.left, paddingRight: full ? 0 : edges.right }}>
          {children}
        </View>
      </EdgeContext.Provider>
    </BleedContext.Provider>
  );
}
const NO_SIDES = { left: 0, right: 0 };

export default wrapRoot(RootLayout);
