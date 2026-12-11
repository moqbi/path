import { useEffect, useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { create } from "zustand";
import { Text } from "./type";
import { Avatar } from "./avatar";
import { ReactionGlyph } from "./reactions";
import { BookmarkIcon, MessageIcon } from "./icons";
import { GlassSheet, SheetScrollView } from "./glass-sheet";
import { RtlStrip } from "./rtl-strip";
import { Spinner } from "./spinner";
import { api } from "../lib/api";
import { ar } from "../lib/format";
import { go } from "../lib/pane";
import { useSession } from "../lib/session";
import { colors } from "../theme/tokens";
import type { Face } from "../lib/queries";
import { useHostHere } from "../lib/sheet-host";

/** صفّان: سبعةٌ ثمّ ستّة ومعها «+N» (القاعدة ٥٢٦) — **برسم المالك**. */
const FIRST_ROW = 7;

/** شارةُ الوجه: تفاعلُه، أو فقاعةُ التعليق لمن علّق بلا تفاعل، أو لا شيء لمن شاهد. */
function FaceBadge({ face, size }: { face: Pick<Face, "reaction" | "commented">; size: number }) {
  if (!face.reaction && !face.commented) return null;
  const glyph = Math.round(size * 0.42);
  return (
    <View
      style={{
        position: "absolute",
        bottom: -size * 0.06,
        insetInlineStart: -size * 0.06,
        width: glyph + 6,
        height: glyph + 6,
        borderRadius: (glyph + 6) / 2,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colors.card,
      }}
    >
      {face.reaction ? (
        <ReactionGlyph kind={face.reaction.kind} emoji={face.reaction.emoji} size={glyph} />
      ) : (
        <ReactionGlyph kind="CHAT" size={glyph} />
      )}
    </View>
  );
}

/**
 * وجوهُ اللحظة في صفّين تحت البطاقة (القاعدة ٥٢٦): من تفاعل بوجهه، ومن علّق بفقاعة التعليق،
 * ومن شاهد بلا شيء — للجميع. والصفُّ الثاني ستّةٌ ثمّ «+N» إن بقي غيرهم، والضغطُ على أيّ وجهٍ
 * يفتح النافذةَ بتبويباتها. والسبعةُ موزّعةٌ على العرض لا ملتصقة.
 */
export function FaceRows({ momentId, faces, people, size = 32 }: { momentId: string; faces: Face[]; people: number; size?: number }) {
  /*
    الصفُّ بما يتّسع له عرضُه (القاعدة ٥٣٧): سبعةٌ على الآيفون، وعلى شاشةٍ أضيق — هواوي — كان
    السابعُ يخرج عن حدّ البطاقة. فيُقاس العرضُ ويُحسب كم وجهاً يتّسع، سبعةٌ على الأكثر.
  */
  const [width, setWidth] = useState(0);
  if (faces.length === 0) return null;
  const perRow = width ? Math.max(3, Math.min(FIRST_ROW, Math.floor((width + 10) / (size + 10)))) : FIRST_ROW;
  const cap = perRow * 2 - 1;
  const extra = Math.max(0, people - cap);
  // بلا «+N» يتّسع الصفُّ الثاني لصفٍّ كامل.
  const shown = faces.slice(0, extra ? cap : perRow * 2);
  const rows = [shown.slice(0, perRow), shown.slice(perRow)];
  const open = () => openFaces({ kind: "moment", id: momentId });

  return (
    <View style={{ gap: 12, paddingTop: 4 }} onLayout={(event) => setWidth(Math.round(event.nativeEvent.layout.width))}>
      {rows.map((row, index) =>
        row.length || (index === 1 && extra) ? (
          // مسافةٌ ثابتة لا `space-between`: الوجهُ بمقاسه الصغير من أوّل وجهٍ إلى آخر الصفّين — **بقرار المالك**.
          <View key={index} style={{ flexDirection: "row", gap: 10 }}>
            {Array.from({ length: perRow }, (_, slot) => {
              const face = row[slot];
              if (face) {
                return (
                  <Pressable key={face.id} accessibilityLabel={face.name} onPress={open} style={{ width: size, height: size }}>
                    {/* من شاهد ولم يتفاعل ولم يعلّق باهتٌ — ظاهرٌ للجميع (القاعدة ٥٢٦). */}
                    <View style={{ opacity: face.reaction || face.commented ? 1 : 0.4 }}>
                      <Avatar name={face.name} size={size} mediaId={face.avatarMediaId} />
                    </View>
                    <FaceBadge face={face} size={size} />
                  </Pressable>
                );
              }
              if (index === 1 && extra && slot === row.length) {
                return (
                  <Pressable
                    key="more"
                    accessibilityLabel={`و${ar(extra)} غيرهم`}
                    onPress={open}
                    style={{ width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center", backgroundColor: colors.chip }}
                  >
                    <Text style={{ color: colors.ink2, fontSize: size * 0.32, fontWeight: "800" }}>+{ar(extra)}</Text>
                  </Pressable>
                );
              }
              return null;
            })}
          </View>
        ) : null,
      )}
    </View>
  );
}

type Target = { kind: "moment" | "comment"; id: string };
const useFacesSheet = create<{ open: Target | null }>(() => ({ open: null }));

/** نافذةُ الوجوه: للحظة (كلُّ من لمسها) أو لتعليق (من تفاعل معه). */
export function openFaces(target: Target) {
  useFacesSheet.setState({ open: target });
}

type Person = Face;

/**
 * نافذةُ الوجوه (القاعدة ٥٢٦) — **برسم المالك**: «٦٢ تفاعل» في رأسها، ثمّ تبويبات: «الكل» بعدد
 * من لمس اللحظة كلّهم — ومن شاهد بلا تفاعل فيها بلا شارة — ثمّ تبويبٌ لكلّ وجهٍ بعدده، ثمّ فقاعةُ
 * التعليق لمن علّق بلا تفاعل. والضغطُ على صفٍّ يفتح ملفّه. مركّبةٌ في الجذر (القاعدة ١٣٧).
 */
/** يُرسم في مضيفه وحده (`lib/sheet-host`): الجذر، أو نافذةُ اللحظة ما دامت ظاهرة. */
export function FacesSheet() {
  return useHostHere() ? <FacesSheetHere /> : null;
}

function FacesSheetHere() {
  const target = useFacesSheet((s) => s.open);
  if (!target) return null;
  return <FacesBody target={target} close={() => useFacesSheet.setState({ open: null })} />;
}

function FacesBody({ target, close }: { target: Target; close: () => void }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const viewerId = useSession((s) => s.me?.id ?? "");
  const [tab, setTab] = useState<string>("all");
  const people = useQuery({
    queryKey: ["faces", target.kind, target.id],
    queryFn: () =>
      api<{ people: Person[] }>(target.kind === "moment" ? `/v1/moments/${target.id}/people` : `/v1/comments/${target.id}/reactions`),
  });
  const list = people.data?.people ?? [];
  const reacted = list.filter((one) => one.reaction).length;

  // تبويبٌ لكلّ وجه — الإيموجي الحرّ كلٌّ برمزه — بالأكثر أوّلاً.
  const tabs = useMemo(() => {
    const counts = new Map<string, { kind: string; emoji: string | null; count: number }>();
    for (const one of list) {
      if (!one.reaction) continue;
      const key = one.reaction.kind === "CUSTOM" ? `CUSTOM:${one.reaction.emoji}` : one.reaction.kind;
      const row = counts.get(key) ?? { kind: one.reaction.kind, emoji: one.reaction.emoji, count: 0 };
      row.count += 1;
      counts.set(key, row);
    }
    return [...counts.entries()].sort(([, a], [, b]) => b.count - a.count);
  }, [list]);
  const commented = list.filter((one) => !one.reaction && one.commented).length;

  const shown =
    tab === "all"
      ? list
      : tab === "comment"
        ? list.filter((one) => !one.reaction && one.commented)
        : list.filter((one) => one.reaction && (one.reaction.kind === "CUSTOM" ? `CUSTOM:${one.reaction.emoji}` : one.reaction.kind) === tab);

  const pill = (key: string, on: boolean, children: React.ReactNode) => (
    <Pressable
      key={key}
      onPress={() => setTab(key)}
      style={{
        height: 40,
        paddingHorizontal: 14,
        borderRadius: 20,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        backgroundColor: on ? colors.clay : "rgba(255,255,255,.08)",
      }}
    >
      {children}
    </Pressable>
  );

  return (
    <GlassSheet title={target.kind === "moment" ? `${ar(reacted || list.length)} ${reacted ? "تفاعل" : "شاهدها"}` : `${ar(list.length)} تفاعل`} onClose={close}>
      <RtlStrip style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 6 }}>
        {pill(
          "all",
          tab === "all",
          <Text style={{ color: tab === "all" ? colors.onBrand : "#fff", fontSize: 14, fontWeight: "800" }}>الكل {ar(list.length)}</Text>,
        )}
        {tabs.map(([key, row]) =>
          pill(
            key,
            tab === key,
            <>
              <ReactionGlyph kind={row.kind} emoji={row.emoji} size={20} />
              <Text style={{ color: tab === key ? colors.onBrand : "#fff", fontSize: 14, fontWeight: "700" }}>{ar(row.count)}</Text>
            </>,
          ),
        )}
        {commented
          ? pill(
              "comment",
              tab === "comment",
              <>
                <ReactionGlyph kind="CHAT" size={20} />
                <Text style={{ color: tab === "comment" ? colors.onBrand : "#fff", fontSize: 14, fontWeight: "700" }}>{ar(commented)}</Text>
              </>,
            )
          : null}
      </RtlStrip>
      {/* آخرُ صفٍّ فوق حافّة الجهاز لا تحتها: كان يختفي خلف شريط الإيماءة. */}
      <SheetScrollView name="faces" contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: insets.bottom + 48 }}>
        {people.isLoading ? <Spinner color="#fff" style={{ marginTop: 24 }} /> : null}
        {shown.map((one, index) => (
          <Pressable
            key={one.id}
            onPress={() => {
              close();
              /*
                النافذةُ `Modal` تُغلق أوّلاً ثمّ يُفتح الملفّ: دفعُ شاشةٍ وآبل ما زالت تُنزل
                النافذةَ — وأكثرُه فوق نافذة اللحظة (القاعدة ٥٢٥) — كان لا يفتح شيئاً، ويُبقي
                حاجبَها الشفّاف فوق التطبيق فلا يستجيب الرجوعُ ولا غيرُه (القاعدة ٤٧٦).
              */
              setTimeout(() => go(router, (one.id === viewerId ? "/me" : `/u/${one.id}`) as never), 450);
            }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 14,
              paddingVertical: 12,
              borderTopWidth: index ? 1 : 0,
              borderTopColor: "rgba(255,255,255,.1)",
            }}
          >
            <View style={{ width: 48, height: 48, opacity: one.reaction || one.commented ? 1 : 0.45 }}>
              <Avatar name={one.name} size={48} mediaId={one.avatarMediaId} frame={one.frame ?? null} />
              <FaceBadge face={one} size={48} />
            </View>
            <Text numberOfLines={1} style={{ flex: 1, color: "#fff", fontSize: 16, fontWeight: "600", writingDirection: "auto" }}>
              {one.name}
            </Text>
          </Pressable>
        ))}
      </SheetScrollView>
    </GlassSheet>
  );
}

/**
 * شريطُ أسفل البطاقة (القاعدة ٥٢٥) — **برسم المالك**: في طرف البداية عددُ التعليقات وضغطُه يفتح
 * اللحظة، وفي الطرف الآخر علامةُ «المفضلة». والحفظُ لصاحبه وحده ويُرى في عدسة «المفضلة»؛
 * يُكتب في الحال ويُعاد إن ردّه الخادم.
 */
export function MomentActions({
  momentId,
  comments,
  saved,
  savers = 0,
  onComments,
}: {
  momentId: string;
  comments: number;
  saved: boolean;
  savers?: number;
  onComments: () => void;
}) {
  const client = useQueryClient();
  const [on, setOn] = useState(saved);
  // كم حفظها (القاعدة ٥٤٦): عددٌ بلا أسماء للجميع، ويتبع ضغطةَ القارئ في الحال.
  const [count, setCount] = useState(savers);
  useEffect(() => setCount(savers), [savers]);
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    if (busy) return;
    const next = !on;
    setOn(next);
    setCount((n) => Math.max(0, n + (next ? 1 : -1)));
    setBusy(true);
    try {
      await api(`/v1/moments/${momentId}/save`, { method: "PUT", body: JSON.stringify({ on: next }) });
      void client.invalidateQueries({ queryKey: ["feed", "saved"] });
    } catch {
      setOn(!next);
      setCount((n) => Math.max(0, n + (next ? -1 : 1)));
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 10 }}>
      <Pressable
        accessibilityLabel={`${ar(comments)} تعليق`}
        onPress={onComments}
        hitSlop={8}
        style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
      >
        <MessageIcon size={20} color={colors.ink2} />
        <Text style={{ color: colors.ink2, fontSize: 14, fontWeight: "700" }}>{ar(comments)}</Text>
      </Pressable>
      <Pressable
        accessibilityLabel={on ? "أزلها من المفضلة" : "أضفها إلى المفضلة"}
        onPress={toggle}
        hitSlop={8}
        style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
      >
        {count > 0 ? <Text style={{ color: on ? colors.clay : colors.ink2, fontSize: 14, fontWeight: "700" }}>{ar(count)}</Text> : null}
        <BookmarkIcon size={21} color={on ? colors.clay : colors.ink2} filled={on} />
      </Pressable>
    </View>
  );
}
