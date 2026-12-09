import { useState } from "react";
import { Platform, Pressable, View } from "react-native";
import { BlurView } from "expo-blur";
import Svg, { Circle, Path } from "react-native-svg";
import { Text, TextInput } from "./type";
import { SearchIcon } from "./icons";
import { Avatar } from "./avatar";
import { GlassSheet, SheetScrollView } from "./glass-sheet";
import { ar } from "../lib/format";
import { colors } from "../theme/tokens";
import type { Friend } from "./people-sheet";

type Group = { id: string; name: string; count: number };
type Member = Friend & { groupId?: string | null };
export type Pick = { audience: string; except: string | null };

const GOLD = "#F6B93B";

const icon = {
  all: (c: string) => (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={1.8}>
      <Circle cx={12} cy={12} r={9} />
      <Circle cx={12} cy={12} r={4} />
    </Svg>
  ),
  group: (c: string) => (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={1.8} strokeLinecap="round">
      <Circle cx={9} cy={9} r={3} />
      <Circle cx={16} cy={10} r={2.5} />
      <Path d="M3 19c1-3 3.5-4.5 6-4.5s5 1.5 6 4.5M14 15c2.5-.3 5 .8 6 3.5" />
    </Svg>
  ),
  except: (c: string) => (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={1.8} strokeLinecap="round">
      <Circle cx={12} cy={12} r={9} />
      <Path d="M6 6l12 12" />
    </Svg>
  ),
  people: (c: string) => (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={1.8} strokeLinecap="round">
      <Circle cx={12} cy={8} r={3.5} />
      <Path d="M5 20c1-4 4-5.5 7-5.5s6 1.5 7 5.5" />
      <Path d="M17.5 3.5l1.5 1.5 3-3" />
    </Svg>
  ),
};

/** من يرى اللحظة بالاختيار الحاليّ — لسطر الوجوه فوق «انشر». */
export function audienceViewers(friends: Member[], pick: Pick, viewers: string[]): Member[] {
  const { audience, except } = pick;
  if (audience === "CIRCLE") return friends;
  if (audience === "PICKED") return friends.filter((f) => viewers.includes(f.id));
  if (audience === "EXCEPT") return friends.filter((f) => !except || f.groupId !== except);
  return friends.filter((f) => f.groupId === audience);
}

/**
 * «مين يشوفها؟» شريطٌ زجاجيّ بأربعة أبواب (القاعدة ٥٣٧) — **بقرار المالك**، بدل صفّ أزرارٍ بكلّ
 * تصنيفٍ وحده: الكل، وتصنيف، والكل ما عدا، وأشخاص. وما يحتاج اختياراً يفتح نافذتَه الزجاجيّة،
 * واسمُ المختار يُكتب تحت بابه. والجمهورُ كما كان في الخادم: `CIRCLE` أو معرّفُ التصنيف أو
 * `EXCEPT` أو `PICKED` — فلا تغيير في البيانات.
 */
export function AudienceDock({
  groups,
  pick,
  viewers,
  friends,
  onPick,
  onPeople,
  onToggle,
}: {
  groups: Group[];
  pick: Pick;
  viewers: string[];
  friends: Member[];
  onPick: (pick: Pick) => void;
  onPeople: () => void;
  onToggle: (id: string) => void;
}) {
  const [sheet, setSheet] = useState<"group" | "except" | "people" | null>(null);
  const [term, setTerm] = useState("");
  const { audience, except } = pick;
  const isGroup = audience !== "CIRCLE" && audience !== "EXCEPT" && audience !== "PICKED";
  const nameOf = (id: string | null) => groups.find((g) => g.id === id)?.name ?? "";

  const segs = [
    { key: "all", label: "الكل", on: audience === "CIRCLE", sub: null as string | null, press: () => onPick({ audience: "CIRCLE", except: null }) },
    { key: "group", label: "تصنيف", on: isGroup, sub: isGroup ? nameOf(audience) : null, press: () => setSheet("group") },
    { key: "except", label: "الكل ما عدا", on: audience === "EXCEPT", sub: audience === "EXCEPT" && except ? nameOf(except) : null, press: () => setSheet("except") },
    { key: "people", label: "أشخاص", on: audience === "PICKED", sub: audience === "PICKED" && viewers.length ? ar(viewers.length) : null, press: () => {
      onPeople();
      setTerm("");
      setSheet("people");
    } },
  ] as const;

  return (
    <>
      <View style={{ borderRadius: 22, overflow: "hidden", borderWidth: 1, borderColor: "rgba(255,255,255,.16)" }}>
        {Platform.OS === "ios" ? (
          <BlurView intensity={50} tint="systemUltraThinMaterialDark" style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0 }} />
        ) : null}
        <View style={{ flexDirection: "row", gap: 3, padding: 5, backgroundColor: Platform.OS === "ios" ? "rgba(14,26,36,.55)" : "rgba(14,26,36,.92)" }}>
          {segs.map((seg) => {
            const tint = seg.on ? "#fff" : "rgba(255,255,255,.62)";
            return (
              <Pressable
                key={seg.key}
                accessibilityRole="button"
                accessibilityState={{ selected: seg.on }}
                onPress={seg.press}
                style={{
                  flex: 1,
                  minHeight: 52,
                  borderRadius: 17,
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 3,
                  paddingHorizontal: 2,
                  backgroundColor: seg.on ? "rgba(255,255,255,.16)" : "transparent",
                  borderWidth: seg.on ? 1 : 0,
                  borderColor: "rgba(255,255,255,.22)",
                }}
              >
                {icon[seg.key](tint)}
                <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: tint, fontSize: 11.5, fontWeight: seg.on ? "700" : "500" }}>
                  {seg.label}
                </Text>
                {seg.sub ? (
                  <Text numberOfLines={1} style={{ color: GOLD, fontSize: 10, fontWeight: "700", maxWidth: "100%" }}>
                    {seg.sub}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </View>

      {sheet === "people" ? (
        <GlassSheet title="أشخاص بأعيانهم" subtitle={viewers.length ? `اخترت ${ar(viewers.length)} — يراها هؤلاء وحدهم` : "اختر من يراها"} onClose={() => setSheet(null)}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginHorizontal: 12, marginBottom: 8, paddingHorizontal: 12, height: 42, borderRadius: 14, backgroundColor: "rgba(255,255,255,.1)", borderWidth: 1, borderColor: "rgba(255,255,255,.14)" }}>
            <SearchIcon size={15} color="rgba(255,255,255,.6)" />
            <TextInput
              value={term}
              onChangeText={setTerm}
              placeholder="ابحث في أصدقائك"
              placeholderTextColor="rgba(255,255,255,.5)"
              style={{ flex: 1, minWidth: 0, fontSize: 13.5, color: "#fff", textAlign: "right" }}
            />
          </View>
          <SheetScrollView name="audience" keyboardShouldPersistTaps="handled" style={{ maxHeight: 380 }} contentContainerStyle={{ gap: 2, paddingHorizontal: 12, paddingBottom: 12 }}>
            {(term.trim() ? friends.filter((f) => f.name.includes(term.trim())) : friends).map((f) => {
              const on = viewers.includes(f.id);
              return (
                <Pressable
                  key={f.id}
                  onPress={() => onToggle(f.id)}
                  style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 10, minHeight: 52, borderRadius: 14, backgroundColor: on ? "rgba(255,255,255,.14)" : "transparent" }}
                >
                  <Avatar name={f.name} size={34} mediaId={f.avatarMediaId ?? null} frame={f.frame ?? null} charm={f.charm ?? null} />
                  <Text numberOfLines={1} style={{ flex: 1, color: "#fff", fontSize: 14.5, fontWeight: "600", writingDirection: "auto" }}>
                    {f.name}
                  </Text>
                  <View style={{ width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: on ? GOLD : "rgba(255,255,255,.4)", backgroundColor: on ? GOLD : "transparent" }}>
                    {on ? <Text style={{ color: "#2a1600", fontSize: 12, fontWeight: "800" }}>✓</Text> : null}
                  </View>
                </Pressable>
              );
            })}
          </SheetScrollView>
          <Pressable onPress={() => setSheet(null)} style={{ marginHorizontal: 12, marginBottom: 14, height: 46, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: GOLD }}>
            <Text style={{ color: "#2a1600", fontSize: 14.5, fontWeight: "700" }}>تم</Text>
          </Pressable>
        </GlassSheet>
      ) : sheet ? (
        <GlassSheet
          title={sheet === "group" ? "اختر تصنيفاً" : "الكل ما عدا…"}
          subtitle={sheet === "group" ? "يراها أعضاؤه وحدهم" : "اختر التصنيف الذي لا يراها"}
          onClose={() => setSheet(null)}
        >
          <SheetScrollView name="audience" style={{ maxHeight: 360 }} contentContainerStyle={{ gap: 4, paddingHorizontal: 12, paddingBottom: 16 }}>
            {groups.length === 0 ? (
              <Text style={{ color: "rgba(255,255,255,.7)", fontSize: 13, textAlign: "center", paddingVertical: 18 }}>
                ما عندك تصنيفات بعد — صنّف أصدقاءك بسحب صفّ الصديق في تبويب الأصدقاء.
              </Text>
            ) : (
              groups.map((g) => {
                const on = sheet === "group" ? audience === g.id : audience === "EXCEPT" && except === g.id;
                return (
                  <Pressable
                    key={g.id}
                    onPress={() => {
                      onPick(sheet === "group" ? { audience: g.id, except: null } : { audience: "EXCEPT", except: g.id });
                      setSheet(null);
                    }}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 12,
                      paddingHorizontal: 12,
                      minHeight: 50,
                      borderRadius: 14,
                      backgroundColor: on ? "rgba(255,255,255,.14)" : "transparent",
                    }}
                  >
                    <View style={{ width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,.1)" }}>
                      {(sheet === "group" ? icon.group : icon.except)("#fff")}
                    </View>
                    <Text numberOfLines={1} style={{ flex: 1, color: "#fff", fontSize: 14.5, fontWeight: "600", writingDirection: "auto" }}>
                      {g.name}
                    </Text>
                    <Text style={{ color: "rgba(255,255,255,.6)", fontSize: 12 }}>{ar(g.count)}</Text>
                    <View
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: 11,
                        alignItems: "center",
                        justifyContent: "center",
                        borderWidth: 1.5,
                        borderColor: on ? (sheet === "group" ? GOLD : colors.live) : "rgba(255,255,255,.4)",
                        backgroundColor: on ? (sheet === "group" ? GOLD : colors.live) : "transparent",
                      }}
                    >
                      {on ? <Text style={{ color: sheet === "group" ? "#2a1600" : "#fff", fontSize: 12, fontWeight: "800" }}>{sheet === "group" ? "✓" : "−"}</Text> : null}
                    </View>
                  </Pressable>
                );
              })
            )}
          </SheetScrollView>
        </GlassSheet>
      ) : null}
    </>
  );
}

/** سطرُ الوجوه فوق «انشر» (القاعدة ٥٣٧): من سيرونها وعددُهم — يجيب «مَن» قبل النشر. */
export function AudienceFaces({ people, hint }: { people: Member[]; hint?: string | null }) {
  const shown = people.slice(0, 5);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }}>
      {shown.length ? (
        <View style={{ flexDirection: "row" }}>
          {shown.map((person, index) => (
            <View key={person.id} style={{ marginStart: index ? -7 : 0, borderRadius: 13, borderWidth: 1.5, borderColor: colors.groundSolid }}>
              <Avatar name={person.name} size={22} mediaId={person.avatarMediaId ?? null} />
            </View>
          ))}
        </View>
      ) : null}
      <Text style={{ color: colors.groundInk, fontSize: 11.5 }}>
        {hint ?? (people.length ? `يشوفها ${ar(people.length)} من دائرتك` : "ما يشوفها أحد بعد")}
      </Text>
    </View>
  );
}
