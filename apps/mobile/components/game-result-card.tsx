import { View, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Text } from "./type";
import { Glyph } from "./games-sheet";
import { GAME_NAMES } from "./game-victory";
import { ar } from "../lib/format";
import type { ArchiveGame } from "../lib/archive";

/**
 * بطاقةُ نتيجة اللعبة الأفقيّة (القاعدة ٥٧٧) — **بقرار المالك**: لعبةٌ نشرها صاحبُ الكتاب وانتهت
 * تُرى في الكتاب والمعرض بنتيجتها — فاز أو خسر أو تعادل. ألوانُها ثابتةٌ لا تتبع الثيم ولا ثوبَ
 * القاعة، كبطاقة المود: هي بطاقةُ اللعبة نفسها.
 */
export function GameResultCard({ game, style }: { game: ArchiveGame; style?: ViewStyle }) {
  const word = game.result === "WIN" ? "فوز" : game.result === "LOSS" ? "خسارة" : "تعادل";
  const named = game.with.filter((name): name is string => Boolean(name));
  const who = named.length
    ? `مع ${named.join(" و")}`
    : game.with.length
      ? `مع ${ar(game.with.length)} ${game.with.length === 1 ? "لاعب" : "لاعبين"}`
      : "";
  const big =
    game.mine != null && game.theirs != null
      ? `${ar(game.mine)} – ${ar(game.theirs)}`
      : (game.kind === "DOTS" || game.kind === "LETTERS") && game.place
        ? `المركز ${ar(game.place)} من ${ar(game.of)}`
        : `${ar(game.of)} لاعبين`;
  const chip =
    game.result === "WIN"
      ? { bg: "#F6B93B", ink: "#0E1A24" }
      : game.result === "LOSS"
        ? { bg: "rgba(255,255,255,.16)", ink: "#fff" }
        : { bg: "#E7DCC3", ink: "#0E1A24" };
  return (
    <LinearGradient
      colors={["#16303D", "#0E1A24"]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[
        {
          width: "100%",
          aspectRatio: 2.4,
          borderRadius: 12,
          paddingHorizontal: 16,
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          shadowColor: "#0E1A24",
          shadowOpacity: 0.18,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: 4 },
          elevation: 3,
        },
        style,
      ]}
    >
      <Glyph kind={game.kind as never} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text face="display" numberOfLines={1} style={{ color: "#fff", fontSize: 18, fontWeight: "800", textAlign: "right" }}>
          {GAME_NAMES[game.kind as keyof typeof GAME_NAMES] ?? "لعبة"}
        </Text>
        {who ? (
          <Text numberOfLines={2} style={{ color: "rgba(255,255,255,.78)", fontSize: 12, marginTop: 2, textAlign: "right" }}>
            {who}
          </Text>
        ) : null}
      </View>
      <View style={{ alignItems: "center", gap: 4 }}>
        <View style={{ borderRadius: 99, paddingHorizontal: 12, paddingVertical: 3, backgroundColor: chip.bg }}>
          <Text style={{ color: chip.ink, fontSize: 12, fontWeight: "800" }}>{word}</Text>
        </View>
        <Text face="display" style={{ color: "#fff", fontSize: game.mine != null ? 22 : 13, fontWeight: "800" }}>
          {big}
        </Text>
      </View>
    </LinearGradient>
  );
}
