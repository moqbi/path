import { useState } from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { Text } from "./type";
import { Avatar } from "./avatar";
import { Glyph, openGamesSheet } from "./games-sheet";
import { useGame } from "./game-kit";
import { Spinner } from "./spinner";
import { GAME_NAMES, Trophy, ranksOf, scoreLine, winnersOf } from "./game-victory";
import { api } from "../lib/api";
import { ar } from "../lib/format";
import type { GamePerson, GameState } from "../lib/queries";

/**
 * بطاقةُ اللعبة في الخطّ (القاعدة ٥٤٥): تدعو وتقول الحال — مقاعدُها، ومن عليه الدور، والنتيجة —
 * وزرٌّ واحد يفتح الطاولةَ بملء الشاشة. اللوحةُ نفسُها على الطاولة لا هنا: بطاقةٌ تحمل لوحةً
 * كاملة في الخطّ كانت تُقرأ بدائيّة وتأخذ نصفَ الشاشة.
 *
 * والحالُ من `useGame` نفسه — يتحدّث بالخطّ الحيّ والسؤال كما على الطاولة.
 */
const MAX: Record<GameState["kind"], number> = { XO: 2, CONNECT4: 2, DOTS: 4, LETTERS: 4, JACKAROO: 4, LUDO: 4, BALOOT: 4 };

function seatsOf(game: GameState): GamePerson[] {
  if (game.kind === "XO" || game.kind === "CONNECT4") return [game.host, ...(game.guest ? [game.guest] : [])];
  const players = (game.players ?? []).map((p) => p.user);
  return players.length ? players : [game.host];
}

export function myTurnIn(game: GameState, meId: string): boolean {
  if (game.status !== "PLAYING") return false;
  if (game.kind === "JACKAROO") return Boolean(game.jack?.moves || game.jack?.burn);
  if (game.kind === "BALOOT") return Boolean(game.baloot?.legal || game.baloot?.options);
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
  if ((game.kind === "JACKAROO" || game.kind === "BALOOT") && winner) {
    const team = game.players?.find((p) => p.user.id === winner.id)?.team;
    const mates = (game.players ?? []).filter((p) => p.team === team).map((p) => (p.user.id === meId ? "أنت" : p.user.name));
    return `فاز فريق ${mates.join(" و")}`;
  }
  if (!winner) return "تعادل";
  const top = game.kind === "LUDO" || game.kind === "BALOOT" ? undefined : game.players?.find((p) => p.user.id === winner.id)?.score;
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
  // أربعةُ مقاعد بوجوهٍ أصغر (القاعدة ٥٧٤) فيبقى زرُّ الطاولة في مكانه.
  const crowd = MAX[game.kind] > 2;
  const face = crowd ? 26 : 32;

  if (done) return <ResultCard momentId={momentId} game={game} meId={meId} seated={seated} />;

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
          {waiting && game.host.id === meId && people.length <= 1 ? (
            // اللعبةُ المهجورة تُحذف بعد ربع ساعة (القاعدة ٥٧٦) — يُقال لصاحبها قبل أن تختفي.
            <Text style={{ color: "#C9D2D9", fontSize: 11.5, marginTop: 2 }}>تنحذف بعد ١٥ دقيقة إذا ما انضمّ أحد</Text>
          ) : null}
          {!done && (game.kind === "XO" ? game.status === "PLAYING" : game.round > 1 && game.kind === "CONNECT4") ? (
            // اكس او من خمس جولات (القاعدة ٥٧٥): رقمُ الجولة من خمس والنتيجةُ من أوّلها.
            <Text style={{ color: "#C9D2D9", fontSize: 11.5, marginTop: 2 }}>
              الجولة {ar(game.round)}{game.kind === "XO" ? " من ٥" : ""} · {ar(game.hostWins)}–{ar(game.guestWins)}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: crowd ? 4 : 8 }}>
        {people.map((person) => {
          const turn = !done && game.turnId === person.id;
          const won = done && game.winnerId === person.id;
          return (
            <View
              key={person.id}
              style={{ borderRadius: 20, borderWidth: 2, borderColor: won ? "#F6B93B" : turn ? "#FF7A5A" : "transparent", padding: 1 }}
            >
              <Avatar name={person.name} mediaId={person.avatarMediaId} size={face} />
            </View>
          );
        })}
        {Array.from({ length: free }, (_, i) => (
          <View key={`free-${i}`} style={{ width: face + 6, height: face + 6, borderRadius: (face + 6) / 2, borderWidth: 1.5, borderStyle: "dashed", borderColor: "#4A5A66" }} />
        ))}
        <View style={{ flex: 1 }} />
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push(`/game/${momentId}` as never)}
          style={({ pressed }) => ({
            flexShrink: 0,
            height: 40,
            paddingHorizontal: crowd ? 12 : 16,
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


/**
 * بطاقةُ النتيجة (القاعدة ٥٥٠): اللعبةُ المنتهية في الخطّ تُقرأ خبراً لا لوحة — كأسٌ صغير و«فاز
 * فلان في اكس او»، ووجهُ الفائز بحلقةٍ ذهبيّة أمام خصمه بالنتيجة، أو ترتيبُ الجماعيّة، ثمّ
 * «شوف اللوحة» و«ثأر؟ لعبة جديدة» لمن لعب.
 */
function ResultCard({ momentId, game, meId, seated }: { momentId: string; game: GameState; meId: string; seated: boolean }) {
  const client = useQueryClient();
  const [starting, setStarting] = useState(false);
  const winners = winnersOf(game);
  const ranks = ranksOf(game);
  const people = seatsOf(game);
  const won = winners.some((w) => w.id === meId);
  const draw = winners.length === 0;
  const title = draw
    ? `تعادل في ${GAME_NAMES[game.kind]}`
    : `${won ? (winners.length > 1 ? "فزتم" : "فزت") : `فاز ${winners.map((w) => w.name).join(" و")}`} في ${GAME_NAMES[game.kind]}`;

  async function again() {
    setStarting(true);
    try {
      const { momentId: next } = await api<{ momentId: string }>("/v1/games", { method: "POST", body: JSON.stringify({ kind: game.kind }) });
      void client.invalidateQueries({ queryKey: ["feed"] });
      router.push(`/game/${next}` as never);
    } catch (error) {
      if (error instanceof Error && error.message.includes("قريباً")) openGamesSheet();
    } finally {
      setStarting(false);
    }
  }

  return (
    <View style={{ marginTop: 4, marginBottom: 8, borderRadius: 18, backgroundColor: "#0E1A24", padding: 12, gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        {draw ? <Glyph kind={game.kind} /> : <Trophy size={40} />}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ color: draw ? "#FDFCF8" : "#F6B93B", fontSize: 14.5, fontWeight: "800" }}>
            {title}
          </Text>
          {scoreLine(game) ? <Text style={{ color: "#C9D2D9", fontSize: 11.5, marginTop: 2 }}>{scoreLine(game)}</Text> : null}
        </View>
      </View>

      {ranks.length > 1 ? (
        <View style={{ gap: 6 }}>
          {ranks.slice(0, 3).map((r, i) => (
            <View key={r.user.id} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text style={{ color: i === 0 ? "#F6B93B" : "#C9D2D9", fontSize: 13, fontWeight: "900", width: 16 }}>{ar(i + 1)}</Text>
              <View style={{ borderRadius: 18, borderWidth: 2, borderColor: i === 0 ? "#F6B93B" : "transparent", padding: 1 }}>
                <Avatar name={r.user.name} mediaId={r.user.avatarMediaId} size={28} />
              </View>
              <Text numberOfLines={1} style={{ flex: 1, color: "#FDFCF8", fontSize: 13, fontWeight: "700" }}>
                {r.user.id === meId ? "أنت" : r.user.name}
              </Text>
              <Text style={{ color: "#FDFCF8", fontSize: 13, fontWeight: "800" }}>{ar(r.score)}</Text>
            </View>
          ))}
          {ranks.length > 3 ? <Text style={{ color: "#8C99A3", fontSize: 11.5 }}>و{ar(ranks.length - 3)} غيرهم</Text> : null}
        </View>
      ) : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          {people.map((person) => {
            const gold = winners.some((w) => w.id === person.id);
            return (
              <View key={person.id} style={{ alignItems: "center", gap: 4, width: 64 }}>
                <View style={{ borderRadius: 26, borderWidth: 2, borderColor: gold ? "#F6B93B" : "transparent", padding: 1 }}>
                  <Avatar name={person.name} mediaId={person.avatarMediaId} frame={person.frame} size={44} />
                </View>
                <Text numberOfLines={1} style={{ color: gold ? "#F6B93B" : "#C9D2D9", fontSize: 11.5, fontWeight: "700" }}>
                  {person.id === meId ? "أنت" : person.name}
                </Text>
              </View>
            );
          })}
        </View>
      )}

      <View style={{ flexDirection: "row", gap: 8 }}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push(`/game/${momentId}` as never)}
          style={({ pressed }) => ({ flex: 1, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.12)", opacity: pressed ? 0.8 : 1 })}
        >
          <Text style={{ color: "#FDFCF8", fontSize: 13, fontWeight: "800" }}>شوف اللوحة</Text>
        </Pressable>
        {seated || game.canPlay ? (
          <Pressable
            accessibilityRole="button"
            disabled={starting}
            onPress={() => void again()}
            style={({ pressed }) => ({ flex: 1, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: "#F6B93B", opacity: pressed ? 0.8 : 1 })}
          >
            {starting ? <Spinner color="#0E1A24" /> : <Text style={{ color: "#0E1A24", fontSize: 13, fontWeight: "800" }}>{won || draw ? "لعبة جديدة" : "ثأر؟ لعبة جديدة"}</Text>}
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
