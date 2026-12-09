import { useMemo, useRef, useState } from "react";
import { Animated, PanResponder, Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { MediaImage } from "./media-image";
import { viewPhoto } from "./photo-viewer";
import { viewVideo } from "./video-viewer";
import { PlayIcon } from "./icons";
import { PHOTO_RATIO } from "./photo-frame";
import { Text } from "./type";
import { ar } from "../lib/format";
import { lockScroll } from "../lib/scroll-lock";

/**
 * صورُ اللحظة تُقلَّب يميناً ويساراً (القاعدة ٣٤٣) — **بقرار المالك**، خمسٌ على الأكثر.
 *
 * بلا `ScrollView` أفقيّ: تمريرُه في جذرٍ من اليمين يقلب الإزاحةَ على آبل مرّةً وعلى
 * أندرويد مرّةً، فالصفحةُ الأولى قد تبدأ من غير طرفها. فالصفحاتُ مكدّسةٌ في مكانٍ واحد
 * وكلٌّ منها مزاحةٌ بفرق رقمها عن الموضع الحاليّ — والتاليةُ في اليسار كقراءة العربية،
 * فالسحبُ يميناً يأتي بها. والتحويلُ على الخيط الأصليّ.
 * الأولى بموضعها الذي ضبطه صاحبُها، وما بعدها من الوسط. والضغطُ يفتح الصورة المعروضة.
 */
export function PhotoCarousel({
  ids,
  position,
  positions,
  style,
  radius = 14,
  ratio,
  videos,
}: {
  /** مقطعٌ في موضع كلّ صفحة (القاعدة ٥٤٢) — والصفحةُ صورةُ غلافه بزرّ تشغيل. */
  videos?: (string | null)[];
  /** نسبةُ إطار لحظة آثار+ (القاعدة ٤٧٤) — نسبةُ أولاها، وبلاها نسبةُ البطاقة. */
  ratio?: number | null;
  ids: string[];
  position?: { x: number; y: number };
  /** موضعُ كلّ صورةٍ كما ضبطه صاحبُها (القاعدة ٣٤٨) — وبلاه الأولى بـ`position` وما بعدها الوسط. */
  positions?: ({ x: number; y: number } | undefined)[];
  style?: StyleProp<ViewStyle>;
  radius?: number;
}) {
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const pos = useRef(new Animated.Value(0)).current;
  const now = useRef({ index: 0, width: 0, count: ids.length }).current;
  now.width = width;
  now.count = ids.length;

  const go = (target: number) => {
    const next = Math.max(0, Math.min(now.count - 1, target));
    now.index = next;
    setIndex(next);
    Animated.spring(pos, { toValue: next, useNativeDriver: true, bounciness: 0, speed: 16 }).start();
  };

  /*
    إزاحةُ كلّ صفحةٍ عقدةٌ تُبنى مرّةً لعرضها: كانت تُبنى مع كلّ رسمة، و`setIndex` يرسم
    والنابضُ يجري على الخيط الأصليّ — فتُفصل العقدةُ القديمة وتُوصل الجديدة في منتصف
    الحركة، فترمش الصورةُ أو تقفز إطاراً (القاعدة ٣٥٠).
  */
  const shifts = useMemo(
    () => ids.map((_, at) => Animated.multiply(Animated.add(pos, -at), width)),
    [ids.length, width, pos], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // عددٌ تغيّر (لحظةٌ عُدّلت) والموضعُ خلف آخرها: يرجع إلى ما بقي.
  const shown = Math.min(index, ids.length - 1);
  if (now.index > ids.length - 1) {
    now.index = Math.max(0, ids.length - 1);
    pos.setValue(now.index);
  }

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.4,
      onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.6,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        // سحبةٌ تبدأ والنابضُ ما زال يجري: تبدأ من حيث هو لا تقفز إلى آخره.
        pos.stopAnimation();
        // والقائمةُ تقف ما دامت الصورُ تُسحب: الصورُ وحدها تتحرّك لا الصفحة.
        lockScroll(true);
      },
      onPanResponderMove: (_, g) => {
        if (!now.width) return;
        const raw = now.index + g.dx / now.width;
        // مقاومةٌ خلف الطرفين: تُحسّ الحافّة ولا تُعبر.
        const edge = raw < 0 ? raw * 0.3 : raw > now.count - 1 ? now.count - 1 + (raw - now.count + 1) * 0.3 : raw;
        pos.setValue(edge);
      },
      onPanResponderRelease: (_, g) => {
        lockScroll(false);
        const step = g.dx / Math.max(1, now.width);
        const flick = Math.abs(g.vx) > 0.35 ? Math.sign(g.vx) : 0;
        const moved = Math.abs(step) > 0.25 ? Math.sign(step) : flick;
        go(now.index + moved);
      },
      onPanResponderTerminate: () => {
        lockScroll(false);
        go(now.index);
      },
    }),
  ).current;

  return (
    <View
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={[{ width: "100%", aspectRatio: ratio ?? PHOTO_RATIO, borderRadius: radius, overflow: "hidden" }, style]}
      {...pan.panHandlers}
    >
      {width
        ? ids.map((id, at) => (
            <Animated.View
              key={id}
              style={{
                position: "absolute",
                top: 0,
                bottom: 0,
                left: 0,
                width,
                transform: [{ translateX: shifts[at] ?? 0 }],
              }}
            >
              <MediaImage
                mediaId={id}
                position={positions?.[at] ?? (at === 0 ? position : undefined)}
                style={{ width: "100%", height: "100%" }}
              />
              {videos?.[at] ? (
                <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, alignItems: "center", justifyContent: "center" }}>
                  <View style={{ width: 58, height: 58, borderRadius: 29, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(14,26,36,.62)", paddingLeft: 3 }}>
                    <PlayIcon size={24} color="#fff" />
                  </View>
                </View>
              ) : null}
            </Animated.View>
          ))
        : null}
      {/*
        ضغطةٌ واحدةٌ فوق الصفحات كلّها تفتح المعروضةَ الآن (`now.index`): كانت كلُّ صفحةٍ تحمل
        زرَّها والصفحاتُ مكدّسةٌ في مكانٍ واحد، فتأخذ الضغطةَ غيرُ التي تُرى.
      */}
      <Pressable
        accessibilityLabel={videos?.[shown] ? `شغّل المقطع ${ar(shown + 1)}` : `افتح الصورة ${ar(shown + 1)}`}
        onPress={() => {
          const video = videos?.[now.index];
          if (video) return viewVideo(video);
          // الصورُ وحدها تُقلَّب في نافذتها — غلافُ المقطع ليس صورةً من اللحظة.
          const photos = ids.filter((_, at) => !videos?.[at]);
          viewPhoto(ids[now.index] ?? ids[0], photos);
        }}
        style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
      />

      <View pointerEvents="none" style={{ position: "absolute", top: 10, right: 10, paddingHorizontal: 8, height: 22, borderRadius: 11, justifyContent: "center", backgroundColor: "rgba(14,26,36,.55)" }}>
        <Text style={{ color: "#fff", fontSize: 11, fontWeight: "700" }}>
          {ar(shown + 1)}/{ar(ids.length)}
        </Text>
      </View>
      <View pointerEvents="none" style={{ position: "absolute", bottom: 10, left: 0, right: 0, flexDirection: "row", justifyContent: "center", gap: 5 }}>
        {ids.map((id, at) => (
          <View
            key={id}
            style={{
              width: at === shown ? 16 : 6,
              height: 6,
              borderRadius: 3,
              backgroundColor: at === shown ? "#fff" : "rgba(255,255,255,.55)",
            }}
          />
        ))}
      </View>
    </View>
  );
}
