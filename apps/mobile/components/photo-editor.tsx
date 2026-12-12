import { useEffect, useMemo, useRef, useState } from "react";
import { Image, Modal, PanResponder, PixelRatio, Pressable, ScrollView, View, type LayoutChangeEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Canvas, ColorMatrix, Group, Image as SkiaImage, ImageFormat, RadialGradient, Rect, Skia, vec, type SkImage, type SkMatrix, useCanvasRef } from "@shopify/react-native-skia";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { File, Paths } from "expo-file-system";
import { Text } from "./type";
import { Spinner } from "./spinner";
import { ORIENTATIONS } from "../lib/stage";
import { ar } from "../lib/format";
import { RtlStrip } from "./rtl-strip";
import { EDITOR_FILTERS, NO_ADJUST, editMatrix, filterOf, type Adjust } from "../lib/filters";
import { colors } from "../theme/tokens";

/**
 * لوحةُ Skia داخل نافذة (`Modal`) لا ترسم أوّلَ مرّةٍ حتى يتغيّر شيء (القاعدة ٥٧٧): الرسمُ يُطلب قبل أن تُعلَّق
 * طبقتُها في النافذة فيضيع، فكانت الصورةُ سوداء حتى تُلمس الشاشة — وكذلك بعد تبديل الفلتر أو التعديل. فتُطلب
 * إعادةُ الرسم بعد إطارين، وبعد أن تنتهي حركةُ النافذة، كلّما تغيّر ما يُرسم.
 */
function useRedraw(deps: unknown[]) {
  const ref = useCanvasRef();
  useEffect(() => {
    let a = 0;
    let b = 0;
    a = requestAnimationFrame(() => {
      b = requestAnimationFrame(() => ref.current?.redraw());
    });
    const late = setTimeout(() => ref.current?.redraw(), 350);
    return () => {
      cancelAnimationFrame(a);
      cancelAnimationFrame(b);
      clearTimeout(late);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
}

/**
 * محرّرُ الصور (القاعدة ٥٧٠) — **بقرار المالك**: حيث تُختار صورةٌ في التطبيق — صورةُ العرض،
 * وصورةُ اللحظة، والصورةُ في المحادثة والمجموعة — يُفتح قبل أن تخرج:
 *
 * - **قصّ**: الأصل، ومربّع، و٤:٥، و١٦:٩ — والصورةُ تُسحب في إطارها وتُقرَّب بإصبعين — وتدويرٌ
 *   ربعَ دورة، وقلبٌ أفقيّ.
 * - **فلاتر**: ثمانية، كلٌّ مرسومٌ على صورة صاحبها نفسها لا على مثالٍ.
 * - **تعديل**: الإضاءةُ والتباينُ والألوانُ والدفء.
 *
 * **بلا وحدةٍ أصليّةٍ جديدة**: Skia يرسم المعاينة ويكتب الناتج، و`expo-image-manipulator` يصغّر
 * الأصلَ قبله — كلاهما في البناء من قبل، فيصل بتحديث. والناتجُ JPEG ملفٌّ على الجهاز يُرفع كما
 * تُرفع أيُّ صورة. والفلترُ يُحرق في الصورة هنا — نقضاً لـ«لا يُحرق» (القاعدة ٩٧) في هذا المحرّر
 * وحده: صورةُ العرض والمحادثة تُعرض كما هي في كلّ مكان، لا فلترَ يُطبَّق عند عرضها.
 */
export type EditorSource = { uri: string; width: number; height: number };
export type EditedPhoto = { uri: string; width: number; height: number; mimeType: "image/jpeg" };
type Aspect = "original" | "square" | "portrait" | "wide";

const ASPECTS: { key: Aspect; label: string }[] = [
  { key: "original", label: "الأصل" },
  { key: "square", label: "مربع" },
  { key: "portrait", label: "٤:٥" },
  { key: "wide", label: "١٦:٩" },
];
/** أطولُ ضلعٍ يُحرَّر: صورةُ ٤٨ ميغابكسل تُفكّ في الذاكرة مرّاتٍ مع كلّ معاينة. */
const WORK_SIDE = 2048;

export function PhotoEditor({
  source,
  aspects,
  title = "تعديل الصورة",
  done = "تم",
  onCancel,
  onDone,
}: {
  source: EditorSource | null;
  /** قصٌّ مقفول — صورةُ العرض مربّعةٌ وحدها. */
  aspects?: Aspect[];
  title?: string;
  done?: string;
  onCancel: () => void;
  onDone: (photo: EditedPhoto) => void;
}) {
  return (
    <Modal visible={source != null} animationType="slide" supportedOrientations={ORIENTATIONS} onRequestClose={onCancel}>
      {source ? <Body source={source} aspects={aspects} title={title} done={done} onCancel={onCancel} onDone={onDone} /> : null}
    </Modal>
  );
}

function Body({
  source,
  aspects,
  title,
  done,
  onCancel,
  onDone,
}: {
  source: EditorSource;
  aspects?: Aspect[];
  title: string;
  done: string;
  onCancel: () => void;
  onDone: (photo: EditedPhoto) => void;
}) {
  const insets = useSafeAreaInsets();
  const allowed = ASPECTS.filter((one) => !aspects || aspects.includes(one.key));
  const [image, setImage] = useState<SkImage | null>(null);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<"crop" | "filter" | "adjust">("crop");
  const [aspect, setAspect] = useState<Aspect>(allowed[0]!.key);
  const [turns, setTurns] = useState(0);
  const [flip, setFlip] = useState(false);
  const [filter, setFilter] = useState("");
  const [adjust, setAdjust] = useState<Adjust>(NO_ADJUST);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0.5, y: 0.5 });
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const [saving, setSaving] = useState(false);

  // الأصلُ يُصغَّر مرّةً ثمّ يُفكّ لـSkia.
  useEffect(() => {
    let alive = true;
    (async () => {
      const context = ImageManipulator.manipulate(source.uri);
      const side = Math.max(source.width, source.height);
      if (side > WORK_SIDE) {
        if (source.height > source.width) context.resize({ height: WORK_SIDE });
        else context.resize({ width: WORK_SIDE });
      }
      const rendered = await context.renderAsync();
      const saved = await rendered.saveAsync({ compress: 0.95, format: SaveFormat.JPEG });
      const data = await Skia.Data.fromURI(saved.uri);
      const made = Skia.Image.MakeImageFromEncoded(data);
      if (alive) {
        if (made) setImage(made);
        else setFailed(true);
      }
    })().catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [source.uri]);

  const W = image?.width() ?? 1;
  const H = image?.height() ?? 1;
  const rw = turns % 2 ? H : W;
  const rh = turns % 2 ? W : H;
  const ratio = aspect === "square" ? 1 : aspect === "portrait" ? 4 / 5 : aspect === "wide" ? 16 / 9 : rw / rh;
  // إطارُ القصّ في فضاء الصورة بعد تدويرها: أكبرُ ما يتّسع بالنسبة، مقسوماً على التقريب.
  const base = rw / rh > ratio ? { w: rh * ratio, h: rh } : { w: rw, h: rw / ratio };
  const crop = { w: base.w / zoom, h: base.h / zoom };
  const cx = (rw - crop.w) * pan.x;
  const cy = (rh - crop.h) * pan.y;
  const matrix = useMemo(() => editMatrix(filter, adjust), [filter, adjust]);
  const vignette = filterOf(filter).vignette ?? 0;
  const canvas = useRedraw([image, stage.w, stage.h, tab, filter, adjust, aspect, turns, flip, zoom, pan.x, pan.y]);
  const thumbs = useThumbs(image, tab === "filter");

  // المعاينةُ بأكبر ما يتّسع في مساحتها بنسبة القصّ.
  const view = stage.w && stage.h ? (stage.w / stage.h > ratio ? { w: stage.h * ratio, h: stage.h } : { w: stage.w, h: stage.w / ratio }) : { w: 0, h: 0 };
  const scale = view.w / crop.w;

  // الصورةُ إلى إطار القصّ: تدويرٌ، فقلبٌ، فإزاحةٌ، فمقياس.
  const transform = (s: number): SkMatrix => {
    const m = Skia.Matrix();
    m.scale(s, s);
    m.translate(-cx, -cy);
    if (flip) {
      m.translate(rw, 0);
      m.scale(-1, 1);
    }
    if (turns === 1) {
      m.translate(H, 0);
      m.rotate(Math.PI / 2);
    } else if (turns === 2) {
      m.translate(W, H);
      m.rotate(Math.PI);
    } else if (turns === 3) {
      m.translate(0, W);
      m.rotate(-Math.PI / 2);
    }
    return m;
  };

  // السحبُ يحرّك الصورة في إطارها، وإصبعان يقرّبان.
  const live = useRef({ pan, zoom, crop, scale, rw, rh, pinch: 0, startZoom: 1, startPan: pan });
  live.current = { ...live.current, pan, zoom, crop, scale, rw, rh };
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          live.current.startPan = live.current.pan;
          live.current.startZoom = live.current.zoom;
          live.current.pinch = 0;
        },
        onPanResponderMove: (event, gesture) => {
          const touches = event.nativeEvent.touches;
          if (touches.length >= 2) {
            const d = Math.hypot(touches[0]!.pageX - touches[1]!.pageX, touches[0]!.pageY - touches[1]!.pageY);
            if (!live.current.pinch) live.current.pinch = d;
            setZoom(Math.max(1, Math.min(4, (live.current.startZoom * d) / live.current.pinch)));
            return;
          }
          const { crop: c, scale: s, rw: w, rh: h, startPan } = live.current;
          const roomX = w - c.w;
          const roomY = h - c.h;
          setPan({
            x: roomX > 0 ? Math.max(0, Math.min(1, startPan.x - gesture.dx / s / roomX)) : 0.5,
            y: roomY > 0 ? Math.max(0, Math.min(1, startPan.y - gesture.dy / s / roomY)) : 0.5,
          });
        },
      }),
    [],
  );

  async function finish() {
    if (!image || saving) return;
    setSaving(true);
    try {
      const outW = Math.round(crop.w);
      const outH = Math.round(crop.h);
      const surface = Skia.Surface.MakeOffscreen(outW, outH);
      if (!surface) throw new Error("surface");
      const canvas = surface.getCanvas();
      const paint = Skia.Paint();
      paint.setColorFilter(Skia.ColorFilter.MakeMatrix(matrix));
      canvas.save();
      canvas.concat(transform(1));
      canvas.drawImage(image, 0, 0, paint);
      canvas.restore();
      if (vignette) {
        const shade = Skia.Paint();
        shade.setShader(
          Skia.Shader.MakeRadialGradient(
            vec(outW / 2, outH / 2),
            Math.hypot(outW, outH) / 2,
            [Skia.Color("rgba(0,0,0,0)"), Skia.Color(`rgba(0,0,0,${vignette})`)],
            [0.55, 1],
            0,
          ),
        );
        canvas.drawRect(Skia.XYWHRect(0, 0, outW, outH), shade);
      }
      surface.flush();
      const bytes = surface.makeImageSnapshot().encodeToBytes(ImageFormat.JPEG, 90);
      const file = new File(Paths.cache, `athr-edit-${Date.now()}.jpg`);
      file.create({ overwrite: true });
      file.write(bytes);
      onDone({ uri: file.uri, width: outW, height: outH, mimeType: "image/jpeg" });
    } catch {
      // تعذّر الرسم: تخرج الصورةُ كما اختيرت — لا تضيع اختيارَ صاحبها.
      onDone({ uri: source.uri, width: source.width, height: source.height, mimeType: "image/jpeg" });
    } finally {
      setSaving(false);
    }
  }

  const chip = (on: boolean, label: string, onPress: () => void) => (
    <Pressable
      key={label}
      onPress={onPress}
      style={{ height: 34, paddingHorizontal: 14, borderRadius: 999, justifyContent: "center", backgroundColor: on ? colors.clay : "rgba(255,255,255,.1)" }}
    >
      <Text style={{ color: on ? colors.onBrand : "#fff", fontSize: 13, fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: "#06090c", paddingTop: insets.top, paddingBottom: insets.bottom + 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, height: 52 }}>
        <Pressable onPress={onCancel} hitSlop={10}>
          <Text style={{ color: "#fff", fontSize: 15 }}>إلغاء</Text>
        </Pressable>
        <Text style={{ color: "#fff", fontSize: 16, fontWeight: "800" }}>{title}</Text>
        <Pressable onPress={finish} hitSlop={10} disabled={!image || saving}>
          {saving ? <Spinner size="small" color={colors.clay} /> : <Text style={{ color: colors.clay, fontSize: 15, fontWeight: "800" }}>{done}</Text>}
        </Pressable>
      </View>

      <View
        style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 12 }}
        onLayout={(e: LayoutChangeEvent) => setStage({ w: e.nativeEvent.layout.width - 24, h: e.nativeEvent.layout.height - 24 })}
      >
        {!image ? (
          failed ? <Text style={{ color: "#fff" }}>تعذّر فتح الصورة</Text> : <Spinner color={colors.clay} />
        ) : (
          <View style={{ width: view.w, height: view.h }} {...responder.panHandlers}>
            <Canvas ref={canvas} style={{ width: view.w, height: view.h }} pointerEvents="none">
              <Group matrix={transform(scale)}>
                <SkiaImage image={image} x={0} y={0} width={W} height={H}>
                  <ColorMatrix matrix={matrix} />
                </SkiaImage>
              </Group>
              {vignette ? (
                <Rect x={0} y={0} width={view.w} height={view.h}>
                  <RadialGradient c={vec(view.w / 2, view.h / 2)} r={Math.hypot(view.w, view.h) / 2} colors={["rgba(0,0,0,0)", `rgba(0,0,0,${vignette})`]} positions={[0.55, 1]} />
                </Rect>
              ) : null}
            </Canvas>
            {tab === "crop" ? <Grid /> : null}
          </View>
        )}
      </View>

      <View style={{ minHeight: 150, paddingTop: 6 }}>
        {tab === "crop" ? (
          <View style={{ gap: 12, paddingHorizontal: 16 }}>
            <View style={{ flexDirection: "row", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
              {allowed.map((one) =>
                chip(aspect === one.key, one.label, () => {
                  setAspect(one.key);
                  setZoom(1);
                  setPan({ x: 0.5, y: 0.5 });
                }),
              )}
            </View>
            <View style={{ flexDirection: "row", gap: 8, justifyContent: "center" }}>
              {chip(false, "↻ تدوير", () => {
                setTurns((t) => (t + 1) % 4);
                setPan({ x: 0.5, y: 0.5 });
              })}
              {chip(flip, "⇋ قلب", () => setFlip((f) => !f))}
              {zoom > 1 || pan.x !== 0.5 || pan.y !== 0.5 ? chip(false, "توسيط", () => {
                setZoom(1);
                setPan({ x: 0.5, y: 0.5 });
              }) : null}
            </View>
            <Text style={{ color: "rgba(255,255,255,.5)", fontSize: 11.5, textAlign: "center" }}>اسحب الصورة لتضبطها، وكبّرها بإصبعين</Text>
          </View>
        ) : tab === "filter" ? (
          // ستّةٌ وثلاثون فلتراً (القاعدة ٥٧٥) في صفٍّ يبدأ من اليمين (القاعدة ٤٣٣) — «بلا» أوّلُها تحت الإبهام.
          <RtlStrip contentContainerStyle={{ gap: 10, paddingHorizontal: 16 }}>
            {EDITOR_FILTERS.map((key) => (
              <Pressable key={key || "none"} onPress={() => setFilter(key)} style={{ alignItems: "center", gap: 6 }}>
                <View style={{ borderRadius: 12, borderWidth: 2, borderColor: filter === key ? colors.clay : "transparent", overflow: "hidden" }}>
                  {/* كلُّ فلترٍ على صورة صاحبها نفسها، من وسطها. */}
                  {thumbs[key] ? (
                    <Image source={{ uri: thumbs[key] }} style={{ width: THUMB, height: THUMB }} />
                  ) : (
                    <View style={{ width: THUMB, height: THUMB, backgroundColor: "rgba(255,255,255,.08)" }} />
                  )}
                </View>
                <Text style={{ color: filter === key ? colors.clay : "rgba(255,255,255,.8)", fontSize: 11.5, fontWeight: "600" }}>{filterOf(key).name}</Text>
              </Pressable>
            ))}
          </RtlStrip>
        ) : (
          <View style={{ gap: 10, paddingHorizontal: 20 }}>
            {(
              [
                ["light", "الإضاءة"],
                ["contrast", "التباين"],
                ["color", "الألوان"],
                ["warmth", "الدفء"],
              ] as const
            ).map(([key, label]) => (
              <Slider key={key} label={label} value={adjust[key]} onChange={(v) => setAdjust((a) => ({ ...a, [key]: v }))} />
            ))}
          </View>
        )}
      </View>

      <View style={{ flexDirection: "row", justifyContent: "center", gap: 28, paddingTop: 10 }}>
        {(
          [
            ["crop", "قص"],
            ["filter", "فلاتر"],
            ["adjust", "تعديل"],
          ] as const
        ).map(([key, label]) => (
          <Pressable key={key} onPress={() => setTab(key)} hitSlop={8} style={{ alignItems: "center", gap: 4 }}>
            <Text style={{ color: tab === key ? "#fff" : "rgba(255,255,255,.5)", fontSize: 14, fontWeight: "800" }}>{label}</Text>
            <View style={{ width: 18, height: 3, borderRadius: 2, backgroundColor: tab === key ? colors.clay : "transparent" }} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** شبكةُ الأثلاث فوق إطار القصّ. */
function Grid() {
  const line = { position: "absolute" as const, backgroundColor: "rgba(255,255,255,.35)" };
  return (
    <View pointerEvents="none" style={{ position: "absolute", inset: 0, borderWidth: 1, borderColor: "rgba(255,255,255,.8)" }}>
      <View style={[line, { left: "33.3%", top: 0, bottom: 0, width: 1 }]} />
      <View style={[line, { left: "66.6%", top: 0, bottom: 0, width: 1 }]} />
      <View style={[line, { top: "33.3%", left: 0, right: 0, height: 1 }]} />
      <View style={[line, { top: "66.6%", left: 0, right: 0, height: 1 }]} />
    </View>
  );
}

/**
 * أقراصُ الفلاتر صورٌ ثابتة لا لوحاتٌ حيّة (القاعدة ٥٧٨): ستٌّ وثلاثون لوحةَ Skia داخل `Modal` كانت
 * تخرج سوداء حتى يُختار فلترٌ فتُعاد رسمتُها — `redraw()` لا يكفي ما دامت طبقتُها لم تُلصق. فكلُّ قرصٍ
 * يُرسم مرّةً على سطحٍ خارج الشاشة بمقاسه ويُعطى `Image` عاديّة — لا شيءَ يُنتظر لصقُه.
 */
const THUMB = 68;
function useThumbs(image: SkImage | null, active: boolean) {
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!image || !active) return;
    let gone = false;
    const scale = PixelRatio.get();
    const side = Math.round(THUMB * scale);
    const w = image.width();
    const h = image.height();
    const s = side / Math.min(w, h);
    // دفعاتٌ صغيرة بين إطارات الرسم: ستّةٌ وثلاثون قرصاً معاً تحبس الخيطَ لحظة يُفتح التبويب.
    const keys = EDITOR_FILTERS.filter((key) => !(key in thumbs));
    let at = 0;
    const step = () => {
      if (gone) return;
      const batch: Record<string, string> = {};
      for (const key of keys.slice(at, at + 6)) {
        const surface = Skia.Surface.MakeOffscreen(side, side);
        if (!surface) continue;
        const paint = Skia.Paint();
        paint.setColorFilter(Skia.ColorFilter.MakeMatrix(editMatrix(key, NO_ADJUST)));
        surface.getCanvas().drawImageRect(
          image,
          Skia.XYWHRect(0, 0, w, h),
          Skia.XYWHRect((side - w * s) / 2, (side - h * s) / 2, w * s, h * s),
          paint,
        );
        surface.flush();
        batch[key] = `data:image/jpeg;base64,${surface.makeImageSnapshot().encodeToBase64(ImageFormat.JPEG, 80)}`;
      }
      at += 6;
      setThumbs((was) => ({ ...was, ...batch }));
      if (at < keys.length) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [image, active]);
  return thumbs;
}

/** شريطٌ من −١٠٠ إلى ١٠٠ وصفرُه في الوسط، ونقرتان تُعيدانه. */
function Slider({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const [width, setWidth] = useState(0);
  const start = useRef(0);
  const live = useRef({ value, width, onChange });
  live.current = { value, width, onChange };
  const lastTap = useRef(0);
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          start.current = live.current.value;
          const now = Date.now();
          if (now - lastTap.current < 300) live.current.onChange(0);
          lastTap.current = now;
        },
        // الجذرُ من اليمين: السحبُ إلى اليسار يزيد، كما يقرأ العربيّ الشريط.
        onPanResponderMove: (_e, g) => {
          const w = live.current.width || 1;
          live.current.onChange(Math.max(-1, Math.min(1, start.current - (g.dx / w) * 2)));
        },
      }),
    [],
  );
  const pct = (1 - (value + 1) / 2) * 100;
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text style={{ color: "#fff", fontSize: 12.5, fontWeight: "700" }}>{label}</Text>
        <Text style={{ color: "rgba(255,255,255,.6)", fontSize: 12 }}>{ar(Math.round(value * 100))}</Text>
      </View>
      <View
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        {...responder.panHandlers}
        style={{ height: 26, justifyContent: "center" }}
      >
        <View style={{ height: 3, borderRadius: 2, backgroundColor: "rgba(255,255,255,.18)" }} />
        <View style={{ position: "absolute", left: "50%", width: 1, height: 10, backgroundColor: "rgba(255,255,255,.5)" }} />
        <View
          style={{
            position: "absolute",
            left: `${pct}%`,
            marginLeft: -11,
            width: 22,
            height: 22,
            borderRadius: 11,
            backgroundColor: value === 0 ? "#fff" : colors.clay,
          }}
        />
      </View>
    </View>
  );
}
