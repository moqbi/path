import { PhotoEditor } from "../../components/photo-editor";
import { Spinner } from "../../components/spinner";
import { useEffect, useRef, useState } from "react";
import { Alert, View, Pressable, ScrollView, PanResponder, KeyboardAvoidingView, Platform, Image } from "react-native";
import { Text, TextInput } from "../../components/type";
import { SafeAreaView } from "react-native-safe-area-context";
import { Stack, usePreventRemove, useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import * as Picker from "expo-image-picker";
import { LinearGradient } from "expo-linear-gradient";
import { ScreenHeader } from "../../components/screen-header";
import { Sheet } from "../../components/sheet";
import { COVER_HEIGHT, CoverLayer, coverFrame } from "../../components/cover";
import { Avatar, type Frame } from "../../components/avatar";
import { CameraIcon, CheckIcon, CloseIcon } from "../../components/icons";
import { api } from "../../lib/api";
import { uploadFile } from "../../lib/upload";
import { keys } from "../../lib/queries";
import { useSession } from "../../lib/session";
import { brandGradient, colors } from "../../theme/tokens";
import { BIO_MAX } from "@athar/shared";
import { useHandleCheck } from "../../lib/handle";
import { ar } from "../../lib/format";
import { tourSignal } from "../../components/tour";

// بمقاس الغلاف الحقيقيّ: ما يُضبط هنا هو ما يُرى هناك.
const COVER_H = COVER_HEIGHT;

/** شرط الصورة المتحركة — نصّ `ANIMATED.rule` في الويب حرفاً بحرف. */
const ANIMATED_RULE = "GIF أو WebP متحركة · من ١٢٠×١٢٠ إلى ٣٢٠×٣٢٠ · حتى ٣ ميغابايت";

/**
 * تعديل الملف: بابٌ واحد فيه الغلاف ثم الصورة ثم البيانات.
 *
 * كانت أدوات التحرير مبعثرة في الويب — أيقونةٌ على الغلاف وأيقونةٌ على
 * الصورة وصفحةٌ ثالثة — فاجتمعت كلّها هنا: الملف يُقرأ نظيفاً، والتحرير
 * بابٌ يُفتح ويُغلق.
 */
export default function EditProfile() {
  const router = useRouter();
  const client = useQueryClient();
  const me = useSession((state) => state.me);
  const refresh = useSession((state) => state.refresh);

  const [name, setName] = useState(me?.name ?? "");
  const [handle, setHandle] = useState(me?.handle ?? "");
  const [bio, setBio] = useState(me?.bio ?? "");
  const [city, setCity] = useState(me?.city ?? "");
  const [gender, setGender] = useState(me?.gender ?? null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pictureError, setPictureError] = useState<string | null>(null);
  /*
    ما دام الغلافُ يُضبط تقف الصفحةُ كلّها: التمريرُ الأصليّ في آبل يأخذ
    السحبة قبل أن يُسأل الغلاف — فكانت الصفحةُ تتحرّك لا الصورة — وسحبُ
    الحافّة يُرجع الشاشة إلى ما قبلها. رفضُ الإذن في جافاسكربت لا يوقفهما،
    فيُطفآن صراحةً.
  */
  const [framingCover, setFramingCover] = useState(false);
  // فحصُ المعرّف واقتراحُه وهو يُكتب (القاعدة ٣٧٧).
  const handleCheck = useHandleCheck(handle, me?.handle);

  /*
    الغلافُ مسودّةٌ حتى «احفظ» (القاعدة ٤٩٩): كان اختيارُ صورةٍ أو ضبطُ موضعها يُكتب في
    الحال، فمن خرج بـ«×» ظانّاً أنّه تراجع وجد الغلافَ قد تبدّل. الصورةُ تُرفع لتُرى —
    وما لم يُحفظ يكنسه `sweepOrphans` بعد يوم (القاعدة ٤٢٥) — ولا تُلبَس إلا بالحفظ.
  */
  const savedCover = {
    mediaId: me?.coverMediaId ?? null,
    framing: { x: me?.coverX ?? 50, y: me?.coverY ?? 50, zoom: me?.coverZoom ?? 100 },
  };
  const [coverDraft, setCoverDraft] = useState(savedCover);
  const coverImageChanged = coverDraft.mediaId !== savedCover.mediaId;
  const coverChanged =
    coverImageChanged ||
    (coverDraft.mediaId !== null &&
      (Math.round(coverDraft.framing.x) !== Math.round(savedCover.framing.x) ||
        Math.round(coverDraft.framing.y) !== Math.round(savedCover.framing.y) ||
        Math.round(coverDraft.framing.zoom) !== Math.round(savedCover.framing.zoom)));

  const dirty =
    !!me &&
    (coverChanged ||
      name.trim() !== (me.name ?? "") ||
      handle.trim() !== (me.handle ?? "") ||
      bio.trim() !== (me.bio ?? "") ||
      city.trim() !== (me.city ?? "") ||
      (gender ?? null) !== (me.gender ?? null));

  /*
    الخروجُ بلا حفظٍ يُسأل (القاعدة ٤٩٩): «×» والرجوعُ بالسحب وزرُّ أندرويد كلُّها تمرّ
    بـ`usePreventRemove`. وسحبُ آبل الأصليّ لا يُوقفه نداءٌ في جافاسكربت، فيُطفأ ما دام في
    الشاشة ما لم يُحفظ. والحفظُ الناجح يخرج بلا سؤال (`release`).
  */
  const release = usePreventRemove(dirty, ({ repeat }) => {
    Alert.alert("بخروجك ستفقد التغييرات", "ما حفظت التعديلات اللي سويتها على ملفك.", [
      { text: "رجوع", style: "cancel" },
      {
        text: "موافق",
        style: "destructive",
        onPress: () => {
          release();
          repeat();
        },
      },
    ]);
  });

  if (!me) return null;

  async function save() {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      if (coverChanged) {
        if (coverImageChanged) {
          if (coverDraft.mediaId) {
            await api("/v1/me/cover/image", { method: "PUT", body: JSON.stringify({ mediaId: coverDraft.mediaId }) });
          } else {
            await api("/v1/me/cover", { method: "DELETE" });
          }
        }
        if (coverDraft.mediaId) {
          const { x, y, zoom } = coverDraft.framing;
          await api("/v1/me/cover", {
            method: "PUT",
            body: JSON.stringify({ x: Math.round(x), y: Math.round(y), zoom: Math.round(zoom) }),
          });
        }
        tourSignal("cover");
      }
      await api("/v1/me", {
        method: "PATCH",
        // الحقول الثلاثة نصوصٌ لا `null`: الخادم يقرأ الفارغ فراغاً
        // ويمسحه بنفسه، و`null` يرفضه المدقّق قبل أن يصل إليه.
        body: JSON.stringify({
          name: name.trim(),
          handle: handle.trim(),
          bio: bio.trim(),
          city: city.trim(),
          // يُرسَل حين اختاره وحده — فارغُه لا يمسح شيئاً (القاعدة ٢٦٠).
          ...(gender ? { gender } : {}),
        }),
      });
      await refresh();
      await client.invalidateQueries({ queryKey: keys.me });
      // الجولةُ تنتظر الحفظ لتمضي إلى بطاقة الترحيب (القاعدة ٣٢٦).
      tourSignal("profile.saved");
      // النافذة تُغلق نفسها بعد الحفظ — لا تحويلَ من الإجراء.
      release();
      router.back();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "تعذّر الحفظ");
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView edges={[]} style={{ flex: 1, backgroundColor: colors.ground }}>
      <ScreenHeader title="تعديل الملف" back="/me" />

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1 }}
      >
        <Stack.Screen options={{ gestureEnabled: !framingCover && !dirty }} />
        <ScrollView
          scrollEnabled={!framingCover}
          contentContainerStyle={{ paddingBottom: 40, direction: "rtl" }}
          keyboardShouldPersistTaps="handled"
        >
          {/*
            الغلافُ ملاصقٌ للرأس بلا سطرين فوقه: «الغلاف والصورة وبياناتك في
            مكانٍ واحد» ثمّ «الغلاف» كانا يفصلانه عن الرأس بشريطٍ من الورق
            يُقرأ تشوّهاً — والغلافُ يقول نفسه.
          */}
          <CoverEditor
            mediaId={coverDraft.mediaId}
            spec={me.background?.spec ?? null}
            initial={coverDraft.framing}
            onAdjusting={setFramingCover}
            onImage={(mediaId) => setCoverDraft({ mediaId, framing: { x: 50, y: 50, zoom: 100 } })}
            onFraming={(framing) => setCoverDraft((draft) => ({ ...draft, framing }))}
          />

          <View style={{ flexDirection: "row", alignItems: "center", gap: 16, paddingHorizontal: 20, paddingTop: 16 }}>
            <AvatarEditor
              name={me.name}
              size={72}
              mediaId={me.avatarMediaId}
              frame={me.frame}
              charm={me.charm}
              onError={setPictureError}
              onChanged={async () => {
                tourSignal("avatar");
                await refresh();
                await client.invalidateQueries({ queryKey: keys.me });
              }}
            />

            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: colors.groundInk, fontSize: 12.5, fontWeight: "700" }}>
                صورة العرض
              </Text>
              <Text style={{ color: colors.groundInk, fontSize: 11.5, lineHeight: 19, marginTop: 2 }}>
                اضغط الكاميرا على حافة صورتك لتغييرها.
              </Text>

              {/* الشرط والخطأ هنا لا تحت الصورة: تحتها يركبان على النموذج. */}
              {pictureError ? (
                <Text accessibilityRole="alert" style={{ color: colors.live, fontSize: 11, lineHeight: 18, marginTop: 4 }}>
                  {pictureError}
                </Text>
              ) : me.isPlus ? (
                <Text style={{ color: colors.groundInk, fontSize: 11, lineHeight: 18, marginTop: 4 }}>
                  صورة متحركة؟ {ANIMATED_RULE}
                </Text>
              ) : null}
            </View>
          </View>

          <View style={{ paddingHorizontal: 20, paddingTop: 16, gap: 12 }}>
            <Field label="الاسم">
              <TextInput
                value={name}
                onChangeText={(next) => {
                  setName(next);
                  if (next.trim() && next.trim() !== me.name) tourSignal("name");
                }}
                maxLength={40}
                style={INPUT}
              />
            </Field>

            <Field label="المعرّف">
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Text style={{ color: colors.groundInk, fontSize: 15 }}>@</Text>
                <TextInput
                  value={handle}
                  onChangeText={(next) => {
                    setHandle(next);
                    if (next.trim() && next.trim() !== (me.handle ?? "")) tourSignal("handle");
                  }}
                  maxLength={20}
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholder="mohammed"
                  placeholderTextColor={colors.faint}
                  style={[INPUT, { flex: 1, minWidth: 0, textAlign: "left" }]}
                />
              </View>
              <Text
                style={{
                  color: handleCheck.status === "bad" ? colors.live : colors.groundInk,
                  fontSize: 11,
                  marginTop: 4,
                  textAlign: "right",
                  fontWeight: handleCheck.status === "ok" && handle.trim() && handle.trim() !== (me.handle ?? "") ? "700" : "400",
                }}
              >
                {handleCheck.status === "bad"
                  ? handleCheck.error
                  : handleCheck.status === "checking"
                    ? "نتحقّق…"
                    : handleCheck.status === "ok" && handle.trim() && handle.trim() !== (me.handle ?? "")
                      ? "متاح ✓"
                      : "حروف إنجليزية وأرقام و_ ، من ٣ إلى ٢٠ حرفاً. يظهر تحت اسمك."}
              </Text>
              {handleCheck.suggestions.length && handleCheck.status !== "ok" ? (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                  {handleCheck.suggestions.map((one) => (
                    <Pressable
                      key={one}
                      accessibilityRole="button"
                      accessibilityLabel={`استعمل ${one}`}
                      onPress={() => {
                        setHandle(one);
                        tourSignal("handle");
                      }}
                      style={{ height: 30, paddingHorizontal: 12, borderRadius: 15, justifyContent: "center", backgroundColor: colors.chip }}
                    >
                      <Text style={{ color: colors.ink, fontSize: 12.5, fontWeight: "700" }}>@{one}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </Field>

            <Field
              label="نبذة"
              hint={`${ar(BIO_MAX - bio.length)} `}
              warn={bio.length >= BIO_MAX}
            >
              <TextInput
                value={bio}
                onChangeText={setBio}
                maxLength={BIO_MAX}
                multiline
                numberOfLines={3}
                placeholder="سطرٌ عنك…"
                placeholderTextColor={colors.faint}
                style={[INPUT, { height: 92, paddingTop: 12, textAlignVertical: "top", lineHeight: 22 }]}
              />
            </Field>

            <Field label="المدينة">
              <TextInput
                value={city}
                onChangeText={setCity}
                maxLength={40}
                placeholder="الرياض"
                placeholderTextColor={colors.faint}
                style={INPUT}
              />
            </Field>

            <Field label="كيف يخاطبك كتاب سنتك؟">
              <View style={{ flexDirection: "row", gap: 8 }}>
                {(
                  [
                    ["MALE", "ذكر"],
                    ["FEMALE", "أنثى"],
                    ["UNSPECIFIED", "أفضّل ألّا أقول"],
                  ] as const
                ).map(([value, label]) => {
                  const on = gender === value;
                  return (
                    <Pressable
                      key={value}
                      onPress={() => setGender(value)}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: on }}
                      style={{
                        flex: value === "UNSPECIFIED" ? 1.6 : 1,
                        alignItems: "center",
                        paddingVertical: 10,
                        borderRadius: 12,
                        borderWidth: 1,
                        borderColor: on ? colors.clay : colors.line,
                        backgroundColor: on ? colors.clay : colors.paper,
                      }}
                    >
                      <Text style={{ color: on ? colors.onBrand : colors.ink, fontSize: 13, fontWeight: on ? "700" : "500" }}>{label}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={{ color: colors.groundInk, fontSize: 11.5, marginTop: 6 }}>لا يظهر لأحد — يستعمله كتاب سنتك ليخاطبك بصيغتك.</Text>
            </Field>

            {error ? (
              <Text accessibilityRole="alert" style={{ color: colors.live, fontSize: 12.5, textAlign: "right" }}>
                {error}
              </Text>
            ) : null}

            <Pressable onPress={save} disabled={saving} style={{ marginTop: 4, opacity: saving ? 0.6 : 1 }}>
              <LinearGradient
                colors={[brandGradient[0], brandGradient[1]]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={{ height: 50, borderRadius: 12, alignItems: "center", justifyContent: "center" }}
              >
                {saving ? (
                  <Spinner color={colors.onBrand} />
                ) : (
                  <Text style={{ color: colors.onBrand, fontSize: 14.5, fontWeight: "700" }}>احفظ</Text>
                )}
              </LinearGradient>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const INPUT = {
  height: 48,
  borderRadius: 12,
  borderWidth: 1,
  borderColor: colors.line,
  backgroundColor: colors.card,
  paddingHorizontal: 16,
  fontSize: 13.5,
  color: colors.ink,
  textAlign: "right",
} as const;

function Field({
  label,
  children,
  hint,
  warn,
}: {
  label: string;
  children: React.ReactNode;
  /** عدّادٌ في طرف السطر — ما بقي من الحروف. */
  hint?: string;
  warn?: boolean;
}) {
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Text
          style={{ flex: 1, minWidth: 0, color: colors.groundInk, fontSize: 12.5, fontWeight: "700", textAlign: "right" }}
        >
          {label}
        </Text>
        {hint ? (
          <Text style={{ color: warn ? colors.live : colors.groundInk, fontSize: 11 }}>{hint}</Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

/**
 * الغلاف وأزراره: تغييره، وضبط موضعه، وإزالته.
 *
 * **والضبطُ في كل اتجاه وبالتقريب**: إصبعٌ يسحب الصورة يميناً ويساراً
 * وأعلى وأسفل، وإصبعان يقرّبانها ويبعّدانها. كان رأسيّاً وحده.
 *
 * والسحبُ **يتبع الإصبع بالبكسل**: المسافةُ التي يقطعها الموضع من صفرٍ
 * إلى مئة على الشاشة هي ما يزيد من الصورة المكبَّرة عن إطارها
 * (`القُرب × عرضها المملوء − عرض الإطار`)، فتُقسم الحركةُ عليها. والملفُّ
 * لا يُقصّ: يُحفظ أيُّ جزءٍ منه يُرى وبأيّ قُرب.
 *
 * والإطارُ بمقاس الغلاف الحقيقيّ (`COVER_HEIGHT`) — كان أقصر فيُضبط غيرُ
 * ما يُرى.
 */
type Framing = { x: number; y: number; zoom: number };

const clampTo = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));

function CoverEditor({
  mediaId,
  spec,
  initial,
  onImage,
  onFraming,
  onAdjusting,
}: {
  mediaId: string | null;
  spec: string | null;
  initial: Framing;
  /** صورةٌ اختيرت أو أُزيلت — مسودّةٌ حتى «احفظ» في الصفحة. */
  onImage: (mediaId: string | null) => void;
  /** موضعٌ اعتُمد — مسودّةٌ كذلك. */
  onFraming: (framing: Framing) => void;
  /** الصفحةُ تُطفئ تمريرها وسحبَ حافّتها ما دام الغلافُ يُضبط. */
  onAdjusting?: (on: boolean) => void;
}) {
  const [framing, setFraming] = useState<Framing>(initial);
  const [adjusting, setAdjustingState] = useState(false);
  const setAdjusting = (on: boolean) => {
    setAdjustingState(on);
    onAdjusting?.(on);
  };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const live = useRef<Framing>(initial);
  const start = useRef<Framing>(initial);
  const pinchFrom = useRef<number | null>(null);
  const box = useRef({ width: 0, height: COVER_H });
  const natural = useRef<{ width: number; height: number } | null>(null);

  const apply = (next: Framing) => {
    live.current = next;
    setFraming(next);
  };

  // ما حُفظ هو الأصل: غلافٌ جديد يبدأ من الوسط على الخادم، فيتبعه هنا
  // — لا يبقى على الشاشة موضعُ صورةٍ ذهبت.
  useEffect(() => {
    if (!adjusting) apply(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaId, initial.x, initial.y, initial.zoom]);

  /** كم بكسلاً يقطع الموضعُ من صفرٍ إلى مئة على الشاشة، في كل محور. */
  const travel = (zoom: number) => {
    if (!natural.current || box.current.width === 0) return { x: 0, y: 0 };
    const filled = coverFrame(box.current, natural.current, 50, 50);
    const scale = zoom / 100;
    return {
      x: Math.max(0, scale * filled.width - box.current.width),
      y: Math.max(0, scale * filled.height - box.current.height),
    };
  };

  const spread = (touches: readonly { pageX: number; pageY: number }[]) =>
    Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY);

  const drag = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      // في طور الالتقاط: الإطارُ داخل صفحةٍ تتمرّر، وبلا ذلك تأخذ الصفحةُ
      // السحبةَ الرأسيّة لنفسها فلا يتحرّك الغلاف إلا أفقياً.
      onMoveShouldSetPanResponderCapture: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        start.current = live.current;
        pinchFrom.current = null;
      },
      onPanResponderMove: (event, gesture) => {
        const touches = event.nativeEvent.touches;

        // إصبعان: تقريبٌ وتبعيد — والموضعُ باقٍ كما هو.
        if (touches.length >= 2) {
          const now = spread(touches);
          if (pinchFrom.current === null) {
            pinchFrom.current = now;
            start.current = live.current;
            return;
          }
          const zoom = clampTo(Math.round(start.current.zoom * (now / pinchFrom.current)), 100, 300);
          apply({ ...live.current, zoom });
          return;
        }

        // رفعُ إصبعٍ من اثنين لا يقفز بالصورة: تبدأ السحبةُ من هنا.
        if (pinchFrom.current !== null) {
          pinchFrom.current = null;
          start.current = { ...live.current };
          return;
        }

        // إصبعٌ واحد: السحبُ يمنةً يكشف ما على اليسار فينقص `x`، وكذا الرأسيّ.
        const span = travel(start.current.zoom);
        apply({
          zoom: start.current.zoom,
          x: span.x > 0 ? clampTo(start.current.x - (gesture.dx / span.x) * 100, 0, 100) : start.current.x,
          y: span.y > 0 ? clampTo(start.current.y - (gesture.dy / span.y) * 100, 0, 100) : start.current.y,
        });
      },
      onPanResponderRelease: () => {
        pinchFrom.current = null;
      },
    }),
  ).current;

  const nudgeZoom = (by: number) =>
    apply({ ...live.current, zoom: clampTo(live.current.zoom + by, 100, 300) });

  async function pick() {
    setError(null);
    const granted = await Picker.requestMediaLibraryPermissionsAsync();
    if (!granted.granted) return setError("لازم تسمح بالوصول لألبومك.");

    const result = await Picker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.9 });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];

    setBusy(true);
    try {
      const uploaded = await uploadFile(asset.uri, asset.mimeType ?? "image/jpeg", "COVER", asset);
      onImage(uploaded);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "تعذّر رفع الغلاف");
    } finally {
      setBusy(false);
    }
  }

  function savePosition() {
    setAdjusting(false);
    onFraming({ ...live.current });
  }

  function remove() {
    onImage(null);
  }

  return (
    <View>
      <View
        style={{ height: COVER_H, overflow: "hidden" }}
        onLayout={(event) => {
          box.current = { width: event.nativeEvent.layout.width, height: COVER_H };
        }}
        {...(adjusting ? drag.panHandlers : {})}
      >
        <CoverLayer
          mediaId={mediaId}
          spec={spec}
          height={COVER_H}
          x={framing.x}
          y={framing.y}
          zoom={framing.zoom}
          onNatural={(width, height) => {
            natural.current = { width, height };
          }}
        />

        {adjusting ? (
          <>
            <View style={{ position: "absolute", inset: 0, backgroundColor: "rgba(14,26,36,.25)" }} pointerEvents="none" />
            <Text
              pointerEvents="none"
              style={{ position: "absolute", left: 0, right: 0, top: COVER_H / 2 - 10, textAlign: "center", color: "#fff", fontSize: 12.5, fontWeight: "600" }}
            >
              اسحبها بإصبع، وقرّبها بإصبعين
            </Text>

            {/* القُربُ بزرّين أيضاً: من لا يعرف القرص بإصبعين يجد بابه. */}
            <View style={{ position: "absolute", top: 12, right: 12, flexDirection: "row", gap: 8 }}>
              <Chip onPress={() => nudgeZoom(-20)} label="أبعِد" round>
                <Text style={{ color: "#f7f5ef", fontSize: 17, fontWeight: "700" }}>−</Text>
              </Chip>
              <Chip onPress={() => nudgeZoom(20)} label="قرّب" round>
                <Text style={{ color: "#f7f5ef", fontSize: 17, fontWeight: "700" }}>+</Text>
              </Chip>
            </View>

            {/* أسفل اليسار: الوسط تحجبه صورة العرض فلا يُضغط. */}
            <View style={{ position: "absolute", bottom: 12, left: 12, flexDirection: "row", gap: 8 }}>
              <Chip onPress={savePosition} bright icon={<CheckIcon size={14} color={colors.onBrand} />}>
                اعتمد الموضع
              </Chip>
              <Chip
                onPress={() => {
                  apply(initial);
                  setAdjusting(false);
                }}
              >
                إلغاء
              </Chip>
            </View>
          </>
        ) : (
          <View style={{ position: "absolute", top: 14, right: 14, flexDirection: "row", gap: 8 }}>
            <Chip onPress={pick} icon={<CameraIcon size={14} color="#f7f5ef" />}>
              الغلاف
            </Chip>

            {mediaId ? (
              <>
                <Chip onPress={() => setAdjusting(true)}>اضبط</Chip>
                <Chip onPress={remove} label="أزل الغلاف" round>
                  <CloseIcon size={15} color="#f7f5ef" />
                </Chip>
              </>
            ) : null}
          </View>
        )}

        {busy ? (
          <View style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(14,26,36,.35)" }}>
            <Spinner color="#f7f5ef" />
          </View>
        ) : null}
      </View>

      {error ? (
        <Text accessibilityRole="alert" style={{ color: colors.live, fontSize: 11.5, paddingHorizontal: 20, paddingTop: 6, textAlign: "right" }}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

function Chip({
  children,
  onPress,
  icon,
  bright,
  round,
  label,
}: {
  children: React.ReactNode;
  onPress: () => void;
  icon?: React.ReactNode;
  bright?: boolean;
  round?: boolean;
  label?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        borderRadius: 999,
        paddingHorizontal: round ? 0 : 12,
        paddingVertical: round ? 0 : 8,
        width: round ? 36 : undefined,
        height: round ? 36 : undefined,
        backgroundColor: bright ? colors.clay : "rgba(14,26,36,.55)",
      }}
    >
      {icon}
      {round ? (
        children
      ) : (
        <Text style={{ color: bright ? colors.onBrand : "#f7f5ef", fontSize: 11, fontWeight: "600" }}>
          {children}
        </Text>
      )}
    </Pressable>
  );
}

/**
 * صورة العرض وزرّها.
 *
 * الزرّ على يمين الصورة: اليسار مقعد التشارم في كل مكان. والصورة
 * المتحركة من مزايا آثار+ — تُرفع بملفها كما هي، فلا `canvas` يقتل حركتها.
 */
export function AvatarEditor({
  name,
  size,
  mediaId,
  frame,
  charm,
  onError,
  onChanged,
}: {
  name: string;
  size: number;
  mediaId: string | null;
  frame: Frame;
  charm?: { spec: string; mediaId: string | null } | null;
  /** الخطأ يُرفع إلى عمود الوصف — تحت الصورة يركب على النموذج. */
  onError: (message: string | null) => void;
  onChanged: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState<Picker.ImagePickerAsset | null>(null);
  // المحرّرُ قبل المعاينة (القاعدة ٥٧٠): قصٌّ مربّعٌ وفلترٌ وتعديل — والمتحرّكةُ تتجاوزه.
  const [editing, setEditing] = useState<Picker.ImagePickerAsset | null>(null);
  const setError = onError;

  async function pick() {
    setError(null);
    const granted = await Picker.requestMediaLibraryPermissionsAsync();
    if (!granted.granted) return setError("لازم تسمح بالوصول لألبومك.");

    const result = await Picker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.9 });
    if (result.canceled || !result.assets[0]) return;
    // لا رفعَ قبل أن يراها: الاختيارُ يفتح المحرّرَ ثمّ معاينةً فيها «اعتمدها».
    const asset = result.assets[0];
    const animated = asset.mimeType === "image/gif" || asset.mimeType === "image/webp" || /\.gif$/i.test(asset.uri);
    if (animated) setChosen(asset);
    else setEditing(asset);
  }

  /**
   * صورةُ العرض تُراجَع قبل أن تُعتمد — **بقرار المالك**: وجهُك يراه كلُّ
   * من في دائرتك، وضغطةٌ في الألبوم على غير المقصود كانت تنشره في الحال.
   * والمعاينةُ دائرةٌ بمقاسها الحقيقيّ في الملف لا مربّعُ الألبوم، فيُرى
   * ما سيُقصّ منها. ولا `allowsEditing` من النظام: قصُّه يُسطّح الصورة
   * المتحرّكة إطاراً واحداً (القاعدة ٨٢).
   */
  async function confirm() {
    const asset = chosen;
    if (!asset) return;
    setChosen(null);
    setBusy(true);
    try {
      const uploaded = await uploadFile(asset.uri, asset.mimeType ?? "image/jpeg", "AVATAR", asset);
      await api("/v1/me/avatar", { method: "PUT", body: JSON.stringify({ mediaId: uploaded }) });
      await onChanged();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "تعذّر رفع الصورة");
    } finally {
      setBusy(false);
    }
  }

  return (
    // الصندوق بمقاس الصورة تماماً: شرطُ الصورة المتحركة تحته مرفوعٌ من
    // السياق (`absolute`) كما في الويب، وإلا مدّ العمودَ إلى عرضه هو
    // فطار زرّ الكاميرا عن حافة الصورة وضاق نصّها المجاور.
    <View style={{ width: size, height: size }}>
      <View style={{ width: size, height: size }}>
        <Avatar name={name} size={size} frame={frame} mediaId={mediaId} charm={charm} />

        <Pressable
          onPress={pick}
          accessibilityRole="button"
          accessibilityLabel="غيّر صورتك"
          style={{
            position: "absolute",
            bottom: -4,
            right: -4,
            width: 36,
            height: 36,
            borderRadius: 18,
            alignItems: "center",
            justifyContent: "center",
            borderWidth: 2,
            borderColor: colors.paper,
            backgroundColor: colors.clay,
          }}
        >
          {busy ? (
            <Spinner size="small" color={colors.onBrand} />
          ) : (
            <CameraIcon size={16} color={colors.onBrand} />
          )}
        </Pressable>
      </View>

      <PhotoEditor
        source={editing}
        aspects={["square"]}
        title="صورتك"
        done="التالي"
        onCancel={() => setEditing(null)}
        onDone={(photo) => {
          const asset = editing;
          setEditing(null);
          if (asset) setChosen({ ...asset, uri: photo.uri, width: photo.width, height: photo.height, mimeType: photo.mimeType });
        }}
      />

      {chosen ? (
        <Sheet title="صورتك الجديدة" onClose={() => setChosen(null)}>
          <View style={{ alignItems: "center", paddingVertical: 12 }}>
            <Image
              source={{ uri: chosen.uri }}
              style={{ width: 160, height: 160, borderRadius: 80, backgroundColor: colors.chip }}
              resizeMode="cover"
            />
            <Text style={{ color: colors.muted, fontSize: 12, marginTop: 10, textAlign: "center" }}>
              هكذا تظهر لدائرتك.
            </Text>
          </View>
          <Pressable
            onPress={() => void confirm()}
            style={{ height: 48, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.clay, marginTop: 8 }}
          >
            <Text style={{ color: colors.onBrand, fontSize: 14, fontWeight: "700" }}>اعتمدها</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setChosen(null);
              void pick();
            }}
            style={{ height: 46, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.chip, marginTop: 8 }}
          >
            <Text style={{ color: colors.ink2, fontSize: 13.5, fontWeight: "600" }}>اختر غيرها</Text>
          </Pressable>
        </Sheet>
      ) : null}
    </View>
  );
}
