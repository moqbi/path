import { Spinner } from "./spinner";
import { useState } from "react";
import { View, Pressable, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BlurView } from "expo-blur";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { Text } from "./type";
import { CloseIcon } from "./icons";
import type { Shot } from "../lib/capture";
import { ar } from "../lib/format";
import { colors } from "../theme/tokens";
import { CameraStage, GridMark, HdrMark, LensChips, PermissionAsk, useCameraRig } from "./camera-tools";

/**
 * كاميرا القصّة (القاعدة ٢٧٠) — **بقرار المالك**: شاشةُ القصّة تفتح عليها مباشرةً،
 * لا نافذةُ «من أين؟» ثمّ كاميرا ثمّ معاينةٌ ثمّ محرّر. وفي أسفلها شريطٌ زجاجيّ
 * يختار «صورة» أو «فيديو»، وبجانب الغالق المعرضُ والتبديل. واللقطةُ تذهب إلى
 * المحرّر في الشاشة نفسها — فالمعاينةُ هي المحرّر (القاعدة ٩٦).
 */
export function StoryCamera({
  limit,
  onShot,
  onLibrary,
  onClose,
}: {
  limit: number;
  onShot: (shot: Shot) => void;
  onLibrary: () => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<"picture" | "video">("picture");
  const rig = useCameraRig({ mode, limit });

  async function chooseVideo() {
    if (rig.recording) return;
    // الصوتُ جزءٌ من المقطع: يُطلب إذنُه حين يُختار الفيديو لا قبله.
    if (!rig.micPermission.hasPermission) {
      const granted = await rig.micPermission.requestPermission();
      if (!granted) return;
    }
    setMode("video");
  }

  async function press() {
    const shot = mode === "video" ? await rig.roll() : await rig.shoot();
    if (shot) onShot(shot);
  }

  // بلا إذنٍ لا تُغلق الشاشة: المعرضُ بابٌ آخر للقصّة.
  if (!rig.permission.hasPermission) {
    return (
      <View style={{ flex: 1 }}>
        <PermissionAsk rig={rig} what="قصّتك" backLabel="اختر من المعرض" onBack={onLibrary} />
        <Pressable accessibilityLabel="إغلاق" onPress={onClose} hitSlop={12} style={[disc, { position: "absolute", top: insets.top + 8, right: 20 }]}>
          <CloseIcon size={20} color="#fff" />
        </Pressable>
      </View>
    );
  }

  if (!rig.device) {
    return (
      <View style={{ flex: 1, backgroundColor: "#000", alignItems: "center", justifyContent: "center" }}>
        <Spinner color="#fff" />
      </View>
    );
  }

  const left = Math.max(0, limit - rig.elapsed);

  return (
    <View style={{ flex: 1, backgroundColor: "#000" }}>
      <CameraStage rig={rig} />

      <View
        style={{
          position: "absolute",
          top: insets.top + 8,
          left: 20,
          right: 20,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Pressable accessibilityLabel="إغلاق" onPress={onClose} hitSlop={12} style={disc}>
          <CloseIcon size={20} color="#fff" />
        </Pressable>
        {rig.recording ? (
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

      <View style={{ position: "absolute", left: 0, right: 0, bottom: insets.bottom + 14, alignItems: "center" }}>
        <View style={{ marginBottom: 14 }}>
          <LensChips chips={rig.chips} />
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", alignSelf: "stretch", paddingHorizontal: 36, marginBottom: 18 }}>
          <Pressable accessibilityLabel="المعرض" disabled={rig.recording} onPress={onLibrary} style={[disc, { borderRadius: 12, opacity: rig.recording ? 0.4 : 1 }]}>
            <GalleryMark />
          </Pressable>

          <Pressable
            accessibilityLabel={mode === "video" ? (rig.recording ? "أوقف التسجيل" : "سجّل") : "صوّر"}
            disabled={rig.busy}
            onPress={() => void press()}
            style={{ width: 78, height: 78, borderRadius: 39, borderWidth: 3, borderColor: "rgba(255,255,255,.9)", alignItems: "center", justifyContent: "center" }}
          >
            <View
              style={{
                width: rig.recording ? 30 : 62,
                height: rig.recording ? 30 : 62,
                borderRadius: rig.recording ? 7 : 31,
                backgroundColor: mode === "video" ? colors.live : "#fff",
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

        {/* الشريطُ الزجاجيّ: صورةٌ أو فيديو — ويقف ما دام التسجيلُ جارياً. */}
        <GlassPill>
          {(["picture", "video"] as const).map((one) => {
            const on = mode === one;
            return (
              <Pressable
                key={one}
                disabled={rig.recording}
                onPress={() => (one === "video" ? void chooseVideo() : setMode("picture"))}
                style={{ height: 36, paddingHorizontal: 20, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: on ? "rgba(255,255,255,.92)" : "transparent" }}
              >
                <Text style={{ color: on ? "#000" : "#fff", fontSize: 13.5, fontWeight: "700" }}>{one === "picture" ? "صورة" : "فيديو"}</Text>
              </Pressable>
            );
          })}
        </GlassPill>
        {mode === "video" && !rig.recording ? (
          <Text style={{ color: "rgba(255,255,255,.7)", fontSize: 11, marginTop: 8 }}>حتى {ar(limit)} ثانية</Text>
        ) : null}
      </View>
    </View>
  );
}

/** قرصٌ زجاجيّ داكن — آبل تغبّش ما تحته، وأندرويد أرضيةٌ نصفُ شفّافة (القاعدة ٢٢٨). */
export function GlassPill({ children, style }: { children: React.ReactNode; style?: object }) {
  return (
    <View
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          padding: 4,
          borderRadius: 26,
          overflow: "hidden",
          borderWidth: 1,
          borderColor: "rgba(255,255,255,.16)",
          backgroundColor: Platform.OS === "ios" ? "rgba(14,26,36,.25)" : "rgba(14,26,36,.72)",
        },
        style,
      ]}
    >
      {Platform.OS === "ios" ? (
        <BlurView intensity={60} tint="systemUltraThinMaterialDark" style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0 }} />
      ) : null}
      {children}
    </View>
  );
}

export const disc = {
  width: 46,
  height: 46,
  borderRadius: 23,
  alignItems: "center",
  justifyContent: "center",
  backgroundColor: "rgba(0,0,0,.42)",
} as const;

function FlashMark({ mode }: { mode: "auto" | "on" | "off" }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Path d="M13 2 4.5 13.5H11l-1 8.5 8.5-11.5H12l1-8.5Z" stroke="#fff" strokeWidth={1.8} strokeLinejoin="round" fill={mode === "on" ? "#fff" : "none"} />
      {mode === "off" ? <Path d="M4 4l16 16" stroke="#fff" strokeWidth={1.8} strokeLinecap="round" /> : null}
      {mode === "auto" ? <Path d="M17.4 3.2h.2l1.9 4.6h-1.2l-.35-.95h-1.9l-.35.95h-1.2l1.9-4.6Zm.1 1.6-.5 1.35h1l-.5-1.35Z" fill="#fff" /> : null}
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

function GalleryMark() {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
      <Rect x={3.5} y={4.5} width={17} height={15} rx={3} stroke="#fff" strokeWidth={1.7} />
      <Circle cx={9} cy={9.5} r={1.6} fill="#fff" />
      <Path d="m4 17 4.6-4.4a1.5 1.5 0 0 1 2 0L15 17m-2-2 2.2-2a1.5 1.5 0 0 1 2 0L20 15.6" stroke="#fff" strokeWidth={1.7} strokeLinejoin="round" />
    </Svg>
  );
}

/** سهمُ النشر — يُرسل القصّة. */
export function SendMark({ color = "#fff" }: { color?: string }) {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
      <Path d="M20.5 3.5 10.6 13.4M20.5 3.5l-6.2 17-3.7-7.1-7.1-3.7 17-6.2Z" stroke={color} strokeWidth={1.9} strokeLinejoin="round" strokeLinecap="round" />
    </Svg>
  );
}
