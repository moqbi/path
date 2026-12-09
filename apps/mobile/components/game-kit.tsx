import { useEffect, useRef, useState } from "react";
import { Animated, Pressable, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Text } from "./type";
import { Avatar } from "./avatar";
import { Spinner } from "./spinner";
import { openGamesSheet } from "./games-sheet";
import { api } from "../lib/api";
import { ar } from "../lib/format";
import { useSession } from "../lib/session";
import type { GamePerson, GameState } from "../lib/queries";
import { colors } from "../theme/tokens";

/**
 * ما تتشاركه الألعاب (القاعدة ٥٤٣): الحالُ تُسأل ما دامت تُلعب، والفعلُ يكتب الردَّ
 * في الذاكرة، وشريحةُ اللاعب ونقطةُ دوره، وزرُّ الفعل.
 */

/** ألوانُ المقاعد ثابتةٌ لا تتبع الثيم: لونُ اللاعب علامتُه على اللوحة. */
export const SEAT_COLORS = ["#E9A21F", "#FF7A5A", "#3DA5D9", "#6DBF73"];

export function useGame(momentId: string, initial: GameState) {
  const meId = useSession((state) => state.me?.id) ?? "";
  const client = useQueryClient();
  const seated = (game: GameState) =>
    game.host.id === meId || game.guest?.id === meId || Boolean(game.players?.some((p) => p.user.id === meId));
  const query = useQuery({
    queryKey: ["game", momentId],
    queryFn: () => api<GameState>(`/v1/games/${momentId}`),
    initialData: initial,
    initialDataUpdatedAt: 0,
    refetchInterval: (q) => {
      const game = q.state.data;
      if (!game) return false;
      if (game.status !== "DONE") return 3000;
      return seated(game) ? 8000 : false;
    },
  });
  const game = query.data ?? initial;
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function act(path: string, body?: object, tag = path) {
    setBusy(tag);
    setError(null);
    try {
      const next = await api<GameState>(`/v1/games/${momentId}/${path}`, {
        method: "POST",
        body: body ? JSON.stringify(body) : undefined,
      });
      client.setQueryData(["game", momentId], (was: GameState | undefined) => ({ ...next, canPlay: was?.canPlay }));
      return true;
    } catch (problem) {
      const message = problem instanceof Error ? problem.message : "تعذّر";
      // من لا تُتاح له الألعابُ يرى نافذةَ «قريباً» لا سطرَ خطأ.
      if (message.includes("قريباً")) openGamesSheet();
      else setError(message);
      void query.refetch();
      return false;
    } finally {
      setBusy(null);
    }
  }

  return { game, meId, seated: seated(game), busy, error, act };
}

export function useBlink(on: boolean) {
  const blink = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!on) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(blink, { toValue: 0.25, duration: 500, useNativeDriver: true }),
        Animated.timing(blink, { toValue: 1, duration: 500, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [on, blink]);
  return blink;
}

/** شريحةُ لاعب: صورتُه واسمُه وعلامتُه ونقاطُه، ونقطةٌ تومض حين يكون الدورُ دورَه. */
export function PlayerChip({
  person,
  tint,
  mark,
  score,
  on,
  compact,
}: {
  person: GamePerson;
  tint: string;
  mark?: React.ReactNode;
  score?: number;
  on: boolean;
  compact?: boolean;
}) {
  const blink = useBlink(on);
  return (
    <View
      style={{
        flexGrow: 1,
        flexBasis: compact ? "45%" : 0,
        minWidth: 0,
        height: 36,
        borderRadius: 18,
        paddingStart: 3,
        paddingEnd: 10,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        backgroundColor: on ? colors.card : colors.chip,
        borderWidth: 2,
        borderColor: on ? tint : "transparent",
      }}
    >
      <Avatar name={person.name} mediaId={person.avatarMediaId} size={26} />
      <Text numberOfLines={1} style={{ flex: 1, color: colors.ink, fontSize: 12.5, fontWeight: "700" }}>
        {person.name}
      </Text>
      {mark ?? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: tint }} />}
      {score !== undefined ? <Text style={{ color: colors.ink2, fontSize: 12.5, fontWeight: "700" }}>{ar(score)}</Text> : null}
      {on ? <Animated.View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: tint, opacity: blink }} /> : null}
    </View>
  );
}

export function EmptySeat({ label = "مقعد فاضي" }: { label?: string }) {
  return (
    <View
      style={{
        flexGrow: 1,
        flexBasis: "45%",
        height: 36,
        borderRadius: 18,
        borderWidth: 1.5,
        borderStyle: "dashed",
        borderColor: colors.line,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ color: colors.muted, fontSize: 12 }}>{label}</Text>
    </View>
  );
}

export function GameAction({ label, busy, onPress, tone = "night" }: { label: string; busy: boolean; onPress: () => void; tone?: "night" | "clay" }) {
  return (
    <Pressable
      disabled={busy}
      onPress={onPress}
      style={{
        height: 42,
        borderRadius: 14,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: tone === "clay" ? colors.clay : colors.night,
      }}
    >
      {busy ? (
        <Spinner color="#fff" />
      ) : (
        <Text style={{ color: tone === "clay" ? colors.onBrand : colors.chromeInk, fontSize: 14, fontWeight: "700" }}>{label}</Text>
      )}
    </Pressable>
  );
}

export function Hint({ text, strong }: { text: string; strong?: boolean }) {
  return (
    <Text style={{ color: strong ? colors.clayInk : colors.ink2, fontSize: 13, fontWeight: strong ? "700" : "500", textAlign: "center" }}>
      {text}
    </Text>
  );
}

export function GameError({ text }: { text: string | null }) {
  return text ? <Text style={{ color: colors.live, fontSize: 12, textAlign: "center" }}>{text}</Text> : null;
}

/**
 * ردهةُ اللعبة الجماعيّة: المقاعدُ الأربعة، و«انضم» لمن ليس فيها، و«ابدأ» لأيّ جالسٍ
 * حين يكتمل اثنان — المضيفُ قد لا يكون في التطبيق.
 */
export function Lobby({ game, seated, busy, act, max = 4 }: { game: GameState; seated: boolean; busy: string | null; act: (path: string) => void; max?: number }) {
  const players = game.players ?? [];
  const seats = Array.from({ length: max }, (_, i) => players.find((p) => p.seat === i));
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {seats.map((p, i) =>
          p ? <PlayerChip key={i} compact person={p.user} tint={SEAT_COLORS[i]} on={false} /> : <EmptySeat key={i} />,
        )}
      </View>
      <Hint
        text={
          players.length < 2
            ? seated
              ? "بانتظار من ينضمّ من دائرتك"
              : "فيه مقاعد فاضية — انضم والعب"
            : seated
              ? `${ar(players.length)} لاعبين جاهزين — ابدأ متى ما تبغى`
              : `${ar(players.length)} في الانتظار — انضم قبل ما تبدأ`
        }
      />
      {!seated && players.length < max ? <GameAction label="انضم والعب" busy={busy === "join"} onPress={() => act("join")} /> : null}
      {seated && players.length >= 2 ? <GameAction label="ابدأ" tone="clay" busy={busy === "begin"} onPress={() => act("begin")} /> : null}
    </View>
  );
}
