import { useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  AppState,
  Image,
  Linking,
  PanResponder,
  Platform,
  Pressable,
  View,
  type GestureResponderEvent,
} from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import {
  Camera,
  CommonResolutions,
  useCameraDevice,
  useCameraPermission,
  useMicrophonePermission,
  usePhotoOutput,
  useVideoOutput,
  type CameraRef,
  type Constraint,
  type Recorder,
} from "react-native-vision-camera";
import { router } from "expo-router";
import * as Sentry from "@sentry/react-native";
import { Text } from "./type";
import { ar } from "../lib/format";
import type { Shot } from "../lib/capture";
import { colors } from "../theme/tokens";

/**
 * الكاميرا المدمجة على VisionCamera (القاعدة ٥١٢) — للحظة والقصّة معاً، فلا تختلف كاميرا عن
 * كاميرا. وما زادته على expo-camera (القاعدة ٤٨٨):
 *
 * - **جهازٌ افتراضيٌّ واحد بعدساته كلّها** (فائقة الاتّساع والعريضة والمقرّبة): التقريبُ متّصلٌ
 *   والنظامُ يبدّل العدسة بنفسه — «٠٫٥» و«١×» و«٣×» على آيفون بثلاث عدسات عدساتٌ حقيقيّة.
 * - **التركيزُ والإضاءةُ على النقطة نفسها** (`focusTo` بـAF وAE وAWB)، ثمّ **سحبٌ عموديّ يُفتّح
 *   ويُعتم** ما دام مربّعُ التركيز ظاهراً — كالكاميرا في الجوّال.
 * - **HDR للصور** حيث يدعمه الجهاز، **وتحسينُ الإضاءة المنخفضة** (`enableLowLightBoost`)
 *   يعمل بنفسه في العتمة، **وتثبيتُ الفيديو**، والتركيزُ الناعم وهو يسجّل.
 *
 * وما بقي خارجها: البورتريه لا يُتاح لتطبيقٍ أصلاً، ووضعُ الليل في كاميرا آبل خاصٌّ بها.
 */
export type Facing = "back" | "front";
export type Mode = "picture" | "video";
export type Flash = "auto" | "on" | "off";

const DOUBLE_MS = 280;
/** ما يبقى فيه السحبُ العموديّ إضاءةً بعد ضغطة التركيز. */
const EXPOSE_MS = 3500;

/** `file://` مرّةً واحدة — المسارُ يخرج عارياً من الوحدة. */
function toUri(path: string): string {
  return path.startsWith("file://") ? path : `file://${path}`;
}

function sizeOf(uri: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    Image.getSize(
      uri,
      (width, height) => resolve({ width, height }),
      () => resolve({ width: 0, height: 0 }),
    );
  });
}

function useAppActive(): boolean {
  const [active, setActive] = useState(AppState.currentState === "active");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => setActive(state === "active"));
    return () => sub.remove();
  }, []);
  return active;
}

export function useCameraRig({ mode, limit }: { mode: Mode; limit: number }) {
  const camera = useRef<CameraRef>(null);
  const cameraPermission = useCameraPermission();
  const micPermission = useMicrophonePermission();
  const active = useAppActive();

  const [facing, setFacing] = useState<Facing>("back");
  const [flash, setFlash] = useState<Flash>("auto");
  const [hdr, setHdr] = useState(true);
  const [grid, setGrid] = useState(false);
  const [zoom, setZoom] = useState<number | null>(null);
  const [exposure, setExposure] = useState(0);
  const [focus, setFocus] = useState<{ x: number; y: number; key: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [ready, setReady] = useState(false);
  /*
    درجتان: الكاملةُ (الجهازُ الافتراضيّ وقيودُه)، ثمّ البسيطةُ (جهازُ الجهة الافتراضيّ بلا قيود).
    جلسةٌ لا تبدأ في ستّ ثوانٍ أو تردّ خطأً تنزل درجةً — معاينةٌ سوداء بلا سببٍ يُقرأ أسوأ
    من كاميرا بلا HDR. والخطأُ يُكتب في Sentry ويُقال على الشاشة إن سقطت البسيطةُ أيضاً.
  */
  const [plain, setPlain] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const plainRef = useRef(false);
  plainRef.current = plain;
  const fail = (error: unknown, where: string) => {
    const message = error instanceof Error ? error.message : String(error);
    /*
      الدرجةُ الكاملة تسقط إلى البسيطة وتعمل — أثرٌ لا عطل، فيُكتب أثراً. والعطلُ ما سقط بعدها:
      كان كلُّ فتحٍ بطيءٍ للعدسات الثلاث يُرسل خطأً (Sentry ATHAR-MOBILE-8) والكاميرا تعمل.
    */
    if (!plainRef.current) {
      Sentry.addBreadcrumb({ category: "camera", level: "warning", message: `full → plain (${where}): ${message}` });
    } else {
      Sentry.captureException(error instanceof Error ? error : new Error(message), {
        tags: { area: "camera", stage: "plain", where },
      });
    }
    if (!plainRef.current) setPlain(true);
    else setFailure(message);
  };

  // الخلفيّةُ جهازٌ افتراضيٌّ بعدساته الثلاث، والأماميّةُ عدستُها وحدها.
  const device = useCameraDevice(
    facing,
    facing === "back" && !plain ? { physicalDevices: ["ultra-wide-angle", "wide-angle", "telephoto"] } : undefined,
  );

  /*
    وحدةُ التقريب في الوحدة وحدةُ الجهاز: على آيفون بفائقة الاتّساع «١» هي ٠٫٥× و«١×» عند أوّل
    نقطة تبديل. وعلى أندرويد «١» هي العريضة وما دونها فائقة الاتّساع. فالمعروضُ = التقريب ÷ الأساس.
  */
  const hasUltra = device?.physicalDevices.some((one) => one.type === "ultra-wide-angle") ?? false;
  const switches = device?.zoomLensSwitchFactors ?? [];
  const base = Platform.OS === "ios" && hasUltra && switches[0] ? switches[0] : 1;
  const minZoom = device?.minZoom ?? 1;
  const maxZoom = Math.min(device?.maxZoom ?? 1, base * 15);
  const clampZoom = (value: number) => Math.min(maxZoom, Math.max(minZoom, value));
  const zoomNow = zoom == null ? clampZoom(base) : clampZoom(zoom);

  // تبديلُ الجهة أو الجهاز يعيد التقريبَ والإضاءة إلى أصلهما.
  useEffect(() => {
    setZoom(null);
    setExposure(0);
    setFocus(null);
  }, [device?.id]);

  useEffect(() => {
    if (!recording) return;
    const tick = setInterval(() => setElapsed((n) => n + 1), 1000);
    return () => clearInterval(tick);
  }, [recording]);

  const photoOutput = usePhotoOutput({ containerFormat: "jpeg", quality: 0.9, qualityPrioritization: "balanced" });
  const videoOutput = useVideoOutput({
    targetResolution: CommonResolutions.FHD_16_9,
    enableAudio: micPermission.hasPermission,
    fileType: "mp4",
  });
  const outputs = useMemo(
    () => (mode === "video" ? [videoOutput] : [photoOutput]),
    [mode, photoOutput, videoOutput],
  );

  const constraints = useMemo<Constraint[]>(() => {
    if (!device || plain) return [];
    if (mode === "picture") return device.supportsPhotoHDR && hdr ? [{ photoHDR: true }] : [];
    const list: Constraint[] = [{ fps: 30 }];
    if (device.supportsVideoStabilizationMode("auto")) list.push({ videoStabilizationMode: "auto" });
    return list;
  }, [device, mode, hdr, plain]);

  // مهلةُ البدء: لا `onStarted` في ستّ ثوانٍ = درجةٌ أبسط. ثلاثٌ ونصفٌ لم تكفِ العدساتِ الثلاث
  // في أوّل فتحٍ ووضعِ توفير الطاقة، فكانت تسقط إلى البسيطة وهي تكاد تبدأ.
  useEffect(() => {
    if (ready || !device || !active) return;
    const timer = setTimeout(() => fail(new Error("camera did not start"), "timeout"), 6000);
    return () => clearTimeout(timer);
  }, [ready, device?.id, active, plain]); // eslint-disable-line react-hooks/exhaustive-deps

  const minBias = Math.max(-2, device?.minExposureBias ?? 0);
  const maxBias = Math.min(2, device?.maxExposureBias ?? 0);
  const canExpose = Boolean(device?.supportsExposureBias) && maxBias > minBias;

  const readyRef = useRef(false);
  readyRef.current = ready;
  const recordingRef = useRef(false);
  recordingRef.current = recording;
  const flip = () => {
    if (recordingRef.current) return;
    setFacing((one) => (one === "back" ? "front" : "back"));
  };

  // الإيماءاتُ تقرأ آخرَ قيمٍ من مرجع: `PanResponder` يُنشأ مرّةً.
  const live = useRef({ zoom: zoomNow, exposure, clampZoom, canExpose, minBias, maxBias, flip });
  live.current = { zoom: zoomNow, exposure, clampZoom, canExpose, minBias, maxBias, flip };
  const lastTap = useRef(0);
  const lastFocus = useRef(0);
  const touch = useRef({ x: 0, y: 0, at: 0, pinched: false, exposing: false, bias: 0 });
  const pinch = useRef({ from: 0, base: 1 });

  const spread = (event: GestureResponderEvent) => {
    const [a, b] = event.nativeEvent.touches;
    return a && b ? Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) : 0;
  };

  function focusAt(x: number, y: number) {
    setFocus({ x, y, key: Date.now() });
    setExposure(0);
    lastFocus.current = Date.now();
    camera.current?.focusTo({ x, y }, { modes: ["AF", "AE", "AWB"], autoResetAfter: 6 }).catch(() => {});
  }

  const gestures = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (event) => {
        const { locationX, locationY } = event.nativeEvent;
        touch.current = {
          x: locationX,
          y: locationY,
          at: Date.now(),
          pinched: false,
          exposing: false,
          bias: live.current.exposure,
        };
        pinch.current = { from: spread(event), base: live.current.zoom };
      },
      onPanResponderMove: (event, gesture) => {
        const now = spread(event);
        if (now) {
          touch.current.pinched = true;
          if (!pinch.current.from) {
            pinch.current = { from: now, base: live.current.zoom };
            return;
          }
          setZoom(live.current.clampZoom(pinch.current.base * (now / pinch.current.from)));
          return;
        }
        // إصبعٌ واحدٌ يسحب عموديّاً بعد ضغطة التركيز: يُفتّح ويُعتم.
        const t = touch.current;
        if (t.pinched || !live.current.canExpose) return;
        if (Date.now() - lastFocus.current > EXPOSE_MS && !t.exposing) return;
        if (!t.exposing && Math.abs(gesture.dy) > 12 && Math.abs(gesture.dy) > Math.abs(gesture.dx)) t.exposing = true;
        if (!t.exposing) return;
        lastFocus.current = Date.now();
        const span = live.current.maxBias - live.current.minBias;
        const next = t.bias - (gesture.dy / 260) * span;
        setExposure(Math.min(live.current.maxBias, Math.max(live.current.minBias, next)));
      },
      onPanResponderRelease: (_event, gesture) => {
        pinch.current.from = 0;
        const t = touch.current;
        const tap = !t.pinched && !t.exposing && Math.abs(gesture.dx) < 10 && Math.abs(gesture.dy) < 10 && Date.now() - t.at < 350;
        if (!tap) return;
        const now = Date.now();
        if (now - lastTap.current < DOUBLE_MS) {
          lastTap.current = 0;
          live.current.flip();
          return;
        }
        lastTap.current = now;
        focusAt(t.x, t.y);
      },
      onPanResponderTerminate: () => {
        pinch.current.from = 0;
      },
    }),
  ).current;

  /* الأقراصُ بوحدة العرض: «٠٫٥» إن وُجدت فائقة الاتّساع، و«١×»، و«٢×»، ونقاطُ التبديل بعدها (المقرّبة). */
  const display = zoomNow / base;
  const steps = useMemo(() => {
    const list: { label: string; zoom: number }[] = [];
    if (facing === "back" && minZoom / base <= 0.6) list.push({ label: "٠٫٥", zoom: minZoom });
    list.push({ label: "١×", zoom: base });
    if (facing === "back") {
      const tele = Platform.OS === "ios" ? switches.slice(1).map((one) => one / base) : [];
      const factors = [2, ...tele.filter((one) => Math.abs(one - 2) > 0.4)];
      for (const factor of factors) {
        if (base * factor <= maxZoom) list.push({ label: `${ar(Math.round(factor * 10) / 10)}×`, zoom: base * factor });
      }
    }
    return list;
  }, [facing, minZoom, base, maxZoom, switches.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const current = steps.find((one) => Math.abs(one.zoom - zoomNow) < 0.02 * one.zoom);

  async function shoot(): Promise<Shot | null> {
    if (busy || !ready) return null;
    setBusy(true);
    try {
      const file = await photoOutput.capturePhotoToFile(
        { flashMode: device?.hasFlash ? flash : "off", enableShutterSound: true },
        {},
      );
      const uri = toUri(file.filePath);
      // المقاسُ كما يُرى لا كما خرج من الحسّاس: الاتّجاهُ في الملفّ.
      const size = await sizeOf(uri);
      return {
        uri,
        mime: "image/jpeg",
        width: size.width || file.width,
        height: size.height || file.height,
        video: false,
        seconds: 0,
      };
    } catch {
      return null;
    } finally {
      setBusy(false);
    }
  }

  const recorder = useRef<Recorder | null>(null);

  /** يبدأ التسجيل ويردّ المقطعَ حين يقف — بالغالق أو بالحدّ. */
  async function roll(): Promise<Shot | null> {
    if (recording) {
      await recorder.current?.stopRecording().catch(() => {});
      return null;
    }
    if (!ready) return null;
    // الصوتُ جزءٌ من المقطع: بلا إذنه يخرج صامتاً.
    if (!micPermission.hasPermission) {
      const granted = await micPermission.requestPermission();
      if (!granted) return null;
      return null; // المخرجُ يُبنى من جديد بالصوت؛ الضغطةُ التالية تسجّل.
    }
    setElapsed(0);
    // المدّةُ من الساعة (القاعدة ١٣٤).
    const began = Date.now();
    try {
      const next = await videoOutput.createRecorder({ maxDuration: limit });
      recorder.current = next;
      setRecording(true);
      const path = await new Promise<string>((resolve, reject) => {
        next.startRecording((filePath) => resolve(filePath), (error) => reject(error)).catch(reject);
      });
      const seconds = Math.max(1, Math.min(limit, Math.round((Date.now() - began) / 1000)));
      return { uri: toUri(path), mime: "video/mp4", width: 0, height: 0, video: true, seconds };
    } catch {
      return null;
    } finally {
      recorder.current = null;
      setRecording(false);
    }
  }

  const torch = mode === "video" && flash === "on" && Boolean(device?.hasTorch);

  return {
    camera,
    device,
    permission: cameraPermission,
    micPermission,
    facing,
    flip,
    flash,
    cycleFlash: () => setFlash((one) => (one === "auto" ? "on" : one === "on" ? "off" : "auto")),
    hdr: mode === "picture" && Boolean(device?.supportsPhotoHDR) ? hdr : null,
    toggleHdr: () => setHdr((one) => !one),
    grid,
    toggleGrid: () => setGrid((one) => !one),
    gestures,
    focus,
    exposure,
    canExpose,
    minBias,
    maxBias,
    busy,
    ready,
    recording,
    elapsed,
    failure,
    shoot,
    roll,
    chips: {
      steps,
      current,
      display,
      pick: (step: { zoom: number }) => setZoom(clampZoom(step.zoom)),
      reset: () => setZoom(null),
    },
    view: device ? (
      <Camera
        ref={camera}
        style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
        device={device}
        isActive={active}
        outputs={outputs}
        constraints={constraints}
        zoom={zoomNow}
        exposure={canExpose ? exposure : undefined}
        torchMode={torch ? "on" : "off"}
        mirrorMode="auto"
        resizeMode="cover"
        // ما لا يدعمه الجهازُ لا يُمرَّر أصلاً: `false` الصريحةُ يرميها الإعدادُ «لا يدعم» فلا تبدأ الجلسة.
        enableLowLightBoost={!plain && device.supportsLowLightBoost ? true : undefined}
        enableSmoothAutoFocus={!plain && mode === "video" && device.supportsSmoothAutoFocus ? true : undefined}
        onStarted={() => {
          setReady(true);
          setFailure(null);
        }}
        onStopped={() => setReady(false)}
        onError={(error) => {
          // خطأُ إعدادٍ بعد البدء (ضوءٌ أو تقريب) لا يُسقط جلسةً تعمل.
          if (readyRef.current) {
            Sentry.captureException(error, { tags: { area: "camera", where: "running" } });
            return;
          }
          fail(error, "session");
        }}
      />
    ) : null,
  };
}

export type CameraRig = ReturnType<typeof useCameraRig>;

/** المعاينةُ وما فوقها: الشبكة، وطبقةُ الإيماءات، ومربّعُ التركيز بشريط الإضاءة. */
export function CameraStage({ rig }: { rig: CameraRig }) {
  return (
    <>
      {rig.view}
      <GridLines on={rig.grid} />
      {rig.failure ? (
        <View pointerEvents="none" style={{ position: "absolute", left: 24, right: 24, top: "42%", alignItems: "center" }}>
          <Text style={{ color: "#fff", fontSize: 14, fontWeight: "700", textAlign: "center" }}>تعذّر تشغيل الكاميرا</Text>
          <Text style={{ color: "rgba(255,255,255,.7)", fontSize: 11.5, marginTop: 6, textAlign: "center" }}>{rig.failure}</Text>
        </View>
      ) : null}
      {/* فوق الكاميرا وتحت الأزرار: إصبعان يقرّبان، وضغطةٌ تركّز، وضغطتان تبدّلان، وسحبٌ يُفتّح. */}
      <View {...rig.gestures.panHandlers} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}>
        <FocusMark focus={rig.focus} exposure={rig.canExpose ? (rig.exposure - rig.minBias) / (rig.maxBias - rig.minBias || 1) : null} />
      </View>
    </>
  );
}

/** إذنُ الكاميرا: يُطلب إن أمكن، وإلّا فبابُ الإعدادات — من رفضه مرّةً لا تسأله آبل ثانيةً. */
export function PermissionAsk({ rig, onBack, backLabel, what }: { rig: CameraRig; onBack: () => void; backLabel: string; what: string }) {
  const can = rig.permission.canRequestPermission;
  return (
    <View style={{ flex: 1, backgroundColor: "#000", padding: 28, justifyContent: "center" }}>
      <Text style={{ color: "#fff", fontSize: 17, fontWeight: "700", textAlign: "center", marginBottom: 10 }}>الكاميرا مقفلة</Text>
      <Text style={{ color: "rgba(255,255,255,.75)", fontSize: 13, lineHeight: 24, textAlign: "center", marginBottom: 22 }}>
        {`نحتاج إذن الكاميرا لتصوير ${what}. ولا نفتحها إلا وأنت في هذه الشاشة.`}
        {can ? "" : "\nافتحه من إعدادات الجوّال."}
      </Text>
      <Pressable
        onPress={() => void (can ? rig.permission.requestPermission() : Linking.openSettings())}
        style={{ height: 50, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.clay }}
      >
        <Text style={{ color: colors.onBrand, fontSize: 15, fontWeight: "700" }}>{can ? "اسمح بالكاميرا" : "افتح الإعدادات"}</Text>
      </Pressable>
      <Pressable onPress={onBack} style={{ height: 46, alignItems: "center", justifyContent: "center", marginTop: 6 }}>
        <Text style={{ color: "rgba(255,255,255,.8)", fontSize: 13.5 }}>{backLabel}</Text>
      </Pressable>
    </View>
  );
}

export function LensChips({ chips }: { chips: CameraRig["chips"] }) {
  const custom = !chips.current;
  return (
    <View style={{ flexDirection: "row", alignSelf: "center", gap: 6, padding: 4, borderRadius: 24, backgroundColor: "rgba(0,0,0,.35)" }}>
      {chips.steps.map((step) => {
        const on = chips.current === step;
        return (
          <Pressable
            key={step.label}
            onPress={() => chips.pick(step)}
            hitSlop={6}
            style={{
              minWidth: 38,
              height: 38,
              paddingHorizontal: 8,
              borderRadius: 19,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: on ? "rgba(255,255,255,.92)" : "transparent",
            }}
          >
            <Text style={{ color: on ? "#000" : "#fff", fontSize: on ? 13 : 12, fontWeight: "700" }}>{step.label}</Text>
          </Pressable>
        );
      })}
      {custom ? (
        <Pressable
          onPress={chips.reset}
          style={{ height: 38, paddingHorizontal: 12, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,.92)" }}
        >
          <Text style={{ color: "#000", fontSize: 12.5, fontWeight: "700" }}>{ar(Math.round(chips.display * 10) / 10)}×</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** مربّعُ التركيز حيث ضُغط، وبجانبه شمسٌ على خطٍّ تقول الإضاءة — يبهت بعد ثوانٍ. */
export function FocusMark({ focus, exposure }: { focus: { x: number; y: number; key: number } | null; exposure: number | null }) {
  const scale = useRef(new Animated.Value(1)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const fade = useRef<Animated.CompositeAnimation | null>(null);
  useEffect(() => {
    if (!focus) return;
    scale.setValue(1.35);
    opacity.setValue(1);
    fade.current?.stop();
    fade.current = Animated.sequence([
      Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 6 }),
      Animated.delay(EXPOSE_MS - 400),
      Animated.timing(opacity, { toValue: 0, duration: 300, useNativeDriver: true }),
    ]);
    fade.current.start();
  }, [focus, opacity, scale]);
  // كلُّ تغييرٍ في الإضاءة يُبقي المربّع ظاهراً.
  useEffect(() => {
    if (!focus || exposure == null) return;
    opacity.setValue(1);
    fade.current?.stop();
    fade.current = Animated.sequence([Animated.delay(EXPOSE_MS - 400), Animated.timing(opacity, { toValue: 0, duration: 300, useNativeDriver: true })]);
    fade.current.start();
  }, [exposure]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!focus) return null;
  const size = 72;
  const rail = 88;
  return (
    <Animated.View pointerEvents="none" style={{ position: "absolute", left: focus.x - size / 2, top: focus.y - size / 2, opacity }}>
      <Animated.View style={{ width: size, height: size, borderWidth: 1.5, borderColor: "#F6B93B", borderRadius: 4, transform: [{ scale }] }} />
      {exposure != null ? (
        <View style={{ position: "absolute", left: size + 10, top: (size - rail) / 2, width: 20, height: rail, alignItems: "center" }}>
          <View style={{ position: "absolute", top: 0, bottom: 0, width: 1, backgroundColor: "rgba(246,185,59,.7)" }} />
          <View style={{ position: "absolute", top: (1 - exposure) * (rail - 20) }}>
            <Svg width={20} height={20} viewBox="0 0 24 24">
              <Circle cx={12} cy={12} r={4.2} fill="#F6B93B" />
              <Path
                d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3l1.7 1.7M17 17l1.7 1.7M5.3 18.7 7 17M17 7l1.7-1.7"
                stroke="#F6B93B"
                strokeWidth={1.6}
                strokeLinecap="round"
              />
            </Svg>
          </View>
        </View>
      ) : null}
    </Animated.View>
  );
}

/** الأثلاث: خطّان في كلّ اتّجاه. */
export function GridLines({ on }: { on: boolean }) {
  if (!on) return null;
  const line = { position: "absolute" as const, backgroundColor: "rgba(255,255,255,.35)" };
  return (
    <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}>
      <View style={[line, { left: "33.333%", top: 0, bottom: 0, width: 1 }]} />
      <View style={[line, { left: "66.666%", top: 0, bottom: 0, width: 1 }]} />
      <View style={[line, { top: "33.333%", left: 0, right: 0, height: 1 }]} />
      <View style={[line, { top: "66.666%", left: 0, right: 0, height: 1 }]} />
    </View>
  );
}

export function GridMark({ on }: { on: boolean }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Rect x={3.5} y={3.5} width={17} height={17} rx={2.5} stroke="#fff" strokeWidth={1.7} fill={on ? "rgba(255,255,255,.25)" : "none"} />
      <Path d="M9.2 3.5v17M14.8 3.5v17M3.5 9.2h17M3.5 14.8h17" stroke="#fff" strokeWidth={1.3} />
    </Svg>
  );
}

/** HDR بحرفه، ومشطوبٌ إن أُطفئ. */
export function HdrMark({ on }: { on: boolean }) {
  return (
    <View style={{ alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: "#fff", fontSize: 11, fontWeight: "800", letterSpacing: 0.3 }}>HDR</Text>
      {on ? null : <View style={{ position: "absolute", width: 30, height: 1.6, backgroundColor: "#fff", transform: [{ rotate: "-35deg" }] }} />}
    </View>
  );
}

/**
 * حدُّ الخطأ لشاشتَي الكاميرا (`export { CameraCrash as ErrorBoundary }` في المسار): خطأٌ في الرسم
 * كان يترك الشاشةَ سوداء بلا زرّ رجوع. الآن يُكتب في Sentry ويُقال نصُّه، ومعه «أعد» و«رجوع».
 */
export function CameraCrash({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  useEffect(() => {
    Sentry.captureException(error, { tags: { area: "camera", where: "render" } });
  }, [error]);
  return (
    <View style={{ flex: 1, backgroundColor: "#000", padding: 28, justifyContent: "center" }}>
      <Text style={{ color: "#fff", fontSize: 17, fontWeight: "700", textAlign: "center", marginBottom: 10 }}>تعذّر تشغيل الكاميرا</Text>
      <Text selectable style={{ color: "rgba(255,255,255,.7)", fontSize: 12, lineHeight: 20, textAlign: "center", marginBottom: 22 }}>
        {error.message}
      </Text>
      <Pressable
        onPress={() => void retry()}
        style={{ height: 50, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.clay }}
      >
        <Text style={{ color: colors.onBrand, fontSize: 15, fontWeight: "700" }}>أعد المحاولة</Text>
      </Pressable>
      <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} style={{ height: 46, alignItems: "center", justifyContent: "center", marginTop: 6 }}>
        <Text style={{ color: "rgba(255,255,255,.8)", fontSize: 13.5 }}>رجوع</Text>
      </Pressable>
    </View>
  );
}
