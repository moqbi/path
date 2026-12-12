import { useState } from "react";
import { Pressable, View } from "react-native";
import { create } from "zustand";
import { useQuery } from "@tanstack/react-query";
import Svg, { Circle, G, Path, Rect } from "react-native-svg";
import { Text } from "./type";
import { Avatar } from "./avatar";
import { Spinner } from "./spinner";
import { GlassSheet, SheetScrollView } from "./glass-sheet";
import { Glyph } from "./games-sheet";
import { RtlStrip } from "./rtl-strip";
import { GAME_NAMES } from "./game-victory";
import { api } from "../lib/api";
import { ar, relative } from "../lib/format";
import { useSession } from "../lib/session";
import { colors } from "../theme/tokens";
import type { GameState } from "../lib/queries";

/**
 * إحصاءاتُ الألعاب (القاعدة ٥٥١): سطرٌ في «أنا» وملفّ الصديق، والضغطُ نافذةٌ زجاجيّة — المجموعُ،
 * و«بينكما» في ملفّ الصديق، ثمّ «الكل» ولعبةٌ لعبة: سجلُّه فيها، وترتيبُه بين أصدقائه، وآخرُ نتائجه.
 * والخادمُ يقرّر من يُرى اسمُه (`services/game-stats.ts`).
 */

type Kind = GameState["kind"];
type Tally = { played: number; won: number; lost: number; draw: number };
type Recent = {
  result: "WIN" | "LOSS" | "DRAW";
  with: (string | null)[];
  mine?: number;
  theirs?: number;
  score?: number;
  place?: number;
  of: number;
  at: string;
};
type KindStats = Tally & {
  kind: Kind;
  points: number;
  best: number;
  rank: number;
  of: number;
  board: { id: string; name: string; avatarMediaId: string | null; value: number }[];
  recent: Recent[];
};
export type GameStats = {
  user: { id: string; name: string };
  total: Tally;
  together: { played: number; mine: number; theirs: number; draw: number } | null;
  kinds: KindStats[];
  /** نقاطُ الخبرة (القاعدة ٥٥٧) — خادمٌ أقدم لا يرسلها. */
  xp?: number;
};

const DUEL = (kind: Kind) => kind === "XO" || kind === "CONNECT4";
const ORDINAL = ["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع", "الثامن", "التاسع", "العاشر"];
const ordinal = (n: number) => ORDINAL[n - 1] ?? ar(n);

export function useGameStats(userId: string | null | undefined) {
  const meId = useSession((state) => state.me?.id);
  return useQuery({
    queryKey: ["game-stats", userId],
    queryFn: () => api<GameStats>(`/v1/games/stats/${userId === meId ? "me" : userId}`),
    enabled: Boolean(userId),
    staleTime: 60_000,
  });
}

const useStatsSheet = create<{ open: { userId: string; name: string } | null }>(() => ({ open: null }));
export const openGameStats = (userId: string, name: string) => useStatsSheet.setState({ open: { userId, name } });

function record(k: KindStats) {
  const parts = [`${ar(k.played)} ${DUEL(k.kind) ? "جولة" : "لعبة"}`, `${ar(k.won)} فوز`];
  if (k.lost) parts.push(`${ar(k.lost)} خسارة`);
  if (k.draw) parts.push(`${ar(k.draw)} تعادل`);
  if (k.kind === "LETTERS" && k.best) parts.push(`أعلى ${ar(k.best)} نقطة`);
  return parts.join(" · ");
}

function recentText(kind: Kind, r: Recent) {
  const names = r.with.map((n) => n ?? "صديق");
  if (DUEL(kind)) {
    const score = `${ar(r.mine ?? 0)}–${ar(r.theirs ?? 0)}`;
    const who = names[0] ?? "صديق";
    return r.result === "WIN" ? `على ${who} ${score}` : r.result === "LOSS" ? `أمام ${who} ${score}` : `مع ${who} ${score}`;
  }
  if (kind === "JACKAROO") return `${ar(r.of)} لاعبين`;
  const place = r.place ? `${ordinal(r.place)} من ${ar(r.of)}` : `${ar(r.of)} لاعبين`;
  return `${place}${kind === "LETTERS" && r.score ? ` · ${ar(r.score)} نقطة` : ""}`;
}

const TAG: Record<Recent["result"], { label: string; color: string }> = {
  WIN: { label: "فوز", color: "#6DBF73" },
  LOSS: { label: "خسارة", color: "#FF7A5A" },
  DRAW: { label: "تعادل", color: "#C9D2D9" },
};

/**
 * سطرُ الألعاب على الأرضيّة — في «أنا» وملفّ الصديق، **ولمن لم يلعب أيضاً** (القاعدة ٥٧٤ — بقرار المالك)،
 * ورمزُه نردٌ بلون لمسة الثيم (القاعدة ٥٧٥). ورموزُ الألعاب في النافذة قبل كلّ اسم لا في الملفّ.
 */
const ALL_KINDS: Kind[] = ["XO", "CONNECT4", "DOTS", "LETTERS", "JACKAROO", "LUDO", "BALOOT"];

export function GamesLine({ userId, name, self }: { userId: string; name: string; self: boolean }) {
  const stats = useGameStats(userId);
  const data = stats.data;
  if (!data) return null;
  const t = data.together;
  const label = self ? "العابي" : `العاب ${name}`;
  const sub = !data.total.played
    ? self ? "ما لعبت بعد — انشر لعبة من الزايد" : "ما لعب بعد"
    : `${data.xp !== undefined ? `${ar(data.xp)} نقطة خبرة · ` : ""}${ar(data.total.played)} جولة · ${ar(data.total.won)} فوز${t && t.played ? ` · بينكما ${ar(t.mine)}–${ar(t.theirs)}` : ""}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} — ${sub}`}
      onPress={() => openGameStats(userId, name)}
      style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 14, paddingHorizontal: 4 }}
    >
      {/* نردٌ مائلٌ بعمق (القاعدة ٥٧٦): وجهٌ بلون اللمسة وجانبٌ أغمق تحته، ونقاطُ الخمسة. */}
      <Svg width={32} height={32} viewBox="0 0 32 32">
        <G rotation={-16} origin="16, 16">
          <Rect x={6} y={8} width={21} height={21} rx={5.5} fill={colors.clay} />
          <Rect x={6} y={8} width={21} height={21} rx={5.5} fill="#000" opacity={0.28} />
          <Rect x={5} y={5} width={21} height={21} rx={5.5} fill={colors.clay} />
          <Rect x={5} y={5} width={21} height={10} rx={5.5} fill="#fff" opacity={0.16} />
          {[[10.5, 10.5], [20.5, 10.5], [15.5, 15.5], [10.5, 20.5], [20.5, 20.5]].map(([cx, cy]) => (
            <Circle key={`${cx}${cy}`} cx={cx} cy={cy} r={2.1} fill={colors.onBrand} />
          ))}
        </G>
      </Svg>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color: colors.groundInk, fontSize: 14, fontWeight: "700" }}>{label}</Text>
        <Text numberOfLines={1} style={{ color: colors.groundInk, fontSize: 12, opacity: 0.75, marginTop: 1 }}>
          {sub}
        </Text>
      </View>
      <Svg width={16} height={16} viewBox="0 0 24 24">
        <Path d="M15 5 8 12l7 7" stroke={colors.groundInk} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" opacity={0.6} />
      </Svg>
    </Pressable>
  );
}

function Tile({ value, label }: { value: number; label: string }) {
  return (
    <View style={{ flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: 14, backgroundColor: "rgba(255,255,255,.08)" }}>
      <Text style={{ color: "#fff", fontSize: 19, fontWeight: "900" }}>{ar(value)}</Text>
      <Text style={{ color: "rgba(255,255,255,.7)", fontSize: 11.5, marginTop: 2 }}>{label}</Text>
    </View>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        height: 32,
        paddingHorizontal: 12,
        borderRadius: 16,
        justifyContent: "center",
        borderWidth: 1,
        borderColor: on ? colors.clay : "rgba(255,255,255,.16)",
        backgroundColor: on ? colors.clay : "rgba(255,255,255,.08)",
      }}
    >
      <Text style={{ color: on ? colors.onBrand : "#fff", fontSize: 12.5, fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );
}

/** النافذةُ نفسها — مركّبةٌ في الجذر (القاعدة ١٣٧). */
export function GameStatsSheet() {
  const open = useStatsSheet((s) => s.open);
  const meId = useSession((state) => state.me?.id);
  const [pick, setPick] = useState<Kind | "ALL">("ALL");
  const stats = useGameStats(open?.userId);
  if (!open) return null;
  const self = open.userId === meId;
  const close = () => {
    useStatsSheet.setState({ open: null });
    setPick("ALL");
  };
  const data = stats.data;
  const one = pick === "ALL" ? null : data?.kinds.find((k) => k.kind === pick) ?? null;
  const his = self ? "ترتيبك" : `ترتيب ${open.name}`;

  return (
    <GlassSheet title={self ? "العابي" : `العاب ${open.name}`} subtitle={self ? "كل لعبة لعبتها" : `ما لعبه ${open.name} مع دائرته`} onClose={close}>
      <SheetScrollView name="game-stats" contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 16, gap: 16 }}>
        {!data ? (
          <View style={{ height: 160, alignItems: "center", justifyContent: "center" }}>
            {stats.isError ? (
              <Text style={{ color: "#fff" }}>{stats.error instanceof Error ? stats.error.message : "تعذّر"}</Text>
            ) : (
              <Spinner color="#fff" />
            )}
          </View>
        ) : (
          <>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {data.xp !== undefined ? <Tile value={data.xp} label="خبرة" /> : null}
              <Tile value={data.total.played} label="جولة" />
              <Tile value={data.total.won} label="فوز" />
              <Tile value={data.total.lost} label="خسارة" />
              <Tile value={data.total.draw} label="تعادل" />
            </View>

            {data.together && data.together.played ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: 16, backgroundColor: "rgba(246,185,59,.14)" }}>
                <Text style={{ color: "#F6B93B", fontSize: 22, fontWeight: "900" }}>
                  {ar(data.together.mine)}–{ar(data.together.theirs)}
                </Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: "#fff", fontSize: 13.5, fontWeight: "800" }}>بينكما</Text>
                  <Text style={{ color: "rgba(255,255,255,.75)", fontSize: 12 }}>
                    {ar(data.together.played)} جولة معاً · لك {ar(data.together.mine)} ولـ{open.name} {ar(data.together.theirs)}
                  </Text>
                </View>
              </View>
            ) : null}

            <RtlStrip contentContainerStyle={{ gap: 8 }}>
              <Chip label="الكل" on={pick === "ALL"} onPress={() => setPick("ALL")} />
              {data.kinds.map((k) => (
                <Chip key={k.kind} label={GAME_NAMES[k.kind]} on={pick === k.kind} onPress={() => setPick(k.kind)} />
              ))}
            </RtlStrip>

            {!one ? (
              <View style={{ gap: 8 }}>
                {/* الألعابُ السبع كلّها برموزها قبل أسمائها (القاعدة ٥٧٥)، وما لم يُلعب باهتٌ بلا ضغطة. */}
                {ALL_KINDS.map((kind) => data.kinds.find((k) => k.kind === kind) ?? kind).map((k) =>
                  typeof k === "string" ? (
                    <View key={k} style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 16, backgroundColor: "rgba(255,255,255,.04)", opacity: 0.55 }}>
                      <Glyph kind={k} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={{ color: "#fff", fontSize: 14, fontWeight: "800" }}>{GAME_NAMES[k]}</Text>
                        <Text style={{ color: "rgba(255,255,255,.72)", fontSize: 12, marginTop: 1 }}>{self ? "ما لعبتها بعد" : "ما لعبها بعد"}</Text>
                      </View>
                    </View>
                  ) : (
                    <Pressable
                      key={k.kind}
                      onPress={() => setPick(k.kind)}
                      style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 16, backgroundColor: "rgba(255,255,255,.07)" }}
                    >
                      <Glyph kind={k.kind} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={{ color: "#fff", fontSize: 14, fontWeight: "800" }}>{GAME_NAMES[k.kind]}</Text>
                        <Text numberOfLines={1} style={{ color: "rgba(255,255,255,.72)", fontSize: 12, marginTop: 1 }}>
                          {record(k)}
                        </Text>
                      </View>
                      {k.of > 1 ? (
                        <View style={{ alignItems: "center", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: k.rank === 1 ? "rgba(246,185,59,.2)" : "rgba(255,255,255,.08)" }}>
                          <Text style={{ color: k.rank === 1 ? "#F6B93B" : "#fff", fontSize: 12.5, fontWeight: "800" }}>{ordinal(k.rank)}</Text>
                        </View>
                      ) : null}
                    </Pressable>
                  ),
                )}
              </View>
            ) : (
              <View style={{ gap: 14 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <Glyph kind={one.kind} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ color: "#fff", fontSize: 16, fontWeight: "900" }}>{GAME_NAMES[one.kind]}</Text>
                    <Text style={{ color: "rgba(255,255,255,.75)", fontSize: 12 }}>{record(one)}</Text>
                  </View>
                  {one.of > 1 ? (
                    <View style={{ alignItems: "center" }}>
                      <Text style={{ color: "#F6B93B", fontSize: 26, fontWeight: "900" }}>{ar(one.rank)}</Text>
                      <Text style={{ color: "rgba(255,255,255,.7)", fontSize: 11 }}>{his}</Text>
                    </View>
                  ) : null}
                </View>

                {one.of > 1 ? (
                  <View style={{ gap: 6 }}>
                    <Text style={{ color: "rgba(255,255,255,.8)", fontSize: 12.5, fontWeight: "700" }}>
                      {his} بين {self ? "أصدقائك" : "أصدقائكما المشتركين"} — {one.kind === "LETTERS" ? "بمجموع النقاط" : "بالفوز"}
                    </Text>
                    {one.board.map((b, i) => (
                      <View
                        key={b.id}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 10,
                          height: 44,
                          paddingHorizontal: 10,
                          borderRadius: 14,
                          backgroundColor: b.id === open.userId ? "rgba(246,185,59,.16)" : "rgba(255,255,255,.06)",
                        }}
                      >
                        <Text style={{ color: i === 0 ? "#F6B93B" : "rgba(255,255,255,.75)", width: 18, fontWeight: "900" }}>{ar(i + 1)}</Text>
                        <Avatar name={b.name} mediaId={b.avatarMediaId} size={28} />
                        <Text numberOfLines={1} style={{ flex: 1, color: "#fff", fontSize: 13.5, fontWeight: "700" }}>
                          {b.id === meId ? "أنت" : b.name}
                        </Text>
                        <Text style={{ color: "#fff", fontSize: 13, fontWeight: "800" }}>
                          {ar(b.value)} {one.kind === "LETTERS" ? "نقطة" : "فوز"}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}

                {one.recent.length ? (
                  <View style={{ gap: 6 }}>
                    <Text style={{ color: "rgba(255,255,255,.8)", fontSize: 12.5, fontWeight: "700" }}>آخر النتائج</Text>
                    {one.recent.map((r, i) => (
                      <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 }}>
                        <View style={{ paddingHorizontal: 8, height: 24, borderRadius: 12, justifyContent: "center", backgroundColor: "rgba(255,255,255,.08)" }}>
                          <Text style={{ color: TAG[r.result].color, fontSize: 11.5, fontWeight: "800" }}>{TAG[r.result].label}</Text>
                        </View>
                        <Text numberOfLines={1} style={{ flex: 1, color: "#fff", fontSize: 13 }}>
                          {recentText(one.kind, r)}
                        </Text>
                        <Text style={{ color: "rgba(255,255,255,.6)", fontSize: 11.5 }}>{relative(new Date(r.at))}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
            )}
          </>
        )}
      </SheetScrollView>
    </GlassSheet>
  );
}
