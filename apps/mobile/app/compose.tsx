import { Spinner } from "../components/spinner";
import { BlurView } from "expo-blur";
import { PhotoEditor } from "../components/photo-editor";
import { StickerImage, StickerPanel } from "../components/sticker-panel";
import { useStickers } from "../lib/stickers";
import { useContentWidth } from "../lib/pane";
import { useEffect, useRef, useState } from "react";
import { useKeyboardInset } from "../lib/keyboard";
import { Alert, Modal, Platform, View, Pressable, ScrollView, Image, StyleSheet, useWindowDimensions, type ScrollViewInstance } from "react-native";
import { ORIENTATIONS } from "../lib/stage";
import { PhotoFrameEditor } from "../components/photo-frame";
import { Text, TextInput } from "../components/type";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import * as Picker from "expo-image-picker";
import * as Location from "../lib/location";
import { useQueryClient } from "@tanstack/react-query";
import { AthrMark } from "../components/brand";
import { PeopleSheet, PickerButton, type Friend } from "../components/people-sheet";
import { AudienceDock, AudienceFaces, audienceViewers } from "../components/audience-dock";
import { CloseIcon, LockIcon, PencilIcon, PinIcon, PlayIcon, PlusIcon, PollIcon, SparkIcon, StickerIcon, WithIcon } from "../components/icons";
import { api } from "../lib/api";
import { quietFix } from "../lib/quiet-fix";
import { uploadFile, uploadMomentVideo } from "../lib/upload";
import { VideoWindowBar, VideoWindowPreview } from "../components/video-window";
import { maybeAskToRate } from "../lib/rate";
import { useCircle } from "../lib/queries";
import { useSession } from "../lib/session";
import { MOMENT_PHOTOS_MAX, MOMENT_VIDEO_SECONDS, STORY_VIDEO_SOURCE, POLL_DAYS, POLL_DAYS_DEFAULT, POLL_OPTION_MAX } from "@athar/shared";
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
/** صورةٌ أو مقطعٌ بين ما اختير (القاعدة ٥٤٢): المقطعُ معه مدّتُه ونافذتُه. */
type Item = Picked & { video?: { seconds: number; start: number; length: number } };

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
    مشتركُ آثار+ (القاعدتان ٤٧٤ و٥١٩): صورُه تُرفع بجودةٍ أعلى، والمحرّرُ مربّعٌ كغيره —
    الصورةُ تُقصّ مربّعاً للجميع، والفرقُ دقّتُها لا شكلُها.
  */
  const plus = useSession((state) => Boolean(state.me?.isPlus));
  // والاستطلاعُ على اللحظة بلا صورٍ ولا مقاطع — نصٌّ وحده (القاعدة ٥٤٢).
  const [items, setItems] = useState<Item[]>([]);
  const [photoEdit, setPhotoEdit] = useState<Item | null>(null);
  // الاستطلاعُ للجميع (القاعدة ٥٦٧) — **بقرار المالك**، وكان للمشرف وحده — ومعه الملصق.
  const canPoll = kind === "THOUGHT" || (kind === "PHOTO" && items.length === 0);
  const isPlusMe = useSession((state) => Boolean(state.me?.isPlus));
  const [sticker, setSticker] = useState<{ id: string; mediaId: string } | null>(null);
  const [stickerOpen, setStickerOpen] = useState(false);
  // الستيكرُ في اللحظة لمشتركي آثار+ ولمن اشترى مجموعةً (القاعدة ٥٧٣): غيرُهما تُفتح له نافذةٌ تقول ذلك.
  const [plusOnly, setPlusOnly] = useState(false);
  const stickerPacks = useStickers(canPoll);
  // ومن اشترى مجموعةً بالنقاط يستعملها هنا وإن لم يشترك (القاعدة ٥٧٣ — «المشتراة تشتغل بعد»).
  const ownsPack = Boolean(stickerPacks.data?.packs.some((pack) => pack.owned && (pack.priceCoins ?? 0) > 0));
  const stickerGated = !isPlusMe && stickerPacks.data !== undefined && !ownsPack;
  const [poll, setPoll] = useState<string[] | null>(null);
  const [pollDays, setPollDays] = useState<number>(POLL_DAYS_DEFAULT);
  const pollReady = !poll || poll.filter((option) => option.trim()).length >= 2;
  const [musicUrl, setMusicUrl] = useState("");
  /*
    صورٌ ومقاطع معاً حتى خمس بترتيبها (القاعدة ٥٤٢) — **بقرار المالك**: كانت صوراً أو مقطعاً
    واحداً. المقطعُ يُختار منه عشرون ثانية بالمقبضين كمقطع القصّة، والخادمُ يقصّه.
  */
  const asVideo = (one: Picked & { seconds: number }): Item => ({
    ...one,
    video: { seconds: one.seconds, start: 0, length: Math.min(one.seconds, MOMENT_VIDEO_SECONDS) },
  });
  const addItems = (more: Item[]) => setItems((now) => [...now, ...more].slice(0, MOMENT_PHOTOS_MAX));
  const room = MOMENT_PHOTOS_MAX - items.length;
  /*
    موضعُ كلّ صورةٍ في إطار البطاقة — يبدأ من الوسط، ويُضبط لأيّها اختير من الصفّ لا
    للأولى وحدها (القاعدة ٣٤٨). بالمسار لا بالترتيب: حذفُ صورةٍ يُزيح ما بعدها.
  */
  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>({});
  const [selected, setSelected] = useState(0);
  const editing = items[Math.min(selected, Math.max(0, items.length - 1))] ?? null;
  const posOf = (uri: string) => positions[uri] ?? { x: 50, y: 50 };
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
  // مربّعٌ للجميع (القاعدة ٥١٩): آثار+ جودةٌ أعلى في المربّع نفسه لا نسبةٌ أخرى.
  // ٣:٤ قائماً كما يُقصّ على الخادم (القاعدة ٥٣٨).
  const clipHeight = Math.round(((screenWidth - 40) * 4) / 3);
  const [asking, setAsking] = useState(false);
  const [withIds, setWithIds] = useState<string[]>([]);
  const [audience, setAudience] = useState("CIRCLE");
  // «الكل ما عدا…»: التصنيفُ الذي لا يراها (القاعدة ٢٥٥).
  const [except, setExcept] = useState<string | null>(null);
  const [viewers, setViewers] = useState<string[]>([]);
  const [sheet, setSheet] = useState<"with" | "viewers" | null>(null);

  const [wantPlace, setWantPlace] = useState(kind === "PLACE");
  const clearPlace = () => {
    setWantPlace(false);
    setFix(null);
    setGeoError(null);
    setLocating(false);
    setBrowsing(false);
  };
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
      addItems([shared.picture]);
      // أندرويد قد لا يقول الأبعاد، والإطارُ يُحسب منها.
      if (!shared.picture.width) {
        Image.getSize(shared.picture.uri, (width, height) =>
          setItems((now) => now.map((one) => (one.uri === shared.picture.uri ? { ...one, width, height } : one))),
        );
      }
    } else if (shared?.kind === "MUSIC") setMusicUrl(shared.url);
    else if (shared?.kind === "THOUGHT") setText(shared.text.slice(0, TEXT_MAX));
    const shot = takeShot();
    // لقطةُ الكاميرا تُضاف إلى ما اختير لا تحلّ محلّه، وتصير هي المعروضة للضبط.
    if (shot) {
      const one: Picked = { uri: shot.uri, width: shot.width, height: shot.height, mime: shot.mime };
      addItems([shot.video ? asVideo({ ...one, seconds: Math.max(1, Math.round(shot.seconds)) }) : one]);
      setSelected(Math.min(items.length, MOMENT_PHOTOS_MAX - 1));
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
    const left = more ? room : MOMENT_PHOTOS_MAX;
    if (left <= 0) return;
    const result = await Picker.launchImageLibraryAsync({
      // صورٌ ومقاطع معاً حتى خمس (القاعدة ٥٤٢).
      mediaTypes: ["images", "videos"],
      videoExportPreset: Picker.VideoExportPreset.H264_1280x720,
      quality: 0.85,
      // يُصغَّر قبل الرفع: ميغاباياتٌ لا تُرسل ليُعاد تصغيرها على الخادم.
      allowsEditing: false,
      allowsMultipleSelection: true,
      selectionLimit: left,
      orderedSelection: true,
    });
    if (result.canceled || !result.assets[0]) return;
    const picked: Item[] = [];
    for (const asset of result.assets.slice(0, left)) {
      const one: Picked = {
        uri: asset.uri,
        width: asset.width,
        height: asset.height,
        mime: asset.mimeType ?? (asset.type === "video" ? "video/mp4" : "image/jpeg"),
      };
      if (asset.type === "video") {
        const seconds = Math.round((asset.duration ?? 0) / 1000);
        if (seconds > STORY_VIDEO_SOURCE.seconds) {
          setError(`مقطع طويل جداً — اختر مقطعاً أقصر من ${ar(STORY_VIDEO_SOURCE.seconds / 60)} دقائق`);
          continue;
        }
        picked.push(asVideo({ ...one, seconds: Math.max(1, seconds) }));
      } else picked.push(one);
    }
    if (!picked.length) return;
    if (more) {
      if (!items.length) resetFraming();
      addItems(picked);
      return;
    }
    setItems(picked.slice(0, MOMENT_PHOTOS_MAX));
    resetFraming();
  }

  /** حذفُ صورةٍ أو مقطعٍ من المختارة. */
  function dropPicture(index: number) {
    setItems((now) => now.filter((_, at) => at !== index));
    // ما ضُبط من الباقيات يبقى بمسارها، والمحرّرُ يعود إلى الأولى.
    setSelected(0);
  }

  const ready =
    (kind === "MUSIC"
      ? musicUrl.trim().length > 6
      : kind === "THOUGHT"
        ? (text.trim().length > 0 || (sticker !== null && !poll)) && pollReady
        : kind === "PLACE"
          ? !!fix
          : items.length > 0 || ((text.trim().length > 0 || (sticker !== null && !poll)) && pollReady)) &&
    (audience !== "EXCEPT" || except !== null);

  async function publish() {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);

    try {
      // واحداً بعد آخر لا معاً: خمسُ رفعاتٍ على شبكة جوّالٍ تتزاحم فتبطؤ كلُّها.
      const sent: { photo?: string; video?: string; x?: number; y?: number }[] = [];
      if (kind === "PHOTO") {
        for (const one of items) {
          if (one.video) {
            const long = one.video.seconds > MOMENT_VIDEO_SECONDS;
            sent.push({ video: await uploadMomentVideo(one.uri, one.mime, one.video.start, one, long ? one.video.length : undefined) });
          } else {
            sent.push({ photo: await uploadFile(one.uri, one.mime, "MOMENT", one, plus), ...posOf(one.uri) });
          }
        }
      }
      const anyPhoto = sent.some((one) => one.photo);

      // بابٌ واحد لكل الأنواع، والأغنية رابطٌ فيه لا مساراً على حدة.
      // لـ«خريطتي» وحدها (القاعدة ٣٨١): لحظةٌ بلا موقعٍ مختار تحمل موضعَ الجهاز لصاحبها.
      const here = fix ? null : await quietFix();
      await api("/v1/moments", {
        method: "POST",
        body: JSON.stringify({
          kind,
          text: text.trim() || undefined,
          items: sent.length ? sent : undefined,
          // مربّعٌ مقصوصٌ بموضعه في الملفّ (القاعدة ٣٦٤).
          // ولمشترك آثار+ لا قصّ: الخادمُ يتجاهله ويحفظها بنسبتها (القاعدة ٤٧٤).
          square: anyPhoto ? true : undefined,
          portrait: anyPhoto ? true : undefined,
          musicUrl: kind === "MUSIC" ? musicUrl.trim() : undefined,
          // الاستطلاعُ والملصقُ على اللحظة النصّيّة وحدها: صورةٌ أُضيفت بعدهما تُخفيهما ولا تُرسلهما —
          // كان الاستطلاعُ المخفيّ يُرسل فيردّه الخادم «الاستطلاع على اللحظة النصية».
          poll: poll && canPoll ? poll.map((option) => option.trim()).filter(Boolean) : undefined,
          stickerId: sticker && canPoll ? sticker.id : undefined,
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
      void maybeAskToRate(useSession.getState().me?.createdAt);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "تعذّر النشر");
    } finally {
      setBusy(false);
    }
  }

  /*
    الإغلاقُ يسأل إن كان فيها ما يضيع (القاعدة ٤٩٩): كلامٌ أو صورةٌ أو مقطعٌ أو رابطٌ أو استطلاع.
  */
  const typed = !!(text.trim() || musicUrl.trim() || items.length || poll || sticker);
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
              {editing?.video ? (
                // المقطعُ بإطار البطاقة نفسه، يدور في النافذة المختارة (القاعدة ٤٣٤).
                <View style={{ marginBottom: 10, gap: 10 }}>
                  <View style={{ width: screenWidth - 40, height: clipHeight, borderRadius: 16, overflow: "hidden", backgroundColor: "#0E1A24" }}>
                    <VideoWindowPreview
                      key={editing.uri}
                      uri={editing.uri}
                      start={editing.video.start}
                      length={editing.video.length}
                      width={screenWidth - 40}
                      height={clipHeight}
                      cover
                    />
                  </View>
                  {editing.video.seconds > MOMENT_VIDEO_SECONDS ? (
                    <View style={{ borderRadius: 16, padding: 12, backgroundColor: "#0E1A24" }}>
                      <VideoWindowBar
                        seconds={editing.video.seconds}
                        start={editing.video.start}
                        length={editing.video.length}
                        max={MOMENT_VIDEO_SECONDS}
                        onChange={(start, length) =>
                          setItems((now) =>
                            now.map((one) => (one.uri === editing.uri && one.video ? { ...one, video: { ...one.video, start, length } } : one)),
                          )
                        }
                      />
                    </View>
                  ) : (
                    <Text style={{ color: colors.groundInk, fontSize: 12 }}>
                      مقطع {ar(editing.video.seconds)} ثانية — حتى {ar(MOMENT_VIDEO_SECONDS)} ثانية
                    </Text>
                  )}
                </View>
              ) : editing ? (
                <View style={{ marginBottom: 10 }}>
                  <PhotoFrameEditor
                    key={editing.uri}
                    uri={editing.uri}
                    width={editing.width}
                    height={editing.height}
                    value={posOf(editing.uri)}
                    onChange={(value) => setPositions((now) => ({ ...now, [editing.uri]: value }))}
                    frameWidth={screenWidth - 40}
                    ratio={null}
                    onActive={setFraming}
                  />
                  {editing.mime === "image/gif" ? null : (
                    // محرّرُ الصور (القاعدة ٥٧٠) زرٌّ زجاجيّ «تعديل» على ركن الصورة نفسها (القاعدة ٥٧٧) — **بقرار المالك**:
                    // كان سطراً «تعديل · قص · فلاتر» تحتها بعيداً عمّا يعدّله. ألوانُه ثابتة فيُقرأ على أيّ صورة.
                    <Pressable
                      onPress={() => setPhotoEdit(editing)}
                      accessibilityRole="button"
                      accessibilityLabel="تعديل الصورة"
                      hitSlop={6}
                      style={{ position: "absolute", top: 10, left: 10, flexDirection: "row", alignItems: "center", gap: 6, height: 34, paddingHorizontal: 12, borderRadius: 17, backgroundColor: "rgba(14,26,36,.72)", borderWidth: 1, borderColor: "rgba(255,255,255,.22)" }}
                    >
                      <PencilIcon size={14} color="#fff" />
                      <Text style={{ color: "#fff", fontSize: 12.5, fontWeight: "700" }}>تعديل</Text>
                    </Pressable>
                  )}
                </View>
              ) : null}
              <PhotoEditor
                source={photoEdit}
                onCancel={() => setPhotoEdit(null)}
                onDone={(out) => {
                  const was = photoEdit;
                  setPhotoEdit(null);
                  if (!was) return;
                  setItems((now) => now.map((one) => (one.uri === was.uri ? { ...one, uri: out.uri, width: out.width, height: out.height, mime: out.mimeType } : one)));
                }}
              />
              {items.length ? (
                // المختارةُ صفٌّ صغير بترتيبها: الضغطُ على أيّها يضعها فوق لتُضبط (القاعدة ٣٤٨)،
                // والزائدُ يضيف صوراً ومقاطع حتى خمس (القاعدة ٥٤٢).
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 10 }}>
                  {items.map((one, index) => (
                    <View key={`${one.uri}-${index}`} style={{ width: 62, height: 62 }}>
                      <Pressable
                        accessibilityLabel={one.video ? `اضبط المقطع ${ar(index + 1)}` : `اضبط الصورة ${ar(index + 1)}`}
                        onPress={() => setSelected(index)}
                        style={{
                          width: 62,
                          height: 62,
                          borderRadius: 12,
                          overflow: "hidden",
                          borderWidth: one.uri === editing?.uri ? 2.5 : 0,
                          borderColor: colors.clay,
                          backgroundColor: "#0E1A24",
                        }}
                      >
                        {one.video ? (
                          // صورةُ المقطع لا تُرسم من ملفّه بلا فكّ، فيُقرأ بأيقونته ومدّته.
                          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 3 }}>
                            <PlayIcon size={16} color="#fff" />
                            <Text style={{ color: "#fff", fontSize: 10.5, fontWeight: "700" }}>
                              {ar(Math.min(one.video.length, MOMENT_VIDEO_SECONDS))} ث
                            </Text>
                          </View>
                        ) : (
                          <Image source={{ uri: one.uri }} style={{ width: "100%", height: "100%" }} />
                        )}
                      </Pressable>
                      <Pressable
                        accessibilityLabel={one.video ? "احذف المقطع" : "احذف الصورة"}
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
                      accessibilityLabel="أضف صورة أو مقطعاً"
                      onPress={() => setAsking(true)}
                      style={{ width: 62, height: 62, borderRadius: 12, borderWidth: 1, borderStyle: "dashed", borderColor: colors.line, alignItems: "center", justifyContent: "center", backgroundColor: colors.paper }}
                    >
                      <PlusIcon size={18} color={colors.ink2} />
                      <Text style={{ color: colors.muted, fontSize: 10.5, marginTop: 2 }}>{ar(room)} باقية</Text>
                    </Pressable>
                  ) : null}
                </ScrollView>
              ) : (
                <Pressable
                  onPress={() => setAsking(true)}
                  style={{ height: 46, borderRadius: 12, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card }}
                >
                  <PlusIcon size={16} color={colors.ink} />
                  <Text style={{ color: colors.ink, fontSize: 13.5, fontWeight: "600" }}>
                    صور ومقاطع — حتى {ar(MOMENT_PHOTOS_MAX)} (اختياري)
                  </Text>
                </Pressable>
              )}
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
                placeholder={kind === "PHOTO" && !items.length ? HINT.THOUGHT : HINT[kind]}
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

          {/* تصويتٌ وملصقٌ وموقعٌ جنباً إلى جنب في صفٍّ زجاجيّ (القاعدة ٥٧١). والتصويتُ والملصقُ
              على اللحظة النصّيّة وحدها، والموقعُ لكلّ لحظةٍ موقعُها اختياريّ. */}
          {kind === "MUSIC" || kind === "PLACE" ? null : (
            <ExtrasMenu
              text={canPoll}
              poll={poll !== null}
              sticker={sticker !== null || stickerOpen}
              place={wantPlace}
              onPoll={() => setPoll(poll ? null : ["", ""])}
              onSticker={() => (sticker ? setSticker(null) : stickerGated ? setPlusOnly(true) : setStickerOpen((was) => !was))}
              onPlace={() => (wantPlace ? clearPlace() : setWantPlace(true))}
            />
          )}
          {canPoll ? (
            <>
              {sticker ? (
                <View style={{ alignSelf: "flex-start", marginTop: 10 }}>
                  <StickerImage mediaId={sticker.mediaId} size={96} />
                  <Pressable
                    accessibilityLabel="احذف الملصق"
                    onPress={() => setSticker(null)}
                    hitSlop={8}
                    style={{ position: "absolute", top: -6, left: -6, width: 24, height: 24, borderRadius: 12, backgroundColor: colors.night, alignItems: "center", justifyContent: "center" }}
                  >
                    <CloseIcon size={12} color="#fff" />
                  </Pressable>
                </View>
              ) : stickerOpen ? (
                <View style={{ marginTop: 10 }}>
                  <StickerPanel
                    tone="light"
                    isPlus={isPlusMe}
                    onPick={(id) => {
                      const found = stickerPacks.data?.packs.flatMap((pack) => pack.stickers).find((one) => one.id === id);
                      if (found) setSticker(found);
                      setStickerOpen(false);
                    }}
                  />
                </View>
              ) : null}
              {poll ? <PollEditor poll={poll} onChange={setPoll} days={pollDays} onDays={setPollDays} /> : null}
            </>
          ) : null}

          {/* الموقع: إجباريٌّ في لحظة المكان، اختياريٌّ في اللحظة والصورة. */}
          {kind === "MUSIC" || !wantPlace ? null : (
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
                    onPress={clearPlace}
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

            <AudienceDock
              groups={groups}
              pick={{ audience, except }}
              viewers={viewers}
              onPick={(next) => {
                setAudience(next.audience);
                setExcept(next.except);
              }}
              friends={friends}
              onPeople={() => setAudience("PICKED")}
              onToggle={(id) => setViewers((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))}
            />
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
            <AudienceFaces
              people={audienceViewers(friends, { audience, except }, viewers)}
              hint={audience === "EXCEPT" && !except ? "اختر التصنيف الذي لا يراها" : audience === "PICKED" && !viewers.length ? "اختر من يراها" : null}
            />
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
          router.push("/camera?mode=picture&square=1" as never);
        }}
        onVideo={() => {
          setAsking(false);
          router.push(`/camera?mode=video&seconds=${MOMENT_VIDEO_SECONDS}&square=1` as never);
        }}
        // الاستديو يُضيف إلى ما اختير لا يستبدله (القاعدة ٥٧٨): كانت الدفعةُ الثانية تمحو الأولى،
        // فمن أراد خمساً لزمه أن يختارها كلَّها مرّةً واحدة.
        onLibrary={() => void pickImage(true)}
      />
      <StickerPlusOnly
        open={plusOnly}
        onClose={() => setPlusOnly(false)}
        onSubscribe={() => {
          setPlusOnly(false);
          router.push("/subscribe" as never);
        }}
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
  if (!poll) return null;

  const set = (index: number, value: string) =>
    onChange(poll.map((option, at) => (at === index ? value.slice(0, POLL_OPTION_MAX) : option)));

  return (
    <View style={{ marginTop: 10, borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, padding: 14, gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Text style={{ flex: 1, color: colors.ink, fontSize: 13.5, fontWeight: "700" }}>تصويت</Text>
        <Pressable accessibilityLabel="احذف التصويت" hitSlop={8} onPress={() => onChange(null)}>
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
      <Text style={{ color: colors.muted, fontSize: 11.5, marginTop: 4 }}>مدّة التصويت</Text>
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

/**
 * «تصويت» و«ملصق» و«أضف موقعك» جنباً إلى جنب في صفٍّ زجاجيّ (القاعدتان ٥٦٧ و٥٧١) — **بقرار
 * المالك**. والمفتوحُ بلون اللمسة، وضغطُه ثانيةً يُزيله. ومع الصور يبقى الموقعُ وحده.
 */
function ExtrasMenu(props: {
  text: boolean;
  poll: boolean;
  sticker: boolean;
  place: boolean;
  onPoll: () => void;
  onSticker: () => void;
  onPlace: () => void;
}) {
  // زجاجُ «مين يشوفها؟» نفسُه (القاعدة ٥٧٤ ← `AudienceDock`): داكنٌ مغبّش، والمفتوحُ قرصٌ أفتح بحافّة،
  // والأيقونةُ فوق اسمها، وما اختير يقول ذلك بالذهبيّ تحته.
  const one = (on: boolean, label: string, sub: string, icon: (tint: string) => React.ReactNode, onPress: () => void) => {
    const tint = on ? "#fff" : "rgba(255,255,255,.62)";
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        style={{
          flex: 1,
          minHeight: 52,
          borderRadius: 17,
          alignItems: "center",
          justifyContent: "center",
          gap: 3,
          paddingHorizontal: 2,
          backgroundColor: on ? "rgba(255,255,255,.16)" : "transparent",
          borderWidth: on ? 1 : 0,
          borderColor: "rgba(255,255,255,.22)",
        }}
      >
        {icon(tint)}
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: tint, fontSize: 11.5, fontWeight: on ? "700" : "500" }}>
          {label}
        </Text>
        {on ? (
          <Text numberOfLines={1} style={{ color: "#F6B93B", fontSize: 10, fontWeight: "700" }}>
            {sub}
          </Text>
        ) : null}
      </Pressable>
    );
  };
  return (
    <View style={{ marginTop: 12, borderRadius: 22, overflow: "hidden", borderWidth: 1, borderColor: "rgba(255,255,255,.16)" }}>
      {Platform.OS === "ios" ? (
        <BlurView intensity={50} tint="systemUltraThinMaterialDark" style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0 }} />
      ) : null}
      <View style={{ flexDirection: "row", gap: 3, padding: 5, backgroundColor: Platform.OS === "ios" ? "rgba(14,26,36,.55)" : "rgba(14,26,36,.92)" }}>
        {props.text ? one(props.poll, "تصويت", "مضاف", (c) => <PollIcon size={18} color={c} />, props.onPoll) : null}
        {props.text ? one(props.sticker, "ستيكر", "مضاف", (c) => <StickerIcon size={18} color={c} />, props.onSticker) : null}
        {one(props.place, "أضف موقعك", "مضاف", (c) => <PinIcon size={18} color={c} />, props.onPlace)}
      </View>
    </View>
  );
}

/**
 * الستيكرُ في اللحظة لمشتركي آثار+ (القاعدة ٥٧٣) — **بقرار المالك**: غيرُ المشترك بلا مجموعةٍ مشتراة يضغط «ستيكر»
 * فتُفتح نافذةٌ تقول لمن هو، وبابُ الاشتراك. والخادمُ يردّه (`assertSticker`)، فالنافذةُ دعوةٌ لا حارس.
 */
function StickerPlusOnly({ open, onClose, onSubscribe }: { open: boolean; onClose: () => void; onSubscribe: () => void }) {
  return (
    <Modal visible={open} transparent animationType="fade" supportedOrientations={ORIENTATIONS} onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(6,12,18,.6)", alignItems: "center", justifyContent: "center", padding: 22 }}>
        <Pressable onPress={() => {}} style={{ width: "100%", maxWidth: 400, borderRadius: 26, backgroundColor: "#FBF8F2", padding: 22, alignItems: "center" }}>
          <View style={{ width: 62, height: 62, borderRadius: 31, alignItems: "center", justifyContent: "center", backgroundColor: "#FCEFD2", borderWidth: 2, borderColor: "#F3DDA6" }}>
            <StickerIcon size={28} color="#C98A12" />
          </View>
          <Text style={{ color: "#0E1A24", fontSize: 19, fontWeight: "800", marginTop: 12, textAlign: "center" }}>حصرياً لمشتركي آثار+</Text>
          <Text style={{ color: "#5C6670", fontSize: 14, textAlign: "center", lineHeight: 23, marginTop: 8 }}>
            الستيكر على لحظاتك ميزةٌ لمشتركي آثار+. اشترك وأضف ستيكر على لحظاتك وتعليقاتك ومحادثاتك.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={onSubscribe}
            style={{ alignSelf: "stretch", flexDirection: "row", gap: 8, marginTop: 16, height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center", backgroundColor: "#1E2328" }}
          >
            <SparkIcon size={16} color="#F6B93B" />
            <Text style={{ color: "#F6B93B", fontSize: 15.5, fontWeight: "800" }}>زيارة صفحة الاشتراك</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={onClose} style={{ alignSelf: "stretch", marginTop: 10, height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: "#C9A15A" }}>
            <Text style={{ color: "#0E1A24", fontSize: 15.5, fontWeight: "800" }}>ليس الآن</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
