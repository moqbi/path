import { Spinner } from "./spinner";
import { ORIENTATIONS, useSheetBox } from "../lib/stage";
import { useState } from "react";
import { View, Pressable, Modal } from "react-native";
import { Text, TextInput } from "./type";
import { useMutation } from "@tanstack/react-query";
import { CloseIcon, ShieldIcon } from "./icons";
import { api } from "../lib/api";
import { useKeyboardInset } from "../lib/keyboard";
import { colors } from "../theme/tokens";

/**
 * الإبلاغ — شرط متجر آبل: على **كل** منشور لا على الحساب وحده.
 *
 * سببٌ من قائمةٍ قصيرة ونصٌّ اختياريّ، ثم يقرؤه المشرف في اللوحة. ولا
 * حذفَ تلقائيّ ببلاغٍ واحد: الإبلاغ الذي يحذف يصير سلاحاً يُسكت به
 * الناسُ بعضهم.
 */
export type ReportTarget = "MOMENT" | "STORY" | "MESSAGE" | "COMMENT" | "USER";

const REASONS: { key: string; label: string }[] = [
  { key: "SPAM", label: "إزعاج أو إعلان" },
  { key: "HATE", label: "كراهية أو إساءة" },
  { key: "SEXUAL", label: "محتوى جنسي" },
  { key: "VIOLENCE", label: "عنف" },
  { key: "SELF_HARM", label: "إيذاء النفس" },
  { key: "OTHER", label: "شيء آخر" },
];

/** أسبابُ الإبلاغ عن حساب (القاعدة ٥٠١) — من «اكتشف العالم» ومن الملفّ. */
const USER_REASONS: { key: string; label: string }[] = [
  { key: "IMPERSONATION", label: "ينتحل شخصية شخص آخر" },
  { key: "UNDERAGE", label: "مشتبه بأنه دون السن المسموح" },
  { key: "HARASSMENT", label: "مضايقة أو تحرش" },
  { key: "BAD_PHOTO", label: "صورة شخصية مخالفة" },
  { key: "BAD_BIO", label: "نبذة تعريفية مخالفة" },
  { key: "SUSPICIOUS", label: "نشاط مشبوه" },
  { key: "OTHER", label: "سبب آخر" },
];

export function ReportButton({
  target,
  targetId,
  label = "بلاغ",
  tone = "quiet",
}: {
  target: ReportTarget;
  targetId: string;
  label?: string;
  /** الهادئ في شريط التفاعل، والظاهر في القصة والمحادثة، والزجاجيّ في نافذة التفاعل. */
  tone?: "quiet" | "loud" | "glass";
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Pressable
        accessibilityLabel="إبلاغ"
        onPress={() => setOpen(true)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 5,
          height: 36,
          paddingHorizontal: 12,
          borderRadius: 999,
          borderWidth: tone === "loud" ? 1 : 0,
          borderColor: colors.line,
          backgroundColor: tone === "loud" ? colors.card : tone === "glass" ? "rgba(255,255,255,.1)" : "transparent",
        }}
      >
        <ShieldIcon size={13} color={tone === "glass" ? "rgba(255,255,255,.75)" : colors.muted} />
        <Text style={{ color: tone === "glass" ? "rgba(255,255,255,.75)" : colors.muted, fontSize: 11.5, fontWeight: "600" }}>{label}</Text>
      </Pressable>

      {open ? (
        <ReportSheet target={target} targetId={targetId} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}

export function ReportSheet({
  target,
  targetId,
  onClose,
}: {
  target: ReportTarget;
  targetId: string;
  onClose: () => void;
}) {
  // على الشاشة العريضة والمُدارة لوحٌ في الوسط (القاعدة ٤٦٨).
  const box = useSheetBox();
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [said, setSaid] = useState<{ ok?: string; error?: string } | null>(null);
  // البطاقةُ تصعد فوق الكيبورد بقدره، وإلّا غطّى خانةَ الشرح وزرَّ الإرسال.
  const lift = useKeyboardInset();

  const send = useMutation({
    mutationFn: () =>
      api<{ ok?: string }>("/v1/reports", {
        method: "POST",
        body: JSON.stringify({ target, targetId, reason, note: note.trim() || undefined }),
      }),
    onSuccess: (data) => setSaid({ ok: data.ok ?? "وصلنا بلاغك" }),
    onError: (problem) =>
      setSaid({ error: problem instanceof Error ? problem.message : "تعذّر الإرسال" }),
  });

  return (
    <Modal supportedOrientations={ORIENTATIONS} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: "rgba(14,26,36,.55)" }} onPress={onClose} />

      <View style={{ ...box, backgroundColor: colors.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingTop: 16, paddingBottom: 28, marginBottom: lift + (box.marginBottom ? 12 : 0) }}>
        <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12, marginBottom: 12 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ color: colors.ink, fontSize: 15.5, fontWeight: "700" }}>إبلاغ</Text>
            <Text style={{ color: colors.muted, fontSize: 11.5, marginTop: 2 }}>
              نقرأ كل بلاغ ونتصرّف — ولا يُحذف شيء بضغطة.
            </Text>
          </View>

          <Pressable
            onPress={onClose}
            accessibilityLabel="إغلاق"
            style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.line }}
          >
            <CloseIcon size={16} color={colors.muted} />
          </Pressable>
        </View>

        {said?.ok ? (
          <View style={{ paddingVertical: 12 }}>
            <Text style={{ color: colors.clayInk, fontSize: 13, fontWeight: "600", textAlign: "center" }}>
              {said.ok}
            </Text>
            <Pressable onPress={onClose} style={{ marginTop: 14, height: 46, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.chip }}>
              <Text style={{ color: colors.ink2, fontSize: 13.5, fontWeight: "600" }}>تمام</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
              {(target === "USER" ? USER_REASONS : REASONS).map((one) => {
                const on = reason === one.key;
                return (
                  <Pressable
                    key={one.key}
                    onPress={() => setReason(one.key)}
                    style={{
                      height: 38,
                      paddingHorizontal: 14,
                      borderRadius: 999,
                      alignItems: "center",
                      justifyContent: "center",
                      borderWidth: 1,
                      borderColor: on ? colors.clay : colors.line,
                      backgroundColor: on ? colors.clay : colors.paper,
                    }}
                  >
                    <Text style={{ color: on ? colors.onBrand : colors.ink2, fontSize: 12.5, fontWeight: "600" }}>
                      {one.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder="تشرح أكثر؟ (اختياري)"
              placeholderTextColor={colors.faint}
              maxLength={500}
              multiline
              style={{ height: 86, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.paper, paddingHorizontal: 14, paddingTop: 12, fontSize: 13, lineHeight: 22, color: colors.ink, textAlign: "right", textAlignVertical: "top", marginBottom: 12 }}
            />

            {said?.error ? (
              <Text accessibilityRole="alert" style={{ color: colors.live, fontSize: 12, marginBottom: 8, textAlign: "right" }}>
                {said.error}
              </Text>
            ) : null}

            <Pressable
              disabled={!reason || send.isPending}
              onPress={() => {
                setSaid(null);
                send.mutate();
              }}
              style={{ height: 48, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.live, opacity: !reason || send.isPending ? 0.6 : 1 }}
            >
              {send.isPending ? (
                <Spinner color="#fff" />
              ) : (
                <Text style={{ color: "#fff", fontSize: 14, fontWeight: "700" }}>أرسل البلاغ</Text>
              )}
            </Pressable>
          </>
        )}
      </View>
    </Modal>
  );
}
