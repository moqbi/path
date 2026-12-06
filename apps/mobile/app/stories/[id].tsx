import { Spinner } from "../../components/spinner";
import { useCallback, useEffect, useRef, useState } from "react";
import { View, Pressable, Alert, ScrollView, Animated, PanResponder } from "react-native";
import { useStage } from "../../lib/stage";
import type { StorySticker, StoryText } from "@athar/shared";
import { Audio } from "../../lib/av";
import { StoryTexts } from "../../components/story-texts";
import { StoryStickers } from "../../components/story-stickers";
import { ReactionGlyph } from "../../components/reactions";
import { openMaps } from "../../lib/maps";
import { Text } from "../../components/type";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Avatar } from "../../components/avatar";
import { ReportButton } from "../../components/report-sheet";
import { Sheet } from "../../components/sheet";
import { Filtered } from "../../components/filtered";
import { FramedMedia, type StoryFrame } from "../../components/story-frame";
import { MediaImage } from "../../components/media-image";
import { DEV_FEATURES } from "../../lib/dev-features";
import { useKeyboardInset } from "../../lib/keyboard";
import { CommentField, FloatLayer, OwnerComments } from "../../components/floats";
import { StoryVideo } from "../../components/story-video";
import { CloseIcon, DownloadIcon, EyeIcon, LockIcon, ScreenshotIcon } from "../../components/icons";
import { canSaveMedia, saveMedia } from "../../lib/save-media";
import { useScreenshot } from "../../lib/screenshot";
import { api, baseUrl, currentAccess } from "../../lib/api";
import { storiesQuery } from "../../lib/story-prefetch";
import type { StoryRing } from "../../lib/queries";
import { useSession } from "../../lib/session";
import { ar, relative } from "../../lib/format";
import { colors } from "../../theme/tokens";

/** مدّة شريحة الصورة. والفيديو مدّته مدّته. */
const SLIDE_MS = 5000;

type Story = {
  id: string;
  mediaId: string;
  caption: string | null;
  filter: string | null;
  seconds: number | null;
  texts?: StoryText[] | null;
  createdAt: string;
  media: { mime: string };
  author: { id: string; name: string; avatarMediaId: string | null };
  _count: { views: number };
  /** شاهدها القارئ من قبل — اختياريٌّ لخادمٍ أقدم (فيبدأ من الأولى كما كان). */
  viewed?: boolean;
  /** خاصّةٌ بمن اختارهم صاحبُها (القاعدة ٢١٩) — اختياريٌّ لخادمٍ أقدم. */
  private?: boolean;
  /** الملصقاتُ وصوتُ القصّة وتفاعلي ومجموعُ التفاعلات (القاعدة ٢٣٨) — اختياريّةٌ لخادمٍ أقدم. */
  stickers?: StorySticker[] | null;
  audioMediaId?: string | null;
  audioSeconds?: number | null;
  /** أغنيةٌ من دِيزر بدل الصوت المرفوع، وصوتُ المقطع مكتوم (القاعدة ٢٧٧) — اختياريّةٌ لخادمٍ أقدم. */
  trackId?: string | null;
  trackSeconds?: number | null;
  videoMuted?: boolean;
  /** تقريبُ الصورة وإزاحتُها كما وضعها صاحبُها (القاعدة ٢٩٦). */
  frame?: StoryFrame | null;
  myReaction?: Face | null;
  reactions?: number;
};

/** الوجوهُ الخمسة — مفتوحةٌ للجميع (القاعدة ٣). */
const FACES = ["LOVE", "LAUGH", "GASP", "SAD", "SMILE"] as const;
type Face = (typeof FACES)[number];

type Viewer = {
  id: string;
  name: string;
  avatarMediaId: string | null;
  frame: { spec: string; mediaId: string | null; frameHole: number | null } | null;
  charm: { spec: string; mediaId: string | null } | null;
  seenAt: string;
  reaction?: Face | null;
  /** صوّرها (القاعدة ٢٤٠) — خادمٌ أقدم لا يرسله. */
  screenshot?: boolean;
};

/**
 * عارض القصص.
 *
 * شريط تقدّم لكل شريحة، ولمسةٌ على النصف الأيمن ترجع وعلى الأيسر تتقدّم
 * (وهو المعتاد في RTL)، والضغط المطوّل يوقف العدّ — من يقرأ تعليقاً على
 * صورة لا يجب أن تُسحب من تحته.
 *
 * **والسحبُ إيماءتان — بقرار المالك**: إلى أسفل تُغلق، والقصّةُ تتبع الإصبع
 * وتصغر وتنكشف الشاشةُ تحتها، فإن لم تبلغ الحدّ عادت مكانها. وإلى أعلى
 * تفتح «من شاهدها» لصاحبها. والسحبُ يوقف العدّ كالضغط المطوّل.
 */
export default function StoryViewer() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const me = useSession((s) => s.me);
  const client = useQueryClient();

  /*
    الحشوةُ من مزوّد الجذر لا من `SafeAreaView`: الأخير يقيس موضعه هو، والقصّةُ
    نافذةٌ شفّافة تحت تحويلٍ (السحبُ يصغّرها) — فكان يقرأ صفراً ويجلس الاسمُ
    خلف البطّاريّة وإشارة الشبكة.
  */
  const insets = useSafeAreaInsets();
  /*
    العارضُ يبدأ من أوّل ما لم يُشاهَد: من شاهد الأولى ثمّ نُشرت ثانيةٌ يرى الثانية،
    ومن شاهدها كلَّها يراها من أوّلها. والموضعُ يُختار مرّةً حين تصل القصص — إعادةُ
    الجلب تقلب `viewed` فلا تنقل الشاشةَ من تحت صاحبها.
  */
  const [picked, setIndex] = useState<number | null>(null);
  const [progress, setProgress] = useState(0);
  const [held, setHeld] = useState(false);
  // من شاهدها: نافذةٌ فوق القصة، والعدُّ يقف ما دامت مفتوحة.
  const [watching, setWatching] = useState(false);
  const [dragging, setDragging] = useState(false);
  /*
    الصوتُ يُنتظر قبل أن يبدأ العدّ: كان الشريطُ يمضي والصوتُ يُجلب، فيبدأ بعد
    ثانيةٍ ويضيع أوّلُه — والقصّةُ بصوتها طولُها طولُ مقطعها (القاعدة ٢٣٨).
  */
  const [waiting, setWaiting] = useState(false);
  /*
    والمقطعُ يُنتظر كذلك حتى يُرسم أوّلُ إطاره (القاعدة ٤٠٥): كان الشريطُ يمضي
    والشاشةُ سوداء، فيضيع أوّلُ المقطع وصوتُه. وبمهلة: مقطعٌ لا يصل في ثمانٍ
    لا يحبس القصّة.
  */
  const [loadingClip, setLoadingClip] = useState(false);
  const [saving, setSaving] = useState(false);
  // يقف ما دام صاحبُه يكتب تعليقاً (القاعدة ٣٤٤).
  const [typing, setTyping] = useState(false);
  const keyboard = useKeyboardInset();
  // المقطعُ نفسُه لا يقف على انتظاره: يُشغَّل ليُرسم، والعدُّ والموسيقى ينتظرانه.
  const userPaused = held || watching || dragging || waiting || saving || typing;
  const paused = userPaused || loadingClip;
  useEffect(() => {
    if (!loadingClip) return;
    const giveUp = setTimeout(() => setLoadingClip(false), 8000);
    return () => clearTimeout(giveUp);
  }, [loadingClip]);
  const started = useRef(Date.now());
  // الوقفةُ لا تبدأ الشريحة من أوّلها: ما مضى منها يُحفظ ويُستأنف منه.
  const elapsed = useRef(0);

  // من الذاكرة إن جلبها الشريطُ سلفاً — فلا دوّارةَ على أسود (`story-prefetch`).
  const feed = useQuery({
    ...storiesQuery(id),
    queryFn: () => api<{ stories: Story[] }>(`/v1/stories/user/${id}`),
  });

  const stories = feed.data?.stories ?? [];
  const index = picked ?? firstUnseen(stories);
  useEffect(() => {
    if (picked === null && stories.length) setIndex(firstUnseen(stories));
  }, [picked, stories]);
  const story = stories[index];
  /*
    نصوصُها وملصقاتُها تنتظر القصّةَ نفسَها (القاعدة ٤٩٩): الصورةُ تُرسم أو أوّلُ إطار المقطع —
    وبمهلة ستّ ثوانٍ فلا يحبسها ملفٌّ تعثّر. ولكلّ قصّةٍ انتظارُها.
  */
  const [readyId, setReadyId] = useState<string | null>(null);
  const ready = !!story && readyId === story.id;
  const markReady = useCallback(() => {
    if (story) setReadyId(story.id);
  }, [story]);
  useEffect(() => {
    if (!story) return;
    const timer = setTimeout(() => setReadyId(story.id), 6000);
    return () => clearTimeout(timer);
  }, [story]);
  const mine = id === me?.id;
  const video = story?.media.mime.startsWith("video/") ?? false;
  /*
    الصورةُ بصوتها تبقى بطول مقطعها (القاعدة ٢٣٨): خمسُ ثوانٍ تقطع أغنيةً من
    خمس عشرة. والفيديو مدّتُه مدّتُه.
  */
  const span =
    video && story?.seconds
      ? story.seconds * 1000
      : !video && story?.audioMediaId && story.audioSeconds
        ? story.audioSeconds * 1000
        : !video && story?.trackId && story.trackSeconds
          ? story.trackSeconds * 1000
          : SLIDE_MS;

  // اللوحةُ الجانبيّة في الوضع الأفقيّ تعرض من شاهد دائماً (القاعدة ٤٧٢).
  const stagedRef = useRef(false);
  const viewers = useQuery({
    queryKey: ["story-viewers", story?.id],
    queryFn: () => api<{ viewers: Viewer[] }>(`/v1/stories/${story!.id}/viewers`),
    enabled: (watching || stagedRef.current) && mine && Boolean(story),
  });

  /*
    صوتُ القصّة: يُجلب مع الشريحة ويقف بوقوفها، ويُكتم بضغط ملصقه — والكتمُ
    يبقى على ما بعدها: من كتم قصّةً في مجلسٍ لا يريد أن تنطق التاليةُ.
  */
  const [muted, setMuted] = useState(false);
  const [audible, setAudible] = useState(false);
  const voice = useRef<Audio.Sound | null>(null);
  /*
    الصوتُ مقطعٌ مرفوع أو أغنيةٌ من دِيزر (القاعدة ٢٧٧)، على الصورة والمقطع سواء.
    والأغنيةُ رابطُها يُطلب طازجاً ويبدأ من حيث اختار صاحبُها (`base`).
  */
  const audioId = story?.audioMediaId ?? null;
  const songOf = !audioId && story?.trackId ? story.id : null;
  const base = useRef(0);
  useEffect(() => {
    setAudible(false);
    setWaiting(Boolean(audioId || songOf));
    base.current = 0;
    if (!audioId && !songOf) return;
    let alive = true;
    // صوتٌ لا يصل في أربع ثوانٍ لا يحبس القصّة: تمضي صامتةً خيرٌ من أن تقف.
    const giveUp = setTimeout(() => alive && setWaiting(false), 4000);
    void Audio.setAudioModeAsync({ playsInSilentModeIOS: true });
    const source = audioId
      ? Promise.resolve({ uri: `${baseUrl}/v1/media/${audioId}`, headers: { authorization: `Bearer ${currentAccess()}` } as Record<string, string> })
      : api<{ url: string; start: number }>(`/v1/stories/${songOf}/track`).then((said) => {
          base.current = said.start * 1000;
          return { uri: said.url, headers: {} as Record<string, string> };
        });
    source
      .then((src) => Audio.Sound.createAsync(src, { shouldPlay: false, isLooping: Boolean(audioId) }))
      .then(({ sound }) => {
        if (!alive) {
          void sound.unloadAsync();
          return;
        }
        voice.current = sound;
        // يبدأ من حيث وصل العدّ: التحميلُ قد يتأخّر عن الصورة لحظة.
        void sound
          .setPositionAsync(base.current + elapsed.current)
          .then(() => {
            if (!alive) return;
            setAudible(true);
            setWaiting(false);
          })
          .catch(() => alive && setWaiting(false));
      })
      .catch(() => alive && setWaiting(false));
    return () => {
      alive = false;
      clearTimeout(giveUp);
      const sound = voice.current;
      voice.current = null;
      setAudible(false);
      void sound?.unloadAsync().catch(() => {});
    };
  }, [audioId, songOf]);
  /*
    كلُّ نداءٍ على الصوت يُبلع فشلُه: الشريحةُ قد تتبدّل والصوتُ يُفكّ في اللحظة
    نفسها، و«لم يُحمَّل» من صوتٍ ذاهبٍ ليس خطأً يُرى.
  */
  useEffect(() => {
    const sound = voice.current;
    if (!sound || !audible) return;
    (paused ? sound.pauseAsync() : sound.playAsync()).catch(() => {});
  }, [paused, audible]);
  useEffect(() => {
    void voice.current?.setIsMutedAsync(muted).catch(() => {});
  }, [muted, audible]);

  /*
    التفاعلُ السريع — **بقرار المالك**: الوجوهُ الخمسة في أسفل القصّة، والضغطةُ
    تُرسل وتطيّر الوجه، وضغطُ الوجه نفسه ثانيةً يرفعه. ويُكتب في الذاكرة في الحال
    فلا ينتظر الإصبعُ الخادم.
  */
  const [burst, setBurst] = useState<{ face: Face; key: number } | null>(null);
  const fly = useRef(new Animated.Value(0)).current;
  function react(face: Face) {
    if (!story) return;
    const next = story.myReaction === face ? null : face;
    client.setQueryData<{ stories: Story[] }>(storiesQuery(id).queryKey, (old) =>
      old ? { stories: old.stories.map((item) => (item.id === story.id ? { ...item, myReaction: next } : item)) } : old,
    );
    void api(`/v1/stories/${story.id}/react`, { method: "POST", body: JSON.stringify({ kind: next }) })
      .then(() => client.invalidateQueries({ queryKey: ["floats", "story", story.id] }))
      .catch(() => {});
    if (!next) return;
    setBurst({ face: next, key: Date.now() });
    fly.setValue(0);
    Animated.timing(fly, { toValue: 1, duration: 900, useNativeDriver: true }).start(() => setBurst(null));
  }

  const remove = useMutation({
    mutationFn: (storyId: string) => api(`/v1/stories/${storyId}`, { method: "DELETE" }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["stories"] });
      router.back();
    },
  });

  // إيصال المشاهدة يُرسل مرّةً لكل شريحة تُفتح.
  const receipts = useRef<Promise<unknown>[]>([]);
  const seenAll = useRef(false);
  useEffect(() => {
    if (!story) return;
    receipts.current.push(api(`/v1/stories/${story.id}/seen`, { method: "POST" }).catch(() => {}));
    // في الذاكرة أيضاً: فتحُها ثانيةً قبل أن تُجلب يبدأ ممّا بعدها، أو من أوّلها إن شُوهدت كلُّها.
    client.setQueryData<{ stories: Story[] }>(["stories", id], (old) =>
      old ? { stories: old.stories.map((one) => (one.id === story.id ? { ...one, viewed: true } : one)) } : old,
    );
    if (index === stories.length - 1) seenAll.current = true;
  }, [story, index, stories.length]);

  /*
    الحلقةُ تبهت ساعةَ تُغلق القصّة لا بعد تحديث الصفحة: كانت قائمةُ الحلقات
    في الذاكرة على حالها، والشاشةُ تحتها لم تُفكّ فلا تُعاد. فمن بلغ آخرَها
    تُطفأ حلقتُه في الحال، ثمّ تُسأل القائمةُ من الخادم بعد أن تصل الإيصالات —
    هو الحَكَم إن بقي فيها ما لم يُرَ.
  */
  useEffect(
    () => () => {
      if (seenAll.current) {
        client.setQueryData<{ rings: StoryRing[] }>(["stories"], (old) =>
          old ? { rings: old.rings.map((ring) => (ring.userId === id ? { ...ring, fresh: false } : ring)) } : old,
        );
      }
      void Promise.allSettled(receipts.current).then(() =>
        client.invalidateQueries({ queryKey: ["stories"], exact: true }),
      );
    },
    [client, id],
  );

  // «من أوّلها»: يُعاد العدُّ والصوتُ والمقطعُ دون أن تتبدّل الشريحة.
  const [round, setRound] = useState(0);
  useEffect(() => {
    elapsed.current = 0;
    setProgress(0);
  }, [index, round]);

  useEffect(() => {
    if (paused || !story) return;
    started.current = Date.now() - elapsed.current;
    const tick = setInterval(() => {
      elapsed.current = Date.now() - started.current;
      const done = elapsed.current / span;
      if (done >= 1) {
        if (index + 1 < stories.length) setIndex(index + 1);
        else router.back();
        return;
      }
      setProgress(done);
    }, 60);
    return () => clearInterval(tick);
  }, [index, round, paused, span, stories.length, router, story]);

  // لوحةٌ رأسيّة في وسط الشاشة الأفقيّة (القاعدة ٤٦٨)، والشاشةُ نفسُها في الرأسيّة.
  const screen = useStage();
  /*
    **القصّةُ ولوحتُها** — **بقرار المالك** (القاعدة ٤٧٢): على الشاشة الأفقيّة القصّةُ في طرف
    البداية وما حولها نسخةٌ مغبّشةٌ منها، وما بقي لوحةٌ زجاجيّة: صاحبُها والوجوهُ والتعليق، ولصاحبها
    من شاهد ظاهراً دائماً. وما يطير من تفاعلٍ وتعليقٍ يطير على القصّة لا في اللوحة.
  */
  const win = { width: screen.window.width, height: screen.window.height };
  // القصّةُ في طرف البداية بحاشية ٢٤، واللوحةُ فيما بقي إن اتّسع لـ٢٨٠.
  const panelWidth = win.width - screen.width - 24 * 3;
  const staged = win.width > win.height && panelWidth >= 280;
  stagedRef.current = staged;

  const drop = useRef(new Animated.Value(0)).current;
  // ما يتغيّر بين رسمٍ ورسم يُقرأ من مرجع: المستجيبُ يُبنى مرّةً واحدة.
  const live = useRef({ mine, watching, close: () => router.back(), open: () => setWatching(true) });
  live.current = { mine, watching, close: () => router.back(), open: () => setWatching(true) };

  const pan = useRef(
    PanResponder.create({
      // رأسيّةٌ صريحة وحدها تُلتقط — النقرةُ والضغطُ المطوّل يبقيان للنصفين.
      onMoveShouldSetPanResponderCapture: (_e, g) =>
        !live.current.watching && Math.abs(g.dy) > 12 && Math.abs(g.dy) > Math.abs(g.dx) * 1.3,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => setDragging(true),
      onPanResponderMove: (_e, g) => {
        // إلى أعلى مقاومةٌ خفيفة تقول إنّ هناك شيئاً، لا تحريكٌ كامل.
        drop.setValue(g.dy > 0 ? g.dy : g.dy * 0.25);
      },
      onPanResponderRelease: (_e, g) => {
        if (g.dy > 120 || g.vy > 0.9) {
          Animated.timing(drop, { toValue: screen.height, duration: 220, useNativeDriver: false }).start(() =>
            live.current.close(),
          );
          return;
        }
        Animated.spring(drop, { toValue: 0, useNativeDriver: false, bounciness: 6 }).start();
        setDragging(false);
        if ((g.dy < -70 || g.vy < -0.9) && live.current.mine) live.current.open();
      },
      onPanResponderTerminate: () => {
        Animated.spring(drop, { toValue: 0, useNativeDriver: false }).start();
        setDragging(false);
      },
    }),
  ).current;

  /*
    السحبُ إلى أسفل يطوي القصّة دائرةً تحت الإصبع — **بقرار المالك**، كسناب
    (القاعدة ٢١٨): النافذةُ تقصر حتى تصير مربّعاً (`hole`) وتستدير حوافُّها حتى
    تصير دائرة، وتصغر وتنزل مع الإصبع، والمحتوى في وسطها لا يُقصّ من أعلاه.
    وكلُّه بمحرّك جافاسكربت: الارتفاعُ ونصفُ القطر خصائصُ تخطيطٍ لا يحرّكها
    المحرّكُ الأصليّ، وقيمةٌ واحدة لا تُقسَم بين محرّكين.
  */
  const ROUND = screen.height * 0.5;
  const hole = drop.interpolate({ inputRange: [0, ROUND], outputRange: [screen.height, screen.width], extrapolate: "clamp" });
  const lift = drop.interpolate({ inputRange: [0, ROUND], outputRange: [0, (screen.width - screen.height) / 2], extrapolate: "clamp" });
  const sink = {
    height: hole,
    borderRadius: drop.interpolate({ inputRange: [0, ROUND], outputRange: [0, screen.width / 2], extrapolate: "clamp" }),
    transform: [
      { translateY: drop.interpolate({ inputRange: [-200, 0, screen.height], outputRange: [-50, 0, screen.height * 0.7] }) },
      { scale: drop.interpolate({ inputRange: [0, ROUND, screen.height], outputRange: [1, 0.42, 0.3], extrapolate: "clamp" }) },
    ],
  };
  const veil = drop.interpolate({ inputRange: [0, screen.height * 0.6], outputRange: [1, 0], extrapolate: "clamp" });

  // لقطةُ الشاشة تُقال لصاحبها مرّةً لكل قصّة (القاعدة ٢٤٠).
  const shot = useRef(new Set<string>());
  useScreenshot(() => {
    if (!story || mine || shot.current.has(story.id)) return;
    shot.current.add(story.id);
    void api(`/v1/stories/${story.id}/screenshot`, { method: "POST" }).catch(() => {});
  });

  if (feed.isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: "#0b1219", alignItems: "center", justifyContent: "center" }}>
        <Spinner color="#fff" />
      </View>
    );
  }

  if (!story) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#0b1219", alignItems: "center", justifyContent: "center" }}>
        <Text style={{ color: "#fff", fontSize: 13.5 }}>لا قصص هنا.</Text>
        <Pressable onPress={() => router.back()} style={{ marginTop: 14 }}>
          <Text style={{ color: colors.clay, fontSize: 13 }}>رجوع</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  /*
    اليمينُ يُعيد القصّةَ من أوّلها — **بقرار المالك** — وضغطةٌ ثانيةٌ في أوّل
    ثانيةٍ منها ترجع إلى التي قبلها: هكذا يُعاد المشهدُ ويُرجَع إلى ما قبله
    بالضغطة نفسها.
  */
  function restart() {
    if (elapsed.current < 1000 && index > 0) {
      step(index - 1);
      return;
    }
    elapsed.current = 0;
    setProgress(0);
    setRound((n) => n + 1);
    void voice.current?.setPositionAsync(base.current).catch(() => {});
  }

  /*
    الضغطُ المطوّل يُوقف، والإفلاتُ يُكمل — لا ينتقل: كانت الضغطةُ تُعدّ نقرةً عند
    الإفلات فتمضي إلى التالية. و`onLongPress` وحده يمنع `onPress` بعده.
  */
  const HOLD = 250;

  function step(next: number) {
    if (next < 0) return;
    if (next >= stories.length) {
      router.back();
      return;
    }
    setIndex(next);
  }

  return (
    <View style={{ flex: 1 }}>
      {/* الأرضيةُ تبهت مع السحب فتنكشف الشاشةُ تحت القصّة. */}
      <Animated.View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, backgroundColor: "#0b1219", opacity: veil }} />
      {staged ? (
        <Animated.View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, overflow: "hidden", opacity: veil }}>
          {video ? null : (
            <MediaImage size={160} mediaId={story.mediaId} style={{ width: win.width, height: win.height, opacity: 0.7 }} resizeMode="cover" blurRadius={50} />
          )}
          <View style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, backgroundColor: "rgba(11,18,25,.35)" }} />
        </Animated.View>
      ) : null}
    <View {...pan.panHandlers} style={{ flex: 1, alignItems: staged ? "flex-start" : "center", justifyContent: "center", paddingRight: staged ? 24 : 0, paddingLeft: 0 }}>
    <Animated.View style={[{ width: screen.width, backgroundColor: "#0b1219", overflow: "hidden" }, sink]}>
    <Animated.View style={{ position: "absolute", left: 0, width: screen.width, height: screen.height, top: lift }}>
      {/* المقطع يُشغَّل، والصورة تُرسم بفلترها. و`<Image>` لا يفكّ MP4. */}
      {/* بملء الشاشة وبتقريب صاحبها وإزاحته (القاعدة ٢٩٦) — في نسخة التطوير وحدها حتى تُجرَّب. */}
      <FramedMedia
        frame={DEV_FEATURES ? story.frame : null}
        width={screen.width}
        height={screen.height}
        backdrop={
          video ? null : (
            <MediaImage size={160} mediaId={story.mediaId} style={{ width: screen.width, height: screen.height }} resizeMode="cover" blurRadius={40} />
          )
        }
      >
      {(w, h) => video ? (
        <StoryVideo
          source={story.mediaId}
          width={w}
          height={h}
          paused={userPaused}
          onStall={setLoadingClip}
          onShown={markReady}
          muted={Boolean(story.videoMuted)}
          cover={DEV_FEATURES}
          key={`${story.id}-${round}`}
        />
      ) : (
        <Filtered
          mediaId={story.mediaId}
          filter={story.filter}
          width={w}
          height={h}
          cover={DEV_FEATURES}
          onReady={markReady}
        />
      )}
      </FramedMedia>
      {video && loadingClip ? (
        <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}>
          <Spinner color="#fff" />
        </View>
      ) : null}

      {/* نصوصُها فوقها بموضعها ومقاسها — لا محروقةً في الصورة. */}
      {/* وتظهر بعد أن تُرسم القصّةُ نفسُها لا قبلها (القاعدة ٤٩٩): كانت نصوصٌ وملصقاتٌ تطفو على
          السواد ثمّ تصل الصورةُ تحتها. */}
      {ready ? <StoryTexts texts={story.texts} width={screen.width} height={screen.height} /> : null}

      {/* نصفان: يمينٌ يُعيدها من أوّلها ويسارٌ يتقدّم، والضغطُ المطوّل يوقف ولا ينتقل.
          والوقفةُ من الضغط المطوّل وحده: كانت تبدأ مع أوّل لمسة، فكلُّ نقرةٍ توقف
          الصوتَ وتُعيده — ومثلُها وجوهُ التفاعل، فلا وقفةَ عليها أصلاً. */}
      <Pressable
        accessibilityLabel="من البداية"
        style={{ position: "absolute", top: 0, bottom: 0, right: 0, width: "50%" }}
        onPressOut={() => setHeld(false)}
        delayLongPress={HOLD}
        onLongPress={() => setHeld(true)}
        onPress={restart}
      />
      <Pressable
        accessibilityLabel="التالي"
        style={{ position: "absolute", top: 0, bottom: 0, left: 0, width: "50%" }}
        onPressOut={() => setHeld(false)}
        delayLongPress={HOLD}
        onLongPress={() => setHeld(true)}
        onPress={() => step(index + 1)}
      />

      {/* الملصقاتُ فوق النصفين: الموقعُ يفتح الخرائط والموسيقى تكتم — وما بينها للتنقّل. */}
      {ready ? <StoryStickers
        stickers={story.stickers}
        width={screen.width}
        height={screen.height}
        at={new Date(story.createdAt)}
        playing={audible && !paused}
        muted={muted}
        onPlace={(place) => void openMaps({ lat: place.lat, lng: place.lng, placeName: place.name, placeCity: place.city })}
        onMusic={() => setMuted((value) => !value)}
      /> : null}

      <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, top: 0, zIndex: 2, paddingTop: insets.top }}>
        <View pointerEvents="box-none" style={{ padding: 12 }}>
          <View style={{ flexDirection: "row", gap: 4, marginBottom: 12 }}>
            {stories.map((item, position) => (
              <View key={item.id} style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: "rgba(255,255,255,.28)", overflow: "hidden" }}>
                <View
                  style={{
                    height: "100%",
                    borderRadius: 2,
                    backgroundColor: "#fff",
                    width: position < index ? "100%" : position === index ? `${Math.min(100, progress * 100)}%` : "0%",
                  }}
                />
              </View>
            ))}
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Avatar name={story.author.name} size={34} mediaId={story.author.avatarMediaId} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: "#fff", fontSize: 13.5, fontWeight: "600" }}>
                {story.author.name}
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                <Text style={{ color: "rgba(255,255,255,.75)", fontSize: 11 }}>
                  {relative(new Date(story.createdAt))}
                </Text>
                {story.private ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                    <LockIcon size={11} color="rgba(255,255,255,.85)" />
                    <Text style={{ color: "rgba(255,255,255,.85)", fontSize: 11, fontWeight: "600" }}>خاصة</Text>
                  </View>
                ) : null}
              </View>
            </View>

            {/* الإبلاغ على القصة نفسها لا على صاحبها وحده — شرط آبل. */}
            {mine ? null : <ReportButton target="STORY" targetId={story.id} tone="loud" />}

            <Pressable
              accessibilityLabel="إغلاق"
              onPress={() => router.back()}
              style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,.16)" }}
            >
              <CloseIcon size={17} color="#fff" />
            </Pressable>
          </View>
        </View>
      </View>

      {staged ? null : mine ? (
        <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingBottom: insets.bottom }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16 }}>
            {/* العدّادُ بابُ القائمة: من نشر قصّةً يسأل «مَن» قبل «كم». */}
            <Pressable
              accessibilityLabel="من شاهدها"
              onPress={() => setWatching(true)}
              hitSlop={10}
              style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: "rgba(255,255,255,.16)" }}
            >
              <EyeIcon size={15} color="#fff" />
              <Text style={{ color: "#fff", fontSize: 12, fontWeight: "600" }}>
                {story._count.views > 0
                  ? `شاهدها ${ar(story._count.views)}${story.reactions ? `، تفاعل ${ar(story.reactions)}` : ""}`
                  : "لم يشاهدها أحد بعد"}
              </Text>
            </Pressable>

            {/* الحفظُ في الاستديو لصاحبها (القاعدة ٣٢٢) — والقصّةُ تقف ما دامت النافذةُ مفتوحة. */}
            {DEV_FEATURES && canSaveMedia ? (
              <Pressable
                accessibilityLabel="احفظ القصة في الاستديو"
                disabled={saving}
                onPress={() => {
                  setSaving(true);
                  void saveMedia(story.mediaId, story.media.mime)
                    .catch((error: Error) => Alert.alert("تعذّر الحفظ", error.message))
                    .finally(() => setSaving(false));
                }}
                style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: "rgba(255,255,255,.16)", opacity: saving ? 0.6 : 1 }}
              >
                <DownloadIcon size={15} color="#fff" />
                <Text style={{ color: "#fff", fontSize: 12, fontWeight: "600" }}>{saving ? "يجهّزها…" : "احفظ"}</Text>
              </Pressable>
            ) : null}

            <Pressable
              onPress={() => remove.mutate(story.id)}
              style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: "rgba(255,255,255,.16)" }}
            >
              <Text style={{ color: "#fff", fontSize: 12, fontWeight: "600" }}>احذف القصة</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingBottom: Math.max(insets.bottom + 8, keyboard + 8) }}>
          {/* حقلُ التعليق داخل صندوق التفاعل نفسه (القاعدة ٣٤٤). */}
          <View style={DEV_FEATURES ? { alignSelf: "center", gap: 6, padding: 6, borderRadius: 26, backgroundColor: "rgba(14,26,36,.55)" } : undefined}>
          <View style={DEV_FEATURES ? { flexDirection: "row", gap: 6 } : { flexDirection: "row", alignSelf: "center", gap: 6, padding: 6, borderRadius: 999, backgroundColor: "rgba(14,26,36,.55)" }}>
            {FACES.map((face) => {
              const on = story.myReaction === face;
              return (
                <Pressable
                  key={face}
                  accessibilityLabel={on ? "ارفع التفاعل" : "تفاعل"}
                  onPress={() => react(face)}
                  hitSlop={4}
                  style={{
                    width: 46,
                    height: 46,
                    borderRadius: 23,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: on ? "rgba(246,185,59,.9)" : "transparent",
                    transform: [{ scale: on ? 1.08 : 1 }],
                  }}
                >
                  <ReactionGlyph kind={face} size={34} />
                </Pressable>
              );
            })}
          </View>
          {DEV_FEATURES ? (
            <CommentField target={{ kind: "story", id: story.id }} onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} />
          ) : null}
          </View>
        </View>
      )}

      {DEV_FEATURES && !dragging ? <FloatLayer key={story.id} target={{ kind: "story", id: story.id }} replay={round} run={!paused && progress > 0} /> : null}

      {burst ? (
        <Animated.View
          key={burst.key}
          pointerEvents="none"
          style={{
            position: "absolute",
            alignSelf: "center",
            left: screen.width / 2 - 48,
            top: screen.height * 0.45,
            opacity: fly.interpolate({ inputRange: [0, 0.15, 0.75, 1], outputRange: [0, 1, 1, 0] }),
            transform: [
              { translateY: fly.interpolate({ inputRange: [0, 1], outputRange: [80, -120] }) },
              { scale: fly.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.4, 1.25, 1] }) },
            ],
          }}
        >
          <ReactionGlyph kind={burst.face} size={96} />
        </Animated.View>
      ) : null}
    </Animated.View>
    </Animated.View>
    </View>

      {staged ? (
        <Animated.View
          style={{
            position: "absolute",
            left: 24,
            width: panelWidth,
            top: Math.max(insets.top, 16),
            bottom: Math.max(16, keyboard + 8),
            opacity: veil,
            borderRadius: 24,
            overflow: "hidden",
            borderWidth: 1,
            borderColor: "rgba(255,255,255,.14)",
            backgroundColor: "rgba(14,26,36,.62)",
            padding: 18,
            gap: 14,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Avatar name={story.author.name} size={40} mediaId={story.author.avatarMediaId} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ color: "#fff", fontSize: 15, fontWeight: "700" }}>{story.author.name}</Text>
              <Text style={{ color: "rgba(255,255,255,.65)", fontSize: 11.5 }}>
                {relative(new Date(story.createdAt))} · {ar(index + 1)} من {ar(stories.length)}
              </Text>
            </View>
          </View>

          {mine ? (
            <>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <EyeIcon size={15} color="rgba(255,255,255,.8)" />
                <Text style={{ color: "rgba(255,255,255,.85)", fontSize: 12.5, fontWeight: "700" }}>
                  {story._count.views > 0
                    ? `شاهدها ${ar(story._count.views)}${story.reactions ? `، تفاعل ${ar(story.reactions)}` : ""}`
                    : "لم يشاهدها أحد بعد"}
                </Text>
              </View>
              <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 4 }}>
                {DEV_FEATURES ? <OwnerComments target={{ kind: "story", id: story.id }} /> : null}
                {(viewers.data?.viewers ?? []).map((person) => (
                  <View key={person.id} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 5 }}>
                    {/* كالرأسيّة (القاعدة ٤٩٩): بلا تشارم، والوجهُ فوق يمين الصورة — كان يسارَها أسفلَ
                        فيقع فوق التشارم. */}
                    <View style={{ paddingTop: 6, paddingRight: 6 }}>
                      <Avatar name={person.name} size={34} mediaId={person.avatarMediaId} frame={person.frame} />
                      {person.reaction ? (
                        <View
                          style={{
                            position: "absolute",
                            top: -1,
                            right: -1,
                            width: 21,
                            height: 21,
                            borderRadius: 11,
                            alignItems: "center",
                            justifyContent: "center",
                            backgroundColor: colors.card,
                            borderWidth: 1,
                            borderColor: colors.line,
                          }}
                        >
                          <ReactionGlyph kind={person.reaction} size={16} />
                        </View>
                      ) : null}
                    </View>
                    <Text numberOfLines={1} style={{ flex: 1, color: "#fff", fontSize: 13, fontWeight: "600" }}>{person.name}</Text>
                    {person.screenshot ? <ScreenshotIcon size={14} color="#FF7A5A" /> : null}
                    <Text style={{ color: "rgba(255,255,255,.5)", fontSize: 11 }}>{relative(new Date(person.seenAt))}</Text>
                  </View>
                ))}
              </ScrollView>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {DEV_FEATURES && canSaveMedia ? (
                  <Pressable
                    accessibilityLabel="احفظ القصة في الاستديو"
                    disabled={saving}
                    onPress={() => {
                      setSaving(true);
                      void saveMedia(story.mediaId, story.media.mime)
                        .catch((error: Error) => Alert.alert("تعذّر الحفظ", error.message))
                        .finally(() => setSaving(false));
                    }}
                    style={{ flex: 1, height: 40, borderRadius: 12, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,.14)", opacity: saving ? 0.6 : 1 }}
                  >
                    <DownloadIcon size={15} color="#fff" />
                    <Text style={{ color: "#fff", fontSize: 12.5, fontWeight: "700" }}>{saving ? "يجهّزها…" : "احفظ"}</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => remove.mutate(story.id)}
                  style={{ flex: 1, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,122,90,.18)" }}
                >
                  <Text style={{ color: "#FF7A5A", fontSize: 12.5, fontWeight: "700" }}>احذف القصة</Text>
                </Pressable>
              </View>
            </>
          ) : (
            <>
              <View style={{ flex: 1 }} />
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                {FACES.map((face) => {
                  const on = story.myReaction === face;
                  return (
                    <Pressable
                      key={face}
                      accessibilityLabel={on ? "ارفع التفاعل" : "تفاعل"}
                      onPress={() => react(face)}
                      style={{
                        width: 52,
                        height: 52,
                        borderRadius: 26,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: on ? "rgba(246,185,59,.9)" : "rgba(255,255,255,.1)",
                        transform: [{ scale: on ? 1.08 : 1 }],
                      }}
                    >
                      <ReactionGlyph kind={face} size={38} />
                    </Pressable>
                  );
                })}
              </View>
              {DEV_FEATURES ? (
                <CommentField target={{ kind: "story", id: story.id }} onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} />
              ) : null}
            </>
          )}
        </Animated.View>
      ) : null}

      {watching && mine ? (
        <Sheet title="من شاهد قصّتك" onClose={() => setWatching(false)}>
          {DEV_FEATURES && story ? <OwnerComments target={{ kind: "story", id: story.id }} light /> : null}
          {viewers.isLoading ? (
            <Spinner color={colors.clay} style={{ marginVertical: 24 }} />
          ) : (viewers.data?.viewers.length ?? 0) === 0 ? (
            <Text style={{ textAlign: "center", color: colors.muted, fontSize: 13, marginVertical: 24 }}>
              لم يشاهدها أحدٌ من أصدقائك بعد.
            </Text>
          ) : (
            <ScrollView style={{ maxHeight: screen.height * 0.5 }}>
              {viewers.data!.viewers.map((person) => (
                <Pressable
                  key={person.id}
                  onPress={() => {
                    setWatching(false);
                    router.push(`/u/${person.id}`);
                  }}
                  style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 9 }}
                >
                  {/*
                    الوجهُ فوق صورة من تفاعل — **بقرار المالك**: سؤالُ صاحب القصّة
                    «مَن؟ وبماذا؟». ومن شاهد ولم يتفاعل يُقال له ذلك نصّاً.
                  */}
                  {/* حشوةٌ للشارة: القائمةُ تقصّ ما خرج عن حدّها. */}
                  <View style={{ paddingTop: 7, paddingRight: 7 }}>
                    <Avatar name={person.name} size={44} mediaId={person.avatarMediaId} frame={person.frame} />
                    {person.reaction ? (
                      <View
                        style={{
                          position: "absolute",
                          top: -1,
                          right: -1,
                          width: 26,
                          height: 26,
                          borderRadius: 13,
                          alignItems: "center",
                          justifyContent: "center",
                          backgroundColor: colors.card,
                          borderWidth: 1,
                          borderColor: colors.line,
                        }}
                      >
                        <ReactionGlyph kind={person.reaction} size={20} />
                      </View>
                    ) : null}
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <Text style={{ fontSize: 14, fontWeight: "600", color: colors.ink, flexShrink: 1 }} numberOfLines={1}>
                        {person.name}
                      </Text>
                      {/* صوّر الشاشة وهي مفتوحة (القاعدة ٢٤٠). */}
                      {person.screenshot ? (
                        <View accessibilityLabel="صوّر الشاشة">
                          <ScreenshotIcon size={15} color={colors.live} />
                        </View>
                      ) : null}
                    </View>
                    <Text style={{ fontSize: 11.5, color: person.reaction ? colors.clayInk : colors.faint }}>
                      {person.reaction ? "شاهدها وتفاعل" : "شاهدها وما تفاعل"}
                    </Text>
                  </View>
                  <Text style={{ fontSize: 11.5, color: colors.faint }}>
                    {relative(new Date(person.seenAt))}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
        </Sheet>
      ) : null}
    </View>
  );
}

/** أوّلُ قصّةٍ لم تُشاهَد، والصفرُ إن شُوهدت كلُّها. */
function firstUnseen(stories: { viewed?: boolean }[]): number {
  const at = stories.findIndex((story) => story.viewed === false);
  return at < 0 ? 0 : at;
}
