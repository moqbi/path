import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { create } from "zustand";
import { Text, TextInput } from "./type";
import { GlassSheet, SheetScrollView } from "./glass-sheet";
import { Avatar } from "./avatar";
import { Spinner } from "./spinner";
import { CheckIcon, SendIcon } from "./icons";
import { showToast } from "./accounts-sheet";
import { api } from "../lib/api";
import { ar } from "../lib/format";
import { useCircle } from "../lib/queries";
import { useHostHere } from "../lib/sheet-host";
import { colors } from "../theme/tokens";

/**
 * «أرسل اللحظة لصديق» (القاعدة ٥٤٦) — **بقرار المالك**، مكانَ «أرسل رسالة إلى صاحبها» في «…»:
 * نافذةٌ بأصدقائه كلّهم وبحثٌ بالاسم، ويختار صديقاً أو أكثر (عشرةٌ على الأكثر) ومعه سطرٌ اختياريّ.
 * تصل كلَّ واحدٍ رسالةً خاصّة تحمل اللحظة — والخادمُ يردّ من لا يرى اللحظة أو قفل خاصّه.
 */
const useShare = create<{ momentId: string | null }>(() => ({ momentId: null }));
export const openShareMoment = (momentId: string) => useShare.setState({ momentId });
const close = () => useShare.setState({ momentId: null });
const MAX = 10;

const fold = (s: string) =>
  s
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[ً-ْـ]/g, "")
    .toLowerCase();

export function ShareMomentSheet() {
  return useHostHere() ? <Here /> : null;
}

function Here() {
  const momentId = useShare((s) => s.momentId);
  if (!momentId) return null;
  return <Body key={momentId} momentId={momentId} />;
}

function Body({ momentId }: { momentId: string }) {
  const circle = useCircle();
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const members = useMemo(() => {
    const all = circle.data?.members ?? [];
    const key = fold(q.trim());
    return key ? all.filter((m) => fold(m.name).includes(key)) : all;
  }, [circle.data, q]);

  const toggle = (id: string) =>
    setPicked((was) => (was.includes(id) ? was.filter((x) => x !== id) : was.length >= MAX ? was : [...was, id]));

  async function send() {
    setBusy(true);
    setError(null);
    try {
      const out = await api<{ sent: string[]; failed: { id: string; error: string }[] }>(`/v1/moments/${momentId}/share`, {
        method: "POST",
        body: JSON.stringify({ to: picked, note: note.trim() || undefined }),
      });
      if (out.failed.length && !out.sent.length) {
        setError(out.failed[0]!.error);
        return;
      }
      close();
      const names = (circle.data?.members ?? []).filter((m) => out.sent.includes(m.id)).map((m) => m.name);
      showToast({
        name: "",
        avatarMediaId: null,
        place: "top",
        lead: out.failed.length
          ? `وصلت لـ${ar(out.sent.length)}، وما وصلت لـ${ar(out.failed.length)}`
          : names.length === 1
            ? `أرسلت اللحظة لـ${names[0]}`
            : `أرسلت اللحظة لـ${ar(names.length)} أصدقاء`,
      });
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "تعذّر الإرسال");
    } finally {
      setBusy(false);
    }
  }

  return (
    <GlassSheet icon={<SendIcon size={20} color="#fff" />} title="أرسل اللحظة لصديق" subtitle="تصله في المحادثة الخاصّة" onClose={close}>
      <View style={{ gap: 10, paddingBottom: 8, flexShrink: 1 }}>
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="ابحث في أصدقائك"
          placeholderTextColor="rgba(255,255,255,.45)"
          accessibilityLabel="ابحث في أصدقائك"
          style={{ height: 44, borderRadius: 14, backgroundColor: "rgba(255,255,255,.1)", paddingHorizontal: 14, color: "#fff", fontSize: 14, textAlign: "right" }}
        />
        <SheetScrollView name="share-moment" style={{ maxHeight: 340 }} contentContainerStyle={{ gap: 4 }} keyboardShouldPersistTaps="handled">
          {circle.isPending ? <Spinner color="#fff" style={{ paddingVertical: 20 }} /> : null}
          {!circle.isPending && members.length === 0 ? (
            <Text style={{ color: "rgba(255,255,255,.6)", fontSize: 13, textAlign: "center", paddingVertical: 16 }}>
              {q ? "ما فيه صديق بهالاسم" : "ما عندك أصدقاء بعد"}
            </Text>
          ) : null}
          {members.map((m) => {
            const on = picked.includes(m.id);
            return (
              <Pressable
                key={m.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                onPress={() => toggle(m.id)}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  paddingVertical: 8,
                  paddingHorizontal: 10,
                  borderRadius: 14,
                  backgroundColor: on ? "rgba(246,185,59,.16)" : "transparent",
                }}
              >
                <Avatar name={m.name} mediaId={m.avatarMediaId} frame={m.frame} size={40} />
                <Text numberOfLines={1} style={{ flex: 1, color: "#fff", fontSize: 14.5, fontWeight: "600" }}>
                  {m.name}
                </Text>
                <View
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 12,
                    borderWidth: on ? 0 : 1.5,
                    borderColor: "rgba(255,255,255,.4)",
                    backgroundColor: on ? colors.clay : "transparent",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {on ? <CheckIcon size={15} color={colors.onBrand} /> : null}
                </View>
              </Pressable>
            );
          })}
        </SheetScrollView>
        {picked.length ? (
          <TextInput
            value={note}
            onChangeText={(v) => setNote(v.slice(0, 500))}
            placeholder="أضف كلمة (اختياري)"
            placeholderTextColor="rgba(255,255,255,.45)"
            accessibilityLabel="كلمة مع اللحظة"
            style={{ height: 44, borderRadius: 14, backgroundColor: "rgba(255,255,255,.1)", paddingHorizontal: 14, color: "#fff", fontSize: 14, textAlign: "right" }}
          />
        ) : null}
        {error ? <Text style={{ color: "#FF9C84", fontSize: 12.5, textAlign: "center" }}>{error}</Text> : null}
        <Pressable
          disabled={!picked.length || busy}
          onPress={() => void send()}
          style={{
            height: 48,
            borderRadius: 14,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: colors.clay,
            opacity: !picked.length || busy ? 0.5 : 1,
          }}
        >
          {busy ? (
            <Spinner color={colors.onBrand} />
          ) : (
            <Text style={{ color: colors.onBrand, fontSize: 14.5, fontWeight: "700" }}>
              {picked.length ? `أرسل (${ar(picked.length)})` : "اختر صديقاً"}
            </Text>
          )}
        </Pressable>
      </View>
    </GlassSheet>
  );
}
