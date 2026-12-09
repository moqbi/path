import { useState } from "react";
import { View, Pressable, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Text } from "../../components/type";
import { Spinner } from "../../components/spinner";
import { ScreenHeader } from "../../components/screen-header";
import { LogoutIcon } from "../../components/icons";
import { api } from "../../lib/api";
import { dayLabel, relative, timeOfDay } from "../../lib/format";
import { colors } from "../../theme/tokens";

type Session = {
  id: string;
  label: string;
  platform: string;
  method: string;
  since: string | null;
  lastAt: string;
  current: boolean;
};

type Login = {
  id: string;
  kind: "LOGIN" | "LOGOUT" | "REVOKED" | "SECURED";
  method: string;
  platform: string;
  label: string;
  newDevice: boolean;
  createdAt: string;
};

const METHOD: Record<string, string> = {
  PASSWORD: "البريد وكلمة المرور",
  GOOGLE: "Google",
  APPLE: "Apple",
  SNAP: "Snapchat",
  TIKTOK: "TikTok",
  LINK: "رابط الدخول",
};

const PLATFORM: Record<string, string> = { ios: "iPhone", android: "أندرويد", web: "المتصفّح" };

function when(iso: string): string {
  const date = new Date(iso);
  return `${dayLabel(date)} ${timeOfDay(date)}`;
}

/**
 * الأجهزة وسجلّ الدخول (القاعدة ٥٤٠).
 *
 * فوق: الأجهزةُ الداخلة الآن — هذا الجهاز أوّلاً بعلامته، وكلُّ غيره بزرّ
 * «أخرجه» يُبطل جلسته في الخادم. ثمّ «أخرج كل الأجهزة الأخرى». وتحت: السجلّ —
 * دخولٌ وخروجٌ وإخراج — في تسعين يوماً، والجديدُ منه بعلامة «جهاز جديد».
 */
export default function SecurityScreen() {
  const client = useQueryClient();
  const [asking, setAsking] = useState<string | null>(null);

  const sessions = useQuery({
    queryKey: ["security", "sessions"],
    queryFn: () => api<{ sessions: Session[] }>("/v1/security/sessions"),
  });
  const logins = useQuery({
    queryKey: ["security", "logins"],
    queryFn: () => api<{ logins: Login[] }>("/v1/security/logins"),
  });

  const refresh = async () => {
    setAsking(null);
    await client.invalidateQueries({ queryKey: ["security"] });
  };

  const revoke = useMutation({
    mutationFn: (id: string) => api(`/v1/security/sessions/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSettled: refresh,
  });
  const others = useMutation({
    mutationFn: () => api("/v1/security/sessions/others", { method: "POST" }),
    onSettled: refresh,
  });

  const list = [...(sessions.data?.sessions ?? [])].sort((a, b) => Number(b.current) - Number(a.current));
  const otherCount = list.filter((s) => !s.current).length;

  return (
    <SafeAreaView edges={[]} style={{ flex: 1, backgroundColor: colors.ground }}>
      <ScreenHeader title="الأجهزة وسجل الدخول" back="/settings" />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 48, gap: 12, direction: "rtl" }}>
        <Text style={{ color: colors.groundInk, fontSize: 15, fontWeight: "700", textAlign: "right" }}>
          الأجهزة الداخلة الآن
        </Text>
        <Text style={{ color: colors.groundInk, fontSize: 12, lineHeight: 20, textAlign: "right" }}>
          جهازٌ لا تعرفه؟ أخرجه ثمّ غيّر كلمة المرور. وكلُّ دخولٍ من جهازٍ جديد يصلك تنبيهٌ عنه وبريد.
        </Text>

        {sessions.isLoading ? (
          <Spinner color={colors.clay} />
        ) : (
          <View style={{ borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card }}>
            {list.map((s, i) => (
              <View
                key={s.id}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  padding: 14,
                  borderTopWidth: i ? 1 : 0,
                  borderColor: colors.line,
                }}
              >
                <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Text numberOfLines={1} style={{ color: colors.ink, fontSize: 14, fontWeight: "700", flexShrink: 1, textAlign: "right" }}>
                      {s.label}
                    </Text>
                    {s.current ? (
                      <View style={{ borderRadius: 999, backgroundColor: colors.clay, paddingHorizontal: 8, paddingVertical: 2 }}>
                        <Text style={{ color: colors.onBrand, fontSize: 10.5, fontWeight: "700" }}>هذا الجهاز</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={{ color: colors.muted, fontSize: 11.5, textAlign: "right" }}>
                    {[PLATFORM[s.platform], METHOD[s.method], s.since ? `منذ ${when(s.since)}` : null, `آخر نشاط ${relative(new Date(s.lastAt))}`]
                      .filter(Boolean)
                      .join(" │ ")}
                  </Text>
                </View>
                {s.current ? null : asking === s.id ? (
                  <Pressable
                    onPress={() => revoke.mutate(s.id)}
                    disabled={revoke.isPending}
                    style={{ borderRadius: 999, backgroundColor: colors.live, paddingHorizontal: 12, paddingVertical: 7 }}
                  >
                    {revoke.isPending ? (
                      <Spinner color="#fff" size="small" />
                    ) : (
                      <Text style={{ color: "#fff", fontSize: 12, fontWeight: "700" }}>تأكيد</Text>
                    )}
                  </Pressable>
                ) : (
                  <Pressable
                    onPress={() => setAsking(s.id)}
                    accessibilityLabel="أخرج هذا الجهاز"
                    style={{ flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 12, paddingVertical: 7 }}
                  >
                    <LogoutIcon size={14} color={colors.live} />
                    <Text style={{ color: colors.live, fontSize: 12, fontWeight: "700" }}>أخرجه</Text>
                  </Pressable>
                )}
              </View>
            ))}
          </View>
        )}

        {otherCount > 0 ? (
          <Pressable
            onPress={() => (asking === "*" ? others.mutate() : setAsking("*"))}
            disabled={others.isPending}
            style={{ borderRadius: 14, borderWidth: 1, borderColor: colors.live, paddingVertical: 12, alignItems: "center" }}
          >
            {others.isPending ? (
              <Spinner color={colors.live} size="small" />
            ) : (
              <Text style={{ color: colors.live, fontSize: 13.5, fontWeight: "700" }}>
                {asking === "*" ? "اضغط ثانيةً للتأكيد" : "أخرج كل الأجهزة الأخرى"}
              </Text>
            )}
          </Pressable>
        ) : null}

        <Text style={{ color: colors.groundInk, fontSize: 15, fontWeight: "700", textAlign: "right", marginTop: 14 }}>
          سجل الدخول والخروج
        </Text>
        <Text style={{ color: colors.groundInk, fontSize: 12, textAlign: "right" }}>آخر ٩٠ يوماً</Text>

        {logins.isLoading ? (
          <Spinner color={colors.clay} />
        ) : (
          <View style={{ borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card }}>
            {(logins.data?.logins ?? []).length === 0 ? (
              <Text style={{ color: colors.muted, fontSize: 13, textAlign: "center", paddingVertical: 24 }}>
                لا شيء بعد — يبدأ السجلّ من أوّل دخولٍ بعد هذا التحديث
              </Text>
            ) : null}
            {(logins.data?.logins ?? []).map((row, i) => (
              <View key={row.id} style={{ padding: 14, gap: 3, borderTopWidth: i ? 1 : 0, borderColor: colors.line }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text style={{ color: row.kind === "LOGIN" ? colors.ink : colors.live, fontSize: 13.5, fontWeight: "700", textAlign: "right" }}>
                    {row.kind === "LOGIN"
                      ? "دخول"
                      : row.kind === "LOGOUT"
                        ? "خروج"
                        : row.kind === "REVOKED"
                          ? "أُخرج جهاز"
                          : "أُمّن الحساب"}
                  </Text>
                  {row.newDevice ? (
                    <View style={{ borderRadius: 999, borderWidth: 1, borderColor: colors.live, paddingHorizontal: 7, paddingVertical: 1 }}>
                      <Text style={{ color: colors.live, fontSize: 10, fontWeight: "700" }}>جهاز جديد</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={{ color: colors.muted, fontSize: 11.5, textAlign: "right" }}>
                  {[row.label, METHOD[row.method], when(row.createdAt)].filter(Boolean).join(" │ ")}
                </Text>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
