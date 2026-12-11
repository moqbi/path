import { useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Pressable, View } from "react-native";
import Svg, { Circle, Defs, G, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import * as Haptics from "expo-haptics";
import { Text } from "./type";
import { GameEnd, GameError, Hint, Lobby, PlayerChip, SEAT_COLORS, useGame, useTable } from "./game-kit";
import type { GameState, LudoView } from "../lib/queries";
import { colors } from "../theme/tokens";

/**
 * لودو (القاعدة ٥٥٢): لوحةٌ كلاسيكيّة بخمس عشرة خانة في كلّ ضلع — أربعةُ أحواشٍ ملوّنة في
 * الأركان، وصليبٌ بمساره الأبيض وأعمدة البيوت الملوّنة، ومثلّثاتُ الوسط — ونردٌ يُرمى بلمسة.
 *
 * **القواعدُ والنردُ على الخادم وحده**: الجوّالُ يرسل «ارمِ» فيردّ الخادمُ الرمية والأحجارَ التي
 * تتحرّك بها، ثمّ «حرّك هذا». وحين لا يختلف الاختيار — حجرٌ واحد، أو كلّها في الحوش — يتحرّك
 * وحده بعد لحظةٍ تُرى فيها الرمية. وألوانُ اللوحة ثابتةٌ لا تتبع الثيم: لونُ اللاعب علامتُه.
 */

// المسارُ ٥٢ خانة يبدأ من بداية اللون صفر (يسار الصليب) — والألوانُ بعده كلَّ ١٣.
const PATH: [number, number][] = [];
for (let x = 1; x <= 5; x++) PATH.push([x, 6]);
for (let y = 5; y >= 0; y--) PATH.push([6, y]);
PATH.push([7, 0], [8, 0]);
for (let y = 1; y <= 5; y++) PATH.push([8, y]);
for (let x = 9; x <= 14; x++) PATH.push([x, 6]);
PATH.push([14, 7], [14, 8]);
for (let x = 13; x >= 9; x--) PATH.push([x, 8]);
for (let y = 9; y <= 14; y++) PATH.push([8, y]);
PATH.push([7, 14], [6, 14]);
for (let y = 13; y >= 9; y--) PATH.push([6, y]);
for (let x = 5; x >= 0; x--) PATH.push([x, 8]);
PATH.push([0, 7], [0, 6]);

const START = [0, 13, 26, 39];
const STARS = [8, 21, 34, 47];
/** عمودُ بيت كلّ لون: خمسُ خانات نحو الوسط. */
const LANE: [number, number][][] = [
  [1, 2, 3, 4, 5].map((x) => [x, 7] as [number, number]),
  [1, 2, 3, 4, 5].map((y) => [7, y] as [number, number]),
  [13, 12, 11, 10, 9].map((x) => [x, 7] as [number, number]),
  [13, 12, 11, 10, 9].map((y) => [7, y] as [number, number]),
];
/** ركنُ حوش كلّ لون. */
const YARD: [number, number][] = [
  [0, 0],
  [9, 0],
  [9, 9],
  [0, 9],
];
/** موضعُ الأحجار الواصلة: داخل مثلّث لونها في الوسط. */
const HOME_AT: [number, number][] = [
  [6.6, 7.5],
  [7.5, 6.6],
  [8.4, 7.5],
  [7.5, 8.4],
];
const BOARD = "#FFFDF6";
const LINE = "#D9D2C2";
const INK = "#1B2733";

/** مركزُ الحجر بوحدات الخانة (لا البكسل). */
function spot(color: number, p: number, i: number): [number, number] {
  if (p === -1) {
    const [bx, by] = YARD[color];
    return [bx + (i % 2 ? 3.9 : 2.1), by + (i < 2 ? 2.1 : 3.9)];
  }
  if (p >= 56) {
    const [hx, hy] = HOME_AT[color];
    const off = [
      [-0.18, -0.18],
      [0.18, -0.18],
      [-0.18, 0.18],
      [0.18, 0.18],
    ][i];
    return [hx + off[0], hy + off[1]];
  }
  const [x, y] = p >= 51 ? LANE[color][p - 51] : PATH[(START[color] + p) % 52];
  return [x + 0.5, y + 0.5];
}

const tint = (color: number) => SEAT_COLORS[color];

function Star({ x, y, r, fill }: { x: number; y: number; r: number; fill: string }) {
  const pts = Array.from({ length: 10 }, (_, k) => {
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    const rr = k % 2 ? r * 0.45 : r;
    return `${x + rr * Math.cos(a)},${y + rr * Math.sin(a)}`;
  }).join(" ");
  return <Path d={`M${pts}Z`} fill={fill} />;
}

/** لوحةُ لودو — تُرسم مرّةً بالمقاس ولا يتغيّر فيها إلا الأحجار. */
function Board({ side, ludo, movable, onToken }: { side: number; ludo: LudoView; movable: Set<string>; onToken: (c: number, i: number) => void }) {
  const C = side / 15;
  const px = (u: number) => u * C;
  const stack = useMemo(() => {
    // أحجارٌ على خانةٍ واحدة تتزحزح قليلاً فتُرى كلُّها.
    const seen = new Map<string, number>();
    const out = new Map<string, number>();
    ludo.pos.forEach((row, c) =>
      row.forEach((p, i) => {
        if (p === -1 || p >= 56) return;
        const [x, y] = spot(c, p, i);
        const key = `${x}:${y}`;
        const n = seen.get(key) ?? 0;
        seen.set(key, n + 1);
        out.set(`${c}-${i}`, n);
      }),
    );
    return out;
  }, [ludo.pos]);

  return (
    <Svg width={side} height={side}>
      <Defs>
        {[0, 1, 2, 3].map((c) => (
          <RadialGradient key={c} id={`tok${c}`} cx="38%" cy="32%" r="70%">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.75} />
            <Stop offset="0.35" stopColor={tint(c)} />
            <Stop offset="1" stopColor={tint(c)} />
          </RadialGradient>
        ))}
      </Defs>
      <Rect x={0} y={0} width={side} height={side} rx={C * 0.7} fill={BOARD} />

      {/* الأحواش */}
      {YARD.map(([bx, by], c) => (
        <G key={`yard${c}`}>
          <Rect x={px(bx)} y={px(by)} width={px(6)} height={px(6)} fill={tint(c)} />
          <Rect x={px(bx + 1)} y={px(by + 1)} width={px(4)} height={px(4)} rx={C * 0.6} fill={BOARD} />
          {[0, 1, 2, 3].map((i) => {
            const [x, y] = spot(c, -1, i);
            return <Circle key={i} cx={px(x)} cy={px(y)} r={C * 0.55} fill={tint(c)} opacity={0.22} />;
          })}
        </G>
      ))}

      {/* المسار */}
      {PATH.map(([x, y], k) => {
        const st = START.indexOf(k);
        return (
          <Rect
            key={`p${k}`}
            x={px(x)}
            y={px(y)}
            width={C}
            height={C}
            fill={st >= 0 ? tint(st) : BOARD}
            stroke={LINE}
            strokeWidth={1}
          />
        );
      })}
      {STARS.map((k) => {
        const [x, y] = PATH[k];
        return <Star key={`s${k}`} x={px(x + 0.5)} y={px(y + 0.5)} r={C * 0.32} fill="#BFB6A3" />;
      })}
      {START.map((k, c) => {
        const [x, y] = PATH[k];
        return <Star key={`st${k}`} x={px(x + 0.5)} y={px(y + 0.5)} r={C * 0.3} fill="rgba(255,255,255,.85)" />;
      })}
      {LANE.map((lane, c) =>
        lane.map(([x, y], k) => (
          <Rect key={`l${c}${k}`} x={px(x)} y={px(y)} width={C} height={C} fill={tint(c)} stroke={LINE} strokeWidth={1} />
        )),
      )}

      {/* الوسط: أربعة مثلّثات */}
      <Path d={`M${px(6)} ${px(6)} L${px(7.5)} ${px(7.5)} L${px(6)} ${px(9)} Z`} fill={tint(0)} />
      <Path d={`M${px(6)} ${px(6)} L${px(9)} ${px(6)} L${px(7.5)} ${px(7.5)} Z`} fill={tint(1)} />
      <Path d={`M${px(9)} ${px(6)} L${px(9)} ${px(9)} L${px(7.5)} ${px(7.5)} Z`} fill={tint(2)} />
      <Path d={`M${px(6)} ${px(9)} L${px(7.5)} ${px(7.5)} L${px(9)} ${px(9)} Z`} fill={tint(3)} />
      <Rect x={0} y={0} width={side} height={side} rx={C * 0.7} fill="none" stroke={INK} strokeWidth={2} />

      {/* الأحجار */}
      {ludo.colors.map((c) =>
        ludo.pos[c].map((p, i) => {
          const [ux, uy] = spot(c, p, i);
          const nudge = (stack.get(`${c}-${i}`) ?? 0) * 0.16;
          const cx = px(ux + nudge);
          const cy = px(uy - nudge);
          const key = `${c}-${i}`;
          const can = movable.has(key);
          const last = ludo.last?.c === c && ludo.last.i === i;
          const r = p >= 56 ? C * 0.22 : C * 0.36;
          return (
            <G key={`t${key}`} onPress={can ? () => onToken(c, i) : undefined}>
              {can ? <Circle cx={cx} cy={cy} r={r + C * 0.2} fill="none" stroke={INK} strokeWidth={2.5} strokeDasharray="4 3" /> : null}
              <Circle cx={cx} cy={cy + C * 0.06} r={r} fill="rgba(0,0,0,.22)" />
              <Circle cx={cx} cy={cy} r={r} fill={`url(#tok${c})`} stroke={last ? INK : "#FFFFFF"} strokeWidth={last ? 2.2 : 1.6} />
              <Circle cx={cx} cy={cy} r={r * 0.42} fill="rgba(255,255,255,.35)" />
              {can ? <Circle cx={cx} cy={cy} r={Math.max(r + C * 0.35, C * 0.6)} fill="transparent" /> : null}
            </G>
          );
        }),
      )}
    </Svg>
  );
}

const PIPS: Record<number, [number, number][]> = {
  1: [[1, 1]],
  2: [[0, 0], [2, 2]],
  3: [[0, 0], [1, 1], [2, 2]],
  4: [[0, 0], [2, 0], [0, 2], [2, 2]],
  5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]],
  6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
};

/** النرد: يهتزّ وهو يُرمى، ويقفز قفزةً حين تظهر رميةٌ جديدة. */
function Die({ value, color, rolling, ready, onPress }: { value: number; color: string; rolling: boolean; ready: boolean; onPress: () => void }) {
  const shake = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(1)).current;
  const [still, setStill] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setStill).catch(() => {});
  }, []);
  useEffect(() => {
    if (!rolling || still) {
      shake.stopAnimation();
      shake.setValue(0);
      return;
    }
    const loop = Animated.loop(Animated.timing(shake, { toValue: 1, duration: 180, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [rolling, still, shake]);
  useEffect(() => {
    if (!value || still) return;
    pop.setValue(0.75);
    Animated.spring(pop, { toValue: 1, friction: 4, tension: 160, useNativeDriver: true }).start();
  }, [value, still, pop]);
  const size = 68;
  const dot = 11;
  const pips = PIPS[value] ?? [];
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={ready ? "ارمِ النرد" : `النرد ${value}`} disabled={!ready} onPress={onPress}>
      <Animated.View
        style={{
          width: size,
          height: size,
          borderRadius: 16,
          backgroundColor: "#FFFFFF",
          borderWidth: 3,
          borderColor: ready ? color : "#E3DDCF",
          padding: 10,
          shadowColor: "#000",
          shadowOpacity: 0.22,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 5 },
          elevation: 6,
          transform: [
            { scale: pop },
            { rotate: shake.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: ["0deg", "-14deg", "12deg", "-8deg", "0deg"] }) },
          ],
        }}
      >
        {pips.length ? (
          <View style={{ flex: 1, direction: "ltr" }}>
            {pips.map(([gx, gy], k) => (
              <View
                key={k}
                style={{
                  position: "absolute",
                  width: dot,
                  height: dot,
                  borderRadius: dot / 2,
                  backgroundColor: value === 1 ? "#D2453B" : INK,
                  left: (gx * (size - 20 - 6 - dot)) / 2,
                  top: (gy * (size - 20 - 6 - dot)) / 2,
                }}
              />
            ))}
          </View>
        ) : (
          <Text style={{ textAlign: "center", color: INK, fontSize: 13, fontWeight: "800", marginTop: 12 }}>ارمِ</Text>
        )}
      </Animated.View>
    </Pressable>
  );
}

export function GameLudo({ momentId, initial }: { momentId: string; initial: GameState }) {
  const { game, meId, seated, busy, error, act } = useGame(momentId, initial);
  const table = useTable();
  const [width, setWidth] = useState(0);
  const ludo = game.ludo;
  const players = useMemo(() => [...(game.players ?? [])].sort((a, b) => a.seat - b.seat), [game.players]);

  const moves = ludo?.moves ?? null;
  const myColor = ludo ? ludo.colors[ludo.turn] : 0;
  const movable = useMemo(() => new Set((moves ?? []).map((m) => `${myColor}-${m.i}`)), [moves, myColor]);

  // يتحرّك وحده حين لا يختلف الاختيار: حجرٌ واحد، أو كلُّ ما يتحرّك في الحوش.
  // `act` يتجدّد مع كلّ رسمة: يُقرأ من مرجعٍ فلا يُلغي المؤقّتَ قبل أن يمضي.
  const actRef = useRef(act);
  actRef.current = act;
  const auto = useRef<string | null>(null);
  const v = ludo?.v;
  const plan = useMemo(() => {
    if (!ludo || !moves?.length) return null;
    const all = new Set(moves.map((m) => ludo.pos[myColor][m.i]));
    return moves.length === 1 || (all.size === 1 && all.has(-1)) ? moves[0].i : null;
  }, [ludo, moves, myColor]);
  useEffect(() => {
    if (plan === null || !v || auto.current === v) return;
    const t = setTimeout(() => {
      auto.current = v;
      void actRef.current("ludo", { action: "move", token: plan, v }, "ludo");
    }, 650);
    return () => clearTimeout(t);
  }, [plan, v]);

  // نقرةٌ حين يأتي دورُك.
  const wasMine = useRef(false);
  useEffect(() => {
    const mine = Boolean(ludo?.canRoll);
    if (mine && !wasMine.current) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    wasMine.current = mine;
  }, [ludo?.canRoll]);

  if (game.status === "WAITING" || !ludo) {
    return (
      <View style={{ marginTop: 4, marginBottom: 8, gap: 10 }}>
        <Lobby game={game} seated={seated} busy={busy} act={(path) => void act(path)} />
        <GameError text={error} />
      </View>
    );
  }

  const side = width ? Math.min(width, table ? 460 : 340) : 0;
  const turnPlayer = players[ludo.turn];
  const myTurn = ludo.canRoll || Boolean(moves);
  const hint =
    ludo.over !== null
      ? players[ludo.over]?.user.id === meId
        ? "فزت 🎉 — وصّلت أحجارك الأربعة"
        : `فاز ${players[ludo.over]?.user.name ?? ""}`
      : ludo.canRoll
        ? "دورك — اضغط النرد"
        : moves
          ? "اختر حجراً عليه دائرة"
          : `دور ${turnPlayer?.user.name ?? ""}`;

  return (
    <View style={{ marginTop: 4, marginBottom: 8, gap: 12 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {players.map((p, idx) => {
          const c = ludo.colors[idx];
          const home = ludo.pos[c].filter((x) => x >= 56).length;
          return (
            <PlayerChip
              key={p.seat}
              compact
              person={p.user}
              tint={tint(c)}
              score={home}
              on={game.status === "PLAYING" && ludo.turn === idx}
            />
          );
        })}
      </View>

      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ alignItems: "center" }}>
        {side ? (
          // ترتيبٌ ثابت لا يقلبه اتجاهُ الجذر: اللوحةُ نفسُها عند الجميع.
          <View
            style={{
              direction: "ltr",
              borderRadius: 18,
              shadowColor: "#000",
              shadowOpacity: 0.25,
              shadowRadius: 14,
              shadowOffset: { width: 0, height: 8 },
              elevation: 8,
            }}
          >
            <Board
              side={side}
              ludo={ludo}
              movable={movable}
              onToken={(_c, i) => void act("ludo", { action: "move", token: i, v: ludo.v }, "ludo")}
            />
          </View>
        ) : (
          <View style={{ height: 320 }} />
        )}
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 16 }}>
        <Die
          value={ludo.die}
          color={tint(myColor)}
          rolling={busy === "roll"}
          ready={ludo.canRoll && busy === null}
          onPress={() => void act("ludo", { action: "roll", v: ludo.v }, "roll")}
        />
        <View style={{ flexShrink: 1, gap: 4 }}>
          <Hint text={hint} strong={myTurn} />
          {ludo.log ? <Text style={{ color: colors.muted, fontSize: 11.5 }}>{ludo.log}</Text> : null}
        </View>
      </View>

      <GameEnd game={game} seated={seated} busy={busy} act={act} />
      <GameError text={error} />
    </View>
  );
}
