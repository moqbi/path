import { useState } from "react";
import { Image, Pressable, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { create } from "zustand";
import { Text } from "./type";
import { GlassSheet } from "./glass-sheet";
import { Spinner } from "./spinner";
import { api } from "../lib/api";
import { colors } from "../theme/tokens";

/**
 * زرُّ الألعاب في قوس النشر (القاعدة ٥٤١): نافذةٌ زجاجيّة في الجذر (القاعدة ١٣٧).
 * لمن تُتاح له قائمةُ الألعاب وكلٌّ ينشر لحظةَ لعبةٍ لدائرته، ولغيره «راح تتاح قريباً» —
 * والإتاحةُ من اللوحة، يسألها الخادمُ لا الجوّال.
 */
const useSheet = create<{ open: boolean }>(() => ({ open: false }));
export const openGamesSheet = () => useSheet.setState({ open: true });
const close = () => useSheet.setState({ open: false });

const DICE = require("../assets/composer/games.png");

type Kind = "XO" | "CONNECT4" | "DOTS" | "LETTERS" | "JACKAROO" | "LUDO" | "BALOOT";
type Access = { open: boolean; games: { kind: Kind; name: string; players: number; min?: number; max?: number }[] };

/** سطرُ كلّ لعبةٍ في القائمة — كم لاعباً وكيف تُلعب. */
const ABOUT: Record<Kind, string> = {
  XO: "لاعبان · بالدور · ثلاثة في صف",
  CONNECT4: "لاعبان · بالدور · أربعة في صف",
  DOTS: "٢–٤ لاعبين · بالدور · من يُغلق المربّع يأخذه",
  LETTERS: "٢–٤ لاعبين · حرفٌ ودقيقة لكلٍّ",
  JACKAROO: "٢ أو ٤ لاعبين · فريقان · أوراقٌ وأحجار",
  LUDO: "٢–٤ لاعبين · نردٌ وأربعةُ أحجار لكلّ لون",
  BALOOT: "٤ لاعبين في فريقين · صن وحكم والمشاريع · الصكّة ١٥٢",
};

export function GamesSheet() {
  const open = useSheet((s) => s.open);
  return open ? <Body /> : null;
}

function Body() {
  const client = useQueryClient();
  const access = useQuery({
    queryKey: ["games", "access"],
    queryFn: () => api<Access>("/v1/games/access"),
    staleTime: 30_000,
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function start(kind: string) {
    setBusy(kind);
    setError(null);
    try {
      const { momentId } = await api<{ momentId: string }>("/v1/games", { method: "POST", body: JSON.stringify({ kind }) });
      void client.invalidateQueries({ queryKey: ["feed"] });
      close();
      router.push(`/game/${momentId}` as never);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "تعذّر النشر");
    } finally {
      setBusy(null);
    }
  }

  const soon = access.data && !access.data.open;

  return (
    <GlassSheet
      icon={<Image source={DICE} style={{ width: 26, height: 26 }} resizeMode="contain" />}
      title="الألعاب"
      subtitle={soon ? undefined : "انشر لعبة، ومن ينضمّ من دائرتك يلعب معك"}
      onClose={close}
      centered
      width={400}
    >
      <View style={{ padding: 18, paddingTop: 10, gap: 12 }}>
        {access.isLoading ? (
          <View style={{ height: 120, alignItems: "center", justifyContent: "center" }}>
            <Spinner color="#fff" />
          </View>
        ) : soon || access.isError ? (
          <View style={{ alignItems: "center", gap: 10, paddingVertical: 14 }}>
            <Image source={DICE} style={{ width: 72, height: 72 }} resizeMode="contain" />
            <Text style={{ color: "#fff", fontSize: 19, fontWeight: "800", textAlign: "center" }}>الألعاب راح تتاح قريباً</Text>
            <Text style={{ color: "rgba(255,255,255,.72)", fontSize: 13.5, lineHeight: 22, textAlign: "center" }}>
              ألعابٌ تنشرها كلحظة ويلعبها معك أصدقاؤك داخل الخطّ الزمني — نجهّزها الآن.
            </Text>
            <Pressable
              onPress={close}
              style={{ marginTop: 6, height: 46, alignSelf: "stretch", borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.clay }}
            >
              <Text style={{ color: colors.onBrand, fontSize: 14.5, fontWeight: "700" }}>تمام</Text>
            </Pressable>
          </View>
        ) : (
          <>
            {access.data?.games.map((game) => (
              <Pressable
                key={game.kind}
                accessibilityLabel={`انشر ${game.name}`}
                disabled={busy !== null}
                onPress={() => void start(game.kind)}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  padding: 14,
                  borderRadius: 18,
                  backgroundColor: "rgba(255,255,255,.08)",
                  borderWidth: 1,
                  borderColor: "rgba(255,255,255,.12)",
                }}
              >
                <Glyph kind={game.kind} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: "#fff", fontSize: 16, fontWeight: "800" }}>{game.name}</Text>
                  <Text style={{ color: "rgba(255,255,255,.68)", fontSize: 12.5 }}>{ABOUT[game.kind] ?? ""}</Text>
                </View>
                {busy === game.kind ? (
                  <Spinner color="#fff" />
                ) : (
                  <View style={{ paddingHorizontal: 14, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: colors.clay }}>
                    <Text style={{ color: colors.onBrand, fontSize: 13, fontWeight: "700" }}>انشر</Text>
                  </View>
                )}
              </Pressable>
            ))}
            {error ? <Text style={{ color: "#FF9C84", fontSize: 12.5, textAlign: "center" }}>{error}</Text> : null}
          </>
        )}
      </View>
    </GlassSheet>
  );
}

export function Glyph({ kind }: { kind: Kind }) {
  if (kind === "CONNECT4") return <C4Glyph />;
  if (kind === "DOTS") return <DotsGlyph />;
  if (kind === "LETTERS") return <LettersGlyph />;
  if (kind === "JACKAROO") return <JackGlyph />;
  if (kind === "LUDO") return <LudoGlyph />;
  if (kind === "BALOOT") return <BalootGlyph />;
  return <XoGlyph />;
}

const TILE = { width: 46, height: 46, borderRadius: 12, backgroundColor: "#0b1620", direction: "ltr" as const };

/** لوحةٌ زرقاء بأقراصٍ ملوّنة — رمزُ كونكت فور. */
function C4Glyph() {
  const rows = ["....", "..O.", ".XO.", "XOXX"];
  return (
    <View style={{ ...TILE, padding: 5, backgroundColor: "#1B3A66", gap: 2 }}>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: "row", gap: 2, flex: 1 }}>
          {row.split("").map((mark, c) => (
            <View key={c} style={{ flex: 1, borderRadius: 10, backgroundColor: mark === "X" ? colors.clay : mark === "O" ? "#FF7A5A" : "#0E2240" }} />
          ))}
        </View>
      ))}
    </View>
  );
}

/** نقاطٌ بأضلاعٍ ملوّنة ومربّعٌ مأخوذ — رمزُ النقاط والمربعات. */
function DotsGlyph() {
  return (
    <View style={TILE}>
      <View style={{ position: "absolute", left: 9, top: 9, width: 14, height: 14, backgroundColor: "rgba(246,185,59,.35)" }} />
      {[
        [8, 8, 16, 3, colors.clay],
        [8, 8, 3, 16, colors.clay],
        [22, 8, 3, 16, colors.clay],
        [8, 22, 16, 3, colors.clay],
        [22, 22, 16, 3, "#FF7A5A"],
        [36, 8, 3, 16, "#3DA5D9"],
      ].map(([l, t, w, h, c], i) => (
        <View key={i} style={{ position: "absolute", left: l as number, top: t as number, width: w as number, height: h as number, borderRadius: 2, backgroundColor: c as string }} />
      ))}
      {[0, 1, 2].flatMap((r) =>
        [0, 1, 2].map((c) => (
          <View key={`${r}${c}`} style={{ position: "absolute", left: 7 + c * 14, top: 7 + r * 14, width: 5, height: 5, borderRadius: 3, backgroundColor: "#fff" }} />
        )),
      )}
    </View>
  );
}

/** حرفٌ كبير في بطاقة — رمزُ إنسان حيوان جماد. */
/** أربعةُ أحجارٍ بألوان الفريقين حول ورقة — رمزُ جاكارو في القائمة. */
function JackGlyph() {
  const tints = ["#E9A21F", "#3DA5D9", "#6DBF73", "#FF7A5A"];
  return (
    <View style={{ ...TILE, alignItems: "center", justifyContent: "center" }}>
      <View style={{ width: 18, height: 24, borderRadius: 4, backgroundColor: "#FFFDF6", alignItems: "center", justifyContent: "center" }}>
        <Text style={{ color: "#1B2733", fontSize: 10, lineHeight: 13, fontWeight: "800" }}>J</Text>
      </View>
      {tints.map((tint, i) => (
        <View
          key={tint}
          style={{
            position: "absolute",
            width: 9,
            height: 9,
            borderRadius: 5,
            backgroundColor: tint,
            top: i < 2 ? 5 : undefined,
            bottom: i >= 2 ? 5 : undefined,
            left: i % 2 ? undefined : 5,
            right: i % 2 ? 5 : undefined,
          }}
        />
      ))}
    </View>
  );
}

/** لوحةُ لودو مصغّرة: أربعةُ أركانٍ ملوّنة ونردٌ في وسطها. */
/** ورقتان على جوخٍ أخضر — رمزُ البلوت. */
function BalootGlyph() {
  return (
    <View style={{ ...TILE, backgroundColor: "#1A5A43", alignItems: "center", justifyContent: "center" }}>
      {["A♥", "J♠"].map((c, i) => (
        <View
          key={c}
          style={{
            position: "absolute",
            width: 20,
            height: 28,
            borderRadius: 4,
            backgroundColor: "#FFFDF6",
            alignItems: "center",
            justifyContent: "center",
            transform: [{ translateX: i ? 5 : -5 }, { rotate: i ? "12deg" : "-12deg" }],
          }}
        >
          <Text style={{ color: i ? "#1B2733" : "#C8322A", fontSize: 9, fontWeight: "900" }}>{c}</Text>
        </View>
      ))}
    </View>
  );
}

function LudoGlyph() {
  const tints = ["#E9A21F", "#FF7A5A", "#3DA5D9", "#6DBF73"];
  return (
    <View style={{ ...TILE, alignItems: "center", justifyContent: "center" }}>
      {tints.map((tint, i) => (
        <View
          key={tint}
          style={{
            position: "absolute",
            width: 13,
            height: 13,
            borderRadius: 3,
            backgroundColor: tint,
            top: i < 2 ? 5 : undefined,
            bottom: i >= 2 ? 5 : undefined,
            left: i === 0 || i === 3 ? 5 : undefined,
            right: i === 1 || i === 2 ? 5 : undefined,
          }}
        />
      ))}
      <View style={{ width: 15, height: 15, borderRadius: 4, backgroundColor: "#FFFDF6", alignItems: "center", justifyContent: "center", gap: 2, flexDirection: "row" }}>
        <View style={{ width: 3, height: 3, borderRadius: 2, backgroundColor: "#1B2733" }} />
        <View style={{ width: 3, height: 3, borderRadius: 2, backgroundColor: "#1B2733" }} />
      </View>
    </View>
  );
}

function LettersGlyph() {
  return (
    <View style={{ ...TILE, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: colors.clay, fontSize: 24, lineHeight: 32, fontWeight: "800" }}>ح</Text>
      <View style={{ position: "absolute", right: 4, top: 4, width: 13, height: 13, borderRadius: 7, borderWidth: 2, borderColor: "#FF7A5A" }} />
    </View>
  );
}

/** شبكةٌ صغيرة بعلامتين — رمزُ اكس او في القائمة. */
function XoGlyph() {
  const cells = ["X", "", "O", "", "X", "", "O", "", ""];
  return (
    <View style={{ width: 46, height: 46, borderRadius: 12, padding: 5, backgroundColor: "#0b1620", flexDirection: "row", flexWrap: "wrap", direction: "ltr" }}>
      {cells.map((mark, index) => (
        <View key={index} style={{ width: "33.33%", height: "33.33%", alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontSize: 10, lineHeight: 12, fontWeight: "800", color: mark === "X" ? colors.clay : "#FF7A5A" }}>{mark}</Text>
        </View>
      ))}
    </View>
  );
}
