import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, View } from "react-native";
import { Text } from "./type";
import { EmptySeat, GameAction, GameEnd, GameError, Hint, PlayerChip, SEAT_COLORS, useGame, useTable } from "./game-kit";
import { ar } from "../lib/format";
import type { GameState } from "../lib/queries";
import { colors } from "../theme/tokens";

/**
 * كونكت فور داخل اللحظة (القاعدة ٥٤٣): سبعةُ أعمدةٍ في ستّة صفوف، والضغطةُ على
 * عمودٍ تُسقط القطعةَ إلى أدناه. المضيفُ بالكهرمانيّ والخصمُ بالمرجانيّ، وآخرُ قطعةٍ
 * بحلقةٍ بيضاء فيعرف من عاد أين لعب صاحبُه، والأربعةُ الفائزة تومض.
 */
const COLS = 7;
const ROWS = 6;
const BOARD_BG = "#1B3A66";
const HOLE_BG = "#0E2240";

export function GameConnect4({ momentId, initial }: { momentId: string; initial: GameState }) {
  const { game, meId, seated, busy, error, act } = useGame(momentId, initial);
  const [width, setWidth] = useState(0);
  const table = useTable();
  const myTurn = game.status === "PLAYING" && game.turnId === meId;
  // القطعةُ تسقط قبل ردّ الخادم (القاعدة ٥٤٤)، والردُّ يكتب فوقها.
  function drop(col: number) {
    let at = -1;
    for (let row = ROWS - 1; row >= 0; row--)
      if (game.board[row * COLS + col] === ".") {
        at = row * COLS + col;
        break;
      }
    if (at < 0) return;
    const mark = meId === game.host.id ? "X" : "O";
    const other = meId === game.host.id ? (game.guest?.id ?? null) : game.host.id;
    void act("move", { cell: col }, `col-${col}`, (was) => ({
      ...was,
      board: was.board.slice(0, at) + mark + was.board.slice(at + 1),
      turnId: other,
      winLine: [at],
    }));
  }
  const nameOf = (id: string | null) => (id === game.host.id ? game.host.name : (game.guest?.name ?? ""));

  const hint =
    game.status === "WAITING"
      ? game.host.id === meId
        ? "بانتظار أوّل من ينضمّ من دائرتك"
        : "المقعد الثاني فاضي — انضم والعب"
      : game.status === "PLAYING"
        ? myTurn
          ? "دورك — اختر عموداً"
          : seated
            ? `دور ${nameOf(game.turnId)}`
            : `${game.host.name} ضدّ ${game.guest?.name ?? ""} — الجولة ${ar(game.round)}`
        : game.winnerId
          ? game.winnerId === meId
            ? "أربعة في صف — فزت 🎉"
            : `فاز ${nameOf(game.winnerId)}`
          : "امتلأت اللوحة — تعادل";

  // اللوحةُ بعرض البطاقة: الخليّةُ سُبعُه بعد الحشوة.
  const pad = 8;
  const size = width ? Math.min(table ? 58 : 46, Math.floor((width - pad * 2) / COLS)) : 0;
  const winning = game.status === "DONE" && game.winnerId ? game.winLine : [];
  const last = game.status === "PLAYING" ? game.winLine[0] : game.winLine.length === 1 ? game.winLine[0] : undefined;

  return (
    <View style={{ marginTop: 4, marginBottom: 8, gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <PlayerChip person={game.host} tint={SEAT_COLORS[0]} score={game.hostWins} on={game.status === "PLAYING" && game.turnId === game.host.id} />
        <Text style={{ color: colors.muted, fontSize: 11.5, fontWeight: "700" }}>ضدّ</Text>
        {game.guest ? (
          <PlayerChip person={game.guest} tint={SEAT_COLORS[1]} score={game.guestWins} on={game.status === "PLAYING" && game.turnId === game.guest.id} />
        ) : (
          <EmptySeat />
        )}
      </View>

      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ alignItems: "center" }}>
        {size ? (
          // ترتيبٌ ثابت لا يقلبه اتجاهُ الجذر: العمودُ صفر يسارٌ عند اللاعبَين معاً.
          <View style={{ padding: pad, borderRadius: 18, backgroundColor: BOARD_BG, flexDirection: "row", direction: "ltr" }}>
            {Array.from({ length: COLS }, (_, col) => {
              const full = game.board[col] !== ".";
              return (
                <Pressable
                  key={col}
                  accessibilityLabel={`العمود ${ar(col + 1)}`}
                  disabled={!myTurn || busy !== null || full}
                  onPress={() => drop(col)}
                  style={({ pressed }) => ({ borderRadius: size / 2, backgroundColor: pressed && myTurn ? "rgba(255,255,255,.08)" : "transparent" })}
                >
                  {Array.from({ length: ROWS }, (_, row) => {
                    const cell = row * COLS + col;
                    return (
                      <Hole
                        key={row}
                        size={size}
                        row={row}
                        mark={game.board[cell]}
                        win={winning.includes(cell)}
                        last={last === cell}
                      />
                    );
                  })}
                </Pressable>
              );
            })}
          </View>
        ) : (
          <View style={{ height: 240 }} />
        )}
      </View>

      <Hint text={hint} strong={myTurn} />
      {game.draws > 0 || game.round > 1 ? (
        <Text style={{ color: colors.muted, fontSize: 11.5, textAlign: "center" }}>
          الجولة {ar(game.round)} · {game.host.name} {ar(game.hostWins)} – {ar(game.guestWins)} {game.guest?.name ?? ""}
          {game.draws ? ` · تعادل ${ar(game.draws)}` : ""}
        </Text>
      ) : null}
      {game.status === "WAITING" && game.host.id !== meId ? (
        <GameAction label="انضم والعب" busy={busy === "join"} onPress={() => void act("join")} />
      ) : null}
      <GameEnd game={game} seated={seated} busy={busy} act={act} />
      <GameError text={error} />
    </View>
  );
}

/** ثقبٌ في اللوحة، وقطعتُه تسقط إليه من أعلى العمود حين تظهر. */
function Hole({ size, row, mark, win, last }: { size: number; row: number; mark: string; win: boolean; last: boolean }) {
  const drop = useRef(new Animated.Value(mark === "." ? 0 : 1)).current;
  const pulse = useRef(new Animated.Value(1)).current;
  const was = useRef(mark);
  useEffect(() => {
    if (mark !== "." && was.current === ".") {
      drop.setValue(0);
      Animated.timing(drop, { toValue: 1, duration: 260 + row * 55, easing: Easing.bounce, useNativeDriver: true }).start();
    }
    if (mark === ".") drop.setValue(0);
    was.current = mark;
  }, [mark, row, drop]);
  useEffect(() => {
    if (!win) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.45, duration: 420, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 420, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [win, pulse]);
  const disc = size - 6;
  const tint = mark === "X" ? SEAT_COLORS[0] : SEAT_COLORS[1];
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <View style={{ width: disc, height: disc, borderRadius: disc / 2, backgroundColor: HOLE_BG }} />
      {mark !== "." ? (
        <Animated.View
          style={{
            position: "absolute",
            width: disc,
            height: disc,
            borderRadius: disc / 2,
            backgroundColor: tint,
            borderWidth: last || win ? 3 : 0,
            borderColor: "#fff",
            opacity: win ? pulse : 1,
            transform: [{ translateY: drop.interpolate({ inputRange: [0, 1], outputRange: [-(row + 1) * size, 0] }) }],
          }}
        />
      ) : null}
    </View>
  );
}
