import { useSession } from "../lib/session";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useRouter } from "expo-router";
import { create } from "zustand";
import { Text } from "./type";
import { GlassSheet, SheetScrollView } from "./glass-sheet";
import { ReactionGlyph, facesFor, EMOJI_GROUPS } from "./reactions";
import { LockIcon } from "./icons";
import { colors } from "../theme/tokens";
import { useHostHere } from "../lib/sheet-host";

type Pick = { kind: string; emoji?: string };
type Target = { mine: { kind: string; emoji: string | null } | null; isPlus: boolean; onPick: (pick: Pick) => void };

const usePicker = create<{ target: Target | null }>(() => ({ target: null }));

/** يفتح نافذةَ التفاعل مع تعليق — من زرّ الوجه تحته (القاعدة ٥٢٤). */
export const openCommentReact = (target: Target) => usePicker.setState({ target });

/**
 * نافذةُ التفاعل مع التعليق (القاعدة ٥٢٤) — **برسم المالك**: الوجوهُ الثمانية مفتوحةٌ للجميع
 * (القاعدة ٣)، ثمّ لوحةُ الإيموجي كلُّها لمشتركي آثار+ ولغيرهم بابُ الاشتراك. مركّبةٌ في الجذر.
 */
/** يُرسم في مضيفه وحده (`lib/sheet-host`): الجذر، أو نافذةُ اللحظة ما دامت ظاهرة. */
export function CommentReactSheet() {
  return useHostHere() ? <CommentReactSheetHere /> : null;
}

function CommentReactSheetHere() {
  const target = usePicker((s) => s.target);
  if (!target) return null;
  return <Body target={target} close={() => usePicker.setState({ target: null })} />;
}

function Body({ target, close }: { target: Target; close: () => void }) {
  const router = useRouter();
  const [board, setBoard] = useState(false);
  // الإيموجي الحرّ لآثار لايت أيضاً (القاعدة ٥٨٣).
  const lite = useSession((st) => Boolean(st.me?.isLite));
  const choose = (pick: Pick) => {
    close();
    target.onPick(pick);
  };
  const on = (kind: string, emoji?: string) =>
    target.mine?.kind === kind && (target.mine.emoji ?? null) === (emoji ?? null);

  return (
    <GlassSheet title="تفاعل مع التعليق" onClose={close}>
      <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 24, gap: 14 }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginHorizontal: -16, flexGrow: 0 }}
          contentContainerStyle={{ paddingHorizontal: 16, gap: 10, flexDirection: "row", direction: "rtl" }}
        >
          {facesFor().map((kind) => (
            <Pressable
              key={kind}
              accessibilityLabel={kind}
              onPress={() => choose({ kind })}
              style={({ pressed }) => ({
                width: 58,
                height: 58,
                borderRadius: 29,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: on(kind) ? "rgba(246,185,59,.3)" : pressed ? "rgba(255,255,255,.16)" : "rgba(255,255,255,.08)",
              })}
            >
              <ReactionGlyph kind={kind} size={40} />
            </Pressable>
          ))}
        </ScrollView>

        {target.isPlus || lite ? (
          <>
            <Pressable
              onPress={() => setBoard((v) => !v)}
              style={{ alignSelf: "flex-start", height: 36, paddingHorizontal: 14, borderRadius: 18, justifyContent: "center", backgroundColor: "rgba(255,255,255,.1)" }}
            >
              <Text style={{ color: "#fff", fontSize: 12.5, fontWeight: "700" }}>{board ? "إخفاء" : "كل الإيموجي"}</Text>
            </Pressable>
            {board ? (
              <SheetScrollView
                name="comment-emoji"
                nestedScrollEnabled
                style={{ maxHeight: 260, borderRadius: 18, backgroundColor: "rgba(255,255,255,.07)" }}
                contentContainerStyle={{ padding: 6 }}
              >
                {EMOJI_GROUPS.map((group) => (
                  <View key={group.label}>
                    <Text style={{ color: "rgba(255,255,255,.55)", fontSize: 10.5, fontWeight: "600", padding: 4 }}>{group.label}</Text>
                    <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                      {group.items.map((emoji) => (
                        <Pressable
                          key={`${group.label}:${emoji}`}
                          onPress={() => choose({ kind: "CUSTOM", emoji })}
                          style={{
                            width: "12.5%",
                            height: 38,
                            alignItems: "center",
                            justifyContent: "center",
                            borderRadius: 19,
                            backgroundColor: on("CUSTOM", emoji) ? "rgba(246,185,59,.3)" : "transparent",
                          }}
                        >
                          <Text style={{ fontSize: 21 }}>{emoji}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                ))}
              </SheetScrollView>
            ) : null}
          </>
        ) : (
          <Pressable
            onPress={() => {
              close();
              setTimeout(() => router.push("/subscribe" as never), 350);
            }}
            style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: "rgba(246,185,59,.14)", alignSelf: "flex-start" }}
          >
            <LockIcon size={14} color={colors.gold} />
            <Text style={{ color: colors.gold, fontSize: 12.5, fontWeight: "700" }}>كل الإيموجي مع آثار+</Text>
          </Pressable>
        )}
      </View>
    </GlassSheet>
  );
}
