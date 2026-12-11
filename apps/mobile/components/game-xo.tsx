import { useEffect, useRef } from "react";
import { Animated, Easing, Pressable, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { Text } from "./type";
import { Avatar } from "./avatar";
import { GameAction, GameEnd, GameError, useGame, useTable } from "./game-kit";
import { ar } from "../lib/format";
import type { GameState } from "../lib/queries";
import { colors } from "../theme/tokens";

/**
 * اكس او داخل اللحظة (القاعدة ٥٤١).
 *
 * المضيفُ «X» بالكهرمانيّ والخصمُ «O» بالمرجانيّ، وفوق اللوحة شريحتا اللاعبَين
 * بنتيجتهما، والدورُ نقطةٌ تومض بجانب صاحبه. بلا خادمٍ حيّ: الحالُ تُسأل (`useGame`)،
 * وبعد الجولة «إنهاء ونشر النتيجة» (القاعدة ٥٤٤).
 */
const X_COLOR = "#E9A21F";
const O_COLOR = "#FF7A5A";

export function GameXO({ momentId, initial }: { momentId: string; initial: GameState }) {
  const { game, meId, seated: player, busy, error, act } = useGame(momentId, initial);
  const myTurn = game.status === "PLAYING" && game.turnId === meId;

  // الحركةُ تُرسم قبل ردّ الخادم (القاعدة ٥٤٤): الإصبعُ لا ينتظر الشبكة.
  function play(cell: number) {
    const mark = meId === game.host.id ? "X" : "O";
    const other = meId === game.host.id ? (game.guest?.id ?? null) : game.host.id;
    void act("move", { cell }, `cell-${cell}`, (was) => ({
      ...was,
      board: was.board.slice(0, cell) + mark + was.board.slice(cell + 1),
      turnId: other,
    }));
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
        onPlay={play}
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
        <GameAction label="انضم والعب" busy={busy === "join"} onPress={() => void act("join")} />
      ) : null}
      <GameEnd game={game} seated={player} busy={busy} act={act} />
      <GameError text={error} />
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
  const cells = board.split("");
  return (
    // ثلاثةُ صفوفٍ صريحة لا التفافٌ (القاعدة ٥٤٤): `flexWrap` بعرضٍ مكتوب يُقرّب على هواوي
    // فتنزل خانةٌ إلى صفٍّ آخر. وبترتيبٍ ثابت لا يقلبه اتجاهُ الجذر.
    <View style={{ alignSelf: "center", gap: 8, direction: "ltr" }}>
      {[0, 1, 2].map((row) => (
        <View key={row} style={{ flexDirection: "row", gap: 8 }}>
          {[0, 1, 2].map((col) => {
            const cell = row * 3 + col;
            const mark = cells[cell] ?? ".";
            return (
              <Cell
                key={cell}
                mark={mark}
                win={winLine.includes(cell)}
                disabled={!enabled || mark !== "."}
                onPress={() => onPlay(cell)}
                label={`خانة ${ar(cell + 1)}`}
              />
            );
          })}
        </View>
      ))}
    </View>
  );
}

function Cell({ mark, win, disabled, onPress, label }: { mark: string; win: boolean; disabled: boolean; onPress: () => void; label: string }) {
  const table = useTable();
  const side = table ? 98 : 76;
  const glyph = table ? 56 : 42;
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
        width: side,
        height: side,
        borderRadius: table ? 22 : 18,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: win ? "#FFE9C4" : pressed ? colors.line : colors.chip,
      })}
    >
      {mark !== "." ? (
        <Animated.View style={{ transform: [{ scale: pop }] }}>
          <Svg width={glyph} height={glyph} viewBox="0 0 40 40">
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
