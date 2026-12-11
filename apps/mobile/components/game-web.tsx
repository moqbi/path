import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Alert, Animated, BackHandler, StatusBar, View } from "react-native";
import { router } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView as RNWebView, type WebViewMessageEvent, type WebViewProps } from "react-native-webview";
import * as Haptics from "expo-haptics";
import * as SecureStore from "expo-secure-store";
import { useGame } from "./game-kit";
import { openGamesSheet } from "./games-sheet";
import { api, baseUrl, currentAccess } from "../lib/api";
import { GAMES_HTML } from "../lib/games-html";
import { AthrMark } from "./brand";
import { Spinner } from "./spinner";
import { Text } from "./type";
import { GAME_NAMES } from "./game-victory";
import type { GameState } from "../lib/queries";

/**
 * الطاولةُ في WebView (القاعدة ٥٥٤): صفحةُ اللعبة نفسها من `apps/games-ui` — لكلّ لعبةٍ صفحتُها — مدموجةٌ في التطبيق نصّاً، فتصل بتحديث
 * OTA ولا تطلب شيئاً من الشبكة. **الصفحةُ لا تحمل توكناً ولا تكلّم الخادم**: الحالُ تصل من هنا
 * كما ردّها الخادم — بالخطّ الحيّ (`useGame` ← `lib/live`) وسؤالِه الاحتياطيّ — والصفحةُ ترسل
 * «افعل» فينادي التطبيقُ الخادمَ بجلسته ثمّ يرسل الحالَ الجديدة. والصورُ تُجلب هنا بالتوكن
 * وتُرسل `data:` — فلا رابطَ يحمل جلسةً داخل الصفحة.
 */

// أنواعُ المكتبة تعرّف المكوّنَ صنفاً بأنواع React قديمة فلا يقبل خصائصه هنا؛ الشكلُ هو هو.
type WebViewHandle = { injectJavaScript: (script: string) => void };
const WebView = RNWebView as unknown as React.ComponentType<WebViewProps & { ref?: React.Ref<WebViewHandle> }>;

/** صورُ العرض الصغيرة وصورُ التصميم في هذا التشغيل: لا تُجلب مع كلّ حركة. */
const faces = new Map<string, string>();

async function faceOf(mediaId: string, width = 128): Promise<string | null> {
  const key = `${mediaId}:${width}`;
  if (faces.has(key)) return faces.get(key)!;
  const token = currentAccess();
  if (!token) return null;
  try {
    const res = await fetch(`${baseUrl}/v1/media/${mediaId}?w=${width}`, { headers: { authorization: `Bearer ${token}` } });
    if (!res.ok) return null;
    const blob = await res.blob();
    const url = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
    faces.set(key, url);
    return url;
  } catch {
    return null;
  }
}

/** اختيارُ الصوت على هذا الجهاز (القاعدة ٥٥٩) — مفتاحٌ بحروفٍ يقبلها المخزن (القاعدة ١٧٥). */
const SOUND_KEY = "athr.games.sound";
type SoundPrefs = { music: boolean; sfx: boolean };
async function readSound(): Promise<SoundPrefs | undefined> {
  try {
    const raw = await SecureStore.getItemAsync(SOUND_KEY);
    const v = raw ? JSON.parse(raw) : null;
    return v && typeof v.music === "boolean" && typeof v.sfx === "boolean" ? { music: v.music, sfx: v.sfx } : undefined;
  } catch {
    return undefined;
  }
}

type Design = { table?: string; board?: string; cardBack?: string; music?: string; colors?: string[]; accent?: string; pieces?: Record<string, string> };
/**
 * تصميمُ اللعبة من لوحة التحكّم (القاعدة ٥٥٩): يُسأل الخادمُ عن معرّفات الصور ثمّ تُجلب بالتوكن
 * وتُرسل `data:` — صورةُ الطاولة بعرض الشاشة والأحجارُ صغيرة. وفشلُه يترك «ليل آثار».
 */
async function designFor(kind: string): Promise<Design> {
  try {
    const { colors, accent, ...ids } = await api<Record<string, string> & { colors?: string[]; accent?: string }>(`/v1/games/design/${kind}`);
    const out: Design = { colors, accent };
    await Promise.all(
      Object.entries(ids).map(async ([slot, id]) => {
        if (typeof id !== "string") return;
        const url = await faceOf(id, slot === "table" || slot === "board" ? 1080 : slot === "cardBack" ? 480 : 256);
        if (!url) return;
        if (slot === "table" || slot === "board" || slot === "cardBack" || slot === "music") out[slot] = url;
        else if (/^piece[0-3]$/.test(slot)) (out.pieces ??= {})[slot.slice(5)] = url;
      }),
    );
    return out;
  } catch {
    return {};
  }
}

function people(game: GameState) {
  const all = [game.host, game.guest, ...(game.players ?? []).map((p) => p.user)];
  return all.filter((p): p is NonNullable<typeof p> => Boolean(p?.avatarMediaId));
}

export function GameWeb({
  momentId,
  initial,
  live,
  celebrate,
  onParty,
}: {
  momentId: string;
  initial: GameState;
  live: boolean;
  celebrate: boolean;
  onParty: (on: boolean) => void;
}) {
  const insets = useSafeAreaInsets();
  const client = useQueryClient();
  const { game, meId } = useGame(momentId, initial);
  const web = useRef<WebViewHandle>(null);
  const ready = useRef(false);
  // شاشةُ تحميلٍ كشاشة لعبة (القاعدة ٥٦١) حتى تقول الصفحةُ «جاهزة» — لا صفحةٌ بيضاء ولا وميض.
  const [loaded, setLoaded] = useState(false);
  const veil = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!loaded) return;
    Animated.timing(veil, { toValue: 0, duration: 320, delay: 120, useNativeDriver: true }).start();
  }, [loaded, veil]);

  /*
   * الخروجُ من اللعبة يُسأل عنه وسط الجولة (القاعدة ٥٦١): زرُّ الرجوع في رأسها وزرُّ أندرويد، والسحبُ مطفأ
   * في المكدّس. اللعبُ بالدور فلا يضيع شيء — والسؤالُ يمنع خروجاً بلمسةٍ عابرة.
   */
  const leave = useCallback(() => {
    const go = () => (router.canGoBack() ? router.back() : router.replace("/"));
    const seated = game.host.id === meId || game.guest?.id === meId || Boolean(game.players?.some((p) => p.user.id === meId));
    if (game.status !== "PLAYING" || !seated) return go();
    Alert.alert("تطلع من اللعبة؟", "مكانك محفوظ، وترجع لها من اللحظة متى ما بغيت.", [
      { text: "كمّل اللعب", style: "cancel" },
      { text: "اطلع", style: "destructive", onPress: go },
    ]);
  }, [game, meId]);
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      leave();
      return true;
    });
    return () => sub.remove();
  }, [leave]);
  const avatars = useRef<Record<string, string>>({});

  const post = useCallback((msg: object) => {
    if (!ready.current) return;
    // `athar` تستقبل في الصفحة؛ النصُّ JSON فلا يُحقن فيها شيءٌ يُنفَّذ.
    web.current?.injectJavaScript(`window.athar && window.athar(${JSON.stringify(msg)}); true;`);
  }, []);

  const sendState = useCallback(() => post({ type: "state", game, live, avatars: avatars.current }), [post, game, live]);

  useEffect(() => {
    sendState();
  }, [sendState]);

  // الصورُ تصل بعد الحال: الطاولةُ لا تنتظرها، والحرفُ الأوّل مكانها حتى تصل.
  useEffect(() => {
    let alive = true;
    void Promise.all(
      people(game).map(async (p) => {
        if (avatars.current[p.id]) return;
        const url = await faceOf(p.avatarMediaId!);
        if (url) avatars.current[p.id] = url;
      }),
    ).then(() => alive && sendState());
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.host.id, game.guest?.id, game.players?.length]);

  useEffect(() => {
    if (celebrate) post({ type: "celebrate" });
  }, [celebrate, post]);

  async function act(id: number, path: string, body?: object) {
    try {
      const next = await api<GameState>(`/v1/games/${momentId}/${path}`, {
        method: "POST",
        body: body ? JSON.stringify(body) : undefined,
      });
      client.setQueryData(["game", momentId], (was: GameState | undefined) => ({ ...next, canPlay: was?.canPlay }));
      post({ type: "result", id, ok: true });
    } catch (problem) {
      const message = problem instanceof Error ? problem.message : "تعذّر";
      if (message.includes("قريباً")) openGamesSheet();
      post({ type: "result", id, ok: false, error: message });
      void client.invalidateQueries({ queryKey: ["game", momentId] });
    }
  }

  async function again(kind: string) {
    try {
      const { momentId: next } = await api<{ momentId: string }>("/v1/games", { method: "POST", body: JSON.stringify({ kind }) });
      void client.invalidateQueries({ queryKey: ["feed"] });
      router.replace(`/game/${next}` as never);
    } catch (problem) {
      const message = problem instanceof Error ? problem.message : "تعذّر";
      if (message.includes("قريباً")) openGamesSheet();
      post({ type: "result", id: -1, ok: false, error: message });
    }
  }

  async function onMessage(event: WebViewMessageEvent) {
    let msg: { type: string; [k: string]: unknown };
    try {
      msg = JSON.parse(event.nativeEvent.data);
    } catch {
      return;
    }
    if (msg.type === "ready") {
      ready.current = true;
      setLoaded(true);
      const [reduce, sound] = await Promise.all([AccessibilityInfo.isReduceMotionEnabled().catch(() => false), readSound()]);
      post({ type: "init", me: meId, top: insets.top, bottom: insets.bottom, reduce, sound });
      sendState();
      if (celebrate) post({ type: "celebrate" });
      // التصميمُ بعد الحال: الطاولةُ لا تنتظر صورها.
      void designFor(game.kind).then((design) => {
        if (design.table || design.board || design.cardBack || design.music || design.pieces || design.colors || design.accent)
          post({ type: "init", me: meId, top: insets.top, bottom: insets.bottom, reduce, sound, design, pieces: design.pieces });
      });
    } else if (msg.type === "prefs" && msg.sound && typeof msg.sound === "object") {
      const v = msg.sound as SoundPrefs;
      void SecureStore.setItemAsync(SOUND_KEY, JSON.stringify({ music: Boolean(v.music), sfx: Boolean(v.sfx) })).catch(() => {});
    } else if (msg.type === "act" && typeof msg.path === "string" && /^[a-z]+$/.test(msg.path)) {
      void act(Number(msg.id), msg.path, (msg.body as object) ?? undefined);
    } else if (msg.type === "close") {
      leave();
    } else if (msg.type === "new" && typeof msg.kind === "string") {
      void again(msg.kind);
    } else if (msg.type === "party-off") {
      onParty(false);
    } else if (msg.type === "haptic") {
      const style = msg.style;
      if (style === "success") void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      else if (style === "warning") void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      else void Haptics.impactAsync(style === "medium" ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: "#0B1620" }}>
      {/* شريطُ الحالة مخفيٌّ داخل اللعبة كالألعاب، ويعود بالخروج منها */}
      <StatusBar hidden animated />
      <WebView
        ref={web}
        source={{ html: GAMES_HTML[game.kind] ?? GAMES_HTML.XO }}
        originWhitelist={["about:blank"]}
        onMessage={(e) => void onMessage(e)}
        // الصفحةُ لا تفتح شيئاً خارجها: كلُّ تنقّلٍ غيرُ الصفحة نفسها يُردّ.
        onShouldStartLoadWithRequest={(req) => req.url === "about:blank" || req.url.startsWith("data:")}
        javaScriptEnabled
        // لعبةٌ لا متصفّح (القاعدة ٥٦١): لا تمرير ولا ارتداد ولا سحبَ للتحديث ولا تكبير ولا أشرطةَ تمرير ولا رجوعَ بالسحب.
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        nestedScrollEnabled={false}
        pullToRefreshEnabled={false}
        allowsBackForwardNavigationGestures={false}
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        setBuiltInZoomControls={false}
        setDisplayZoomControls={false}
        scalesPageToFit={false}
        dataDetectorTypes="none"
        javaScriptCanOpenWindowsAutomatically={false}
        androidLayerType="hardware"
        // موسيقى اللعبة المرفوعة (القاعدة ٥٦٠) تُشغَّل داخل الصفحة بعد أوّل لمسة.
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        setSupportMultipleWindows={false}
        allowFileAccess={false}
        allowsLinkPreview={false}
        textInteractionEnabled
        keyboardDisplayRequiresUserAction={false}
        hideKeyboardAccessoryView
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
        style={{ flex: 1, backgroundColor: "#0B1620" }}
      />
      <Animated.View
        pointerEvents={loaded ? "none" : "auto"}
        style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "#0E1A24", alignItems: "center", justifyContent: "center", gap: 16, opacity: veil }}
      >
        <AthrMark size={84} />
        <Text style={{ color: "#F4EFE4", fontSize: 22, fontWeight: "900" }}>{GAME_NAMES[game.kind] ?? "اللعبة"}</Text>
        <Spinner color="#F6B93B" />
      </Animated.View>
    </View>
  );
}
