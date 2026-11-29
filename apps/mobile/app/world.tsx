import { useCallback, useMemo, useRef, useState } from "react";
import { Animated, Easing, FlatList, Modal, Pressable, RefreshControl, View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Text } from "../components/type";
import { Spinner } from "../components/spinner";
import { MediaImage } from "../components/media-image";
import { Avatar } from "../components/avatar";
import { Orbit, SceneGround } from "../components/login-scene";
import { BirthFields } from "../components/birth-fields";
import { ReportSheet } from "../components/report-sheet";
import { BackChevron } from "../components/screen-header";
import { CheckIcon, FlagIcon, LockIcon, SlidersIcon, UserIcon, UserPlusIcon } from "../components/icons";
import { api } from "../lib/api";
import { go } from "../lib/pane";
import { useContentWidth } from "../lib/pane";
import { ORIENTATIONS } from "../lib/stage";
import { useSession } from "../lib/session";
import { colors } from "../theme/tokens";

/**
 * «اكتشف العالم» (القاعدة ٥٠١) — بطاقاتُ البالغين الذين وافقوا على الظهور: غلافٌ وصورةٌ واسمٌ
 * ونبذة، بعمودين. والضغطُ يقلب البطاقة إلى أربعة أزرار: عرض الملف، إضافة، رجوع، بلاغ. والملفُّ
 * يبقى مغلقاً — `/u/:id` يرسمه كذلك. والأهليّةُ يحكم بها الخادم في كلّ باب، والشاشةُ تقولها فقط.
 * وألوانُها ثابتةٌ لا تتبع الثيم: مشهدٌ له سماؤه كشاشة الدخول.
 */

type Access = "ok" | "needBirth" | "minor" | "review" | "suspended" | "banned";
type State = { access: Access; on: boolean; hidden: boolean; hasBirth: boolean; consent: { version: string; text: string } };
type Person = {
  id: string;
  name: string;
  bio: string | null;
  avatarMediaId: string | null;
  coverMediaId: string | null;
  coverX: number;
  coverY: number;
  sent: boolean;
};

const AMBER = "#F6B93B";
const CREAM = "#FBF1DC";
const CARD = "#F7F4EE";
const INK = "#16212B";
const MUTED = "#5E6670";
const GLASS = "rgba(255,255,255,.08)";
const GLASS_LINE = "rgba(255,255,255,.14)";

const BLOCKED: Record<Exclude<Access, "ok" | "needBirth">, { title: string; body: string }> = {
  minor: { title: "«اكتشف العالم» للبالغين", body: "هذه الميزة متاحة لمن بلغ ١٨ سنة فأكثر. وبقية آثار مفتوحة لك كما هي." },
  review: { title: "عمر حسابك قيد المراجعة", body: "لا يمكن استخدام «اكتشف العالم» حتى تنتهي المراجعة. للاستفسار تواصل مع الدعم من الإعدادات." },
  suspended: { title: "حسابك موقوف", body: "لا يمكن استخدام «اكتشف العالم» ما دام حسابك موقوفاً." },
  banned: { title: "غير متاح لحسابك", body: "أوقفت الإدارة استخدام «اكتشف العالم» لحسابك. للاستفسار تواصل مع الدعم." },
};

export default function World() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const width = useContentWidth();
  const client = useQueryClient();
  const refreshMe = useSession((s) => s.refresh);
  const [seed, setSeed] = useState(() => String(Math.floor(Math.random() * 1e6)));
  const [consenting, setConsenting] = useState(false);
  const [managing, setManaging] = useState(false);
  const [reporting, setReporting] = useState<string | null>(null);

  const state = useQuery({ queryKey: ["world", "state"], queryFn: () => api<State>("/v1/world/state") });
  const ok = state.data?.access === "ok";

  const pages = useInfiniteQuery({
    queryKey: ["world", "list", seed],
    enabled: ok,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api<{ people: Person[]; next: number | null }>(`/v1/world?offset=${pageParam}&seed=${seed}`),
    getNextPageParam: (last) => last.next ?? undefined,
  });
  const people = useMemo(() => {
    const seen = new Set<string>();
    return (pages.data?.pages ?? []).flatMap((p) => p.people).filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)));
  }, [pages.data]);

  const consent = useMutation({
    mutationFn: (on: boolean) => api<State>("/v1/world/consent", { method: "POST", body: JSON.stringify({ on, via: "app" }) }),
    onSuccess: (next) => {
      client.setQueryData(["world", "state"], next);
      void refreshMe().catch(() => {});
      setConsenting(false);
      setManaging(false);
    },
  });

  const gap = 12;
  const side = 16;
  const cardWidth = Math.floor((width - side * 2 - gap) / 2);

  const header = (
    <View style={{ alignItems: "center", paddingTop: 4, paddingBottom: 18 }}>
      <Orbit enter={false} center={<Text style={{ fontSize: 58, lineHeight: 70 }}>🌍</Text>} />
      <Text style={{ color: "#fff", fontSize: 26, fontWeight: "800", marginTop: 6 }}>اكتشف العالم</Text>
      <Text style={{ color: "rgba(255,255,255,.75)", fontSize: 14.5, marginTop: 4 }}>تعرّف على أشخاص جدد من حول العالم</Text>
      {ok ? (
        <>
          <Pressable
            accessibilityRole="button"
            onPress={() => (state.data?.on ? setManaging(true) : setConsenting(true))}
            style={{
              marginTop: 18,
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              height: 54,
              paddingHorizontal: 28,
              borderRadius: 27,
              backgroundColor: state.data?.on ? GLASS : CREAM,
              borderWidth: state.data?.on ? 1 : 0,
              borderColor: GLASS_LINE,
            }}
          >
            {state.data?.on ? <CheckIcon size={19} color={AMBER} /> : <UserPlusIcon size={20} color={INK} />}
            <Text style={{ color: state.data?.on ? "#fff" : INK, fontSize: 16, fontWeight: "800" }}>
              {state.data?.on ? (state.data.hidden ? "ظهورك موقوف من الإدارة" : "ظهورك مفعّل") : "أظهرني في اكتشف"}
            </Text>
          </Pressable>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 12 }}>
            <LockIcon size={14} color="rgba(255,255,255,.7)" />
            <Text style={{ color: "rgba(255,255,255,.7)", fontSize: 12.5 }}>ظهورك اختياري، وملفك الشخصي يظل مغلقاً</Text>
          </View>
        </>
      ) : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: "#09151c" }}>
      <SceneGround />
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: side, flexDirection: "row", alignItems: "center", justifyContent: "space-between", height: insets.top + 56 }}>
        <Pressable accessibilityLabel="رجوع" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} hitSlop={10} style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}>
          <BackChevron color="#fff" />
        </Pressable>
        <Text style={{ color: "#fff", fontSize: 18, fontWeight: "800" }}>اكتشف العالم</Text>
        {ok ? (
          <Pressable accessibilityLabel="إعدادات الظهور" onPress={() => (state.data?.on ? setManaging(true) : setConsenting(true))} hitSlop={10} style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}>
            <SlidersIcon size={22} color="#fff" />
          </Pressable>
        ) : (
          <View style={{ width: 40 }} />
        )}
      </View>

      {state.isLoading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <Spinner color="#fff" />
        </View>
      ) : !state.data ? (
        <Gate title="تعذّر التحميل" body="تحقّق من اتصالك وحاول مرّة أخرى." />
      ) : state.data.access === "needBirth" ? (
        <BirthGate
          onDone={(next) => {
            client.setQueryData(["world", "state"], next);
            void refreshMe().catch(() => {});
          }}
        />
      ) : state.data.access !== "ok" ? (
        <Gate {...BLOCKED[state.data.access]} />
      ) : (
        <FlatList
          data={people}
          keyExtractor={(p) => p.id}
          numColumns={2}
          columnWrapperStyle={{ gap, paddingHorizontal: side }}
          contentContainerStyle={{ gap, paddingBottom: insets.bottom + 30 }}
          ListHeaderComponent={header}
          onEndReachedThreshold={0.6}
          onEndReached={() => {
            if (pages.hasNextPage && !pages.isFetchingNextPage) void pages.fetchNextPage();
          }}
          refreshControl={
            <RefreshControl tintColor="#fff" refreshing={false} onRefresh={() => setSeed(String(Math.floor(Math.random() * 1e6)))} />
          }
          ListEmptyComponent={
            pages.isLoading ? (
              <View style={{ paddingTop: 30, alignItems: "center" }}>
                <Spinner color="#fff" />
              </View>
            ) : (
              <Text style={{ color: "rgba(255,255,255,.7)", textAlign: "center", paddingHorizontal: 30, paddingTop: 20, fontSize: 13.5 }}>
                لا أحد هنا بعد — كن أوّل من يظهر.
              </Text>
            )
          }
          ListFooterComponent={pages.isFetchingNextPage ? <Spinner color="#fff" style={{ marginTop: 12 }} /> : undefined}
          renderItem={({ item }) => (
            <FlipCard
              person={item}
              width={cardWidth}
              onProfile={() => go(router, `/u/${item.id}`)}
              onReport={() => setReporting(item.id)}
            />
          )}
        />
      )}

      <ConsentModal
        visible={consenting}
        busy={consent.isPending}
        error={consent.error instanceof Error ? consent.error.message : null}
        onAgree={() => consent.mutate(true)}
        onClose={() => setConsenting(false)}
      />
      <ManageModal
        visible={managing}
        busy={consent.isPending}
        hidden={Boolean(state.data?.hidden)}
        onOff={() => consent.mutate(false)}
        onClose={() => setManaging(false)}
      />
      {reporting ? <ReportSheet target="USER" targetId={reporting} onClose={() => setReporting(null)} /> : null}
    </View>
  );
}

function Gate({ title, body }: { title: string; body: string }) {
  return (
    <View style={{ flex: 1, alignItems: "center", paddingHorizontal: 30, paddingTop: 10 }}>
      <Orbit enter={false} center={<Text style={{ fontSize: 58, lineHeight: 70 }}>🌍</Text>} />
      <Text style={{ color: "#fff", fontSize: 20, fontWeight: "800", marginTop: 14, textAlign: "center" }}>{title}</Text>
      <Text style={{ color: "rgba(255,255,255,.75)", fontSize: 14, marginTop: 8, textAlign: "center", lineHeight: 23 }}>{body}</Text>
    </View>
  );
}

/** الحسابُ القائم قبل الميزة يكتب تاريخ ميلاده هنا مرّةً (القاعدة ٥٠١). */
function BirthGate({ onDone }: { onDone: (state: State) => void }) {
  const [birth, setBirth] = useState("");
  const save = useMutation({
    mutationFn: () => api<State>("/v1/me/birth", { method: "PUT", body: JSON.stringify({ date: birth }) }),
    onSuccess: onDone,
  });
  return (
    <View style={{ flex: 1, paddingHorizontal: 22, paddingTop: 6 }}>
      <View style={{ alignItems: "center" }}>
        <Orbit enter={false} center={<Text style={{ fontSize: 58, lineHeight: 70 }}>🌍</Text>} />
        <Text style={{ color: "#fff", fontSize: 21, fontWeight: "800", marginTop: 10 }}>تاريخ ميلادك</Text>
        <Text style={{ color: "rgba(255,255,255,.75)", fontSize: 13.5, marginTop: 6, textAlign: "center", lineHeight: 22 }}>
          نحتاج تاريخ ميلادك للتأكد من أهليتك. «اكتشف العالم» لمن بلغ ١٨ سنة فأكثر، والتاريخ خاص لا يظهر لأحد ولا يُغيَّر بعد حفظه إلا عبر الدعم.
        </Text>
      </View>
      <View style={{ marginTop: 20, padding: 16, borderRadius: 22, backgroundColor: GLASS, borderWidth: 1, borderColor: GLASS_LINE }}>
        <BirthFields
          onChange={setBirth}
          labelColor="rgba(255,255,255,.7)"
          placeholderColor="rgba(255,255,255,.35)"
          fieldStyle={{ height: 50, borderRadius: 12, paddingHorizontal: 12, fontSize: 16, color: "#fff", backgroundColor: "rgba(255,255,255,.08)", borderWidth: 1, borderColor: GLASS_LINE }}
        />
      </View>
      {save.error instanceof Error ? <Text style={{ color: colors.live, marginTop: 10, fontSize: 13 }}>{save.error.message}</Text> : null}
      <Pressable
        accessibilityRole="button"
        disabled={!birth || save.isPending}
        onPress={() => save.mutate()}
        style={{ marginTop: 16, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center", backgroundColor: CREAM, opacity: birth ? 1 : 0.5 }}
      >
        {save.isPending ? <Spinner color={INK} /> : <Text style={{ color: INK, fontSize: 16, fontWeight: "800" }}>حفظ</Text>}
      </Pressable>
    </View>
  );
}

/** البطاقةُ تنقلب بحركةٍ ثلاثيّة: الوجهُ للتعريف، والظهرُ لأربعة أفعال. */
function FlipCard({ person, width, onProfile, onReport }: { person: Person; width: number; onProfile: () => void; onReport: () => void }) {
  const flip = useRef(new Animated.Value(0)).current;
  const [back, setBack] = useState(false);
  const [sent, setSent] = useState(person.sent);
  const [problem, setProblem] = useState<string | null>(null);
  const add = useMutation({
    mutationFn: () => api<{ status: string }>(`/v1/world/${person.id}/add`, { method: "POST" }),
    onSuccess: () => setSent(true),
    onError: (error) => setProblem(error instanceof Error ? error.message : "تعذّرت الإضافة"),
  });

  const turn = useCallback(
    (to: boolean) => {
      setBack(to);
      Animated.timing(flip, { toValue: to ? 1 : 0, duration: 420, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }).start();
    },
    [flip],
  );
  const front = useMemo(() => flip.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] }), [flip]);
  const rear = useMemo(() => flip.interpolate({ inputRange: [0, 1], outputRange: ["180deg", "360deg"] }), [flip]);

  const height = Math.round(width * 1.18);
  const cover = Math.round(height * 0.5);
  const face = Math.round(width * 0.46);
  const shell = {
    position: "absolute" as const,
    inset: 0,
    borderRadius: 20,
    overflow: "hidden" as const,
    backfaceVisibility: "hidden" as const,
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,.5)",
  };

  return (
    <View style={{ width, height }}>
      <Animated.View pointerEvents={back ? "none" : "auto"} style={[shell, { transform: [{ perspective: 900 }, { rotateY: front }] }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={person.name} onPress={() => turn(true)} style={{ flex: 1 }}>
          <View style={{ height: cover, backgroundColor: "#2a3a46" }}>
            {person.coverMediaId ? (
              <MediaImage mediaId={person.coverMediaId} position={{ x: person.coverX, y: person.coverY }} style={{ width: "100%", height: "100%" }} />
            ) : null}
          </View>
          <View style={{ alignItems: "center", marginTop: -face / 2 }}>
            <View style={{ borderRadius: face, borderWidth: 3, borderColor: CARD }}>
              <Avatar name={person.name} size={face} mediaId={person.avatarMediaId} />
            </View>
            <Text numberOfLines={1} style={{ color: INK, fontSize: 15.5, fontWeight: "800", marginTop: 6, paddingHorizontal: 8 }}>
              {person.name}
            </Text>
            {person.bio ? (
              <Text numberOfLines={2} style={{ color: MUTED, fontSize: 12, marginTop: 4, paddingHorizontal: 10, textAlign: "center", lineHeight: 18 }}>
                {person.bio}
              </Text>
            ) : null}
          </View>
        </Pressable>
        <Pressable
          accessibilityLabel="بلاغ"
          onPress={onReport}
          hitSlop={6}
          style={{ position: "absolute", top: 10, left: 10, flexDirection: "row", alignItems: "center", gap: 5, height: 30, paddingHorizontal: 10, borderRadius: 15, backgroundColor: "rgba(20,28,36,.6)" }}
        >
          <FlagIcon size={13} color="#fff" />
          <Text style={{ color: "#fff", fontSize: 11.5, fontWeight: "700" }}>بلاغ</Text>
        </Pressable>
      </Animated.View>

      <Animated.View pointerEvents={back ? "auto" : "none"} style={[shell, { backgroundColor: "#13222D", borderColor: GLASS_LINE, transform: [{ perspective: 900 }, { rotateY: rear }] }]}>
        <View style={{ flex: 1, padding: 12, justifyContent: "center", gap: 10 }}>
          <Text numberOfLines={1} style={{ color: "#fff", fontSize: 15, fontWeight: "800", textAlign: "center", marginBottom: 4 }}>
            {person.name}
          </Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Action icon={<UserIcon size={20} color="#fff" />} label="عرض الملف" onPress={onProfile} />
            <Action
              icon={sent ? <CheckIcon size={20} color={AMBER} /> : <UserPlusIcon size={20} color={INK} />}
              label={sent ? "أُرسل" : "إضافة"}
              strong={!sent}
              busy={add.isPending}
              onPress={() => {
                if (sent || add.isPending) return;
                setProblem(null);
                add.mutate();
              }}
            />
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Action icon={<BackChevron color="#fff" />} label="رجوع" onPress={() => turn(false)} />
            <Action icon={<FlagIcon size={19} color="#FF9D84" />} label="بلاغ" onPress={onReport} />
          </View>
          {problem ? <Text style={{ color: "#FF9D84", fontSize: 11, textAlign: "center" }}>{problem}</Text> : null}
        </View>
      </Animated.View>
    </View>
  );
}

function Action({ icon, label, onPress, strong = false, busy = false }: { icon: React.ReactNode; label: string; onPress: () => void; strong?: boolean; busy?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{ flex: 1, height: 70, borderRadius: 16, alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: strong ? CREAM : GLASS, borderWidth: strong ? 0 : 1, borderColor: GLASS_LINE }}
    >
      {busy ? <Spinner color={strong ? INK : "#fff"} /> : icon}
      <Text style={{ color: strong ? INK : "#fff", fontSize: 12, fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );
}

/** نافذةُ الموافقة (القاعدة ٥٠١): ما يُعرض، وأنّ الملفّ يبقى مغلقاً، وأنّ السحبَ متاح. */
function ConsentModal({ visible, busy, error, onAgree, onClose }: { visible: boolean; busy: boolean; error: string | null; onAgree: () => void; onClose: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="fade" supportedOrientations={ORIENTATIONS} onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(6,12,18,.6)", alignItems: "center", justifyContent: "center", padding: 22 }}>
        <Pressable onPress={() => {}} style={{ width: "100%", maxWidth: 420, borderRadius: 26, backgroundColor: "#FBF8F2", padding: 22, alignItems: "center" }}>
          <View style={{ width: 66, height: 66, borderRadius: 33, alignItems: "center", justifyContent: "center", backgroundColor: "#FCEFD2", borderWidth: 2, borderColor: "#F3DDA6" }}>
            <Text style={{ fontSize: 36, lineHeight: 44 }}>🌍</Text>
          </View>
          <Text style={{ color: INK, fontSize: 20, fontWeight: "800", marginTop: 12 }}>الظهور في اكتشف العالم</Text>
          <Text style={{ color: INK, fontSize: 14, textAlign: "center", lineHeight: 23, marginTop: 10 }}>
            عند تفعيل الظهور، ستتمكّن حسابات آثار البالغة والمؤهّلة من مشاهدة صورة العرض وصورة الغلاف والاسم والنبذة التعريفية.
          </Text>
          <Text style={{ color: INK, fontSize: 14, textAlign: "center", lineHeight: 23, marginTop: 8 }}>
            سيظلّ ملفك الشخصي مغلقاً، ولن تظهر لحظاتك أو تفاصيل حسابك الخاصة للآخرين.
          </Text>
          <Text style={{ color: MUTED, fontSize: 13, textAlign: "center", lineHeight: 21, marginTop: 8 }}>
            يمكنك إيقاف الظهور في أي وقت من إعدادات الخصوصية، دون التأثير على أصدقائك الحاليين.
          </Text>
          {error ? <Text style={{ color: colors.live, fontSize: 12.5, marginTop: 8, textAlign: "center" }}>{error}</Text> : null}
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={onAgree}
            style={{ alignSelf: "stretch", marginTop: 16, height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center", backgroundColor: "#1E2328" }}
          >
            {busy ? <Spinner color={AMBER} /> : <Text style={{ color: AMBER, fontSize: 15.5, fontWeight: "800" }}>موافق، أريد الظهور</Text>}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={{ alignSelf: "stretch", marginTop: 10, height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: "#C9A15A" }}
          >
            <Text style={{ color: INK, fontSize: 15.5, fontWeight: "800" }}>ليس الآن</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function ManageModal({ visible, busy, hidden, onOff, onClose }: { visible: boolean; busy: boolean; hidden: boolean; onOff: () => void; onClose: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="fade" supportedOrientations={ORIENTATIONS} onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(6,12,18,.6)", alignItems: "center", justifyContent: "center", padding: 22 }}>
        <Pressable onPress={() => {}} style={{ width: "100%", maxWidth: 420, borderRadius: 26, backgroundColor: "#FBF8F2", padding: 22, alignItems: "center" }}>
          <Text style={{ color: INK, fontSize: 19, fontWeight: "800" }}>{hidden ? "ظهورك موقوف من الإدارة" : "ظهورك مفعّل"}</Text>
          <Text style={{ color: MUTED, fontSize: 13.5, textAlign: "center", lineHeight: 22, marginTop: 8 }}>
            {hidden
              ? "لا يظهر حسابك في «اكتشف العالم» الآن، وتستطيع مواصلة تصفّح الآخرين. للاستفسار تواصل مع الدعم."
              : "يرى البالغون المؤهّلون صورتك وغلافك واسمك ونبذتك. إيقافُ الظهور يزيلك من النتائج فوراً، ولا يمسّ أصدقاءك ولا محادثاتك."}
          </Text>
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={onOff}
            style={{ alignSelf: "stretch", marginTop: 16, height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center", backgroundColor: "#1E2328" }}
          >
            {busy ? <Spinner color="#fff" /> : <Text style={{ color: "#fff", fontSize: 15.5, fontWeight: "800" }}>إيقاف الظهور</Text>}
          </Pressable>
          <Pressable accessibilityRole="button" onPress={onClose} style={{ alignSelf: "stretch", marginTop: 10, height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: "#C9A15A" }}>
            <Text style={{ color: INK, fontSize: 15.5, fontWeight: "800" }}>إغلاق</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
