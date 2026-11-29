import { Spinner } from "../components/spinner";
import { useContentWidth } from "../lib/pane";
import { useEffect, useRef, useState } from "react";
import { useKeyboardInset } from "../lib/keyboard";
import { Alert, View, Pressable, ScrollView, Image, StyleSheet, useWindowDimensions, type ScrollViewInstance } from "react-native";
import { PhotoFrameEditor } from "../components/photo-frame";
import { Text, TextInput } from "../components/type";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import * as Picker from "expo-image-picker";
import * as Location from "../lib/location";
import { useQueryClient } from "@tanstack/react-query";
import { AthrMark } from "../components/brand";
import { PeopleSheet, PickerButton, type Friend } from "../components/people-sheet";
import { CloseIcon, LockIcon, PinIcon, PlusIcon, WithIcon } from "../components/icons";
import { api } from "../lib/api";
import { quietFix } from "../lib/quiet-fix";
import { uploadFile, uploadMomentVideo } from "../lib/upload";
import { VideoWindowBar, VideoWindowPreview } from "../components/video-window";
import { maybeAskToRate } from "../lib/rate";
import { useCircle } from "../lib/queries";
import { useSession } from "../lib/session";
import { fullRatio, MOMENT_PHOTOS_MAX, MOMENT_VIDEO_SECONDS, STORY_VIDEO_SOURCE, POLL_DAYS, POLL_DAYS_DEFAULT, POLL_OPTION_MAX } from "@athar/shared";
import { DEV_FEATURES } from "../lib/dev-features";
import { ar } from "../lib/format";
import { appleNearby, appleSearch } from "../lib/apple-places";
import { SourceSheet } from "../components/source-sheet";
import { takeShot } from "../lib/capture";
import { takeShared } from "../lib/share-in";
import { colors } from "../theme/tokens";

/** مكانٌ قريب كما يردّه `/v1/places/nearby`. */
type NearbyPlace = { id: string; name: string; kind: string | null; meters: number };

type Kind = "PHOTO" | "THOUGHT" | "PLACE" | "MUSIC";

type Picked = { uri: string; width: number; height: number; mime: string };

/** المسافةُ بين قراءتين بالأمتار — لتُترك القائمة ما لم يبتعد الموقع فعلاً. */
function metersApart(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180 * Math.cos((a.lat * Math.PI) / 180);
  return Math.sqrt(dLat * dLat + dLng * dLng) * 6371000;
}

/** حدّ نصّ اللحظة: ما زاد عن هذا يصير مقالاً لا لحظة. */
const TEXT_MAX = 250;

const HINT: Record<Kind, string> = {
  PHOTO: "اكتب شي عن الصورة أو المقطع…",
  THOUGHT: "وش في بالك؟",
  PLACE: "",
  MUSIC: "",
};

export default function Compose() {
  const keyboard = useKeyboardInset();
  const scroller = useRef<ScrollViewInstance>(null);
  // موضعُ الحقل في المحتوى، ويُمرَّر إليه حين يظهر الكيبورد وهو مُركَّز.
  const fieldTop = useRef(0);
  const [fieldY, setFieldY] = useState<number | null>(null);
  useEffect(() => {
    if (keyboard > 0 && fieldY !== null) {
      requestAnimationFrame(() => scroller.current?.scrollTo({ y: Math.max(0, fieldY - 12), animated: true }));
    }
  }, [keyboard, fieldY]);
  const params = useLocalSearchParams<{ kind?: string }>();
  const kind = (["PHOTO", "THOUGHT", "PLACE", "MUSIC"].includes(params.kind ?? "")
    ? params.kind
    : "THOUGHT") as Kind;

  const router = useRouter();
  const client = useQueryClient();
  const circle = useCircle();

  const friends: Friend[] = circle.data?.members ?? [];
  const groups = circle.data?.groups ?? [];

  const [text, setText] = useState("");
  /*
    استطلاعُ المشرف على خاطرته (القاعدة ٢٨٩): السؤالُ نصُّها، وخياران إلى أربعة.
    `null` = بلا استطلاع.
  */
  /*
    مشتركُ آثار+ (القاعدة ٤٧٤): صورُه تُرفع بجودةٍ عالية، والمحرّرُ بنسبة الصورة الأولى لا مربّعاً
    — كما ستُرى في البطاقة. وما خرج عن ٣:٤ و٢:١ وحده يُضبط موضعُه بالسحب.
  */
  const plus = useSession((state) => Boolean(state.me?.isPlus));
  const canPoll = useSession((state) => Boolean(state.me?.canGroups)) && kind === "THOUGHT";
  const [poll, setPoll] = useState<string[] | null>(null);
  const [pollDays, setPollDays] = useState<number>(POLL_DAYS_DEFAULT);
  const pollReady = !poll || poll.filter((option) => option.trim()).length >= 2;
  const [musicUrl, setMusicUrl] = useState("");
  const [picture, setPicture] = useState<Picked | null>(null);
  // الصورُ بعد الأولى (القاعدة ٣٤٣) — في نسخة التطوير وحدها.
  const [extras, setExtras] = useState<Picked[]>([]);
  /*
    مقطعُ اللحظة (القاعدة ٤٣٤): بدل الصور لا معها، وما زاد على عشرين ثانيةً يُختار
    منه بالمقبضين كمقطع القصّة ويقصّه الخادم.
  */
  const [clip, setClip] = useState<(Picked & { seconds: number; start: number; length: number }) | null>(null);
  const takeClip = (one: Picked & { seconds: number }) => {
    setClip({ ...one, start: 0, length: Math.min(one.seconds, MOMENT_VIDEO_SECONDS) });
    setPicture(null);
    setExtras([]);
    resetFraming();
  };
  const room = MOMENT_PHOTOS_MAX - (picture ? 1 : 0) - extras.length;
  /*
    موضعُ كلّ صورةٍ في إطار البطاقة — يبدأ من الوسط، ويُضبط لأيّها اختير من الصفّ لا
    للأولى وحدها (القاعدة ٣٤٨). بالمسار لا بالترتيب: حذفُ صورةٍ يُزيح ما بعدها.
  */
  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>({});
  const [selected, setSelected] = useState(0);
  const all = picture ? [picture, ...extras] : [];
  const editing = all[Math.min(selected, Math.max(0, all.length - 1))] ?? null;
  const posOf = (uri: string) => positions[uri] ?? { x: 50, y: 50 };
  const photoPos = picture ? posOf(picture.uri) : { x: 50, y: 50 };
  const resetFraming = () => {
    setPositions({});
    setSelected(0);
  };
  const [framing, setFraming] = useState(false);
  // الصورةُ تُضبط في مربّعٍ يُرى كلُّه: على الآيباد والآيفون المُدار لا يتجاوز ٥٦٠ ولا ارتفاعَ
  // الشاشة — مربّعٌ أطولُ منها يتنازع وتمريرَها (القاعدة ٤٦٨).
  const { height: screenHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  /*
    نافذةٌ لا صفحة (القاعدة ٤٩٩) — كنافذتَي المود والسؤال: تطفو فوق ما فُتحت منه، بعرضٍ أقصاه
    ٥٦٠ في الوسط، وارتفاعُها ما بقي من الشاشة. وما في داخلها يُحسب من عرضها لا من عرض الشاشة.
  */
  const windowWidth = Math.min(useContentWidth() - 20, 560);
  const windowHeight = screenHeight - insets.top - Math.max(insets.bottom, 12) - 24;
  const screenWidth = Math.min(windowWidth, 600, Math.max(280, screenHeight - 100));
  // مقطعُ لحظة آثار+ بنسبته كما سيُرى (القاعدة ٤٧٤)، وغيرُه مربّع.
  const clipHeight = (screenWidth - 40) / ((plus && clip ? fullRatio(clip.width, clip.height) : null) ?? 1);
  const [asking, setAsking] = useState(false);
  const [withIds, setWithIds] = useState<string[]>([]);
  const [audience, setAudience] = useState("CIRCLE");
  // «الكل ما عدا…»: التصنيفُ الذي لا يراها (القاعدة ٢٥٥).
  const [except, setExcept] = useState<string | null>(null);
  const [viewers, setViewers] = useState<string[]>([]);
  const [sheet, setSheet] = useState<"with" | "viewers" | null>(null);

  const [wantPlace, setWantPlace] = useState(kind === "PLACE");
  const [fix, setFix] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(kind === "PLACE");
  const [geoError, setGeoError] = useState<string | null>(null);
  /*
    الأماكن حولك: أقربُ عنوانٍ يردّ شارعاً، والشارع لا يقول أين أنت —
    في المقهى أم في المطعم المجاور (القاعدة ٦٣). فتُعرض المعالم
    المسمّاة حولك ويُختار منها، وبلا اختيارٍ يُكتب أقربُ عنوان.
  */
  const [around, setAround] = useState<NearbyPlace[]>([]);
  const [asking2, setAsking2] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  // من أين جاءت القائمة؟ — تُنسب إلى مصدرها حين تُعرض بلا خريطته.
  const [source, setSource] = useState<string>("osm");
  // بحثٌ بالاسم لما لم يظهر في القائمة.
  const [query, setQuery] = useState("");
  /*
    القائمةُ تُطوى بالاختيار ولا تُفتح إلا بـ«غيّر» (القاعدة ٢١٢): قائمةٌ
    باقيةٌ بعد الاختيار تدفع «مع مين؟» وزرَّ النشر عشرين صفّاً إلى أسفل،
    ولا يُعرف أَحُفظ الاختيار أم ينتظر شيئاً آخر.
  */
  const [browsing, setBrowsing] = useState(false);
  const listOpen = !chosen || browsing;
  const choose = (name: string | null) => {
    setChosen(name);
    setBrowsing(false);
    setQuery("");
  };
  const [found, setFound] = useState<NearbyPlace[] | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * المكان يأتي من الجهاز لا من لوحة المفاتيح.
   *
   * في لحظة المكان يُطلب الإذن فور فتح الشاشة — لحظةُ مكانٍ بلا إحداثيات
   * ليست لحظة مكان. وفي غيرها لا يُطلب إلا إذا ضُغط زرّ الموقع: إذنٌ
   * يُطلب بلا سبب يُرفض بلا تفكير.
   */
  useEffect(() => {
    if (!wantPlace) return;
    let alive = true;

    (async () => {
      setLocating(true);
      setGeoError(null);
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (!alive) return;

      if (status !== "granted") {
        setLocating(false);
        setGeoError("لازم تسمح بالوصول لموقعك عشان تضيف مكاناً.");
        return;
      }

      /*
        آخرُ موقعٍ يعرفه الجهاز أوّلاً — في جزءٍ من الثانية — فتبدأ قائمةُ
        الأماكن فوراً، ثمّ قراءةٌ دقيقة تُصحّحها إن ابتعدت. كانت الشاشة تنتظر
        قراءة GPS عالية الدقّة كاملةً (ثوانٍ، وأطولَ داخل المباني) قبل أن
        تسأل عن مكانٍ واحد. والدقيقةُ بمهلة: ما لم تأتِ في ثمانٍ يبقى ما جاء.
      */
      let first: { lat: number; lng: number } | null = null;
      try {
        const known = await Location.getLastKnownPositionAsync({ maxAge: 2 * 60 * 1000, requiredAccuracy: 150 });
        if (known && alive) {
          first = { lat: known.coords.latitude, lng: known.coords.longitude };
          setFix(first);
          setLocating(false);
        }
      } catch {
        /* لا موقعَ محفوظ — تبقى القراءة الدقيقة */
      }

      try {
        const here = await Promise.race([
          // دقّةٌ عالية: «المتوازن» يخطئ مئات الأمتار فتُعرض أماكن الحيّ المجاور.
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
          new Promise<null>((done) => setTimeout(() => done(null), 8000)),
        ]);
        const fallback = here ?? (first ? null : await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
        const point = here ?? fallback;
        if (!alive || !point) return;
        const next = { lat: point.coords.latitude, lng: point.coords.longitude };
        // لا يُعاد السؤال لخطواتٍ قليلة: القائمةُ لا تقفز تحت إصبعٍ يختار.
        if (!first || metersApart(first, next) > 60) setFix(next);
      } catch {
        if (alive && !first) setGeoError("تعذّر تحديد موقعك. جرّب مرة ثانية.");
      } finally {
        if (alive) setLocating(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [wantPlace]);

  useEffect(() => {
    if (!fix) {
      setAround([]);
      setChosen(null);
      return;
    }
    let alive = true;
    setAsking2(true);
    /*
      خرائطُ آبل أوّلاً على الآيفون (`lib/apple-places.ts`)، والخادمُ حين لا
      وحدةَ أو تفشل أو لا تجد شيئاً — فلا تبقى القائمةُ فارغةً لعطلٍ في طرف.
    */
    const fromServer = () =>
      api<{ places: NearbyPlace[]; source?: string }>(`/v1/places/nearby?lat=${fix.lat}&lng=${fix.lng}`).then(
        (row) => ({ places: row.places, source: row.source ?? "osm" }),
      );
    appleNearby(fix.lat, fix.lng)
      .catch(() => null)
      .then((apple) => (apple && apple.length > 0 ? { places: apple, source: "apple" } : fromServer()))
      .then((row) => {
        if (!alive) return;
        setAround(row.places);
        setSource(row.source);
      })
      .catch(() => alive && setAround([]))
      .finally(() => alive && setAsking2(false));
    return () => {
      alive = false;
    };
  }, [fix]);

  // البحثُ بعد أن يقف الإصبع — لا نداءَ مع كل حرف.
  useEffect(() => {
    const q = query.trim();
    if (!fix || q.length < 2) {
      setFound(null);
      return;
    }
    let alive = true;
    const timer = setTimeout(() => {
      const fromServer = () =>
        api<{ places: NearbyPlace[] }>(
          `/v1/places/search?lat=${fix.lat}&lng=${fix.lng}&q=${encodeURIComponent(q)}`,
        ).then((row) => row.places);
      appleSearch(q, fix.lat, fix.lng)
        .catch(() => null)
        .then((apple) => (apple ? apple : fromServer()))
        .then((places) => alive && setFound(places))
        .catch(() => alive && setFound([]));
    }, 450);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query, fix]);

  /*
    العودة من الكاميرا: اللقطة تنتظر في `lib/capture`، وتُقرأ مرّةً
    وتُمحى. و`useFocusEffect` لأنّ هذه الشاشة لم تُبنَ من جديد — هي
    قائمةٌ تحت الكاميرا بحالتها كلّها، فلا `useEffect` يُنبّهها.
  */
  useFocusEffect(() => {
    // وما شُورك من تطبيقٍ آخر (القاعدة ٣٠٦) يُقرأ مرّةً كلقطة الكاميرا.
    const shared = takeShared();
    if (shared?.kind === "PHOTO") {
      setPicture(shared.picture);
      resetFraming();
      // أندرويد قد لا يقول الأبعاد، والإطارُ يُحسب منها.
      if (!shared.picture.width) {
        Image.getSize(shared.picture.uri, (width, height) =>
          setPicture((now) => (now?.uri === shared.picture.uri ? { ...now, width, height } : now)),
        );
      }
    } else if (shared?.kind === "MUSIC") setMusicUrl(shared.url);
    else if (shared?.kind === "THOUGHT") setText(shared.text.slice(0, TEXT_MAX));
    const shot = takeShot();
    if (shot?.video) {
      takeClip({ uri: shot.uri, width: shot.width, height: shot.height, mime: shot.mime, seconds: Math.max(1, Math.round(shot.seconds)) });
    } else if (shot) {
      setPicture({ uri: shot.uri, width: shot.width, height: shot.height, mime: shot.mime });
      setClip(null);
      resetFraming();
    }
  });

  /** `more`: يُضاف إلى ما اختير لا يُستبدل (القاعدة ٣٤٣). */
  async function pickImage(more = false) {
    setAsking(false);
    const { status } = await Picker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      setError("لازم تسمح بالوصول لألبومك.");
      return;
    }
    const result = await Picker.launchImageLibraryAsync({
      // الإضافةُ إلى الصور صورٌ، والاختيارُ الأوّل صورٌ أو مقطعٌ واحد (القاعدة ٤٣٤).
      mediaTypes: more ? ["images"] : ["images", "videos"],
      videoExportPreset: Picker.VideoExportPreset.H264_1280x720,
      quality: 0.85,
      // يُصغَّر قبل الرفع: ميغاباياتٌ لا تُرسل ليُعاد تصغيرها على الخادم.
      allowsEditing: false,
      // حتى خمسٍ في لحظةٍ واحدة تُقلَّب يميناً ويساراً (القاعدة ٣٤٣).
      ...(DEV_FEATURES
        ? { allowsMultipleSelection: true, selectionLimit: more ? Math.max(1, room) : MOMENT_PHOTOS_MAX, orderedSelection: true }
        : {}),
    });
    if (result.canceled || !result.assets[0]) return;
    const film = more ? undefined : result.assets.find((asset) => asset.type === "video");
    if (film) {
      const seconds = Math.round((film.duration ?? 0) / 1000);
      if (seconds > STORY_VIDEO_SOURCE.seconds) {
        setError(`المقطع طويل جداً — اختر مقطعاً أقصر من ${ar(STORY_VIDEO_SOURCE.seconds / 60)} دقائق`);
        return;
      }
      takeClip({ uri: film.uri, width: film.width, height: film.height, mime: film.mimeType ?? "video/mp4", seconds: Math.max(1, seconds) });
      return;
    }
    const picked = result.assets.map((asset) => ({
      uri: asset.uri,
      width: asset.width,
      height: asset.height,
      mime: asset.mimeType ?? "image/jpeg",
    }));
    if (more && picture) {
      setExtras((now) => [...now, ...picked].slice(0, MOMENT_PHOTOS_MAX - 1));
      return;
    }
    setPicture(picked[0]);
    setExtras(picked.slice(1, MOMENT_PHOTOS_MAX));
    setClip(null);
    resetFraming();
  }

  /** حذفُ صورةٍ من المختارة: الأولى تحلّ محلّها التاليةُ. */
  function dropPicture(index: number) {
    if (index === 0) {
      setPicture(extras[0] ?? null);
      setExtras((now) => now.slice(1));
    } else {
      setExtras((now) => now.filter((_, at) => at !== index - 1));
    }
    // ما ضُبط من الباقيات يبقى بمسارها، والمحرّرُ يعود إلى الأولى.
    setSelected(0);
  }

  const ready =
    (kind === "MUSIC"
      ? musicUrl.trim().length > 6
      : kind === "THOUGHT"
        ? text.trim().length > 0 && pollReady
        : kind === "PLACE"
          ? !!fix
          : !!picture || !!clip || text.trim().length > 0) &&
    (audience !== "EXCEPT" || except !== null);

  async function publish() {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);

    try {
      const videoId =
        clip && kind === "PHOTO"
          ? await uploadMomentVideo(clip.uri, clip.mime, clip.start, clip, clip.seconds > MOMENT_VIDEO_SECONDS ? clip.length : undefined)
          : undefined;
      const mediaId = picture && !videoId
        ? await uploadFile(picture.uri, picture.mime, "MOMENT", picture, plus)
        : undefined;
      // واحدةً بعد أخرى لا معاً: خمسُ رفعاتٍ على شبكة جوّالٍ تتزاحم فتبطؤ كلُّها.
      const photos: string[] = [];
      if (mediaId && kind === "PHOTO") {
        for (const one of extras) photos.push(await uploadFile(one.uri, one.mime, "MOMENT", one, plus));
      }

      // بابٌ واحد لكل الأنواع، والأغنية رابطٌ فيه لا مساراً على حدة.
      // لـ«خريطتي» وحدها (القاعدة ٣٨١): لحظةٌ بلا موقعٍ مختار تحمل موضعَ الجهاز لصاحبها.
      const here = fix ? null : await quietFix();
      await api("/v1/moments", {
        method: "POST",
        body: JSON.stringify({
          kind,
          text: text.trim() || undefined,
          mediaId,
          videoId,
          photoX: mediaId ? photoPos.x : undefined,
          photoY: mediaId ? photoPos.y : undefined,
          photos: photos.length ? photos : undefined,
          photoPositions: photos.length ? extras.map((one) => posOf(one.uri)) : undefined,
          // مربّعٌ مقصوصٌ بموضعه في الملفّ (القاعدة ٣٦٤).
          // ولمشترك آثار+ لا قصّ: الخادمُ يتجاهله ويحفظها بنسبتها (القاعدة ٤٧٤).
          square: mediaId && DEV_FEATURES && !plus ? true : undefined,
          musicUrl: kind === "MUSIC" ? musicUrl.trim() : undefined,
          poll: poll ? poll.map((option) => option.trim()).filter(Boolean) : undefined,
          pollDays: poll ? pollDays : undefined,
          with: withIds.length ? withIds : undefined,
          audience: audience === "CIRCLE" || audience === "PICKED" || audience === "EXCEPT" ? audience : "GROUP",
          audienceGroupId:
            audience === "EXCEPT"
              ? (except ?? undefined)
              : audience !== "CIRCLE" && audience !== "PICKED"
                ? audience
                : undefined,
          viewers: audience === "PICKED" ? viewers : undefined,
          lat: fix?.lat,
          lng: fix?.lng,
          here: here ?? undefined,
          place: chosen ?? undefined,
        }),
      });

      await client.invalidateQueries({ queryKey: ["feed"] });
      await client.invalidateQueries({ queryKey: ["me"] });
      // النافذةُ تُغلق إلى ما فُتحت منه؛ وما فُتح بلا ما تحته (مشاركةٌ أقلعت التطبيق) إلى اللحظات.
      if (router.canGoBack()) router.back();
      else router.replace("/");

      /*
        لحظةٌ نُشرت: هنا يُسأل عن التقييم إن اكتملت شروطه (`lib/rate.ts`)
        — لا عند الإقلاع. من سُئل وهو يفعل شيئاً أحبّه أجاب، ومن سُئل
        وهو يبحث عن زرّ أغلق. ولا يُنتظر: السؤال بعد الانتقال لا قبله.
      */
      void maybeAskToRate();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "تعذّر النشر");
    } finally {
      setBusy(false);
    }
  }

  /*
    الإغلاقُ يسأل إن كان فيها ما يضيع (القاعدة ٤٩٩): كلامٌ أو صورةٌ أو مقطعٌ أو رابطٌ أو استطلاع.
  */
  const typed = !!(text.trim() || musicUrl.trim() || picture || extras.length || clip || poll);
  function close() {
    if (busy) return;
    const leave = () => (router.canGoBack() ? router.back() : router.replace("/"));
    if (!typed) return leave();
    Alert.alert("بخروجك ستفقد اللحظة", "ما نشرت اللي كتبته أو اخترته.", [
      { text: "رجوع", style: "cancel" },
      { text: "موافق", style: "destructive", onPress: leave },
    ]);
  }

  const summary = (ids: string[], empty: string) =>
    ids.length === 0
      ? empty
      : friends
          .filter((f) => ids.includes(f.id))
          .map((f) => f.name)
          .join("، ");

  const chip = (on: boolean) => ({
    minHeight: 44,
    justifyContent: "center" as const,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1,
    backgroundColor: on ? colors.claySoft : colors.card,
    borderColor: on ? colors.clay : colors.line,
  });

  return (
    <View style={{ flex: 1, justifyContent: "flex-end", alignItems: "center" }}>
      {/* الضغطُ خارجها يُغلقها — بلا حجابٍ داكن كنافذة المود (القاعدة ٢٤٧). */}
      <Pressable accessibilityLabel="إغلاق" style={StyleSheet.absoluteFill} onPress={close} />
      <View
        style={{
          width: windowWidth,
          height: keyboard ? windowHeight - Math.max(0, keyboard - Math.max(insets.bottom, 12)) : windowHeight,
          marginBottom: keyboard ? keyboard + 8 : Math.max(insets.bottom, 12),
          borderRadius: 30,
          backgroundColor: colors.groundSolid,
          shadowColor: "#000",
          shadowOpacity: 0.28,
          shadowRadius: 24,
          shadowOffset: { width: 0, height: 10 },
          elevation: 16,
        }}
      >
      <View style={{ flex: 1, borderRadius: 30, overflow: "hidden" }}>
      <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: colors.groundLine, alignSelf: "center", marginTop: 10 }} />
      {/* الرأس: العلامةُ ثمّ «لحظة» — لا اسمَ نوعٍ عارياً (القاعدة ٦٥) — و«×» يُغلق. */}
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 18, paddingTop: 8, paddingBottom: 10 }}>
        <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10 }}>
          <AthrMark size={28} />
          <View style={{ width: 1, height: 20, backgroundColor: colors.groundLine }} />
          <Text face="display" style={{ color: colors.groundInk, fontSize: 18, fontWeight: "800" }}>لحظة</Text>
        </View>
        <Pressable
          accessibilityLabel="إغلاق"
          onPress={close}
          hitSlop={8}
          style={{ width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: colors.chip }}
        >
          <CloseIcon size={16} color={colors.ink} />
        </Pressable>
      </View>
      <View style={{ height: 1, backgroundColor: colors.groundLine, marginHorizontal: 18 }} />

      {/*
        يصعد كلُّه بارتفاع الكيبورد نفسه (القاعدة ١٨٦) لا بـ`KeyboardAvoidingView`
        تحت رأسٍ مرسوم — كان يُخطئ بقدر الرأس فيُغطّى الحقل. والحقلُ المُركَّز
        يُمرَّر إليه ساعةَ يظهر الكيبورد: تحت صورة اللحظة يقع خلفه.
      */}
      <View style={{ flex: 1 }}>
        <ScrollView
          ref={scroller}
          scrollEnabled={!framing}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 16 }}
        >
          {kind === "PHOTO" ? (
            <View style={{ marginBottom: 16 }}>
              {/*
                المحرّرُ بنسبة إطار البطاقة نفسها: ما يُضبط هنا هو ما يُرى في
                الخطّ الزمنيّ — بقرار المالك.
              */}
              {clip ? (
                // المقطعُ بإطار البطاقة نفسه، يدور في النافذة المختارة (القاعدة ٤٣٤).
                <View style={{ marginBottom: 10, gap: 10 }}>
                  <View style={{ width: screenWidth - 40, height: clipHeight, borderRadius: 16, overflow: "hidden", backgroundColor: "#0E1A24" }}>
                    <VideoWindowPreview
                      key={clip.uri}
                      uri={clip.uri}
                      start={clip.start}
                      length={clip.length}
                      width={screenWidth - 40}
                      height={clipHeight}
                      cover
                    />
                    <Pressable
                      accessibilityLabel="احذف المقطع"
                      onPress={() => setClip(null)}
                      hitSlop={8}
                      style={{ position: "absolute", top: 10, right: 10, width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(14,26,36,.7)" }}
                    >
                      <CloseIcon size={13} color="#fff" />
                    </Pressable>
                  </View>
                  {clip.seconds > MOMENT_VIDEO_SECONDS ? (
                    <View style={{ borderRadius: 16, padding: 12, backgroundColor: "#0E1A24" }}>
                      <VideoWindowBar
                        seconds={clip.seconds}
                        start={clip.start}
                        length={clip.length}
                        max={MOMENT_VIDEO_SECONDS}
                        onChange={(start, length) => setClip((now) => (now ? { ...now, start, length } : now))}
                      />
                    </View>
                  ) : (
                    <Text style={{ color: colors.groundInk, fontSize: 12 }}>
                      مقطع {ar(clip.seconds)} ثانية — حتى {ar(MOMENT_VIDEO_SECONDS)} ثانية
                    </Text>
                  )}
                </View>
              ) : picture ? (
                <View style={{ marginBottom: 10 }}>
                  <PhotoFrameEditor
                    key={editing?.uri ?? picture.uri}
                    uri={(editing ?? picture).uri}
                    width={(editing ?? picture).width}
                    height={(editing ?? picture).height}
                    value={posOf((editing ?? picture).uri)}
                    onChange={(value) => {
                      const uri = (editing ?? picture).uri;
                      setPositions((now) => ({ ...now, [uri]: value }));
                    }}
                    frameWidth={screenWidth - 40}
                    ratio={plus ? fullRatio(picture.width, picture.height) : null}
                    onActive={setFraming}
                  />
                </View>
              ) : (
                <View
                  style={{
                    height: 200,
                    borderRadius: 16,
                    borderWidth: 1,
                    borderColor: colors.line,
                    backgroundColor: colors.chip,
                    alignItems: "center",
                    justifyContent: "center",
                    marginBottom: 10,
                  }}
                >
                  <Text style={{ color: colors.muted, fontSize: 12.5 }}>ما اخترت صورة أو مقطعاً بعد</Text>
                </View>
              )}
              {DEV_FEATURES && picture ? (
                // المختارةُ صفٌّ صغير: الضغطُ على أيّها يضعها فوق لتُضبط (القاعدة ٣٤٨)،
                // والزائدُ يضيف حتى خمس (القاعدة ٣٤٣).
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 10 }}>
                  {[picture, ...extras].map((one, index) => (
                    <View key={`${one.uri}-${index}`} style={{ width: 62, height: 62 }}>
                      <Pressable accessibilityLabel={`اضبط الصورة ${ar(index + 1)}`} onPress={() => setSelected(index)}>
                        <Image
                          source={{ uri: one.uri }}
                          style={{
                            width: 62,
                            height: 62,
                            borderRadius: 12,
                            borderWidth: one.uri === editing?.uri ? 2.5 : 0,
                            borderColor: colors.clay,
                          }}
                        />
                      </Pressable>
                      <Pressable
                        accessibilityLabel="احذف الصورة"
                        onPress={() => dropPicture(index)}
                        hitSlop={8}
                        style={{ position: "absolute", top: 4, right: 4, width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(14,26,36,.7)" }}
                      >
                        <CloseIcon size={11} color="#fff" />
                      </Pressable>
                    </View>
                  ))}
                  {room > 0 ? (
                    <Pressable
                      accessibilityLabel="أضف صورة"
                      onPress={() => void pickImage(true)}
                      style={{ width: 62, height: 62, borderRadius: 12, borderWidth: 1, borderStyle: "dashed", borderColor: colors.line, alignItems: "center", justifyContent: "center", backgroundColor: colors.paper }}
                    >
                      <PlusIcon size={18} color={colors.ink2} />
                      <Text style={{ color: colors.muted, fontSize: 10.5, marginTop: 2 }}>{ar(room)} باقية</Text>
                    </Pressable>
                  ) : null}
                </ScrollView>
              ) : null}
              <Pressable
                onPress={() => setAsking(true)}
                style={{ height: 46, borderRadius: 12, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card }}
              >
                <Text style={{ color: colors.ink, fontSize: 13.5, fontWeight: "600" }}>
                  {clip
                    ? "غيّر المقطع"
                    : picture
                      ? DEV_FEATURES
                        ? "غيّر الصور"
                        : "غيّر الصورة"
                      : `صور حتى ${ar(MOMENT_PHOTOS_MAX)} أو مقطع ${ar(MOMENT_VIDEO_SECONDS)} ثانية`}
                </Text>
              </Pressable>
            </View>
          ) : null}

          {kind === "MUSIC" ? (
            <View style={{ marginBottom: 16 }}>
              <Text style={{ color: colors.groundInk, fontSize: 13, lineHeight: 23, marginBottom: 10 }}>
                الصق رابط الأغنية من سبوتيفاي أو يوتيوب أو ساوندكلاود — يُقرأ اسمها تلقائياً،
                ومن يضغط عليها يسمعها.
              </Text>
              <TextInput
                value={musicUrl}
                onChangeText={setMusicUrl}
                onFocus={() => setFieldY(fieldTop.current)}
                onLayout={(e) => {
                  fieldTop.current = e.nativeEvent.layout.y;
                }}
                placeholder="https://open.spotify.com/track/..."
                placeholderTextColor={colors.faint}
                autoCapitalize="none"
                keyboardType="url"
                style={{ height: 52, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, paddingHorizontal: 16, fontSize: 13, color: colors.ink }}
              />
            </View>
          ) : kind === "PLACE" ? null : (
            // لحظةُ المكان بلا صندوق نصّ (القاعدة ٢٦٥): المكانُ هو خبرُها، ونصٌّ
            // فوقه يجعلها خاطرةً بدبّوس — ولمن أراد كلاماً خاطرةٌ يضيف لها موقعاً.
            <>
              <TextInput
                value={text}
                onChangeText={(value) => setText(value.slice(0, TEXT_MAX))}
                onFocus={() => setFieldY(fieldTop.current)}
                onBlur={() => setFieldY(null)}
                onLayout={(e) => {
                  fieldTop.current = e.nativeEvent.layout.y;
                }}
                placeholder={HINT[kind]}
                placeholderTextColor={colors.faint}
                multiline
                numberOfLines={4}
                style={{
                  minHeight: 108,
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: colors.line,
                  backgroundColor: colors.card,
                  paddingHorizontal: 16,
                  paddingVertical: 14,
                  fontSize: 13.5,
                  lineHeight: 23,
                  color: colors.ink,
                  textAlignVertical: "top",
                  // النصّ عربيّ فيبدأ من اليمين: `textarea` على الويب لا
                  // يتبع اتجاه المستند وحده.
                  textAlign: "right",
                }}
              />
              {/* العدّاد يظهر حين يقترب الحدّ: قبل ذلك رقمٌ لا يفيد. */}
              <Text
                style={{
                  marginTop: 6,
                  fontSize: 11,
                  textAlign: "left",
                  color:
                    text.length >= TEXT_MAX
                      ? colors.live
                      : text.length > TEXT_MAX - 50
                        ? colors.groundInk
                        : "transparent",
                }}
              >
                {ar(text.length)} / {ar(TEXT_MAX)}
              </Text>
            </>
          )}

          {canPoll ? (
            <PollEditor poll={poll} onChange={setPoll} days={pollDays} onDays={setPollDays} />
          ) : null}

          {/* الموقع: إجباريٌّ في لحظة المكان، اختياريٌّ في اللحظة والصورة. */}
          {kind === "MUSIC" ? null : !wantPlace ? (
            <Pressable
              onPress={() => setWantPlace(true)}
              style={{ flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "flex-start", minHeight: 44, paddingHorizontal: 16, marginTop: 16, borderRadius: 999, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card }}
            >
              <PinIcon size={15} color={colors.ink2} />
              <Text style={{ color: colors.ink2, fontSize: 13, fontWeight: "600" }}>أضف موقعك</Text>
            </Pressable>
          ) : (
            <View style={{ marginTop: 16, borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, overflow: "hidden" }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 16 }}>
                <View style={{ width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.liveSoft }}>
                  <PinIcon size={20} color={colors.live} />
                </View>
                <View style={{ flex: 1 }}>
                  {locating ? (
                    <Text style={{ color: colors.muted, fontSize: 13.5 }}>نحدّد موقعك…</Text>
                  ) : fix ? (
                    <>
                      <Text style={{ color: colors.ink, fontSize: 14, fontWeight: "600" }}>
                        {chosen ?? "موقعك حُدّد"}
                      </Text>
                      {chosen ? null : (
                        <Text style={{ color: colors.muted, fontSize: 11.5, marginTop: 2 }}>
                          اختر مكاناً من حولك، أو اتركه فيُكتب أقرب عنوان.
                        </Text>
                      )}
                    </>
                  ) : (
                    <Text style={{ color: colors.live, fontSize: 13, lineHeight: 22 }}>{geoError}</Text>
                  )}
                </View>
                {chosen && !browsing ? (
                  <Pressable
                    onPress={() => setBrowsing(true)}
                    hitSlop={6}
                    style={{ minHeight: 36, paddingHorizontal: 14, borderRadius: 999, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.line }}
                  >
                    <Text style={{ color: colors.clayInk, fontSize: 12.5, fontWeight: "700" }}>غيّر</Text>
                  </Pressable>
                ) : null}
                {kind === "PLACE" ? null : (
                  <Pressable
                    accessibilityLabel="احذف الموقع"
                    onPress={() => {
                      setWantPlace(false);
                      setFix(null);
                      setGeoError(null);
                      setLocating(false);
                      setBrowsing(false);
                    }}
                    style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.line }}
                  >
                    <CloseIcon size={15} color={colors.muted} />
                  </Pressable>
                )}
              </View>

              {/* الأماكن حولك: سطرٌ لكلٍّ باسمه ونوعه وبُعده. */}
              {/* بحثٌ بالاسم: المكانُ الذي أنت فيه قد لا يكون بين الأقرب. */}
              {fix && listOpen ? (
                <View style={{ borderTopWidth: 1, borderTopColor: colors.line, paddingHorizontal: 14, paddingVertical: 8 }}>
                  <TextInput
                    value={query}
                    onChangeText={setQuery}
                    placeholder="ابحث عن مكان باسمه…"
                    placeholderTextColor={colors.faint}
                    returnKeyType="search"
                    style={{ height: 40, borderRadius: 10, paddingHorizontal: 12, backgroundColor: colors.paper, color: colors.ink, fontSize: 13.5, textAlign: "right" }}
                  />
                </View>
              ) : null}

              {!listOpen ? null : fix && found ? (
                found.length === 0 ? (
                  <View style={{ borderTopWidth: 1, borderTopColor: colors.line, padding: 14 }}>
                    <Text style={{ color: colors.muted, fontSize: 12 }}>ما لقينا مكاناً بهذا الاسم.</Text>
                  </View>
                ) : (
                  <PlaceRows places={found} chosen={chosen} onChoose={choose} />
                )
              ) : fix ? (
                asking2 ? (
                  <View style={{ borderTopWidth: 1, borderTopColor: colors.line, padding: 14 }}>
                    <Text style={{ color: colors.muted, fontSize: 12 }}>نقرأ الأماكن حولك…</Text>
                  </View>
                ) : around.length === 0 ? (
                  <View style={{ borderTopWidth: 1, borderTopColor: colors.line, padding: 14 }}>
                    <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 21 }}>
                      ما لقينا مكاناً مسمّى حولك — يُكتب أقرب عنوان عند النشر.
                    </Text>
                  </View>
                ) : (
                  <PlaceRows places={around} chosen={chosen} onChoose={choose} />
                )
              ) : null}

              {fix && (source === "google" || source === "apple") ? (
                <Text style={{ color: colors.faint, fontSize: 10.5, paddingHorizontal: 14, paddingBottom: 10, textAlign: "left" }}>
                  {source === "apple" ? "Apple Maps" : "Google Maps"}
                </Text>
              ) : null}
            </View>
          )}

          {/* «مع مين؟» زرٌّ يفتح القائمة، لا جدارُ أسماء. */}
          {friends.length > 0 && kind !== "MUSIC" ? (
            <View style={{ marginTop: 20 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 }}>
                <WithIcon size={14} color={colors.groundInk} />
                <Text style={{ color: colors.groundInk, fontSize: 11.5, fontWeight: "600" }}>مع مين؟</Text>
              </View>
              <PickerButton
                label={summary(withIds, "اختر من أصدقائك")}
                count={withIds.length}
                onOpen={() => setSheet("with")}
              />
            </View>
          ) : null}

          {/* من يراها: الاختيار هنا يسبق النشر لأن الخصوصية لا تُصلَّح بعده. */}
          <View style={{ marginTop: 20 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 }}>
              <LockIcon size={14} color={colors.groundInk} />
              <Text style={{ color: colors.groundInk, fontSize: 11.5, fontWeight: "600" }}>مين يشوفها؟</Text>
            </View>

            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {[
                { id: "CIRCLE", label: "كل أصدقائي" },
                ...groups.map((g) => ({ id: g.id, label: g.name })),
                ...(groups.length ? [{ id: "EXCEPT", label: "الكل ما عدا…" }] : []),
                { id: "PICKED", label: "أشخاص أختارهم" },
              ].map((option) => {
                const on = audience === option.id;
                return (
                  <Pressable
                    key={option.id}
                    onPress={() => {
                      setAudience(option.id);
                      if (option.id === "PICKED") setSheet("viewers");
                    }}
                    style={chip(on)}
                  >
                    <Text style={{ fontSize: 13, color: on ? colors.clayInk : colors.ink }}>
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {audience === "EXCEPT" ? (
              <View style={{ marginTop: 12 }}>
                <Text style={{ color: colors.groundInk, fontSize: 11.5, marginBottom: 8, textAlign: "right" }}>
                  يشوفها كل أصدقائك ما عدا تصنيف:
                </Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {groups.map((g) => {
                    const on = except === g.id;
                    return (
                      <Pressable key={g.id} onPress={() => setExcept(g.id)} style={chip(on)}>
                        <Text style={{ fontSize: 13, color: on ? colors.clayInk : colors.ink }}>{g.name}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            {audience === "PICKED" ? (
              <View style={{ marginTop: 12 }}>
                <PickerButton
                  label={summary(viewers, "اختر من يراها")}
                  count={viewers.length}
                  onOpen={() => setSheet("viewers")}
                />
              </View>
            ) : null}
          </View>

          {error ? (
            <Text accessibilityRole="alert" style={{ color: colors.live, fontSize: 12.5, marginTop: 14 }}>
              {error}
            </Text>
          ) : null}
        </ScrollView>

        <View style={{ paddingHorizontal: 20, paddingBottom: keyboard ? 10 : 26, paddingTop: 6 }}>
          {/* والكيبورد ظاهرٌ يُطوى سطرُ الجمهور: المساحةُ للحقل. */}
          <View style={{ display: keyboard ? "none" : "flex", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginBottom: 12 }}>
            <LockIcon size={14} color={colors.groundInk} />
            <Text style={{ color: colors.groundInk, fontSize: 11.5 }}>
              {audience === "CIRCLE"
                ? "يشوفها أصدقاؤك فقط"
                : audience === "PICKED"
                  ? `يشوفها ${viewers.length ? `${ar(viewers.length)} اخترتهم` : "من تختارهم"}`
                  : audience === "EXCEPT"
                    ? except
                      ? `يشوفها أصدقاؤك ما عدا ${groups.find((g) => g.id === except)?.name ?? ""}`
                      : "اختر التصنيف الذي لا يراها"
                    : `يشوفها تصنيف ${groups.find((g) => g.id === audience)?.name ?? ""}`}
            </Text>
          </View>

          <Pressable
            onPress={publish}
            disabled={!ready || busy}
            style={{
              height: 54,
              borderRadius: 12,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: colors.clay,
              opacity: !ready || busy ? 0.45 : 1,
            }}
          >
            {busy ? (
              <Spinner color={colors.onBrand} />
            ) : (
              <Text style={{ color: colors.onBrand, fontSize: 15.5, fontWeight: "700" }}>انشر</Text>
            )}
          </Pressable>
        </View>
      </View>

      {sheet ? (
        <PeopleSheet
          title={sheet === "with" ? "مع مين؟" : "مين يشوفها؟"}
          friends={friends}
          picked={sheet === "with" ? withIds : viewers}
          onToggle={(id) =>
            sheet === "with"
              ? setWithIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))
              : setViewers((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))
          }
          onClose={() => setSheet(null)}
        />
      ) : null}

      <SourceSheet
        open={asking}
        title="من أين الصورة أو المقطع؟"
        onClose={() => setAsking(false)}
        onCamera={() => {
          setAsking(false);
          router.push("/camera?mode=picture" as never);
        }}
        onVideo={() => {
          setAsking(false);
          router.push(`/camera?mode=video&seconds=${MOMENT_VIDEO_SECONDS}` as never);
        }}
        onLibrary={() => void pickImage()}
      />
      </View>
      </View>
    </View>
  );
}

/** صفوفُ الأماكن: اسمٌ ونوعٌ وبُعد — القائمةُ حولك ونتائجُ البحث سواء. */
function PlaceRows({
  places,
  chosen,
  onChoose,
}: {
  places: NearbyPlace[];
  chosen: string | null;
  onChoose: (name: string | null) => void;
}) {
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: colors.line }}>
      {places.map((place) => {
        const on = chosen === place.name;
        return (
          <Pressable
            key={place.id}
            onPress={() => onChoose(on ? null : place.name)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              minHeight: 48,
              paddingHorizontal: 14,
              paddingVertical: 10,
              backgroundColor: on ? colors.claySoft : "transparent",
            }}
          >
            <PinIcon size={14} color={on ? colors.clayInk : colors.faint} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text
                numberOfLines={1}
                style={{ color: on ? colors.clayInk : colors.ink, fontSize: 13.5, fontWeight: on ? "700" : "500" }}
              >
                {place.name}
              </Text>
              {place.kind ? <Text style={{ color: colors.faint, fontSize: 11 }}>{place.kind}</Text> : null}
            </View>
            <Text style={{ color: colors.faint, fontSize: 11 }}>
              {place.meters < 1000 ? `${ar(place.meters)} م` : `${ar((place.meters / 1000).toFixed(1))} كم`}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * خياراتُ الاستطلاع تحت السؤال: زرٌّ يفتحه، وحقلٌ لكلّ خيار، و«خيار» يضيف
 * حتى أربعة، و«×» يُزيل ما فوق اثنين. والخادمُ يفحص الدورَ والعددَ ثانيةً.
 */
function PollEditor({
  poll,
  onChange,
  days,
  onDays,
}: {
  poll: string[] | null;
  onChange: (poll: string[] | null) => void;
  days: number;
  onDays: (days: number) => void;
}) {
  if (!poll) {
    return (
      <Pressable
        onPress={() => onChange(["", ""])}
        style={{ flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "flex-start", minHeight: 44, paddingHorizontal: 16, marginTop: 10, borderRadius: 999, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card }}
      >
        <PlusIcon size={15} color={colors.ink2} />
        <Text style={{ color: colors.ink2, fontSize: 13, fontWeight: "600" }}>أضف استطلاعاً</Text>
      </Pressable>
    );
  }

  const set = (index: number, value: string) =>
    onChange(poll.map((option, at) => (at === index ? value.slice(0, POLL_OPTION_MAX) : option)));

  return (
    <View style={{ marginTop: 10, borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, padding: 14, gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Text style={{ flex: 1, color: colors.ink, fontSize: 13.5, fontWeight: "700" }}>استطلاع</Text>
        <Pressable accessibilityLabel="احذف الاستطلاع" hitSlop={8} onPress={() => onChange(null)}>
          <CloseIcon size={16} color={colors.muted} />
        </Pressable>
      </View>
      <Text style={{ color: colors.muted, fontSize: 11.5, lineHeight: 19 }}>
        السؤالُ هو ما كتبته فوق. التصويتُ سرّي، ومن يصوّت يرى النتيجة، وبانتهاء المدّة تُعرض للجميع.
      </Text>
      {poll.map((option, index) => (
        <View key={index} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <TextInput
            value={option}
            onChangeText={(value) => set(index, value)}
            placeholder={`الخيار ${ar(index + 1)}`}
            placeholderTextColor={colors.faint}
            style={{ flex: 1, minWidth: 0, height: 44, borderRadius: 12, paddingHorizontal: 14, backgroundColor: colors.paper, color: colors.ink, fontSize: 13.5, textAlign: "right" }}
          />
          {poll.length > 2 ? (
            <Pressable
              accessibilityLabel={`احذف الخيار ${index + 1}`}
              hitSlop={6}
              onPress={() => onChange(poll.filter((_, at) => at !== index))}
              style={{ width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" }}
            >
              <CloseIcon size={14} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
      ))}
      {/* المدّة قائمةٌ مغلقة (القاعدة ٢٩٠): بعدها يُقفل والنتيجةُ للجميع. */}
      <Text style={{ color: colors.muted, fontSize: 11.5, marginTop: 4 }}>مدّة الاستطلاع</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {POLL_DAYS.map((value) => {
          const on = value === days;
          return (
            <Pressable
              key={value}
              onPress={() => onDays(value)}
              accessibilityState={{ selected: on }}
              style={{ minHeight: 34, paddingHorizontal: 12, borderRadius: 999, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: on ? colors.clay : colors.line, backgroundColor: on ? colors.claySoft : colors.paper }}
            >
              <Text style={{ color: on ? colors.clayInk : colors.ink2, fontSize: 12, fontWeight: on ? "700" : "500" }}>
                {value === 1 ? "يوم" : value === 7 ? "أسبوع" : value === 14 ? "أسبوعين" : value === 30 ? "شهر" : `${ar(value)} أيام`}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {poll.length < 4 ? (
        <Pressable
          onPress={() => onChange([...poll, ""])}
          style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", minHeight: 36 }}
        >
          <PlusIcon size={14} color={colors.clayInk} />
          <Text style={{ color: colors.clayInk, fontSize: 12.5, fontWeight: "700" }}>خيار</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
