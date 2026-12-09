import { useEffect, useRef, useState } from "react";
import { Animated, Easing, View } from "react-native";
import { Text, TextInput } from "./type";
import { GameAction, GameEnd, GameError, Hint, Lobby, PlayerChip, SEAT_COLORS, useGame } from "./game-kit";
import { ar } from "../lib/format";
import type { GameState } from "../lib/queries";
import { colors } from "../theme/tokens";

/**
 * إنسان حيوان جماد داخل اللحظة (القاعدة ٥٤٣): من اثنين إلى أربعة. حرفٌ واحدٌ للجولة،
 * و**لكلّ لاعبٍ دقيقتُه من ساعة يكشف الحرف** — الأصدقاءُ لا يفتحون التطبيق في
 * اللحظة نفسها، فالوقتُ لكلٍّ وحده لا ساعةٌ يتسابقون عليها. والحرفُ لا يصل الجوّالَ
 * قبل الكشف، والإجاباتُ لا تُرى حتى تنتهي الجولة.
 * عشرٌ للإجابة الفريدة، وخمسٌ للمكرّرة، وصفرٌ لما لا يبدأ بالحرف — ولا قاموسَ يحكم:
 * الدائرةُ ترى الإجابات كلَّها بعد الجولة.
 */
export function GameLetters({ momentId, initial }: { momentId: string; initial: GameState }) {
  const { game, meId, seated, busy, error, act } = useGame(momentId, initial);
  const players = game.players ?? [];
  const me = players.find((p) => p.user.id === meId);
  const categories = game.categories ?? ["إنسان", "حيوان", "نبات", "جماد", "بلاد"];

  if (game.status === "WAITING") {
    return (
      <View style={{ marginTop: 4, marginBottom: 8, gap: 10 }}>
        <LetterTiles />
        <Lobby game={game} seated={seated} busy={busy} act={(path) => void act(path)} />
        <GameError text={error} />
      </View>
    );
  }

  return (
    <View style={{ marginTop: 4, marginBottom: 8, gap: 10 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {players.map((p) => (
          <PlayerChip
            key={p.seat}
            compact
            person={p.user}
            tint={SEAT_COLORS[p.seat]}
            score={p.score}
            on={game.status === "PLAYING" && p.started && !p.submitted}
            mark={
              game.status === "PLAYING" ? (
                <Text style={{ fontSize: 11, color: p.submitted ? colors.clayInk : colors.muted, fontWeight: "700" }}>
                  {p.submitted ? "سلّم ✓" : p.started ? "يكتب…" : "لم يبدأ"}
                </Text>
              ) : undefined
            }
          />
        ))}
      </View>

      {game.status === "PLAYING" ? (
        !me ? (
          <Hint text={`الجولة ${ar(game.round)} جارية — النتيجة تظهر هنا بعدها`} />
        ) : !game.letter ? (
          <View style={{ gap: 10, alignItems: "stretch" }}>
            <LetterTiles hidden />
            <Hint strong text="الحرف مخفيّ — عندك دقيقة من ساعة تكشفه" />
            <GameAction label="اكشف الحرف وابدأ" tone="clay" busy={busy === "reveal"} onPress={() => void act("reveal")} />
          </View>
        ) : me.submitted ? (
          <View style={{ gap: 8, alignItems: "center" }}>
            <BigLetter letter={game.letter} />
            <Hint text="سلّمت إجاباتك — النتيجة لما يسلّم الكل أو ينتهي وقتهم" />
          </View>
        ) : (
          <Sheet
            letter={game.letter}
            categories={categories}
            left={game.myLeft ?? 0}
            busy={busy === "answers"}
            onSubmit={(words) => void act("answers", { words }, "answers")}
          />
        )
      ) : (
        <Results game={game} categories={categories} meId={meId} />
      )}

      <GameEnd game={game} seated={seated} busy={busy} act={act} />
      <GameError text={error} />
    </View>
  );
}

function BigLetter({ letter }: { letter: string }) {
  const pop = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(pop, { toValue: 1, duration: 420, easing: Easing.out(Easing.back(2.2)), useNativeDriver: true }).start();
  }, [letter, pop]);
  return (
    <Animated.View
      style={{
        width: 78,
        height: 78,
        borderRadius: 22,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colors.night,
        transform: [{ scale: pop }, { rotate: pop.interpolate({ inputRange: [0, 1], outputRange: ["-12deg", "0deg"] }) }],
      }}
    >
      <Text style={{ color: "#F6B93B", fontSize: 44, lineHeight: 58, fontWeight: "800" }}>{letter}</Text>
    </Animated.View>
  );
}

/** ورقةُ الإجابات: الحرفُ والعدُّ التنازليّ والخاناتُ الخمس، وعند الصفر تُسلَّم وحدها. */
function Sheet({ letter, categories, left, busy, onSubmit }: { letter: string; categories: string[]; left: number; busy: boolean; onSubmit: (words: string[]) => void }) {
  const [words, setWords] = useState<string[]>(() => categories.map(() => ""));
  const [now, setNow] = useState(left);
  const sent = useRef(false);
  const latest = useRef(words);
  latest.current = words;
  const submit = useRef(onSubmit);
  submit.current = onSubmit;
  const ends = useRef(Date.now() + left * 1000);

  useEffect(() => {
    ends.current = Date.now() + left * 1000;
  }, [left]);
  useEffect(() => {
    const id = setInterval(() => {
      const rest = Math.max(0, Math.round((ends.current - Date.now()) / 1000));
      setNow(rest);
      if (rest === 0 && !sent.current) {
        sent.current = true;
        submit.current(latest.current);
      }
    }, 250);
    return () => clearInterval(id);
  }, []);

  const urgent = now <= 10;
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <BigLetter letter={letter} />
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={{ color: urgent ? colors.live : colors.ink, fontSize: 22, fontWeight: "800" }}>{ar(now)} ث</Text>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.chip, overflow: "hidden" }}>
            <View style={{ width: `${Math.min(100, (now / 60) * 100)}%`, height: "100%", backgroundColor: urgent ? colors.live : colors.clay }} />
          </View>
          <Text style={{ color: colors.muted, fontSize: 11.5 }}>كل كلمة تبدأ بحرف «{letter}»</Text>
        </View>
      </View>
      {categories.map((name, i) => (
        <View key={name} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Text style={{ width: 52, color: colors.ink2, fontSize: 13, fontWeight: "700" }}>{name}</Text>
          <TextInput
            value={words[i]}
            onChangeText={(text) => setWords((all) => all.map((w, j) => (j === i ? text : w)))}
            placeholder={`${name} بحرف ${letter}`}
            placeholderTextColor={colors.muted}
            maxLength={30}
            editable={!busy}
            style={{ flex: 1, height: 40, borderRadius: 12, paddingHorizontal: 12, backgroundColor: colors.paper, color: colors.ink, fontSize: 14 }}
          />
        </View>
      ))}
      <GameAction
        label="سلّم إجاباتي"
        tone="clay"
        busy={busy}
        onPress={() => {
          sent.current = true;
          onSubmit(words);
        }}
      />
    </View>
  );
}

/** النتيجة: جدولٌ بالخانات والإجابات ونقاطها، والأعلى بلون صاحبه. */
function Results({ game, categories, meId }: { game: GameState; categories: string[]; meId: string }) {
  const players = game.players ?? [];
  const winner = players.find((p) => p.user.id === game.winnerId);
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        {game.letter ? <BigLetter letter={game.letter} /> : null}
        <Text style={{ flex: 1, color: colors.ink, fontSize: 15, fontWeight: "800" }}>
          {winner ? (winner.user.id === meId ? "فزت بالجولة 🎉" : `فاز ${winner.user.name} بالجولة`) : "تعادل في الجولة"}
        </Text>
      </View>
      <View style={{ borderRadius: 14, backgroundColor: colors.chip, padding: 8, gap: 6 }}>
        {categories.map((name, i) => (
          <View key={name} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={{ width: 46, color: colors.muted, fontSize: 11.5, fontWeight: "700" }}>{name}</Text>
            {players.map((p) => {
              const word = p.words?.[i] ?? "";
              const pts = p.points?.[i] ?? 0;
              // ما ردّه الحكَمُ يُقال (القاعدة ٥٤٤) — «جبنة» بالجيم ليست جماداً.
              const wrong = p.valid?.[i] === false && Boolean(word);
              return (
                <View key={p.seat} style={{ flex: 1, minWidth: 0, borderRadius: 8, paddingVertical: 5, paddingHorizontal: 6, backgroundColor: pts ? `${SEAT_COLORS[p.seat]}2E` : "transparent" }}>
                  <Text numberOfLines={1} style={{ color: word ? colors.ink : colors.muted, fontSize: 12, fontWeight: "600", textDecorationLine: word && !pts ? "line-through" : "none" }}>
                    {word || "—"}
                  </Text>
                  <Text style={{ color: pts === 10 ? SEAT_COLORS[p.seat] : colors.muted, fontSize: 10.5, fontWeight: "800" }}>
                    {wrong ? "مو صحيحة" : `+${ar(pts)}`}
                  </Text>
                </View>
              );
            })}
          </View>
        ))}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 6 }}>
          <Text style={{ width: 46, color: colors.muted, fontSize: 11.5, fontWeight: "700" }}>المجموع</Text>
          {players.map((p) => (
            <Text key={p.seat} numberOfLines={1} style={{ flex: 1, minWidth: 0, color: SEAT_COLORS[p.seat], fontSize: 13, fontWeight: "800" }}>
              {ar(p.score)}
            </Text>
          ))}
        </View>
      </View>
      <Text style={{ color: colors.muted, fontSize: 11, textAlign: "center" }}>
        عشر للفريدة · خمس للمكرّرة · صفر لما لا يبدأ بالحرف أو ليس من خانته
      </Text>
    </View>
  );
}

/** حروفٌ تتقلّب — رسمُ اللعبة في الردهة، ومخفيّةً قبل الكشف. */
function LetterTiles({ hidden }: { hidden?: boolean }) {
  const letters = hidden ? ["؟", "؟", "؟"] : ["إ", "ح", "ج"];
  return (
    <View style={{ flexDirection: "row", justifyContent: "center", gap: 8 }}>
      {letters.map((letter, i) => (
        <View
          key={i}
          style={{
            width: 46,
            height: 52,
            borderRadius: 12,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: colors.night,
            transform: [{ rotate: `${(i - 1) * 6}deg` }],
          }}
        >
          <Text style={{ color: SEAT_COLORS[i], fontSize: 24, lineHeight: 34, fontWeight: "800" }}>{letter}</Text>
        </View>
      ))}
    </View>
  );
}
