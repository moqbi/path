import { NoticeBanner } from "../../components/notice-banner";
import { Spinner } from "../../components/spinner";
import { useChromePad, useEdgePad, useDuoPad } from "../../lib/pane";
import { BackChevron } from "../../components/screen-header";
import { MemoriesCard } from "../../components/memories-card";
import { TabBackdrop } from "../../components/tab-backdrop";
import { WelcomeCard } from "../../components/welcome-card";
import { InviteCard } from "../../components/invite-card";
import { WeeklyCard } from "../../components/weekly-card";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useBarSpace } from "../../components/glass-bar";
import { scrolled } from "../../lib/scrolled";
import { markSeen } from "../../lib/seen";
import { View, SectionList, Pressable, Animated, Easing, PanResponder, useWindowDimensions } from "react-native";
import { Text } from "../../components/type";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { MomentCard, SPINE_W, SpineThread } from "../../components/moment-card";
import { COVER_HEIGHT, CoverLayer } from "../../components/cover";
import { Avatar } from "../../components/avatar";
import { AthrMark } from "../../components/brand";
import { BellIcon, BookmarkIcon, ClockIcon, HomeIcon, PrivateIcon, RefreshIcon, SearchIcon, SparkIcon, StarIcon, WithIcon } from "../../components/icons";
import { openSearch } from "../../components/search-sheet";
import { WorldButton } from "../../components/world-button";
import { ComposerFan } from "../../components/composer-fan";
import { Spot } from "../../components/spot";
import { PlusEnded } from "../../components/plus-ended";
import { useCircle, useFeed, useNoteCount, useTogether, useUnreadDm, type Moment } from "../../lib/queries";
import { useSession } from "../../lib/session";
import { ar, dayLabel, membership, MONTHS, timeOfDay } from "../../lib/format";
import { useTabTop } from "../../lib/tab-top";
import { playRefresh } from "../../lib/sound";
import { LogoRefresh } from "../../components/logo-refresh";
import { NameTag } from "../../components/name-tag";
import { colors } from "../../theme/tokens";
import { DEV_FEATURES } from "../../lib/dev-features";
import { SCROLL_CLOCK_H, ScrollClock, clockMinutes } from "../../components/scroll-clock";
import { useScrollLock } from "../../lib/scroll-lock";
import { Split } from "../../components/split";
import { LIST_WINDOW } from "../../lib/list-window";
import { useGreeting } from "../../lib/greeting";

const COVER = COVER_HEIGHT;

/** أقصى ما ينزل به الغلاف، والمسافة التي يُحسب بعدها التحديث. */
const PULL_MAX = 96;
const PULL_TRIP = 62;
/** سحبةٌ خفيفة تكشف شريطَ البحث (القاعدة ٥٢٧)، وما تجاوز `PULL_TRIP` تحديث. */
const SEARCH_TRIP = 26;
/**
 * السحبُ يُقاوَم كالمطّاط (القاعدة ٣٤٢): أوّلُه يتبع الإصبع وآخرُه يثقل نحو `PULL_MAX`
 * ولا يقف عنده فجأة — الخطُّ المستقيم ثمّ الحدُّ كان يُحسّ صدمةً تحت الإصبع.
 */
const rubber = (dy: number) => (dy <= 0 ? 0 : PULL_MAX * (1 - Math.exp(-dy / 119)));

/**
 * الخط الزمني.
 *
 * الرأس ثابت — العلامة و«آثار+» والرسائل — ثم الغلاف وفيه صورتك جالسةٌ
 * على محور الخيط، ومن أسفلها ينزل الخيط إلى لحظات اليوم. واللحظات
 * وحدها تمرّ تحته.
 */
/** ما يدخل الغلافَ من الخيط (القاعدة ٣٣٤): قطعةٌ قصيرة لا عمودٌ بطوله. */
const COVER_THREAD = 22;

export function Timeline({ lens }: { lens?: { with: string } } = {}) {
  const greeting = useGreeting();
  // بجانب العمود الجانبيّ في iPhone Duo (القاعدة ٥١٤).
  const duoPad = useDuoPad();
  // المحتوى يمرّ تحت الشريط الزجاجيّ، وآخرُه يُقرأ فوقه (القاعدة ٢٢٨).
  const barSpace = useBarSpace();
  const chromePad = useChromePad(16);
  const listPad = useEdgePad(20);
  const me = useSession((s) => s.me);
  const router = useRouter();
  // حشوةُ الحافّة العليا في الرأس الداكن نفسه — انظر `components/screen-header.tsx`.
  const insets = useSafeAreaInsets();

  /*
    العدسات ثلاثٌ في الخط الزمني نفسه لا ثلاثُ صفحات: الرأس والغلاف
    والصورة تبقى، ويتبدّل ما تحتها وحده.
  */
  const params = useLocalSearchParams<{ view?: string; with?: string; from?: string }>();
  /*
    «آثارنا» مع صديقٍ بعينه شاشةٌ في المكدّس (`app/together/[id].tsx`) تُرسم بهذا المكوّن
    نفسه — **بقرار المالك** (القاعدة ٣١٤): سحبُ آبل الأصليّ من الحافّة اليمنى يُزيحها
    فيظهر تحتها ما فُتحت منه، ملفُّ الصديق أو قائمةُ «آثارنا». وعدسةٌ تتبدّل في التبويب
    نفسه لا شيءَ تحتها، فكان السحبُ يكشف صفحةً بيضاء.
  */
  const stacked = Boolean(lens);
  const view = stacked
    ? "together"
    : params.view === "private" || params.view === "together" || params.view === "saved"
      ? params.view
      : "";
  const withId = stacked ? lens!.with : "";
  // رابطٌ قديمٌ إلى العدسة بصديقٍ بعينه يُفتح شاشتَه في المكدّس فوق القائمة.
  const legacyWith = !stacked && params.view === "together" ? (params.with ?? "") : "";
  useEffect(() => {
    if (!legacyWith) return;
    router.setParams({ view: "together", with: "", from: undefined } as never);
    router.push(`/together/${legacyWith}` as never);
  }, [legacyWith, router]);

  const feed = useFeed(view === "private" || view === "saved" ? view : "");
  const together = useTogether(withId);
  const circle = useCircle();
  const unread = useUnreadDm();
  const unseen = useNoteCount().data?.unseen ?? 0;
  // العودةُ من محادثةٍ قُرئت تُعيد العدّ: الخطّ الزمنيّ لا يُفكّ من الشجرة.
  const recount = unread.refetch;
  useFocusEffect(
    useCallback(() => {
      void recount();
    }, [recount]),
  );

  const lensMoments = useMemo(
    () =>
      view === "together"
        ? (together.data?.moments ?? [])
        : (feed.data?.pages.flatMap((page) => page.moments) ?? []),
    [view, together.data, feed.data],
  );
  /*
    لحظةٌ واحدة مرّةً واحدة، والأحدثُ أوّلاً — مهما جاءت الصفحات.
    صفحتان تتداخلان بعد تحديثٍ (لحظةٌ نُشرت بين الجلبين) كانتا تُكرّران
    لحظةً بمفتاحها نفسه، ومفتاحٌ مكرّر في القائمة يُربك رسمها فتتداخل
    البطاقات ويخرج بعضها عن ترتيبه.
  */
  const moments = useMemo(() => {
    const seen = new Set<string>();
    return lensMoments
      .filter((moment) => (seen.has(moment.id) ? false : (seen.add(moment.id), true)))
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
  }, [lensMoments]);

  const friend = circle.data?.members.find((person) => person.id === withId) ?? null;
  const since = together.data?.since ? new Date(together.data.since) : null;

  // اللحظات تُجمَّع تحت فواصل الأيام، فالخط يُقرأ يوميات لا تدفّقاً.
  const days = useMemo(() => {
    const out: { title: string; data: Moment[] }[] = [];
    for (const moment of moments) {
      const label = dayLabel(new Date(moment.createdAt));
      const last = out.at(-1);
      if (last && last.title === label) last.data.push(moment);
      else out.push({ title: label, data: [moment] });
    }
    return out;
  }, [moments]);

  /*
    السحب للتحديث: الغلاف واللحظات ينزلان معاً.

    `RefreshControl` يمدّ القائمة وحدها ويرسم دوّارة النظام فوقها، فيبقى
    الغلاف ساكناً وينفصل عمّا تحته. وهنا طبقةٌ واحدة تحمل الاثنين وتنزل
    بإصبعٍ واحد، وبالإفلات تعود إلى مكانها ويدور سهمُ التحديث في الغلاف —
    وهو نفسه زرّ التحديث، فالحركة تقول أين يجلس الفعل.

    والمقاومة نصف المسافة: سحبٌ يتبع الإصبع بتمامه يُحسّ منفلتاً.
  */
  const pull = useRef(new Animated.Value(0)).current;
  /*
    الآيفون المُدار (القاعدة ٥٣٧): ارتفاعُه لا يتّسع لغلافٍ ثابت ولحظاتٍ تحته — فالتمريرُ إلى أسفل
    يرفع الغلافَ حتى يبقى منه شريطٌ (`COLLAPSE`)، والقائمةُ تصعد معه. في الوضع الأفقيّ وحده.
  */
  const win = useWindowDimensions();
  const squeezed = win.width > win.height && win.height < 600;
  const COLLAPSE = Math.round(COVER * 0.62);
  const lift = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!squeezed) lift.setValue(0);
  }, [squeezed, lift]);
  const liftUp = useRef(Animated.multiply(lift, -1)).current;
  // عقدةٌ تُبنى مرّةً (القاعدة ٣٥٠): السحبُ يجري على الخيط الأصليّ.
  const listShift = useRef(Animated.add(pull, liftUp)).current;
  const spin = useRef(new Animated.Value(0)).current;
  const atTop = useRef(true);

  /*
    ساعةُ التمرير — **بقرار المالك**: قرصٌ صغير يسار القائمة فيه ساعةٌ
    ووقتُ أعلى لحظةٍ ظاهرة، يظهر ما دام الإصبعُ يمرّر ويبهت بعده. من
    نزل في يومٍ طويل يعرف أين هو منه بلا أن يقرأ بطاقةً بطاقة.
  */
  const list = useRef<SectionList<Moment>>(null);
  // صورُ اللحظة تُسحب أفقياً: القائمةُ تقف ما دامت (`lib/scroll-lock.ts`).
  const scrollLocked = useScrollLock((state) => state.locked);
  const [clock, setClock] = useState<{ text: string; minutes: number } | null>(null);
  const clockFade = useRef(new Animated.Value(0)).current;
  // ساعةٌ تناظريّة تنزلق مع موضع التمرير (القاعدة ٣١٢) — في نسخة التطوير وحدها.
  const clockSlide = useRef(new Animated.Value(0)).current;
  const clockTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showClock = () => {
    if (clockTimer.current) clearTimeout(clockTimer.current);
    Animated.timing(clockFade, { toValue: 1, duration: 120, useNativeDriver: true }).start();
  };
  const hideClock = () => {
    if (clockTimer.current) clearTimeout(clockTimer.current);
    clockTimer.current = setTimeout(() => {
      Animated.timing(clockFade, { toValue: 0, duration: 260, useNativeDriver: true }).start();
    }, 700);
  };
  const onViewable = useRef(({ viewableItems }: { viewableItems: { item: Moment | undefined }[] }) => {
    const first = viewableItems.find((row) => row.item && "createdAt" in row.item)?.item;
    if (first) {
      const at = new Date(first.createdAt);
      setClock({ text: timeOfDay(at), minutes: clockMinutes(at) });
    }
    // وما مرّ على الشاشة يُكتب «شافها» — منه لوحةُ صاحب اللحظة.
    markSeen(viewableItems.flatMap((row) => (row.item && "createdAt" in row.item ? [row.item.id] : [])));
  }).current;

  // الضغطةُ على «اللحظات» وهو ظاهرٌ ترجع إلى أعلاه.
  useTabTop(() => list.current?.getScrollResponder()?.scrollTo({ y: 0, animated: true }));
  const [pulling, setPulling] = useState(false);
  // شريطُ البحث فوق الغلاف (القاعدة ٥٢٧): مخفيٌّ حتى سحبةٍ خفيفة، والتمريرُ إلى أسفل يُخفيه.
  const [searchShown, setSearchShown] = useState(false);
  const searchShownRef = useRef(false);
  searchShownRef.current = searchShown;
  /*
    قيمةٌ واحدة على الخيط الأصليّ تُثبّته بعد الإفلات، والسحبُ يُضاف إليها — لا نمطان يتبدّلان
    بحالة React (ظاهر/يسحب/يحدّث): التبديلُ بينهما كان يقفز بالشريط في منتصف حركته.
  */
  const held = useRef(new Animated.Value(0)).current;
  const showSearch = (on: boolean) => {
    setSearchShown(on);
    if (on) Animated.spring(held, { toValue: 1, useNativeDriver: true, speed: 16, bounciness: 5 }).start();
    else Animated.timing(held, { toValue: 0, duration: 180, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  };
  // تُبنى مرّةً لا مع كلّ رسمة (القاعدة ٣٥٠): عقدةٌ جديدةٌ والحركةُ جاريةٌ ترمش.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const { searchVis, searchOpacity, logoOpacity } = useMemo(() => {
  const searchVis = Animated.add(
    held,
    pull.interpolate({ inputRange: [4, SEARCH_TRIP], outputRange: [0, 1], extrapolate: "clamp" }),
  ).interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: "clamp" });
  // وهو ظاهرٌ يذوب قبل حدّ التحديث فيُخلي المكانَ لشعار التحديث — والسحبةُ الأولى لا تُذيبه.
  const searchOpacity = Animated.multiply(
    searchVis,
    Animated.subtract(
      1,
      Animated.multiply(
        held,
        pull.interpolate({ inputRange: [PULL_TRIP - 14, PULL_TRIP], outputRange: [0, 1], extrapolate: "clamp" }),
      ),
    ),
  );
  // وشعارُ التحديث لا يظهر مع السحبة الأولى: تلك تُنزل الشريطَ وحده.
  const logoOpacity = Animated.multiply(
    held,
    pull.interpolate({ inputRange: [8, PULL_TRIP], outputRange: [0, 1], extrapolate: "clamp" }),
  );
  return { searchVis, searchOpacity, logoOpacity };
  }, []);
  // الإصبعُ يسحب: القوسُ يدور حول علامةٍ ثابتة حتى يُفلت (القاعدة ٣٤٧).
  const [gripped, setGripped] = useState(false);

  const refreshMe = useSession((s) => s.refresh);
  const queryClient = useQueryClient();
  // والتحديث يسأل عن صاحب الشاشة أيضاً: غلافُه وإطارُه وتشارمه منه.
  const reload = () =>
    Promise.all([
      view === "together" ? together.refetch() : feed.refetch(),
      refreshMe(),
      unread.refetch(),
      // وجوهُ لحظاتي استعلامٌ مستقلّ: التحديثُ يسأله أيضاً (القاعدة ٤٣٠).
      queryClient.invalidateQueries({ queryKey: ["audience"] }),
    ]);

  /*
    `PanResponder` يُبنى مرّةً واحدة، فما يُغلق عليه يبقى من أوّل رسم.
    و`reload` يتبدّل بتبدّل العدسة — فلو أُخذ كما هو لأعاد جلب الخطّ
    العام ونحن في «آثارنا». ومرآةٌ تُحدَّث كل رسمةٍ تحلّ ذلك.
  */
  const latest = useRef(reload);
  latest.current = reload;

  const settle = () =>
    Animated.spring(pull, { toValue: 0, useNativeDriver: true, bounciness: 6, speed: 14 }).start();

  const grip = useRef(
    PanResponder.create({
      /*
        الالتقاط في طور **الهبوط** لا الصعود.

        `onMoveShouldSetPanResponder` يُسأل بعد أن تُسأل القائمة تحتنا،
        والقائمة تأخذ الإيماءة لنفسها فلا يصلنا شيء — فكان السحب لا
        يحرّك الغلاف على الجهاز وإن عمل باللمس المُصطنع في المتصفّح.
        و`…Capture` يُسأل قبلها، فنأخذها نحن.

        والشرط يبقى ضيّقاً: القائمة في أعلاها، والإصبع نازلٌ رأسياً —
        وما عدا ذلك يمرّ إلى القائمة كما كان.
      */
      onStartShouldSetPanResponderCapture: () => false,
      onMoveShouldSetPanResponderCapture: (_event, gesture) =>
        atTop.current && gesture.dy > 8 && Math.abs(gesture.dy) > Math.abs(gesture.dx) * 1.6,
      onPanResponderGrant: () => setGripped(true),
      onPanResponderMove: (_event, gesture) => {
        pull.setValue(rubber(gesture.dy));
      },
      onPanResponderRelease: (_event, gesture) => {
        setGripped(false);
        /*
          **حركتان لا واحدة** — بقرار المالك: السحبةُ الأولى تُنزل شريطَ البحث وحده
          مهما طالت، والثانية — والشريطُ ظاهر — تُحدّث. كانت السحبةُ الطويلة تفعل الاثنين.
        */
        if (DEV_FEATURES && !searchShownRef.current) {
          if (rubber(gesture.dy) >= SEARCH_TRIP) showSearch(true);
          return settle();
        }
        if (rubber(gesture.dy) < PULL_TRIP) return settle();

        setPulling(true);
        if (searchShownRef.current) showSearch(false);
        playRefresh();
        // دورةٌ كاملة تدور ما دام الجلب جارياً، ثم يعود كلُّ شيء مكانه.
        spin.setValue(0);
        const turn = Animated.loop(
          Animated.timing(spin, {
            toValue: 1,
            duration: 750,
            easing: Easing.linear,
            useNativeDriver: true,
          }),
        );
        turn.start();
        Animated.spring(pull, { toValue: PULL_TRIP, useNativeDriver: true, bounciness: 0, speed: 18 }).start();

        void Promise.resolve(latest.current()).finally(() => {
          turn.stop();
          spin.setValue(0);
          setPulling(false);
          settle();
        });
      },
      onPanResponderTerminate: () => {
        setGripped(false);
        settle();
      },
    }),
  ).current;

  if (!me) return null;

  return (
    <SafeAreaView edges={[]} style={{ flex: 1, backgroundColor: colors.ground, ...duoPad }}>
      <TabBackdrop />
      {/*
        الرأس: العلامة ثم ATHAR، و«آثار+» قبل الرسائل.

        ومقاسه مقاس `ScreenHeader` بعينه — ٥٦ ارتفاعاً، وحشوةٌ ١٦، وعلامةٌ
        ٣٢: رأسٌ أكبر في شاشةٍ واحدة يُقرأ «تطبيقاً آخر» حين ينتقل إليها.
      */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          minHeight: 56,
          ...chromePad,
          paddingTop: insets.top + 8,
          paddingBottom: 8,
          backgroundColor: colors.chrome,
          // فقاعةُ «اكتشف العالم» تتدلّى منه فوق الغلاف (القاعدة ٥٠٧).
          zIndex: 20,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          {/* «آثارنا» شاشةٌ في المكدّس: رجوعُها في طرف البداية — اليمين (القاعدة ٣٣٠). */}
          {stacked ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="رجوع"
              hitSlop={12}
              onPress={() => (router.canGoBack() ? router.back() : router.replace("/" as never))}
            >
              <BackChevron />
            </Pressable>
          ) : null}
          <AthrMark size={32} />
          <Text face="latin" style={{ color: colors.chromeInk, fontSize: 16, fontWeight: "700", letterSpacing: 2 }}>
            ATHAR
          </Text>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Spot id="header.plus">
          <Pressable
            onPress={() => router.push("/subscribe" as never)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              height: 32,
              paddingHorizontal: 12,
              borderRadius: 999,
              backgroundColor: colors.goldSoft,
              borderWidth: 1,
              borderColor: colors.goldLine,
            }}
          >
            <SparkIcon size={13} color={colors.goldInk} />
            <Text style={{ color: colors.goldInk, fontSize: 12, fontWeight: "700" }}>آثار+</Text>
          </Pressable>
          </Spot>

          {/* «اكتشف العالم» بين البحث والإشعارات (القاعدة ٥٠١) — للبالغين وحدهم، والخادمُ يحكم. */}
          {me?.worldAccess && me.worldAccess !== "minor" ? <WorldButton /> : null}

          {/*
            الإشعاراتُ أيقونةٌ هنا لا تبويب — **بقرار المالك** (القاعدة ٢٦١): شريطُ
            آبل خمسةُ تبويبات، والإشعاراتُ تُفتح فوقه. والنقطةُ لما لم يُقرأ (القاعدة ٢٣١).
          */}
          <Spot id="header.bell">
            <Pressable
              onPress={() => router.push("/notifications" as never)}
              hitSlop={6}
              accessibilityLabel="الإشعارات"
              style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,.08)" }}
            >
              <BellIcon size={20} color={colors.chromeInk} />
              {unseen > 0 ? (
                <View
                  style={{
                    position: "absolute",
                    top: 8,
                    right: 9,
                    width: 9,
                    height: 9,
                    borderRadius: 5,
                    backgroundColor: colors.live,
                    borderWidth: 1.5,
                    borderColor: colors.chrome,
                  }}
                />
              ) : null}
            </Pressable>
          </Spot>
        </View>
      </View>

      {stacked ? null : <NoticeBanner />}
      {/*
        الغلافُ واللحظات في طبقةٍ واحدة تنزل بالسحب: هما ما يتحرّك،
        والرأس والشريط السفلي ثابتان.
      */}
      <Animated.View style={{ flex: 1, overflow: squeezed ? "hidden" : "visible" }} {...grip.panHandlers}>

        {/* الغلاف: صورتك على محور الخيط، والمدّة تحت الاسم، والتحديث مقابله. */}
        {/*
          الإطارُ بارتفاعه الثابت، والصورةُ تكبر منه إلى أسفل واللحظاتُ تنزل بالتحويل وحده
          (القاعدة ٣٤٢): كان الإطارُ يطول بـ`height` فيُعاد تخطيطُ القائمة كلِّها مع كلّ
          حركة إصبع على خيط جافاسكربت — فتقطّع السحبُ. والتحويلُ على الخيط الأصليّ.
        */}
        <Animated.View style={{ height: COVER, zIndex: 2, transform: [{ translateY: liftUp }] }}>
          {/*
            السحبُ يمدّ الغلاف ولا يُنزله: كان الغلافُ واللحظات ينزلان معاً
            فيبقى فوقهما فراغٌ بلون الورق. الآن يطول الإطارُ بمقدار السحب
            وتكبر الصورةُ فيه من أعلاها — فلا يظهر شيءٌ ليس غلافاً.
          */}
          <Animated.View
            style={{
              height: COVER,
              transform: [
                {
                  translateY: pull.interpolate({
                    inputRange: [0, PULL_MAX],
                    outputRange: [0, PULL_MAX / 2],
                    extrapolate: "clamp",
                  }),
                },
                {
                  scale: pull.interpolate({
                    inputRange: [0, PULL_MAX],
                    outputRange: [1, (COVER + PULL_MAX) / COVER],
                    extrapolate: "clamp",
                  }),
                },
              ],
            }}
          >
            <CoverLayer mediaId={me.coverMediaId} themeMediaId={me.background?.coverMediaId} spec={me.background?.spec} height={COVER} x={me.coverX} y={me.coverY} zoom={me.coverZoom} />
          </Animated.View>

          {/*
            شريطُ البحث الذكيّ فوق الغلاف (القاعدة ٥٢٧) — **بقرار المالك**: مخفيٌّ، والسحبةُ الأولى
            تُظهره مع الإصبع ويثبت بالإفلات مهما طالت، والثانيةُ وهو ظاهرٌ تُحدّث وتُخفيه. والتمريرُ إلى أسفل يُخفيه. وضغطُه يفتح نافذةَ البحث.
          */}
          {DEV_FEATURES ? (
            <Animated.View
              pointerEvents={searchShown ? "auto" : "none"}
              style={{
                position: "absolute",
                top: 12,
                left: 16,
                right: 16,
                zIndex: 3,
                opacity: searchOpacity,
                transform: [
                  { translateY: searchVis.interpolate({ inputRange: [0, 1], outputRange: [-14, 0] }) },
                  { scale: searchVis.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) },
                ],
              }}
            >
              <Pressable
                accessibilityLabel="البحث الذكي"
                onPress={() => {
                  showSearch(false);
                  openSearch();
                }}
                style={{
                  height: 40,
                  borderRadius: 20,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  paddingHorizontal: 14,
                  backgroundColor: "rgba(14,26,36,.62)",
                  borderWidth: 1,
                  borderColor: "rgba(255,255,255,.16)",
                }}
              >
                <SearchIcon size={17} color="#fff" />
                <Text style={{ flex: 1, color: "rgba(255,255,255,.82)", fontSize: 14, fontWeight: "600" }}>ابحث في لحظات دائرتك…</Text>
              </Pressable>
            </Animated.View>
          ) : null}

          {/*
            الشعارُ مؤشّرُ التحديث في أعلى الغلاف (القاعدة ٣٢١): يظهر مع السحب ويبقى
            ما دام الجلب — بالسحب أو بزرّ التحديث — حيث تكون دوّارةُ النظام عادةً.
          */}
          {DEV_FEATURES ? (
            <Animated.View
              pointerEvents="none"
              style={{
                position: "absolute",
                top: 10,
                left: 0,
                right: 0,
                alignItems: "center",
                opacity: pulling ? 1 : logoOpacity,
                transform: [
                  { scale: pulling ? 1 : pull.interpolate({ inputRange: [8, PULL_TRIP], outputRange: [0.6, 1], extrapolate: "clamp" }) },
                ],
              }}
            >
              <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(14,26,36,.55)" }}>
                <LogoRefresh size={34} active={pulling || gripped} breathe={pulling} />
              </View>
            </Animated.View>
          ) : null}

          <Animated.View
            style={{
              position: "absolute",
              insetInline: 0,
              bottom: 0,
              transform: [{ translateY: pull }],
              flexDirection: "row",
              alignItems: "flex-end",
              gap: 12,
              paddingHorizontal: 20,
              paddingBottom: 16,
            }}
          >
            {/*
              **الخيطُ يدخل الغلافَ قليلاً** — **بقرار المالك** (القاعدة ٣٣٤): على محور عمود الصور نفسه
              وبلونه، قطعةٌ قصيرة من حافّة الغلاف (`COVER_THREAD`) — لا حتى منتصف الصورة.
            */}
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                bottom: 0,
                height: COVER_THREAD,
                right: 20 + SPINE_W / 2 - 1,
                width: 2,
                borderRadius: 1,
                // لونُ الخيط تحته نفسُه (`SpineThread`) — **بقرار المالك**: الأبيضُ قُرئ خطّاً آخر.
                backgroundColor: colors.groundInk,
                opacity: 0.28,
              }}
            />
            {/* ونهايتُه نقطةٌ كنقاط الأيام — **بقرار المالك**: الخيطُ يبدأ من شيء لا من فراغ. */}
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                bottom: COVER_THREAD - 4,
                right: 20 + SPINE_W / 2 - 4,
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: colors.groundInk,
                opacity: 0.45,
              }}
            />
            {/*
              زرُّ التحديث في الطرف الأيمن قبل الصورة — **بقرار المالك** —
              والصورةُ والاسم يتقدّمان يساراً بعده. فلم تعد الصورة على محور
              الخيط، فذهب وصلُ الخيط تحتها: خيطٌ ينزل من تحت زرٍّ لا يعني شيئاً.
            */}
            <Pressable
              onPress={() => {
              /*
                الضغطة كانت تجلب بلا أثرٍ يُرى: الجلب أسرع من العين، فبدا
                الزرّ معطّلاً. الآن يدور السهم ما دام الجلب جارياً — ولو
                لمحةً — وتُسمع النغمة، فيُعرف أنّه عمل.
              */
              if (pulling) return;
              playRefresh();
              setPulling(true);
              spin.setValue(0);
              const turn = Animated.loop(
                Animated.timing(spin, {
                  toValue: 1,
                  duration: 750,
                  easing: Easing.linear,
                  useNativeDriver: true,
                }),
              );
              turn.start();
              void Promise.resolve(latest.current()).finally(() => {
                turn.stop();
                spin.setValue(0);
                setPulling(false);
              });
            }}
              accessibilityLabel="تحديث الخط الزمني"
              // ٢٤×٢٤ — **بقرار المالك** (كان ٣٦ فيُقرأ أكبر من الصورة جنبه)،
              // ومساحةُ اللمس أوسعُ منه بـ`hitSlop` فلا يصغر الإصبعُ معه.
              hitSlop={12}
              style={{
                width: 24,
                height: 24,
                borderRadius: 12,
                alignItems: "center",
                justifyContent: "center",
                // قرصٌ داكن لا شفّاف: بلا درعٍ كان الأبيضُ يذوب في غلافٍ فاتح.
                backgroundColor: "rgba(14,26,36,.38)",
                marginBottom: 8,
              }}
            >
              {/*
                السهم يتبع الإصبع وهو ينزل، ثم يدور دورةً بعد دورة ما دام
                الجلب جارياً — فالحركة في مكان الفعل لا دوّارةٌ غريبة فوق
                القائمة.
              */}
              {DEV_FEATURES ? (
                // السهمُ ساكن: مؤشّرُ التحديث الشعارُ في أعلى الغلاف (القاعدة ٣٢١).
                <RefreshIcon size={14} color="#fff" />
              ) : (
              <Animated.View
                style={{
                  transform: [
                    {
                      rotate: pulling
                        ? spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] })
                        : pull.interpolate({
                            inputRange: [0, PULL_MAX],
                            outputRange: ["0deg", "270deg"],
                            extrapolate: "clamp",
                          }),
                    },
                  ],
                }}
              >
                <RefreshIcon size={14} color="#fff" />
              </Animated.View>
              )}
            </Pressable>
            <View style={{ width: SPINE_W, alignItems: "center" }}>
              <Avatar
                name={me.name}
                size={68}
                mediaId={me.avatarMediaId}
                frame={me.frame}
                charm={me.charm}
              />
            </View>

            {/*
              الاسم أبعدُ عن الصورة (`marginRight`): التشارم تجلس يسارها
              وأغلبُها خارجها (القاعدة ٥٩)، فكانت تلامس الاسم.
            */}
            <View style={{ flex: 1, paddingBottom: 6, marginRight: 10 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                {/* التحيّةُ بساعة الجهاز قبل الاسم (القاعدة ٥٢٠) — نصٌّ منفصل فلا يقلب اسمٌ لاتينيّ ترتيبَها. */}
                <Text
                  style={{
                    color: "#fff",
                    fontSize: 14,
                    fontWeight: "600",
                    textShadowColor: "rgba(14,26,36,.62)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6,
                  }}
                >
                  {greeting}
                </Text>
                <Text
                  numberOfLines={1}
                  style={{
                    flexShrink: 1,
                    color: "#fff",
                    fontSize: 14,
                    fontWeight: "600",
                    writingDirection: "auto",
                    // ظلُّ الحرف بدل إعتام الغلاف كلّه.
                    textShadowColor: "rgba(14,26,36,.62)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6,
                  }}
                >
                  {me.name}
                </Text>
                <NameTag isPlus={me.isPlus} isLite={me.isLite} tag={me.tag} size={10} userId={me.id} />
              </View>
              <Text style={{ color: "rgba(255,255,255,.92)", fontSize: 11.5, textShadowColor: "rgba(14,26,36,.62)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 }}>
                لك معانا {membership(me.createdAt)}
              </Text>
            </View>

          </Animated.View>

        </Animated.View>

        <Animated.View style={{ flex: 1, marginBottom: squeezed ? -COLLAPSE : 0, transform: [{ translateY: listShift }] }}>
        <SectionList
          ref={list}
          {...LIST_WINDOW}
          scrollEnabled={!scrollLocked}
          // حقلُ التعليق داخل القائمة: آبل تُزيح المحتوى بقدر الكيبورد وتُظهر
          // الحقلَ المركَّز فوقه، فيرى الكاتبُ ما يكتب.
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          sections={days}
          keyExtractor={(item) => item.id}
          stickySectionHeadersEnabled={false}
          onViewableItemsChanged={onViewable}
          viewabilityConfig={{ itemVisiblePercentThreshold: 30 }}
          onScrollBeginDrag={() => {
            showClock();
            scrolled();
          }}
          onScrollEndDrag={hideClock}
          onMomentumScrollBegin={showClock}
          onMomentumScrollEnd={hideClock}
          contentContainerStyle={{ ...listPad.pad, paddingBottom: barSpace + 70, flexGrow: 1 }}
          style={{ backgroundColor: colors.ground }}
          // موضعُ رأس القائمة وحده هو ما يأذن للسحب أن يلتقط الإيماءة.
          scrollEventThrottle={16}
          onScroll={(event) => {
            const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
            atTop.current = contentOffset.y <= 1;
            if (squeezed) lift.setValue(Math.max(0, Math.min(COLLAPSE, contentOffset.y)));
            if (searchShownRef.current && contentOffset.y > 24) showSearch(false);
            if (DEV_FEATURES) {
              const room = layoutMeasurement.height - SCROLL_CLOCK_H - 20 - barSpace;
              const span = Math.max(1, contentSize.height - layoutMeasurement.height);
              clockSlide.setValue(Math.max(0, Math.min(1, contentOffset.y / span)) * Math.max(0, room));
            }
          }}
          onEndReachedThreshold={0.6}
          onEndReached={() => {
            if (view === "together") return;
            if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
          }}
          renderSectionHeader={({ section }) => (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 16 }}>
              <View style={{ width: SPINE_W, alignItems: "center", justifyContent: "center", alignSelf: "stretch" }}>
                <SpineThread top={-16} bottom={-16} />
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.groundInk, opacity: 0.45 }} />
              </View>
              <Text numberOfLines={1} style={{ color: colors.groundInk2, fontSize: 15, fontWeight: "700", flexShrink: 1 }}>{section.title}</Text>
              {section === days[0] ? (
                <>
                  <View style={{ flex: 1 }} />
                  <Lenses view={view} isPlus={me.isPlus} stacked={stacked} />
                </>
              ) : null}
            </View>
          )}
          renderItem={({ item }) => (
            <MomentCard moment={item} viewerId={me.id} isPlus={me.isPlus} moderate={me.canModerate} />
          )}
          ListHeaderComponent={<View>
            {/*
              الخيطُ يصل الغلافَ بأوّل يوم (القاعدة ٣٣٤): ما بينهما من بطاقاتٍ يمرّ خلفها، ويُرى في
              الفُرَج — بلا قطعةٍ هنا كان ينقطع تحت الغلاف.
            */}
            {days.length > 0 ? <SpineThread /> : null}
            {days.length === 0 ? (
              <View style={{ flexDirection: "row", paddingVertical: 16 }}>
                <View style={{ flex: 1 }} />
                <Lenses view={view} isPlus={me.isPlus} stacked={stacked} />
              </View>
            ) : null}
            <LensHead
              view={view}
              friend={friend}
              me={me}
              count={moments.length}
              since={since}
              people={circle.data?.members ?? []}
              onPick={(id) => router.push(`/together/${id}` as never)}
              onClear={() => router.back()}
            />
            </View>}
          ListEmptyComponent={((view === "together" ? together.isLoading : feed.isLoading) ? (
              <Spinner style={{ marginTop: 50 }} color={colors.clay} />
            ) : view === "together" && !friend ? null : (
              <View style={{ marginTop: 40, borderRadius: 18, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, padding: 24 }}>
                <Text style={{ color: colors.ink, fontSize: 14, fontWeight: "700", textAlign: "center", marginBottom: 6 }}>
                  {view === "saved"
                    ? "ما حفظت شيئاً بعد"
                    : view === "private"
                    ? "ما فيه لحظات خاصة"
                    : view === "together"
                      ? "ما فيه آثار بعد"
                      : "خطك الزمني فارغ"}
                </Text>
                <Text style={{ color: colors.muted, fontSize: 12.5, textAlign: "center", lineHeight: 22 }}>
                  {view === "saved"
                    ? "اضغط علامة الحفظ أسفل أيّ لحظة لتجدها هنا."
                    : view === "private"
                    ? "عند النشر اختر «من يراها» — تصنيفاً من أصدقائك أو أشخاصاً بأعيانهم."
                    : view === "together"
                      ? "أشِر إليه في لحظة، أو تفاعل مع لحظاته — وسيبدأ الخطّ المشترك."
                      : "اضغط الزائد وانشر لحظتك الأولى، أو انتظر أحداً من أصدقائك ينشر."}
                </Text>
              </View>
            )) ?? undefined}
          ListFooterComponent={(feed.isFetchingNextPage ? (
              <Spinner style={{ paddingVertical: 18 }} color={colors.clay} />
            ) : null) ?? undefined}
        />

        {/* ساعةُ التمرير للعدسة الأولى وحدها — **بقرار المالك** (القاعدة ٣١٤). */}
        {!clock || view ? null : DEV_FEATURES ? (
          <ScrollClock text={clock.text} minutes={clock.minutes} fade={clockFade} slide={clockSlide} />
        ) : (
          <Animated.View
            pointerEvents="none"
            style={{
              position: "absolute",
              top: 10,
              left: 12,
              opacity: clockFade,
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              paddingHorizontal: 10,
              height: 28,
              borderRadius: 14,
              backgroundColor: colors.chrome,
            }}
          >
            <ClockIcon size={14} color={colors.chromeInk} />
            <Text style={{ color: colors.chromeInk, fontSize: 11.5, fontWeight: "700" }}>{clock.text}</Text>
          </Animated.View>
        )}
        </Animated.View>

      </Animated.View>

      {stacked ? null : <ComposerFan />}
      <PlusEnded />
    </SafeAreaView>
  );
}


/**
 * ما فوق اللحظات في كل عدسة.
 *
 * «الخاصة» سطرٌ يشرح ما تراه، و«آثارنا» بطاقةُ العدد بينكما — أو قائمةُ
 * الأصدقاء إن لم يُختر صاحبها بعد. ولا شرائح تحت الغلاف ولا زرّ رجوع:
 * اسم التبويب يقول أيّ عدسةٍ مفتوحة.
 */
function LensHead({
  view,
  friend,
  me,
  count,
  since,
  people,
  onPick,
  onClear,
}: {
  view: string;
  friend: { id: string; name: string; avatarMediaId: string | null; frame: { spec: string; mediaId: string | null; frameHole?: number | null } | null; charm: { spec: string; mediaId: string | null } | null } | null;
  me: { name: string; avatarMediaId: string | null };
  count: number;
  since: Date | null;
  people: { id: string; name: string; avatarMediaId: string | null; frame: { spec: string; mediaId: string | null; frameHole?: number | null } | null; charm: { spec: string; mediaId: string | null } | null }[];
  onPick: (id: string) => void;
  onClear: () => void;
}) {
  // بلا سطر شرحٍ فوق الخاصّة — **بقرار المالك** (القاعدة ٣٣٤): العينُ المشطوبة على كلّ لحظةٍ تقوله.
  if (view === "private" || view === "saved") return null;

  // العدسةُ الأولى: بطاقةُ اليوم — ذكرياتٌ ومناسباتٌ و«آثرك» (القاعدة ٢٣٥).
  // ومعها ترحيبُ الحساب الجديد (القاعدة ٢٤٦) وملخّصُ الجمعة (القاعدة ٢٤٥).
  if (view !== "together") {
    return (
      <>
        <InviteCard />
        <WelcomeCard />
        <WeeklyCard />
        <MemoriesCard />
      </>
    );
  }

  if (friend) {
    return (
      <View style={{ marginTop: 14, borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, padding: 16, alignItems: "center" }}>
        <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 8 }}>
          <Avatar name={me.name} size={44} mediaId={me.avatarMediaId} />
          <View style={{ marginRight: -12 }}>
            <Avatar
              name={friend.name}
              size={44}
              frame={friend.frame}
              charm={friend.charm}
              mediaId={friend.avatarMediaId}
            />
          </View>
        </View>

        <Text style={{ color: colors.clayInk, fontSize: 12.5, fontWeight: "600" }}>
          آثاركما المشتركة
        </Text>
        <Text style={{ color: colors.ink, fontSize: 28, marginVertical: 2 }}>{ar(count)}</Text>
        <Text style={{ color: colors.muted, fontSize: 12, textAlign: "center" }}>
          لحظة تجمعك بـ{friend.name}
          {since ? ` منذ ${MONTHS[since.getMonth()]} ${ar(since.getFullYear())}` : ""}
        </Text>

        <Pressable onPress={onClear} style={{ marginTop: 8 }}>
          <Text style={{ color: colors.clayInk, fontSize: 12, fontWeight: "600" }}>غيّر الصديق</Text>
        </Pressable>
      </View>
    );
  }

  if (people.length === 0) {
    return (
      <View style={{ marginTop: 40, borderRadius: 18, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, padding: 24 }}>
        <Text style={{ color: colors.ink, fontSize: 14, fontWeight: "700", textAlign: "center", marginBottom: 6 }}>
          ما عندك أصدقاء بعد
        </Text>
        <Text style={{ color: colors.muted, fontSize: 12.5, textAlign: "center", lineHeight: 22 }}>
          أضف صديقاً أولاً من تبويب الأصدقاء.
        </Text>
      </View>
    );
  }

  return (
    <View style={{ paddingTop: 14 }}>
      <Text style={{ color: colors.groundMuted, fontSize: 11.5, lineHeight: 19, marginBottom: 8, textAlign: "right" }}>
        اختر صاحبك لترى ما جمعكما: إشارةٌ منه أو تفاعلٌ أو تعليق.
      </Text>

      <View style={{ borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, overflow: "hidden" }}>
        {people.map((person, index) => (
          <Pressable
            key={person.id}
            onPress={() => onPick(person.id)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              padding: 12,
              borderTopWidth: index === 0 ? 0 : 1,
              borderTopColor: colors.line,
            }}
          >
            <Avatar
              name={person.name}
              size={42}
              frame={person.frame}
              charm={person.charm}
              mediaId={person.avatarMediaId}
            />
            <Text numberOfLines={1} style={{ flex: 1, color: colors.ink, fontSize: 14, fontWeight: "600", textAlign: "right" }}>
              {person.name}
            </Text>
            <Text style={{ color: colors.clayInk, fontSize: 12, fontWeight: "600" }}>آثارنا</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/**
 * العدساتُ الثلاث بجانب «اليوم» — **بقرار المالك** (القاعدة ٢٦١): كانت ضغطةً
 * مطوّلة على تبويب اللحظات، وشريطُ آبل لا ضغطةَ مطوّلة فيه. قرصٌ واحد بهيئة زرّ
 * «أرشيفي وكتاب سنتي» في «أنا»، والمفتوحةُ مضيئةٌ فيه. و«آثارنا» لغير المشترك
 * تأخذه إلى صفحة الاشتراك (القاعدة ١٥٩).
 */
function Lenses({ view, isPlus, stacked = false }: { view: string; isPlus: boolean; stacked?: boolean }) {
  const router = useRouter();
  const items = [
    { key: "", label: "اللحظات", Icon: HomeIcon },
    { key: "private", label: "الخاصة", Icon: PrivateIcon },
    { key: "saved", label: "المفضلة", Icon: BookmarkIcon },
    { key: "together", label: "آثارنا", Icon: WithIcon },
  ] as const;
  return (
    <Spot id="lens.switch">
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          height: 32,
          padding: 2,
          borderRadius: 16,
          backgroundColor: colors.goldSoft,
        }}
      >
        {items.map(({ key, label, Icon }) => {
          const on = view === key;
          return (
            <Pressable
              key={key || "all"}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityState={{ selected: on }}
              onPress={() => {
                if (on) return;
                if (key === "together" && !isPlus) {
                  router.push("/subscribe" as never);
                  return;
                }
                // من شاشة «آثارنا» في المكدّس: الرجوعُ إلى التبويب بعدسته.
                if (stacked) router.dismissTo({ pathname: "/", params: { view: key || undefined } } as never);
                else router.setParams({ view: key || undefined, with: undefined, from: undefined } as never);
              }}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                height: 28,
                paddingHorizontal: 7,
                borderRadius: 14,
                backgroundColor: on ? colors.card : "transparent",
              }}
            >
              <Icon size={13} color={on ? colors.clayInk : colors.muted} />
              {/*
                «اللحظات» و«الخاصة» باسميهما دائماً، و«المفضلة» و«آثارنا» أيقونتان إلّا مفتوحتين —
                **بقرار المالك**: أربعةُ أسماءٍ بجانب «الثلاثاء ٢٤ نوفمبر» أعرضُ من الشاشة،
                فكانت العدسةُ الخاصة (لحظاتُها أقدم وعنوانُ يومها أطول) تُزيح القائمةَ عن يسارها.
              */}
              {on || key === "" || key === "private" ? (
                <Text style={{ color: on ? colors.clayInk : colors.muted, fontSize: 12, fontWeight: "700" }}>{label}</Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </Spot>
  );
}

/** على الشاشة العريضة القائمةُ ولوحةٌ بجانبها (القاعدة ٤٦٤). */
export default function TimelineTab() {
  return (
    <Split host="index" empty="اختر لحظةً لتفتحها هنا">
      <Timeline />
    </Split>
  );
}
