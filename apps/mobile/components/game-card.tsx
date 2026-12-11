import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { Text } from "./type";
import { Avatar } from "./avatar";
import { Glyph } from "./games-sheet";
import { useGame } from "./game-kit";
import { ar } from "../lib/format";
import type { GamePerson, GameState } from "../lib/queries";

/**
 * بطاقةُ اللعبة في الخطّ (القاعدة ٥٤٥): تدعو وتقول الحال — مقاعدُها، ومن عليه الدور، والنتيجة —
 * وزرٌّ واحد يفتح الطاولةَ بملء الشاشة. اللوحةُ نفسُها على الطاولة لا هنا: بطاقةٌ تحمل لوحةً
 * كاملة في الخطّ كانت تُقرأ بدائيّة وتأخذ نصفَ الشاشة.
 *
 * والحالُ من `useGame` نفسه — يتحدّث بالخطّ الحيّ والسؤال كما على الطاولة.
 */
const MAX: Record<GameState["kind"], number> = { XO: 2, CONNECT4: 2, DOTS: 4, LETTERS: 4, JACKAROO: 4 };

function seatsOf(game: GameState): GamePerson[] {
  if (game.kind === "XO" || game.kind === "CONNECT4") return [game.host, ...(game.guest ? [game.guest] : [])];
  const players = (game.players ?? []).map((p) => p.user);
  return players.length ? players : [game.host];
}

export function myTurnIn(game: GameState, meId: string): boolean {
  if (game.status !== "PLAYING") return false;
  if (game.kind === "JACKAROO") return Boolean(game.jack?.moves || game.jack?.burn);
  if (game.kind === "LETTERS") {
    const mine = game.players?.find((p) => p.user.id === meId);
    return Boolean(mine && !mine.submitted);
  }
  return game.turnId === meId;
}

/** سطرُ النتيجة: لعبتا الاثنين بالجولات، والجماعيّةُ بالفائز — وجاكارو بفريقه. */
export function resultLine(game: GameState, meId: string): string {
  const people = seatsOf(game);
  const winner = people.find((p) => p.id === game.winnerId);
  if (game.kind === "XO" || game.kind === "CONNECT4") {
    const score = `${ar(game.hostWins)}–${ar(game.guestWins)}`;
    if (!winner) return `تعادل · ${score}`;
    return winner.id === meId ? `فزت · ${score}` : `فاز ${winner.name} · ${score}`;
  }
  if (game.kind === "JACKAROO" && winner) {
    const team = game.players?.find((p) => p.user.id === winner.id)?.team;
    const mates = (game.players ?? []).filter((p) => p.team === team).map((p) => (p.user.id === meId ? "أنت" : p.user.name));
    return `فاز فريق ${mates.join(" و")}`;
  }
  if (!winner) return "تعادل";
  const top = game.players?.find((p) => p.user.id === winner.id)?.score;
  return `${winner.id === meId ? "فزت" : `فاز ${winner.name}`}${top ? ` · ${ar(top)} ${game.kind === "DOTS" ? "مربّع" : "نقطة"}` : ""}`;
}

export function GameCard({ momentId, initial }: { momentId: string; initial: GameState }) {
  const { game, meId, seated } = useGame(momentId, initial);
  const people = seatsOf(game);
  const free = Math.max(0, MAX[game.kind] - people.length);
  const mine = myTurnIn(game, meId);
  const waiting = game.status === "WAITING";
  const done = game.status === "DONE";

  const line = done
    ? resultLine(game, meId)
    : waiting
      ? game.host.id === meId
        ? `بانتظار لاعبين · ${ar(people.length)} من ${ar(MAX[game.kind])}`
        : `مقعد فاضي · ${ar(people.length)} من ${ar(MAX[game.kind])}`
      : mine
        ? "دورك"
        : seated
          ? "تُلعب الآن — بانتظار غيرك"
          : "تُلعب الآن";
  const button = done ? "شوف النتيجة" : waiting ? (seated ? "افتح الطاولة" : "اجلس") : mine ? "العب" : seated ? "ادخل الطاولة" : "تفرّج";
  const strong = mine || (waiting && !seated);

  return (
    <View
      style={{
        marginTop: 4,
        marginBottom: 8,
        borderRadius: 18,
        backgroundColor: "#0E1A24",
        padding: 12,
        gap: 12,
        borderWidth: mine ? 2 : 0,
        borderColor: "#FF7A5A",
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Glyph kind={game.kind} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ color: mine ? "#FFB49F" : done ? "#F6B93B" : "#FDFCF8", fontSize: 14, fontWeight: "800" }}>
            {line}
          </Text>
          {!done && game.round > 1 && (game.kind === "XO" || game.kind === "CONNECT4") ? (
            <Text style={{ color: "#C9D2D9", fontSize: 11.5, marginTop: 2 }}>
              الجولة {ar(game.round)} · {ar(game.hostWins)}–{ar(game.guestWins)}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {people.map((person) => {
          const turn = !done && game.turnId === person.id;
          const won = done && game.winnerId === person.id;
          return (
            <View
              key={person.id}
              style={{ borderRadius: 20, borderWidth: 2, borderColor: won ? "#F6B93B" : turn ? "#FF7A5A" : "transparent", padding: 1 }}
            >
              <Avatar name={person.name} mediaId={person.avatarMediaId} size={32} />
            </View>
          );
        })}
        {Array.from({ length: free }, (_, i) => (
          <View key={`free-${i}`} style={{ width: 38, height: 38, borderRadius: 19, borderWidth: 1.5, borderStyle: "dashed", borderColor: "#4A5A66" }} />
        ))}
        <View style={{ flex: 1 }} />
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push(`/game/${momentId}` as never)}
          style={({ pressed }) => ({
            height: 40,
            paddingHorizontal: 16,
            borderRadius: 20,
            justifyContent: "center",
            backgroundColor: strong ? "#FF7A5A" : done ? "#F6B93B" : "rgba(255,255,255,0.12)",
            opacity: pressed ? 0.8 : 1,
          })}
        >
          <Text style={{ color: strong ? "#FFFFFF" : done ? "#0E1A24" : "#FDFCF8", fontSize: 13, fontWeight: "800" }}>{button}</Text>
        </Pressable>
      </View>
    </View>
  );
}

