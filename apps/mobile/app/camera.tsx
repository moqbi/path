import { Spinner } from "../components/spinner";
import { useEffect, useState } from "react";
import { View, Pressable, Image } from "react-native";
import { Text } from "../components/type";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import Svg, { Circle, Path } from "react-native-svg";
import { STORY_SECONDS } from "@athar/shared";
import { CloseIcon } from "../components/icons";
import { keepShot } from "../lib/capture";
import { ar } from "../lib/format";
import { StoryVideo } from "../components/story-video";
import { useStage } from "../lib/stage";
import { RotateHint } from "../components/rotate-hint";
import { colors } from "../theme/tokens";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { CameraStage, GridMark, HdrMark, LensChips, PermissionAsk, useCameraRig } from "../components/camera-tools";

/**
 * الكاميرا داخل التطبيق لا كاميرا النظام.
 *
 * كاميرا النظام تخرج بالمستخدم من التطبيق وترجعه بصورةٍ جاهزة: لا معاينة
 * ولا فلاتر ولا قرار «أعيدها». وتطبيقُ لحظاتٍ يصوّر من الألبوم وحده ناقصٌ
 * في جوهره — اللحظة تُلتقط حين تقع لا حين تُستخرج من الأرشيف.
 *
 * وهي شاشةٌ واحدة تخدم الثلاثة: لحظة صورة، وقصة صورة، وقصة فيديو.
 * تفتحها الشاشةُ الطالبة بـ`mode`، وتضع اللقطة في `lib/capture` وترجع —
 * فالشاشة الطالبة تحتفظ بحالتها ولا تُستبدَل.
 */
type Mode = "picture" | "video";

export default function Camera() {
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string; seconds?: string; square?: string }>();
  const mode: Mode = params.mode === "video" ? "video" : "picture";
  /*
    لحظةُ الصورة مربّعة (القاعدة ٥١٩)، فالمعاينةُ مربّعةٌ من أوّلها — ما يُرى في الكاميرا هو
    ما يُنشر، لا شاشةٌ كاملة تُقصّ بعد التصوير.
  */
  // والفيديو كذلك (القاعدة ٥٣٣): الخادمُ يقصّه مربّعاً من وسطه، فالكاميرا تُريه كما سيُنشر.
  // و٣:٤ قائماً لا مربّعاً (القاعدة ٥٣٨) — **بقرار المالك**، كإطار كاميرا الجوّال نفسها.
  // والمعلَمةُ باسمها القديم `square`: تعني «إطارَ اللحظة» لا شكلاً بعينه.
  const square = params.square === "1";
  const limit = Number(params.seconds) > 0 ? Number(params.seconds) : STORY_SECONDS;

  const rig = useCameraRig({ mode, limit });
  const [shot, setShot] = useState<null | {
    uri: string;
    mime: string;
    width: number;
    height: number;
    video: boolean;
    seconds: number;
  }>(null);

  // الصوتُ جزءٌ من المقطع: يُطلب إذنُه حين تُفتح كاميرا الفيديو لا عند أوّل ضغطة.
  useEffect(() => {
    if (mode === "video" && rig.micPermission.canRequestPermission) void rig.micPermission.requestPermission();
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

  const screen = useStage();
  const frameW = screen.width;
  const frameH = Math.round(screen.width * (4 / 3));

  // آيفون مُدار لا يتّسع للغالق والمعاينة (القاعدة ٤٦٨).
  if (screen.cramped) return <RotateHint onClose={() => router.back()} />;

  if (!rig.permission.hasPermission) {
    return <PermissionAsk rig={rig} what="لحظتك" backLabel="رجوع" onBack={() => router.back()} />;
  }

  if (!rig.device) {
    return (
      <View style={{ flex: 1, backgroundColor: "#000", alignItems: "center", justifyContent: "center" }}>
        <Spinner color="#fff" />
      </View>
    );
  }

  async function press() {
    const next = mode === "video" ? await rig.roll() : await rig.shoot();
    if (!next) return;
    setShot(next.video ? next : await settle(next, square));
  }

  /* المعاينة: لا تُرسَل لقطةٌ لم يرها صاحبها (كقاعدة القصة ٩٦). */
  if (shot) {
    return (
      <View style={{ flex: 1, backgroundColor: "#000" }}>
        {shot.video ? (
          /* المقطع يُشغَّل ويُعاد — لا سطرٌ يصفه على شاشةٍ سوداء. */
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <StoryVideo
              source={shot.uri}
              local
              width={screen.width}
              height={square ? frameH : screen.height * 0.78}
              cover={square}
              loop
            />
            <Text style={{ color: "rgba(255,255,255,.75)", fontSize: 12.5, marginTop: 8 }}>
              {ar(shot.seconds)} ثانية
            </Text>
          </View>
        ) : (
          <View style={{ flex: 1, justifyContent: "center" }}>
            <Image
              source={{ uri: shot.uri }}
              style={square ? { width: frameW, height: frameH } : { flex: 1 }}
              resizeMode={square ? "cover" : "contain"}
            />
          </View>
        )}

        <SafeAreaView edges={["bottom"]}>
          <View style={{ flexDirection: "row", gap: 12, padding: 20 }}>
            <Pressable
              onPress={() => setShot(null)}
              style={{ flex: 1, height: 52, borderRadius: 14, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(255,255,255,.35)" }}
            >
              <Text style={{ color: "#fff", fontSize: 14.5, fontWeight: "600" }}>أعِدها</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                keepShot(shot);
                router.back();
              }}
              style={{ flex: 1, height: 52, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.clay }}
            >
              <Text style={{ color: colors.onBrand, fontSize: 14.5, fontWeight: "700" }}>استخدمها</Text>
            </Pressable>
          </View>
        </SafeAreaView>
      </View>
    );
  }

  const left = Math.max(0, limit - rig.elapsed);

  return (
    <View style={{ flex: 1, backgroundColor: "#000" }}>
      {square ? (
        <View style={{ flex: 1, justifyContent: "center" }}>
          <View style={{ width: frameW, height: frameH, overflow: "hidden" }}>
            <CameraStage rig={rig} />
          </View>
        </View>
      ) : (
        <CameraStage rig={rig} />
      )}

      {/* الإغلاق والفلاش في الأعلى، والتصوير والتبديل في الأسفل. */}
      <SafeAreaView edges={["top"]} style={{ position: "absolute", top: 0, left: 0, right: 0 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingTop: 8 }}>
          <Pressable accessibilityLabel="إغلاق" onPress={() => router.back()} hitSlop={12} style={disc}>
            <CloseIcon size={20} color="#fff" />
          </Pressable>

          {mode === "video" && rig.recording ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.live }}>
              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: "#fff" }} />
              <Text style={{ color: "#fff", fontSize: 12.5, fontWeight: "700" }}>{ar(left)}</Text>
            </View>
          ) : null}

          <View style={{ flexDirection: "row", gap: 10 }}>
            {rig.hdr != null ? (
              <Pressable accessibilityLabel="HDR" onPress={rig.toggleHdr} hitSlop={8} style={disc}>
                <HdrMark on={rig.hdr} />
              </Pressable>
            ) : null}
            <Pressable accessibilityLabel="الشبكة" onPress={rig.toggleGrid} hitSlop={8} style={disc}>
              <GridMark on={rig.grid} />
            </Pressable>
            <Pressable
              accessibilityLabel="الفلاش"
              onPress={rig.cycleFlash}
              hitSlop={8}
              style={disc}
            >
              <FlashMark mode={rig.flash} />
            </Pressable>
          </View>
        </View>
      </SafeAreaView>

      <SafeAreaView edges={["bottom"]} style={{ position: "absolute", bottom: 0, left: 0, right: 0 }}>
        {/* العدساتُ فوق الغالق كما في كاميرا الجوّال، وضغطُ الرقم يعيد إلى «١×». */}
        <View style={{ marginBottom: 14 }}>
          <LensChips chips={rig.chips} />
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 36, paddingBottom: 26 }}>
          <View style={{ width: 46 }} />

          {/*
            زرّ التصوير قرصٌ أبيض بحلقةٍ حوله — يُعرف بلا تعليم. وفي
            الفيديو يصير مربّعاً أحمر وهو يسجّل: الشكل يقول «اضغط لتقف».
          */}
          <Pressable
            accessibilityLabel={mode === "video" ? (rig.recording ? "أوقف التسجيل" : "سجّل") : "صوّر"}
            disabled={rig.busy}
            /*
              بلا مؤثّرٍ هنا: كان `tap()` يُسمِع نغمةَ فتح قوس النشر نفسها،
              فيُسمع الغالق زرَّ الزائد. والنظامُ يُسمع غالقَه بنفسه في آبل،
              وثلاثُ نغماتٍ لثلاثة أفعال (القاعدة ٣٦) لا رابعة مستعارة.
            */
            onPress={() => void press()}
            style={{ width: 78, height: 78, borderRadius: 39, borderWidth: 3, borderColor: "rgba(255,255,255,.9)", alignItems: "center", justifyContent: "center" }}
          >
            <View
              style={{
                width: rig.recording ? 30 : 62,
                height: rig.recording ? 30 : 62,
                borderRadius: rig.recording ? 7 : 31,
                backgroundColor: rig.recording ? colors.live : "#fff",
                opacity: rig.busy || !rig.ready ? 0.5 : 1,
              }}
            />
          </Pressable>

          <Pressable
            accessibilityLabel="بدّل الكاميرا"
            disabled={rig.recording}
            onPress={rig.flip}
            style={[disc, { opacity: rig.recording ? 0.4 : 1 }]}
          >
            <FlipMark />
          </Pressable>
        </View>

        {mode === "video" ? (
          <Text style={{ color: "rgba(255,255,255,.7)", fontSize: 11.5, textAlign: "center", paddingBottom: 14 }}>
            حتى {ar(limit)} ثانية
          </Text>
        ) : null}
      </SafeAreaView>

    </View>
  );
}

/**
 * اللقطةُ كما خرجت من الحسّاس اثنا عشر ميغابكسل: عرضُها في المعاينة ثمّ في محرّر النشر ثمّ
 * تصغيرُها للرفع ثلاثُ نسخٍ مفكوكة في الذاكرة — وعلى جوّالٍ قديم يقتل النظامُ التطبيقَ بلا خطأ.
 * فتُقصّ هنا مربّعاً من وسطها (المعاينةُ `cover` في مربّع = وسطُ الصورة نفسه) وتُصغَّر إلى ٢٠٤٨
 * مرّةً واحدة. والفشلُ يردّ اللقطةَ كما هي.
 */
async function settle<T extends { uri: string; mime: string; width: number; height: number }>(shot: T, square: boolean): Promise<T> {
  const LIMIT = 2048;
  try {
    const context = ImageManipulator.manipulate(shot.uri);
    let w = shot.width;
    let h = shot.height;
    if (square && w > 0 && h > 0) {
      // ٣:٤ قائماً من وسطها (القاعدة ٥٣٨).
      const cw = Math.min(w, Math.floor((h * 3) / 4));
      const ch = Math.min(h, Math.floor((cw * 4) / 3));
      context.crop({ originX: Math.floor((w - cw) / 2), originY: Math.floor((h - ch) / 2), width: cw, height: ch });
      w = cw;
      h = ch;
    }
    if (Math.max(w, h) > LIMIT) {
      if (h > w) context.resize({ height: LIMIT });
      else context.resize({ width: LIMIT });
    }
    const image = await context.renderAsync();
    const out = await image.saveAsync({ compress: 0.92, format: SaveFormat.JPEG });
    return { ...shot, uri: out.uri, mime: "image/jpeg", width: out.width, height: out.height };
  } catch {
    return shot;
  }
}

const disc = {
  width: 46,
  height: 46,
  borderRadius: 23,
  alignItems: "center",
  justifyContent: "center",
  backgroundColor: "rgba(0,0,0,.42)",
} as const;

/** الفلاش ثلاث حالات، وشكلُه يقول أيّها: تلقائيّ بحرف A، ومطفأٌ بشرطة. */
function FlashMark({ mode }: { mode: "auto" | "on" | "off" }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Path
        d="M13 2 4.5 13.5H11l-1 8.5 8.5-11.5H12l1-8.5Z"
        stroke="#fff"
        strokeWidth={1.8}
        strokeLinejoin="round"
        fill={mode === "on" ? "#fff" : "none"}
      />
      {mode === "off" ? (
        <Path d="M4 4l16 16" stroke="#fff" strokeWidth={1.8} strokeLinecap="round" />
      ) : null}
      {mode === "auto" ? (
        <Path d="M17.4 3.2h.2l1.9 4.6h-1.2l-.35-.95h-1.9l-.35.95h-1.2l1.9-4.6Zm.1 1.6-.5 1.35h1l-.5-1.35Z" fill="#fff" />
      ) : null}
    </Svg>
  );
}

function FlipMark() {
  return (
    <Svg width={21} height={21} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.8l1-1.6h5.4l1 1.6h1.8A2.5 2.5 0 0 1 20 8.5v8A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5v-8Z"
        stroke="#fff"
        strokeWidth={1.7}
        strokeLinejoin="round"
      />
      <Circle cx={12} cy={12.5} r={3.2} stroke="#fff" strokeWidth={1.7} />
      <Path d="M9.6 11.2l1.3-1.3M14.4 13.8l-1.3 1.3" stroke="#fff" strokeWidth={1.7} strokeLinecap="round" />
    </Svg>
  );
}

export { CameraCrash as ErrorBoundary } from "../components/camera-tools";
