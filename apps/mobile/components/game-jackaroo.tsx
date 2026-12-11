import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import Svg, { Circle, Rect, Text as SvgText } from "react-native-svg";
import { Text } from "./type";
import { GameAction, GameEnd, GameError, Hint, Lobby, PlayerChip, useGame, useTable } from "./game-kit";
import { ar } from "../lib/format";
import type { GameState, JackMove } from "../lib/queries";
import { colors } from "../theme/tokens";

/**
 * جاكارو داخل اللحظة (القاعدة ٥٤٤): أربعةُ ألوانٍ في فريقين — الكهرمانيّ والأخضر ضدّ
 * الأزرق والمرجانيّ. باثنين لكلٍّ لونان متقابلان، وبأربعةٍ لكلٍّ لونُه.
 *
 * **القواعدُ على الخادم وحده**: من عليه الدور تصله حركاتُ كلّ ورقة، فيختار ورقةً ثمّ
 * حجراً يلمع، وإن تعدّدت الخطوات اختار منها، وبالولد يختار حجرَ خصمٍ يبادله. والأوراقُ
 * لصاحبها وحده — وغيرُه يرى عددها.
 */
export const JACK_COLORS = ["#E9A21F", "#3DA5D9", "#6DBF73", "#FF7A5A"];
const TEAM_NAMES = ["الكهرماني والأخضر", "الأزرق والمرجاني"];
const START = [8, 24, 40, 56];
const FELT = "#16324F";
const HOLE = "#0B1E33";
const TRACK_LINE = "#2A4A6E";

// المحيط: الصفّ السفليّ يساراً→يميناً، ثمّ اليمين صعوداً، ثمّ الأعلى، ثمّ اليسار نزولاً.
const RING: [number, number][] = [];
for (let x = 0; x <= 16; x++) RING.push([x, 16]);
for (let y = 15; y >= 0; y--) RING.push([16, y]);
for (let x = 15; x >= 0; x--) RING.push([x, 0]);
for (let y = 1; y <= 15; y++) RING.push([0, y]);
const rot = ([x, y]: [number, number], k: number): [number, number] => {
  let p: [number, number] = [x, y];
  for (let i = 0; i < k; i++) p = [p[1], 16 - p[0]];
  return p;
};
const LANE = [0, 1, 2, 3].map((s) => ([[8, 15], [8, 14], [8, 13], [8, 12]] as [number, number][]).map((p) => rot(p, s)));
const YARD = [0, 1, 2, 3].map((s) =>
  ([[10.6, 13], [11.8, 13], [10.6, 14.2], [11.8, 14.2]] as [number, number][]).map((p) => rot(p, s)),
);

const SUITS: Record<string, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };
const rankOf = (card: string) => card.slice(0, -1);
const suitOf = (card: string) => SUITS[card.slice(-1)] ?? "";
const whatOf = (card: string) => {
  const r = rankOf(card);
  return r === "A" ? "أخرج · ١ · ١١" : r === "K" ? "أخرج · ١٣" : r === "J" ? "تبادل" : r === "4" ? "٤ للخلف" : r === "Q" ? "١٢" : "للأمام";
};

export function GameJackaroo({ momentId, initial }: { momentId: string; initial: GameState }) {
  const { game, meId, seated, busy, error, act } = useGame(momentId, initial);
  const [width, setWidth] = useState(0);
  const table = useTable();
  const [card, setCard] = useState<number | null>(null);
  const [marble, setMarble] = useState<{ s: number; i: number } | null>(null);
  const [choices, setChoices] = useState<{ move: JackMove; index: number }[] | null>(null);
  const jack = game.jack;
  const players = game.players ?? [];

  // نسخةٌ جديدةٌ من اللوحة تمسح الاختيار: الورقةُ المختارة قد لا تكون في اليد بعدها.
  useEffect(() => {
    setCard(null);
    setMarble(null);
    setChoices(null);
  }, [jack?.v]);

  const colorUser = useMemo(() => {
    const seats = [...players].sort((a, b) => a.seat - b.seat);
    return [0, 1, 2, 3].map((c) => seats[c % Math.max(seats.length, 1)]);
  }, [players]);

  if (game.status === "WAITING" || !jack) {
    return (
      <View style={{ marginTop: 4, marginBottom: 8, gap: 10 }}>
        <JackGlyphRow />
        <Lobby game={game} seated={seated} busy={busy} act={(path) => void act(path)} />
        {players.length === 3 ? <Hint text="جاكارو باثنين أو أربعة — انتظروا رابعاً" /> : null}
        <GameError text={error} />
      </View>
    );
  }

  const myTurn = Boolean(jack.moves);
  const hand = jack.hands.find((h) => h.color === jack.turn) ?? jack.hands[0];
  const legal = card !== null && jack.moves ? jack.moves[card].map((move, index) => ({ move, index })) : [];
  const glowing = new Set(
    marble
      ? legal.filter(({ move }) => move.swap && move.s === marble.s && move.i === marble.i).map(({ move }) => `${move.swap!.s}-${move.swap!.i}`)
      : legal.map(({ move }) => `${move.s}-${move.i}`),
  );

  function send(index: number, which = card) {
    if (which === null || !jack) return;
    void act("jack", { card: which, move: index, v: jack.v }, "jack");
  }

  function pickMarble(s: number, i: number) {
    if (!myTurn || card === null) return;
    if (marble) {
      const swap = legal.find(({ move }) => move.swap && move.s === marble.s && move.i === marble.i && move.swap.s === s && move.swap.i === i);
      if (swap) return send(swap.index);
    }
    const mine = legal.filter(({ move }) => move.s === s && move.i === i);
    if (!mine.length) return;
    const swaps = mine.filter(({ move }) => move.swap);
    const plain = mine.filter(({ move }) => !move.swap);
    if (swaps.length) {
      setMarble({ s, i });
      setChoices(plain.length ? plain : null);
      return;
    }
    if (plain.length === 1) return send(plain[0].index);
    setChoices(plain);
  }

  const side = width ? Math.min(width, table ? 420 : 340) : 0;
  const C = side / 17;
  const at = ([x, y]: [number, number]) => [x * C + C / 2, y * C + C / 2];
  const turnName = colorUser[jack.turn]?.user.name ?? "";
  const myTeam = players.find((p) => p.user.id === meId)?.team;

  const hint =
    jack.over !== null
      ? myTeam === jack.over
        ? "فزتم 🎉 — الفريق أدخل أحجاره الثمانية البيت"
        : `فاز فريق ${TEAM_NAMES[jack.over]}`
      : !myTurn
        ? `دور ${turnName}`
        : jack.burn
          ? "ما عندك حركة — اختر ورقة تحرقها"
          : card === null
            ? jack.owner !== jack.turn
              ? "أنهيت أحجارك — تلعب بأحجار شريكك. اختر ورقة"
              : "دورك — اختر ورقة"
            : marble
              ? "اختر حجر خصم تبادله"
              : choices
                ? "كم خطوة؟"
                : "الآن اختر حجراً يلمع";

  return (
    <View style={{ marginTop: 4, marginBottom: 8, gap: 10 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {players.map((p) => (
          <PlayerChip
            key={p.seat}
            compact
            person={p.user}
            tint={JACK_COLORS[p.seat % 4]}
            mark={<TeamDots seat={p.seat} two={players.length === 2} />}
            on={game.status === "PLAYING" && colorUser[jack.turn]?.user.id === p.user.id}
          />
        ))}
      </View>

      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ alignItems: "center" }}>
        {side ? (
          // ترتيبٌ ثابت لا يقلبه اتجاهُ الجذر: اللوحةُ نفسُها عند الجميع.
          <View style={{ direction: "ltr" }}>
            <Svg width={side} height={side}>
              <Rect x={0} y={0} width={side} height={side} rx={C * 1.1} fill={FELT} />
              <Rect x={C * 4} y={C * 4} width={C * 9} height={C * 9} rx={C * 0.9} fill="#0F2740" />
              <SvgText x={side / 2} y={side / 2 + C * 0.4} textAnchor="middle" fontSize={C * 1.3} fontWeight="800" fill="#F6B93B" opacity={0.9}>
                جاكارو
              </SvgText>
              {RING.map((p, idx) => {
                const [cx, cy] = at(p);
                const st = START.indexOf(idx);
                return (
                  <Circle
                    key={`r${idx}`}
                    cx={cx}
                    cy={cy}
                    r={st >= 0 ? C * 0.4 : C * 0.31}
                    fill={st >= 0 ? JACK_COLORS[st] : HOLE}
                    opacity={st >= 0 ? 0.55 : 1}
                    stroke={st >= 0 ? JACK_COLORS[st] : TRACK_LINE}
                    strokeWidth={1.5}
                  />
                );
              })}
              {LANE.map((lane, s) =>
                lane.map((p, k) => {
                  const [cx, cy] = at(p);
                  return <Circle key={`l${s}${k}`} cx={cx} cy={cy} r={C * 0.33} fill="none" stroke={JACK_COLORS[s]} strokeWidth={2} opacity={0.75} />;
                }),
              )}
              {YARD.map((yard, s) =>
                yard.map((p, k) => {
                  const [cx, cy] = at(p);
                  return <Circle key={`y${s}${k}`} cx={cx} cy={cy} r={C * 0.4} fill="rgba(0,0,0,.25)" />;
                }),
              )}
              {jack.marbles.map((row, s) =>
                row.map((m, i) => {
                  const p = m.at === "yard" ? YARD[s][i] : m.at === "lane" ? LANE[s][m.k ?? 0] : RING[(START[s] + m.t) % 64];
                  const [cx, cy] = at(p);
                  const key = `${s}-${i}`;
                  const can = glowing.has(key);
                  const chosen = marble?.s === s && marble.i === i;
                  const last = jack.last?.s === s && jack.last.i === i;
                  return (
                    <Circle
                      key={`m${key}`}
                      cx={cx}
                      cy={cy}
                      r={C * 0.42}
                      fill={JACK_COLORS[s]}
                      stroke={can || chosen ? "#fff" : last ? "rgba(255,255,255,.7)" : "rgba(0,0,0,.35)"}
                      strokeWidth={can || chosen ? 3 : last ? 2 : 1.2}
                      onPress={() => pickMarble(s, i)}
                    />
                  );
                }),
              )}
            </Svg>
          </View>
        ) : (
          <View style={{ height: 300 }} />
        )}
      </View>

      <Hint text={hint} strong={myTurn} />
      {jack.log ? <Text style={{ color: colors.muted, fontSize: 11.5, textAlign: "center" }}>{jack.log}</Text> : null}

      {choices ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8 }}>
          {choices.map(({ move, index }) => (
            <Pressable
              key={index}
              disabled={busy !== null}
              onPress={() => send(index)}
              style={{ paddingHorizontal: 16, height: 36, borderRadius: 12, justifyContent: "center", backgroundColor: colors.clay }}
            >
              <Text style={{ color: colors.onBrand, fontSize: 13.5, fontWeight: "700" }}>
                {move.label === "أخرج" ? "أخرج الحجر" : move.to?.at === "lane" ? `${move.label} — يدخل البيت` : move.label}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {jack.hands.length && jack.over === null ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 2, direction: "ltr" }}>
          {hand.cards.map((c, i) => {
            const playable = myTurn && (jack.burn || (jack.moves?.[i]?.length ?? 0) > 0);
            const red = c.endsWith("H") || c.endsWith("D");
            const on = card === i;
            return (
              <Pressable
                key={`${c}-${i}`}
                disabled={!playable || busy !== null}
                onPress={() => {
                  setMarble(null);
                  setChoices(null);
                  setCard(on ? null : i);
                }}
                style={{
                  width: 62,
                  height: 84,
                  borderRadius: 10,
                  padding: 6,
                  justifyContent: "space-between",
                  backgroundColor: "#FFFDF6",
                  borderWidth: on ? 3 : 1,
                  borderColor: on ? colors.clay : colors.line,
                  opacity: myTurn && !playable ? 0.4 : 1,
                  transform: [{ translateY: on ? -6 : 0 }],
                }}
              >
                <Text style={{ color: red ? "#D2453B" : "#1B2733", fontSize: 20, fontWeight: "800" }}>
                  {rankOf(c)}
                  <Text style={{ fontSize: 15 }}>{suitOf(c)}</Text>
                </Text>
                <Text numberOfLines={2} style={{ color: "#5C6670", fontSize: 9.5, fontWeight: "600" }}>
                  {whatOf(c)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {myTurn && jack.burn ? (
        <GameAction label="احرق الورقة" tone="clay" busy={busy === "jack"} onPress={() => send(-1, card ?? 0)} />
      ) : null}
      <Text style={{ color: colors.muted, fontSize: 11, textAlign: "center" }}>
        الرزمة {ar(jack.deck)} · أوراق كل لون {jack.counts.map((n) => ar(n)).join(" / ")}
      </Text>
      <GameEnd game={game} seated={seated} busy={busy} act={act} />
      <GameError text={error} />
    </View>
  );
}

/** لونا اللاعب: باثنين لكلٍّ لونان متقابلان. */
function TeamDots({ seat, two }: { seat: number; two: boolean }) {
  const mine = two ? [seat, seat + 2] : [seat];
  return (
    <View style={{ flexDirection: "row", gap: 3 }}>
      {mine.map((c) => (
        <View key={c} style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: JACK_COLORS[c % 4] }} />
      ))}
    </View>
  );
}

/** رسمُ اللعبة في الردهة: أحجارٌ أربعة وورقتان. */
function JackGlyphRow() {
  return (
    <View style={{ flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 10, paddingVertical: 6 }}>
      {JACK_COLORS.map((tint) => (
        <View key={tint} style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: tint, borderWidth: 2, borderColor: "rgba(0,0,0,.2)" }} />
      ))}
      {["A♠", "K♥"].map((c, i) => (
        <View
          key={c}
          style={{
            width: 34,
            height: 46,
            borderRadius: 7,
            backgroundColor: "#FFFDF6",
            borderWidth: 1,
            borderColor: colors.line,
            alignItems: "center",
            justifyContent: "center",
            transform: [{ rotate: `${i ? 8 : -8}deg` }],
          }}
        >
          <Text style={{ color: i ? "#D2453B" : "#1B2733", fontSize: 13, fontWeight: "800" }}>{c}</Text>
        </View>
      ))}
    </View>
  );
}
