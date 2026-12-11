import { useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Pressable, View, useWindowDimensions } from "react-native";
import { router } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import Svg, { Defs, LinearGradient, Path, Rect, Stop, Circle } from "react-native-svg";
import { Text } from "./type";
import { Avatar } from "./avatar";
import { Spinner } from "./spinner";
import { openGamesSheet } from "./games-sheet";
import { useGame } from "./game-kit";
import { api } from "../lib/api";
import { ar } from "../lib/format";
import type { GamePerson, GameState } from "../lib/queries";

/**
 * لحظةُ الفوز على الطاولة (القاعدة ٥٥٠): حين تنتهي الجولة تُغطّى الطاولةُ بقصاصاتٍ ملوّنة تتساقط
 * مرّةً، وكأسٍ ذهبيّ خلفه أشعّةٌ تدور ثوانيَ ثمّ تسكن، وصورةِ الفائز بحلقةٍ ذهبيّة — أو صورتَي
 * الفريق في جاكارو — ثمّ «شارك النتيجة في اللحظات» (`finish`): تُغلق اللعبةُ وتبقى بطاقتُها في
 * الخطّ بنتيجتها. والتعادلُ بلا كأس. ومن طلب «قلّل الحركة» يرى المشهدَ ساكناً.
 *
 * ألوانُه ثابتةٌ لا تتبع الثيم: الطاولةُ مكانٌ له أرضُه (القاعدة ٥٤٥).
 */

const GOLD = "#F6B93B";
const CONFETTI = ["#F6B93B", "#FF7A5A", "#3DA5D9", "#6DBF73", "#FDFCF8", "#C58BF2"];

export const GAME_NAMES: Record<GameState["kind"], string> = {
  XO: "اكس او",
  CONNECT4: "كونكت فور",
  DOTS: "النقاط والمربعات",
  LETTERS: "إنسان حيوان جماد",
  JACKAROO: "جاكارو",
  LUDO: "لودو",
  BALOOT: "بلوت",
};

function seats(game: GameState): GamePerson[] {
  if (game.kind === "XO" || game.kind === "CONNECT4") return [game.host, ...(game.guest ? [game.guest] : [])];
  const players = (game.players ?? []).map((p) => p.user);
  return players.length ? players : [game.host];
}

/** الفائزون: واحدٌ، أو فريقُه في جاكارو، أو لا أحد في التعادل. */
export function winnersOf(game: GameState): GamePerson[] {
  if (!game.winnerId) return [];
  if (game.kind === "JACKAROO" || game.kind === "BALOOT") {
    const team = game.players?.find((p) => p.user.id === game.winnerId)?.team;
    const mates = (game.players ?? []).filter((p) => p.team === team).map((p) => p.user);
    if (mates.length) return mates;
  }
  const one = seats(game).find((p) => p.id === game.winnerId);
  return one ? [one] : [];
}

/** ترتيبُ الألعاب الجماعيّة بنقاطها — الأعلى أوّلاً. */
export function ranksOf(game: GameState) {
  if (game.kind !== "DOTS" && game.kind !== "LETTERS") return [];
  return [...(game.players ?? [])].sort((a, b) => b.score - a.score).map((p) => ({ user: p.user, score: p.score }));
}

/** سطرُ الرقم تحت الاسم: الجولاتُ في لعبتي الاثنين، والنقاطُ في الجماعيّة. */
export function scoreLine(game: GameState): string {
  if (game.kind === "XO" || game.kind === "CONNECT4") {
    const rounds = game.hostWins + game.guestWins + game.draws;
    return `${ar(game.hostWins)} – ${ar(game.guestWins)}${rounds > 1 ? ` · ${ar(rounds)} جولات` : ""}`;
  }
  if (game.kind === "JACKAROO") return "كل الأحجار في البيت";
  if (game.kind === "LUDO") return "وصّل أحجاره الأربعة";
  if (game.kind === "BALOOT" && game.baloot) return `${ar(Math.max(...game.baloot.score))} – ${ar(Math.min(...game.baloot.score))} في الصكّة`;
  const top = ranksOf(game)[0];
  return top ? `${ar(top.score)} ${game.kind === "DOTS" ? "مربّع" : "نقطة"}` : "";
}

export function Trophy({ size = 88 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 96 96">
      <Defs>
        <LinearGradient id="cup" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#FFE08A" />
          <Stop offset="0.5" stopColor="#F6B93B" />
          <Stop offset="1" stopColor="#C9861A" />
        </LinearGradient>
      </Defs>
      <Path d="M22 18h52v10c0 17-11 30-26 32C33 58 22 45 22 28z" fill="url(#cup)" />
      <Path d="M22 22H12c0 13 7 21 16 22M74 22h10c0 13-7 21-16 22" fill="none" stroke="url(#cup)" strokeWidth={5} strokeLinecap="round" />
      <Rect x={43} y={58} width={10} height={12} fill="#D99A23" />
      <Path d="M32 70h32l4 10H28z" fill="url(#cup)" />
      <Rect x={26} y={80} width={44} height={6} rx={3} fill="#B57716" />
      <Path d="M34 24c0 10 4 18 10 22" fill="none" stroke="#FFF3C8" strokeWidth={3} strokeLinecap="round" opacity={0.7} />
      <Circle cx={48} cy={36} r={7} fill="#FFF3C8" opacity={0.35} />
    </Svg>
  );
}

function Rays({ size }: { size: number }) {
  const beams = 12;
  return (
    <Svg width={size} height={size} viewBox="-50 -50 100 100">
      {Array.from({ length: beams }, (_, i) => {
        const a = (i / beams) * Math.PI * 2;
        const b = a + Math.PI / beams / 1.4;
        return (
          <Path
            key={i}
            d={`M0 0L${50 * Math.cos(a)} ${50 * Math.sin(a)}L${50 * Math.cos(b)} ${50 * Math.sin(b)}z`}
            fill={GOLD}
            opacity={0.16}
          />
        );
      })}
    </Svg>
  );
}

/** قصاصاتٌ تتساقط مرّةً — لا تدور بلا نهاية (القاعدة ٣٢٧). */
function Confetti({ width, height }: { width: number; height: number }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: 46 }, (_, i) => ({
        x: Math.random() * width,
        drift: (Math.random() - 0.5) * 120,
        delay: Math.random() * 700,
        duration: 2200 + Math.random() * 1600,
        spin: (Math.random() > 0.5 ? 1 : -1) * (360 + Math.random() * 540),
        w: 6 + Math.random() * 6,
        h: 9 + Math.random() * 8,
        color: CONFETTI[i % CONFETTI.length],
        round: Math.random() > 0.7,
      })),
    [width],
  );
  const fall = useRef(pieces.map(() => new Animated.Value(0))).current;
  useEffect(() => {
    Animated.parallel(
      fall.map((value, i) =>
        Animated.timing(value, {
          toValue: 1,
          duration: pieces[i].duration,
          delay: pieces[i].delay,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
      ),
    ).start();
  }, [fall, pieces]);
  return (
    <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, overflow: "hidden" }}>
      {pieces.map((p, i) => (
        <Animated.View
          key={i}
          style={{
            position: "absolute",
            left: p.x,
            top: -24,
            width: p.w,
            height: p.round ? p.w : p.h,
            borderRadius: p.round ? p.w / 2 : 2,
            backgroundColor: p.color,
            opacity: fall[i].interpolate({ inputRange: [0, 0.85, 1], outputRange: [1, 1, 0] }),
            transform: [
              { translateY: fall[i].interpolate({ inputRange: [0, 1], outputRange: [0, height + 48] }) },
              { translateX: fall[i].interpolate({ inputRange: [0, 1], outputRange: [0, p.drift] }) },
              { rotate: fall[i].interpolate({ inputRange: [0, 1], outputRange: ["0deg", `${p.spin}deg`] }) },
            ],
          }}
        />
      ))}
    </View>
  );
}

export function GameVictory({ momentId, initial, onClose }: { momentId: string; initial: GameState; onClose: () => void }) {
  const { game, meId, seated, busy, act } = useGame(momentId, initial);
  const client = useQueryClient();
  const { width, height } = useWindowDimensions();
  const [still, setStill] = useState(false);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const winners = winnersOf(game);
  const ranks = ranksOf(game);
  const iWon = winners.some((w) => w.id === meId);
  const draw = winners.length === 0;

  const rise = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(0)).current;
  const turn = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((on) => {
        if (!live) return;
        setStill(on);
        if (on) {
          rise.setValue(1);
          pop.setValue(1);
          return;
        }
        Animated.timing(rise, { toValue: 1, duration: 320, useNativeDriver: true }).start();
        Animated.spring(pop, { toValue: 1, friction: 5, tension: 90, delay: 120, useNativeDriver: true }).start();
        // الأشعّةُ تدور ستَّ ثوانٍ ثمّ تسكن.
        Animated.timing(turn, { toValue: 1, duration: 6000, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
      })
      .catch(() => {});
    if (seated) {
      void (iWon
        ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
        : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
      ).catch(() => {});
    }
    return () => {
      live = false;
    };
    // مرّةً حين تظهر.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function again() {
    setStarting(true);
    setProblem(null);
    try {
      const { momentId: next } = await api<{ momentId: string }>("/v1/games", { method: "POST", body: JSON.stringify({ kind: game.kind }) });
      void client.invalidateQueries({ queryKey: ["feed"] });
      router.replace(`/game/${next}` as never);
    } catch (error) {
      const message = error instanceof Error ? error.message : "تعذّر";
      if (message.includes("قريباً")) openGamesSheet();
      else setProblem(message);
    } finally {
      setStarting(false);
    }
  }

  const title = draw ? "تعادل" : iWon ? (winners.length > 1 ? "فزتم!" : "فزت!") : winners.length > 1 ? "فاز الفريق" : `فاز ${winners[0].name}`;
  const sub = draw
    ? GAME_NAMES[game.kind]
    : `${winners.map((w) => (w.id === meId ? "أنت" : w.name)).join(" و")} · ${GAME_NAMES[game.kind]}`;
  const faces = draw ? seats(game) : winners;
  const face = faces.length > 1 ? 76 : 104;

  return (
    <Animated.View
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 50,
        backgroundColor: "rgba(7,14,20,0.9)",
        opacity: rise,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 24,
      }}
    >
      {!still && !draw ? <Confetti width={width} height={height} /> : null}

      <View style={{ alignItems: "center", justifyContent: "center", width: 220, height: 170 }}>
        {!draw ? (
          <Animated.View
            pointerEvents="none"
            style={{
              position: "absolute",
              transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "120deg"] }) }],
            }}
          >
            <Rays size={300} />
          </Animated.View>
        ) : null}
        <Animated.View style={{ transform: [{ scale: pop }] }}>
          {draw ? (
            <View style={{ flexDirection: "row", gap: 12 }}>
              {faces.map((p) => (
                <Avatar key={p.id} name={p.name} mediaId={p.avatarMediaId} frame={p.frame} size={72} />
              ))}
            </View>
          ) : (
            <Trophy size={112} />
          )}
        </Animated.View>
      </View>

      {!draw ? (
        <Animated.View
          style={{
            flexDirection: "row",
            gap: 14,
            marginTop: -4,
            transform: [{ translateY: pop.interpolate({ inputRange: [0, 1], outputRange: [30, 0] }) }],
          }}
        >
          {faces.map((p) => (
            <View key={p.id} style={{ borderRadius: face, borderWidth: 3, borderColor: GOLD, padding: 3 }}>
              <Avatar name={p.name} mediaId={p.avatarMediaId} frame={p.frame} size={face} />
            </View>
          ))}
        </Animated.View>
      ) : null}

      <Text style={{ color: draw ? "#FDFCF8" : GOLD, fontSize: 30, fontWeight: "900", marginTop: 16, textAlign: "center" }}>{title}</Text>
      <Text style={{ color: "#C9D2D9", fontSize: 14, marginTop: 4, textAlign: "center" }}>{sub}</Text>
      {scoreLine(game) ? (
        <Text style={{ color: "#FDFCF8", fontSize: 16, fontWeight: "800", marginTop: 8 }}>{scoreLine(game)}</Text>
      ) : null}

      {ranks.length > 1 ? (
        <View style={{ marginTop: 14, width: "100%", maxWidth: 320, gap: 6 }}>
          {ranks.map((r, i) => (
            <View
              key={r.user.id}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                paddingHorizontal: 12,
                height: 42,
                borderRadius: 14,
                backgroundColor: i === 0 ? "rgba(246,185,59,0.16)" : "rgba(255,255,255,0.06)",
              }}
            >
              <Text style={{ color: i === 0 ? GOLD : "#C9D2D9", fontSize: 14, fontWeight: "900", width: 18 }}>{ar(i + 1)}</Text>
              <Avatar name={r.user.name} mediaId={r.user.avatarMediaId} size={28} />
              <Text numberOfLines={1} style={{ flex: 1, color: "#FDFCF8", fontSize: 14, fontWeight: "700" }}>
                {r.user.id === meId ? "أنت" : r.user.name}
              </Text>
              <Text style={{ color: "#FDFCF8", fontSize: 14, fontWeight: "800" }}>{ar(r.score)}</Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={{ marginTop: 22, width: "100%", maxWidth: 320, gap: 10 }}>
        {seated && !game.closedAt ? (
          <VictoryButton
            label="شارك النتيجة في اللحظات"
            tone="gold"
            busy={busy === "finish"}
            onPress={() => void act("finish")}
          />
        ) : game.closedAt ? (
          <Text style={{ color: "#6DBF73", fontSize: 13.5, fontWeight: "700", textAlign: "center" }}>✓ نُشرت النتيجة في اللحظات</Text>
        ) : null}
        {seated || game.canPlay ? <VictoryButton label="لعبة جديدة" busy={starting} onPress={() => void again()} /> : null}
        <VictoryButton label="شوف اللوحة" tone="plain" busy={false} onPress={onClose} />
        {problem ? <Text style={{ color: "#FF9C84", fontSize: 12.5, textAlign: "center" }}>{problem}</Text> : null}
      </View>
    </Animated.View>
  );
}

function VictoryButton({ label, busy, onPress, tone = "glass" }: { label: string; busy: boolean; onPress: () => void; tone?: "gold" | "glass" | "plain" }) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => ({
        height: 48,
        borderRadius: 24,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: tone === "gold" ? GOLD : tone === "glass" ? "rgba(255,255,255,0.12)" : "transparent",
        opacity: pressed ? 0.8 : 1,
      })}
    >
      {busy ? (
        <Spinner color={tone === "gold" ? "#0E1A24" : "#FDFCF8"} />
      ) : (
        <Text style={{ color: tone === "gold" ? "#0E1A24" : tone === "plain" ? "#C9D2D9" : "#FDFCF8", fontSize: 15, fontWeight: "800" }}>{label}</Text>
      )}
    </Pressable>
  );
}
