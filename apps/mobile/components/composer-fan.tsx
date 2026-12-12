import { useContext, useEffect, useRef } from "react";
import { View, Pressable, Image, Animated, Easing, useWindowDimensions } from "react-native";
import { Text } from "./type";
import { useRouter } from "expo-router";
import { create } from "zustand";
import { openMoodSheet, openQuestionSheet } from "./mood-sheet";
import { openGamesSheet } from "./games-sheet";
import { playClose, playOpen } from "../lib/sound";
import { Spot } from "./spot";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { barBottom } from "./glass-bar";
import { useSideBar } from "../lib/vertical-bar";
import { colors } from "../theme/tokens";
import { DuoContext, useEdges, usePaneWidth } from "../lib/pane";

/**
 * زرّ النشر وقائمته المتطايرة — على نمط Path.
 *
 * الأصناف تنطلق من مكان الزرّ نفسه على قوس، بتأخيرٍ متدرّج يجعلها
 * تتتابع لا تظهر دفعةً واحدة. والحركة على `transform` و`opacity` وحدهما
 * فتبقى على مسار الرسم السريع.
 *
 * الزوايا تُقسَّم على عدد الأصناف لا تُكتب لكلٍّ منها: إضافة صنفٍ سابع
 * بزوايا ثابتة كانت ستُخرج أعلاها عن الشاشة أو تُلصق الأقراص.
 */
const RADIUS = 246;
const TOP = 88;
const BOTTOM = 4;
const SIZE = 56;

/**
 * قرصُ الصنف ورسمُه: الرسم ٢٨ بكسلاً — **بقرار المالك** مع رسومه الملوّنة
 * الجديدة — والقرص يلبسه بحشوةٍ لا يزيد (٤٠). قرصٌ كبيرٌ حول رسمٍ صغير
 * يترك هالةً بيضاء تُقرأ أكبر من رسمها. ويُوسَّط في مربّع الزرّ (`SIZE`)
 * فلا يتغيّر مدار القوس، ومساحةُ اللمس تبقى ٥٦ مهما صغر الرسم.
 */
const DISC = 40;
const ICON = 28;

/**
 * الزرّ: ٢٨ من الحافة اليمنى لا ٢٠.
 *
 * على الجهاز كان يكاد يلامس الحافّة — والإبهام يصل إليه وهو ملتصقٌ،
 * لكنّه يُقرأ ملصوقاً لا موضوعاً. وفي الويب يجلس داخل هيكل هاتفٍ له
 * حافّةٌ من حوله، فلا يُحسّ الفرق إلا على شاشةٍ حقيقية.
 */
const RIGHT = 28;

/**
 * ورسمُ الزرّ ٣٢ — **بقرار المالك** (كان ٢٤ فصغر عن أن يُرى زرّاً أوّلاً).
 * مربّعُه يبقى ٥٦ فلا يتغيّر مدار القوس ولا تصغر مساحةُ اللمس.
 */
const PLUS = 32;
/** هامشٌ يبقى من الحافة اليسرى حتى لا يلامس القرصُ الحافّة. */
const EDGE = 10;

/**
 * نصف قطر القوس محسوبٌ على عرض الشاشة لا مكتوباً رقماً.
 *
 * ٢٤٦ مكتوبةً تعمل على ٣٧٥ فما فوق، وتخرج على شاشةٍ ٣٢٠: أدنى الأصناف
 * زاويتُه ٤° فيمشي أفقياً بمقدار القطر كلّه تقريباً، فيقع نصفُه خارج
 * الحافة اليسرى — وهو آخرُ الأصناف، فيُضغط على فراغ. قيست فعلاً على ٣٢٠×٥٦٨.
 *
 * والحدّ من العرض وحده: أعلى الأصناف عند ٨٨° يرتفع بمقدار القطر، وهو
 * أقصرُ من أقصر شاشةٍ ندعمها (٥٦٨) بفارقٍ مريح.
 */
function radiusFor(width: number): number {
  const reach = width - RIGHT - SIZE - EDGE;
  return Math.min(RADIUS, reach / Math.cos((BOTTOM * Math.PI) / 180));
}

const ART = {
  // لحظةٌ واحدة لنصٍّ وصورٍ ومقاطع معاً (القاعدة ٥٤٢)، والألعابُ بعدها (القاعدة ٥٤١).
  post: require("../assets/composer/post.png"),
  games: require("../assets/composer/games.png"),
  place: require("../assets/composer/place.png"),
  music: require("../assets/composer/music.png"),
  mood: require("../assets/composer/mood.png"),
  question: require("../assets/composer/question.png"),
};

/**
 * حالُ القوس خارج المكوّن: الجولةُ تفتحه لتضع دائرتها على كلّ صنفٍ فيه،
 * ثمّ تُغلقه — وحالٌ محلّيّة لا يبلغها أحدٌ من خارجها.
 */
export const useFan = create<{ open: boolean }>(() => ({ open: false }));

export function ComposerFan() {
  // فوق الشريط الزجاجيّ العائم لا فوق حافّة الشاشة (القاعدة ٢٢٨).
  const insets = useSafeAreaInsets();
  // الشريطُ في جانب الشاشة على iPhone Duo: الزرُّ ينزل مكانَه ويبتعد عنه (القاعدة ٤٩٤).
  const sideBar = useSideBar();
  // وحافّةُ الشجرة كلُّها — الشريطُ وعمودُ شريط الحالة في iPhone Duo (القاعدة ٥١٤).
  const edge = useEdges();
  const duo = useContext(DuoContext);
  const router = useRouter();
  const open = useFan((state) => state.open);
  const setOpen = (next: boolean | ((was: boolean) => boolean)) =>
    useFan.setState({ open: typeof next === "function" ? next(useFan.getState().open) : next });
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(progress, {
      toValue: open ? 1 : 0,
      duration: open ? 420 : 220,
      easing: open ? Easing.bezier(0.18, 1.3, 0.42, 1) : Easing.bezier(0.4, 0, 1, 1),
      useNativeDriver: true,
    }).start();
  }, [open, progress]);

  const items = [
    // اكتب أو صوّر أو اختر: نصٌّ وحده، أو معه صورٌ ومقاطع حتى خمس (القاعدة ٥٤٢).
    { key: "post", label: "لحظة", run: () => router.push("/compose?kind=PHOTO" as never) },
    { key: "games", label: "العاب", run: openGamesSheet },
    { key: "place", label: "مكان", run: () => router.push("/compose?kind=PLACE" as never) },
    { key: "music", label: "أغنية", run: () => router.push("/compose?kind=MUSIC" as never) },
    // «مود» و«سؤال» مكانَ النوم والصحو (القاعدة ٤٨٤): نافذتان في الجذر لا شاشتان.
    { key: "mood", label: "مود", run: openMoodSheet },
    { key: "question", label: "سؤال", run: openQuestionSheet },
  ] as const;

  const screen = useWindowDimensions();
  // نصفُ القطر من عرض القائمة التي يجلس فيها الزرّ، لا من عرض الآيباد كلّه (القاعدة ٤٦٤).
  const radius = radiusFor(usePaneWidth());

  return (
    <>
      {/* غطاءٌ يعتّم الخط الزمني ويغلق القائمة عند اللمس خارجها. */}
      <Animated.View
        pointerEvents={open ? "auto" : "none"}
        style={{
          position: "absolute",
          top: -screen.height,
          left: -screen.width,
          right: -screen.width,
          bottom: -screen.height,
          backgroundColor: "rgba(14,26,36,.86)",
          opacity: progress,
        }}
      >
        <Pressable
          style={{ flex: 1 }}
          onPress={() => {
            playClose();
            setOpen(false);
          }}
        />
      </Animated.View>

      <View
        // الزرّ على اليمين كما في الويب، والأصناف تطير يساراً — وزواياه
        // محسوبةٌ على ذلك (القاعدة ٨).
        style={{
          position: "absolute",
          right: RIGHT + edge.right + duo.right,
          bottom: barBottom(insets.bottom) + (sideBar ? 0 : 62) + 14,
          width: SIZE,
          height: SIZE,
        }}
        pointerEvents="box-none"
      >
        {items.map((item, index) => {
          // الأوّل في الأعلى والأخير في الأسفل، وما بينهما بالتساوي.
          const angle = TOP - ((TOP - BOTTOM) * index) / (items.length - 1);
          const radians = (angle * Math.PI) / 180;
          const x = -Math.cos(radians) * radius;
          const y = -Math.sin(radians) * radius;

          return (
            <Animated.View
              key={item.key}
              pointerEvents={open ? "auto" : "none"}
              style={{
                position: "absolute",
                width: SIZE,
                height: SIZE,
                opacity: progress,
                transform: [
                  { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, x] }) },
                  { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [0, y] }) },
                  { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }) },
                ],
              }}
            >
              <Spot id={`fan.${item.key}`}>
              <Pressable
                accessibilityLabel={item.label}
                onPress={() => {
                  setOpen(false);
                  item.run();
                }}
                style={{
                  width: DISC,
                  height: DISC,
                  marginTop: (SIZE - DISC) / 2,
                  marginLeft: (SIZE - DISC) / 2,
                  borderRadius: DISC / 2,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: colors.card,
                  borderWidth: 1,
                  borderColor: colors.line,
                }}
              >
                {/* الرسم صورةٌ لا خطّ: تُستبدل من `assets/composer` وحدها. */}
                <Image
                  source={ART[item.key]}
                  style={{ width: ICON, height: ICON }}
                  resizeMode="contain"
                />
              </Pressable>
              </Spot>
            </Animated.View>
          );
        })}

        <Pressable
          accessibilityLabel={open ? "إغلاق" : "لحظة جديدة"}
          onPress={() => {
            // الفتح صوتٌ والإغلاق صوتٌ آخر — الأذن تقول أيّهما وقع.
            setOpen((v) => {
              if (v) playClose();
              else playOpen();
              return !v;
            });
          }}
          style={{
            width: SIZE,
            height: SIZE,
            borderRadius: SIZE / 2,
            alignItems: "center",
            justifyContent: "center",
            /*
               الزرّ رسمٌ في `assets/composer/plus.png` لا خطٌّ في الكود:
               قرصٌ ملوّن برأسه، فلا قرصَ داكنٌ تحته يُقرأ حلقةً حوله.
            */
          }}
        >
          <Animated.View
            style={{
              transform: [
                {
                  rotate: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: ["0deg", "135deg"],
                  }),
                },
              ],
            }}
          >
            {/* هدفُ الجولة: تضع دائرتها على الزائد نفسه. */}
            <Spot id="compose">
              <Image
                source={require("../assets/composer/plus.png")}
                style={{ width: PLUS, height: PLUS }}
                resizeMode="contain"
              />
            </Spot>
          </Animated.View>
        </Pressable>
      </View>
    </>
  );
}
