import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Svg, { Circle, Path } from "react-native-svg";
import { Text } from "./type";
import { Avatar } from "./avatar";
import { Spinner } from "./spinner";
import { openGamesSheet } from "./games-sheet";
import { api } from "../lib/api";
import { ar } from "../lib/format";
import { useSession } from "../lib/session";
import type { GameState } from "../lib/queries";
import { colors } from "../theme/tokens";

/**
 * اكس او داخل اللحظة (القاعدة ٥٤١).
 *
 * المضيفُ «X» بالكهرمانيّ والخصمُ «O» بالمرجانيّ، وفوق اللوحة شريحتا اللاعبَين
 * بنتيجتهما، والدورُ نقطةٌ تومض بجانب صاحبه. بلا خادمٍ حيّ: الحالُ تُسأل كلَّ ثلاث
 * ثوانٍ ما دامت الجولةُ تُلعب أو تنتظر، وكلَّ ثمانٍ بعدها للاعبَيها (جولةٌ ثانية).
 */
const X_COLOR = "#E9A21F";
const O_COLOR = "#FF7A5A";

export function GameXO({ momentId, initial }: { momentId: string; initial: GameState }) {
  const meId = useSession((state) => state.me?.id);
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["game", momentId],
    queryFn: () => api<GameState>(`/v1/games/${momentId}`),
    initialData: initial,
    initialDataUpdatedAt: 0,
    refetchInterval: (q) => {
      const game = q.state.data;
      if (!game) return false;
      if (game.status !== "DONE") return 3000;
      return game.host.id === meId || game.guest?.id === meId ? 8000 : false;
    },
  });
  const game = query.data ?? initial;
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const player = game.host.id === meId || game.guest?.id === meId;
  const myTurn = game.status === "PLAYING" && game.turnId === meId;

  async function act(path: string, body?: object, tag = path) {
    setBusy(tag);
    setError(null);
    try {
      const next = await api<GameState>(`/v1/games/${momentId}/${path}`, {
        method: "POST",
        body: body ? JSON.stringify(body) : undefined,
      });
      client.setQueryData(["game", momentId], (was: GameState | undefined) => ({ ...next, canPlay: was?.canPlay }));
    } catch (problem) {
      const message = problem instanceof Error ? problem.message : "تعذّر";
      // من لا تُتاح له الألعابُ يرى نافذةَ «قريباً» لا سطرَ خطأ.
      if (message.includes("قريباً")) openGamesSheet();
      else setError(message);
      void query.refetch();
    } finally {
      setBusy(null);
    }
  }

  const hint =
    game.status === "WAITING"
      ? game.host.id === meId
        ? "بانتظار أوّل من ينضمّ من دائرتك"
        : "المقعد الثاني فاضي — انضم والعب"
      : game.status === "PLAYING"
        ? myTurn
          ? "دورك — اختر خانة"
          : player
            ? `دور ${game.turnId === game.host.id ? game.host.name : (game.guest?.name ?? "")}`
            : `${game.host.name} ضدّ ${game.guest?.name ?? ""} — الجولة ${ar(game.round)}`
        : game.winnerId
          ? game.winnerId === meId
            ? "فزت بالجولة 🎉"
            : `فاز ${game.winnerId === game.host.id ? game.host.name : (game.guest?.name ?? "")}`
          : "تعادل";

  return (
    <View style={{ marginTop: 4, marginBottom: 8, gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Chip person={game.host} mark="X" score={game.hostWins} on={game.status === "PLAYING" && game.turnId === game.host.id} />
        <Text style={{ color: colors.muted, fontSize: 11.5, fontWeight: "700" }}>ضدّ</Text>
        {game.guest ? (
          <Chip person={game.guest} mark="O" score={game.guestWins} on={game.status === "PLAYING" && game.turnId === game.guest.id} />
        ) : (
          <View style={{ flex: 1, height: 36, borderRadius: 18, borderWidth: 1.5, borderStyle: "dashed", borderColor: colors.line, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: colors.muted, fontSize: 12 }}>مقعد فاضي</Text>
          </View>
        )}
      </View>

      <Board
        board={game.board}
        winLine={game.winLine}
        enabled={myTurn && busy === null}
        onPlay={(cell) => void act("move", { cell }, `cell-${cell}`)}
      />

      <Text style={{ color: myTurn ? colors.clayInk : colors.ink2, fontSize: 13, fontWeight: myTurn ? "700" : "500", textAlign: "center" }}>
        {hint}
      </Text>
      {game.draws > 0 || game.round > 1 ? (
        <Text style={{ color: colors.muted, fontSize: 11.5, textAlign: "center" }}>
          الجولة {ar(game.round)} · {game.host.name} {ar(game.hostWins)} – {ar(game.guestWins)} {game.guest?.name ?? ""}
          {game.draws ? ` · تعادل ${ar(game.draws)}` : ""}
        </Text>
      ) : null}

      {game.status === "WAITING" && game.host.id !== meId ? (
        <Action label="انضم والعب" busy={busy === "join"} onPress={() => void act("join", undefined, "join")} />
      ) : null}
      {game.status === "DONE" && player ? (
        <Action label="جولة ثانية" busy={busy === "rematch"} onPress={() => void act("rematch", undefined, "rematch")} />
      ) : null}
      {error ? <Text style={{ color: colors.live, fontSize: 12, textAlign: "center" }}>{error}</Text> : null}
    </View>
  );
}

function Chip({ person, mark, score, on }: { person: NonNullable<GameState["guest"]>; mark: "X" | "O"; score: number; on: boolean }) {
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
  const tint = mark === "X" ? X_COLOR : O_COLOR;
  return (
    <View
      style={{
        flex: 1,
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
      <Text style={{ color: tint, fontSize: 13, fontWeight: "800" }}>{mark}</Text>
      <Text style={{ color: colors.ink2, fontSize: 12.5, fontWeight: "700" }}>{ar(score)}</Text>
      {on ? <Animated.View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: tint, opacity: blink }} /> : null}
    </View>
  );
}

function Board({ board, winLine, enabled, onPlay }: { board: string; winLine: number[]; enabled: boolean; onPlay: (cell: number) => void }) {
  return (
    // ثلاثةٌ في ثلاثة بترتيبٍ ثابت لا يقلبه اتجاهُ الجذر: الخانةُ صفر أعلى اليسار عند اللاعبَين معاً.
    <View style={{ alignSelf: "center", width: 246, flexDirection: "row", flexWrap: "wrap", gap: 8, direction: "ltr" }}>
      {board.split("").map((mark, cell) => (
        <Cell
          key={cell}
          mark={mark}
          win={winLine.includes(cell)}
          disabled={!enabled || mark !== "."}
          onPress={() => onPlay(cell)}
          label={`خانة ${ar(cell + 1)}`}
        />
      ))}
    </View>
  );
}

function Cell({ mark, win, disabled, onPress, label }: { mark: string; win: boolean; disabled: boolean; onPress: () => void; label: string }) {
  const pop = useRef(new Animated.Value(mark === "." ? 0 : 1)).current;
  const was = useRef(mark);
  useEffect(() => {
    if (mark !== "." && was.current === ".") {
      pop.setValue(0);
      Animated.timing(pop, { toValue: 1, duration: 260, easing: Easing.out(Easing.back(2)), useNativeDriver: true }).start();
    }
    if (mark === ".") pop.setValue(0);
    was.current = mark;
  }, [mark, pop]);
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 76,
        height: 76,
        borderRadius: 18,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: win ? "#FFE9C4" : pressed ? colors.line : colors.chip,
      })}
    >
      {mark !== "." ? (
        <Animated.View style={{ transform: [{ scale: pop }] }}>
          <Svg width={42} height={42} viewBox="0 0 40 40">
            {mark === "X" ? (
              <Path d="M10 10L30 30M30 10L10 30" stroke={X_COLOR} strokeWidth={5.5} strokeLinecap="round" fill="none" />
            ) : (
              <Circle cx={20} cy={20} r={11} stroke={O_COLOR} strokeWidth={5.5} fill="none" />
            )}
          </Svg>
        </Animated.View>
      ) : null}
    </Pressable>
  );
}

function Action({ label, busy, onPress }: { label: string; busy: boolean; onPress: () => void }) {
  return (
    <Pressable
      disabled={busy}
      onPress={onPress}
      style={{ height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.night }}
    >
      {busy ? <Spinner color="#fff" /> : <Text style={{ color: colors.chromeInk, fontSize: 14, fontWeight: "700" }}>{label}</Text>}
    </Pressable>
  );
}
