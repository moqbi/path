import { useEffect, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { Text } from "../../components/type";
import { Spinner } from "../../components/spinner";
import { BackChevron } from "../../components/screen-header";
import { Glyph } from "../../components/games-sheet";
import { TableContext } from "../../components/game-kit";
import { GameXO } from "../../components/game-xo";
import { GameConnect4 } from "../../components/game-connect4";
import { GameDots } from "../../components/game-dots";
import { GameLetters } from "../../components/game-letters";
import { GameJackaroo } from "../../components/game-jackaroo";
import { GameLudo } from "../../components/game-ludo";
import { GAME_NAMES, GameVictory } from "../../components/game-victory";
import { GameWeb } from "../../components/game-web";
import { api } from "../../lib/api";
import { useLiveGames } from "../../lib/live";
import { useEdgePad } from "../../lib/pane";
import { useSession } from "../../lib/session";
import type { GameState } from "../../lib/queries";

/**
 * الطاولة (القاعدة ٥٤٥): اللعبةُ بملء الشاشة لا داخل بطاقةٍ في الخطّ. البطاقةُ في الخطّ
 * تدعو وتقول الحال (`GameCard`)، واللعبُ هنا — على أرضٍ داكنةٍ ثابتة الألوان (مكانٌ له
 * أرضُه كالقاعة، لا تتبع الثيم) وفوقها صينيّةٌ فاتحة فيها اللعبةُ نفسها بلوحةٍ أكبر.
 *
 * والحالُ تصل بالخطّ الحيّ (`lib/live`)، والسؤالُ شبكةُ أمان. و«مباشر» في الرأس يقول أيّهما.
 */
const NAMES = GAME_NAMES;

/** ما احتُفل به في هذا التشغيل — المشهدُ مرّةً لكلّ لعبة، لا مع كلّ فتحٍ للطاولة. */
const celebrated = new Set<string>();

export default function GameTable() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const momentId = String(id ?? "");
  const insets = useSafeAreaInsets();
  const { edge } = useEdgePad(0);
  const { width } = useWindowDimensions();
  const live = useLiveGames();
  const query = useQuery({
    queryKey: ["game", momentId],
    queryFn: () => api<GameState>(`/v1/games/${momentId}`),
    enabled: Boolean(momentId),
  });
  const game = query.data;
  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const meId = useSession((state) => state.me?.id) ?? "";
  const [party, setParty] = useState(false);
  const seen = useRef<GameState["status"] | null>(null);

  /*
   * مشهدُ الفوز (القاعدة ٥٥٠) حين تنتهي الجولةُ والطاولةُ مفتوحة، أو حين يفتحها لاعبٌ
   * انتهت لعبتُه ولم تُنشر نتيجتُها بعد — مرّةً لكلّ لعبة في التشغيل.
   */
  useEffect(() => {
    if (!game) return;
    const was = seen.current;
    seen.current = game.status;
    if (game.status !== "DONE" || celebrated.has(`${game.id}:${game.round}`)) return;
    const sat =
      game.host.id === meId || game.guest?.id === meId || Boolean(game.players?.some((p) => p.user.id === meId));
    const ended = was !== null && was !== "DONE";
    if (ended || (was === null && sat && !game.closedAt)) {
      celebrated.add(`${game.id}:${game.round}`);
      setParty(true);
    }
  }, [game, meId]);

  // الطاولةُ صفحةُ HTML في WebView (القاعدة ٥٥٤) — والطاولاتُ الأصليّة تحتها لمعاينة الويب وحدها.
  if (game && Platform.OS !== "web")
    return <GameWeb momentId={momentId} initial={game} live={live} celebrate={party} onParty={setParty} />;

  return (
    <View style={{ flex: 1, backgroundColor: "#0B1620" }}>
      <Svg width="100%" height="100%" style={{ position: "absolute", inset: 0 }} pointerEvents="none">
        <Defs>
          <RadialGradient id="felt" cx="50%" cy="42%" r="70%">
            <Stop offset="0" stopColor="#21405A" />
            <Stop offset="0.55" stopColor="#13283A" />
            <Stop offset="1" stopColor="#0B1620" />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#felt)" />
      </Svg>

      <View
        style={{
          paddingTop: insets.top + 8,
          paddingLeft: 16 + edge.left,
          paddingRight: 16 + edge.right,
          paddingBottom: 10,
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="رجوع"
          onPress={close}
          hitSlop={8}
          style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.09)", alignItems: "center", justifyContent: "center" }}
        >
          <BackChevron color="#FDFCF8" />
        </Pressable>
        {game ? <Glyph kind={game.kind} /> : null}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ color: "#FDFCF8", fontSize: 18, fontWeight: "800" }}>
            {game ? NAMES[game.kind] : "اللعبة"}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 }}>
            <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: live ? "#6DBF73" : "#7A8893" }} />
            <Text style={{ color: "#C9D2D9", fontSize: 11.5 }}>{live ? "مباشر" : "يتحدّث كل ثوانٍ"}</Text>
          </View>
        </View>
      </View>

      {!game ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12 }}>
          {query.isError ? (
            <>
              <Text style={{ color: "#FDFCF8", fontSize: 14 }}>{query.error instanceof Error ? query.error.message : "تعذّر"}</Text>
              <Pressable onPress={() => void query.refetch()} style={{ paddingHorizontal: 18, height: 40, borderRadius: 20, backgroundColor: "#F6B93B", justifyContent: "center" }}>
                <Text style={{ color: "#0E1A24", fontWeight: "800" }}>حاول مرة ثانية</Text>
              </Pressable>
            </>
          ) : (
            <Spinner color="#FDFCF8" />
          )}
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{
            paddingLeft: 12 + edge.left,
            paddingRight: 12 + edge.right,
            paddingTop: 8,
            paddingBottom: insets.bottom + 28,
            alignItems: "center",
            direction: "rtl",
          }}
          showsVerticalScrollIndicator={false}
        >
          <View
            style={{
              width: "100%",
              maxWidth: Math.min(560, width),
              backgroundColor: "#FDFCF8",
              borderRadius: 26,
              paddingHorizontal: 14,
              paddingTop: 16,
              paddingBottom: 10,
              shadowColor: "#000",
              shadowOpacity: 0.35,
              shadowRadius: 22,
              shadowOffset: { width: 0, height: 12 },
              elevation: 10,
            }}
          >
            <TableContext.Provider value={true}>
              {game.kind === "CONNECT4" ? (
                <GameConnect4 momentId={momentId} initial={game} />
              ) : game.kind === "DOTS" ? (
                <GameDots momentId={momentId} initial={game} />
              ) : game.kind === "LETTERS" ? (
                <GameLetters momentId={momentId} initial={game} />
              ) : game.kind === "JACKAROO" ? (
                <GameJackaroo momentId={momentId} initial={game} />
              ) : game.kind === "LUDO" ? (
                <GameLudo momentId={momentId} initial={game} />
              ) : (
                <GameXO momentId={momentId} initial={game} />
              )}
            </TableContext.Provider>
          </View>
        </ScrollView>
      )}
      {game && party ? <GameVictory momentId={momentId} initial={game} onClose={() => setParty(false)} /> : null}
    </View>
  );
}
