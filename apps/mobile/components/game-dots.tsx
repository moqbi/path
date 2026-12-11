import { useState } from "react";
import { Pressable, View } from "react-native";
import { Text } from "./type";
import { GameEnd, GameError, Hint, Lobby, PlayerChip, SEAT_COLORS, useGame, useTable } from "./game-kit";
import { ar } from "../lib/format";
import type { GameState } from "../lib/queries";
import { colors } from "../theme/tokens";

/**
 * النقاط والمربعات داخل اللحظة (القاعدة ٥٤٣): خمسُ نقاطٍ في خمس، وكلُّ ضغطةٍ ترسم
 * ضلعاً بلون صاحبها، ومن أغلق مربّعاً يأخذه ويلعب ثانيةً. من اثنين إلى أربعة.
 * وآخرُ ضلعٍ أعرضُ قليلاً فيعرف من عاد أين لعب الذي قبله.
 */
const N = 4; // مربّعاتٌ في الضلع
const H = (N + 1) * N; // الأضلاعُ الأفقيّة

export function GameDots({ momentId, initial }: { momentId: string; initial: GameState }) {
  const { game, meId, seated, busy, error, act } = useGame(momentId, initial);
  const mySeat = game.players?.find((p) => p.user.id === meId)?.seat ?? 0;
  const [width, setWidth] = useState(0);
  const table = useTable();
  const players = game.players ?? [];
  const counts = game.boxCounts ?? [];
  const myTurn = game.status === "PLAYING" && game.turnId === meId;
  const turnName = players.find((p) => p.user.id === game.turnId)?.user.name ?? "";
  const winner = players.find((p) => p.user.id === game.winnerId);

  if (game.status === "WAITING") {
    return (
      <View style={{ marginTop: 4, marginBottom: 8, gap: 10 }}>
        <DotsGlyphRow />
        <Lobby game={game} seated={seated} busy={busy} act={(path) => void act(path)} />
        <GameError text={error} />
      </View>
    );
  }

  const side = width ? Math.min(table ? 380 : 300, width) : 0;
  const step = side / N;
  const dot = 10;
  const thick = 8;
  const hit = Math.max(26, step * 0.42);
  const last = game.winLine[0];

  return (
    <View style={{ marginTop: 4, marginBottom: 8, gap: 10 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {players.map((p) => (
          <PlayerChip
            key={p.seat}
            compact
            person={p.user}
            tint={SEAT_COLORS[p.seat]}
            score={counts[p.seat] ?? 0}
            on={game.status === "PLAYING" && game.turnId === p.user.id}
          />
        ))}
      </View>

      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width - 24)} style={{ alignItems: "center", paddingVertical: 12 }}>
        {side ? (
          // ترتيبٌ ثابت لا يقلبه اتجاهُ الجذر.
          <View style={{ width: side, height: side, direction: "ltr" }}>
            {/* المربّعاتُ المأخوذة بلون صاحبها وحرفِ اسمه */}
            {(game.boxes ?? "").split("").map((owner, box) => {
              if (owner === ".") return null;
              const r = Math.floor(box / N);
              const c = box % N;
              const p = players.find((one) => String(one.seat) === owner);
              return (
                <View
                  key={`b${box}`}
                  style={{
                    position: "absolute",
                    left: c * step + thick / 2,
                    top: r * step + thick / 2,
                    width: step - thick,
                    height: step - thick,
                    borderRadius: 6,
                    backgroundColor: `${SEAT_COLORS[Number(owner)]}40`,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text style={{ color: SEAT_COLORS[Number(owner)], fontSize: step * 0.32, fontWeight: "800" }}>
                    {p?.user.name.trim().charAt(0) ?? ""}
                  </Text>
                </View>
              );
            })}

            {/* الأضلاع: مرسومةٌ بلون صاحبها، وفارغةٌ خطٌّ باهت يُضغط */}
            {Array.from({ length: H * 2 }, (_, edge) => {
              const horizontal = edge < H;
              const r = horizontal ? Math.floor(edge / N) : Math.floor((edge - H) / (N + 1));
              const c = horizontal ? edge % N : (edge - H) % (N + 1);
              const drawn = game.board[edge] !== ".";
              const tint = drawn ? SEAT_COLORS[Number(game.board[edge])] : colors.line;
              const lineThick = drawn ? (edge === last ? thick + 2 : thick) : 3;
              const x = c * step;
              const y = r * step;
              return (
                <Pressable
                  key={`e${edge}`}
                  accessibilityLabel={`ضلع ${ar(edge + 1)}`}
                  disabled={!myTurn || drawn || busy !== null}
                  onPress={() =>
                    // الضلعُ يُرسم قبل ردّ الخادم (القاعدة ٥٤٤)، والمربّعاتُ والدورُ من ردّه.
                    void act("move", { cell: edge }, `e-${edge}`, (was) => ({
                      ...was,
                      board: was.board.slice(0, edge) + String(mySeat) + was.board.slice(edge + 1),
                    }))
                  }
                  style={{
                    position: "absolute",
                    left: horizontal ? x + dot / 2 : x - hit / 2,
                    top: horizontal ? y - hit / 2 : y + dot / 2,
                    width: horizontal ? step - dot : hit,
                    height: horizontal ? hit : step - dot,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <View
                    style={{
                      width: horizontal ? "100%" : lineThick,
                      height: horizontal ? lineThick : "100%",
                      borderRadius: lineThick / 2,
                      backgroundColor: tint,
                      opacity: drawn ? 1 : myTurn ? 0.9 : 0.55,
                    }}
                  />
                </Pressable>
              );
            })}

            {/* النقاط */}
            {Array.from({ length: (N + 1) * (N + 1) }, (_, i) => (
              <View
                key={`d${i}`}
                pointerEvents="none"
                style={{
                  position: "absolute",
                  left: (i % (N + 1)) * step - dot / 2,
                  top: Math.floor(i / (N + 1)) * step - dot / 2,
                  width: dot,
                  height: dot,
                  borderRadius: dot / 2,
                  backgroundColor: colors.ink,
                }}
              />
            ))}
          </View>
        ) : (
          <View style={{ height: 260 }} />
        )}
      </View>

      <Hint
        strong={myTurn}
        text={
          game.status === "PLAYING"
            ? myTurn
              ? "دورك — ارسم ضلعاً، ومن يُغلق مربّعاً يلعب ثانية"
              : seated
                ? `دور ${turnName}`
                : `الجولة ${ar(game.round)} — دور ${turnName}`
            : winner
              ? winner.user.id === meId
                ? `فزت بـ${ar(counts[winner.seat] ?? 0)} مربّعات 🎉`
                : `فاز ${winner.user.name} بـ${ar(counts[winner.seat] ?? 0)} مربّعات`
              : "تعادل في المربّعات"
        }
      />
      {game.round > 1 || game.status === "DONE" ? (
        <Text style={{ color: colors.muted, fontSize: 11.5, textAlign: "center" }}>
          الجولة {ar(game.round)} · الجولات: {players.map((p) => `${p.user.name} ${ar(p.score)}`).join(" · ")}
        </Text>
      ) : null}
      <GameEnd game={game} seated={seated} busy={busy} act={act} />
      <GameError text={error} />
    </View>
  );
}

/** نقاطٌ صغيرة بثلاثة أضلاع ملوّنة — رسمُ اللعبة في الردهة. */
function DotsGlyphRow() {
  return (
    <View style={{ alignSelf: "center", width: 86, height: 86, direction: "ltr" }}>
      {[
        { l: 8, t: 8, w: 35, h: 5, c: SEAT_COLORS[0] },
        { l: 8, t: 8, w: 5, h: 35, c: SEAT_COLORS[1] },
        { l: 43, t: 43, w: 35, h: 5, c: SEAT_COLORS[2] },
        { l: 8, t: 43, w: 35, h: 5, c: SEAT_COLORS[0] },
        { l: 38, t: 8, w: 5, h: 35, c: SEAT_COLORS[3] },
      ].map((bar, i) => (
        <View key={i} style={{ position: "absolute", left: bar.l, top: bar.t, width: bar.w, height: bar.h, borderRadius: 3, backgroundColor: bar.c }} />
      ))}
      {[0, 1, 2].flatMap((r) =>
        [0, 1, 2].map((c) => (
          <View key={`${r}${c}`} style={{ position: "absolute", left: 6 + c * 35, top: 6 + r * 35, width: 9, height: 9, borderRadius: 5, backgroundColor: colors.ink }} />
        )),
      )}
    </View>
  );
}
