import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, FlatList, Modal, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Text, TextInput } from "../components/type";
import { NameTag, type Tag } from "../components/name-tag";
import { Spinner } from "../components/spinner";
import { MediaImage } from "../components/media-image";
import { Avatar, type Charm, type Frame } from "../components/avatar";
import { Orbit, SceneGround } from "../components/login-scene";
import { BirthFields } from "../components/birth-fields";
import { PlusBanner, WorldGlobe } from "../components/world-globe";
import { ReportSheet } from "../components/report-sheet";
import { BackChevron } from "../components/screen-header";
import { BookmarkIcon, CheckIcon, FlagIcon, LockIcon, RankCrown, SlidersIcon, SparkIcon, UserIcon, UserPlusIcon } from "../components/icons";
import { api } from "../lib/api";
import { go } from "../lib/pane";
import { useContentWidth } from "../lib/pane";
import { ORIENTATIONS } from "../lib/stage";
import { useSession } from "../lib/session";
import { useInterestCatalog } from "../lib/interests";
import { askAgeRange } from "../lib/age-range";
import { colors } from "../theme/tokens";

/**
 * «اكتشف العالم» (القاعدة ٥٠١) — بطاقاتُ البالغين الذين وافقوا على الظهور: غلافٌ وصورةٌ واسمٌ
 * ونبذة، بعمودين. والضغطُ يقلب البطاقة إلى أربعة أزرار: عرض الملف، إضافة، رجوع، بلاغ. والملفُّ
 * يبقى مغلقاً — `/u/:id` يرسمه كذلك. والأهليّةُ يحكم بها الخادم في كلّ باب، والشاشةُ تقولها فقط.
 * وألوانُها ثابتةٌ لا تتبع الثيم: مشهدٌ له سماؤه كشاشة الدخول.
 */

type Access = "ok" | "needBirth" | "minor" | "review" | "suspended" | "banned";
type Correction = { state: "PENDING" | "APPROVED" | "REJECTED"; reason: string | null; createdAt: string; retryAt: string | null };
type State = {
  access: Access;
  plus?: boolean;
  on: boolean;
  hidden: boolean;
  hasBirth: boolean;
  correction?: Correction | null;
  consent: { version: string; text: string };
};
type Person = {
  id: string;
  name: string;
  bio: string | null;
  avatarMediaId: string | null;
  coverMediaId: string | null;
  coverX: number;
  coverY: number;
  sent: boolean;
  saved?: boolean;
  /** صديقٌ أصلاً (القاعدة ٥٢٢) — خادمٌ قديمٌ لا يرسله فلا يظهر صديقٌ أصلاً. */
  friend?: boolean;
  isPlus?: boolean;
  isLite?: boolean;
  tag?: Tag;
  frame?: Frame;
  charm?: Charm;
  /** مثبّتٌ من اللوحة — بناءُ المتجر القديم يرسمه «مثبّت». */
  pinned?: boolean;
  /** المركزُ اليدويّ من اللوحة (القاعدة ٥١٣): ١/٢/٣ تلبس تاجاً ذهبياً/فضياً/نحاسياً. ٠ أو غياب = لا مركز. */
  rank?: number;
};

/** معادنُ تاج المركز — ثابتةٌ لا تتبع الثيم. */
const RANK_METAL: Record<number, string> = { 1: "#EAB12E", 2: "#AEB4BB", 3: "#C8824E" };

const AMBER = "#F6B93B";
const CREAM = "#FBF1DC";
const CARD = "#F7F4EE";
const INK = "#16212B";
const MUTED = "#5E6670";
const GLASS = "rgba(255,255,255,.08)";
const GLASS_LINE = "rgba(255,255,255,.14)";
const GOLD = "#E0B04A";
const NOTE_MAX = 120;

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
  const myInterests = useSession((s) => s.me?.interests ?? []);
  const [seed, setSeed] = useState(() => String(Math.floor(Math.random() * 1e6)));
  const [consenting, setConsenting] = useState(false);
  const [managing, setManaging] = useState(false);
  const [reporting, setReporting] = useState<string | null>(null);
  const [plusAsk, setPlusAsk] = useState<string | null>(null);
  const [filtering, setFiltering] = useState(false);
  const [filter, setFilter] = useState<string[]>([]);
  const [savedView, setSavedView] = useState(false);
  // بطاقةٌ واحدةٌ مقلوبة: قلبُ غيرها يُعيدها (القاعدة ٥٠٧).
  const [flipped, setFlipped] = useState<string | null>(null);

  // يُسأل الخادمُ عند كلّ فتح: اشتراكٌ مُنح من اللوحة بعد آخر جلبٍ كان يُقرأ «غير مشترك» من الذاكرة.
  const state = useQuery({
    queryKey: ["world", "state"],
    queryFn: () => api<State>("/v1/world/state"),
    refetchOnMount: "always",
  });
  const sessionPlus = useSession((s) => Boolean(s.me?.isPlus));
  const meId = useSession((s) => s.me?.id ?? null);

  // نطاقُ العمر من آبل (القاعدة ٥١١): مرّةً كلَّ ستّة أشهر، بعد أن تُقرأ الحال — والخادمُ
  // يُغلق به ولا يفتح. ولا يُسأل من أُغلق الاكتشافُ عليه بغير العمر.
  const access = state.data?.access;
  useEffect(() => {
    if (!meId || !access || access === "suspended" || access === "banned" || access === "review") return;
    let live = true;
    askAgeRange(meId).then((wrote) => {
      if (wrote && live) void client.invalidateQueries({ queryKey: ["world"] });
    });
    return () => {
      live = false;
    };
  }, [meId, access === undefined, client]); // eslint-disable-line react-hooks/exhaustive-deps
  const ok = state.data?.access === "ok";
  // الخادمُ يحكم في كلّ باب؛ والشاشةُ تقرأ حالَه، وخادمٌ لا يرسل `plus` يُقرأ من الجلسة.
  const plus = state.data?.plus ?? sessionPlus;

  const filterKey = filter.join(",");
  const pages = useInfiniteQuery({
    queryKey: ["world", "list", seed, savedView ? "saved" : filterKey],
    enabled: ok,
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      savedView
        ? api<{ people: Person[]; next: number | null }>("/v1/world/saved")
        : api<{ people: Person[]; next: number | null }>(
            `/v1/world?offset=${pageParam}&seed=${seed}${filterKey ? `&interests=${encodeURIComponent(filterKey)}` : ""}`,
          ),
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

  // ما لمشتركي آثار+ يُضغط من الجميع، وغيرُ المشترك يُقال له لمن هو وأين يشترك (القاعدة ٥٠٢).
  const plusOnly = (what: string, run: () => void) => {
    if (plus) return run();
    // قبل «حصرياً لمشتركي آثار+» يُسأل الخادمُ والجلسةُ مرّةً: منحٌ من اللوحة قد سبق آخرَ جلب.
    void Promise.all([state.refetch(), refreshMe().catch(() => {})]).then(([fresh]) => {
      if (fresh.data?.plus || useSession.getState().me?.isPlus) run();
      else setPlusAsk(what);
    });
  };

  const gap = 12;
  const side = 16;
  // عددُ الأعمدة يتبع العرض: عمودان على الهاتف، وحتى ستّة على الشاشة العريضة
  // (الأفقيّ، والآيباد، والآيفون القابل للطيّ مفتوحاً) فلا تكبر البطاقات.
  const cols = Math.max(2, Math.min(6, Math.round((width - side * 2 + gap) / (176 + gap))));
  const cardWidth = Math.floor((width - side * 2 - gap * (cols - 1)) / cols);
  const shown = state.data?.on;


  /**
   * الرأسُ (القاعدة ٥٠٤ — الاقتراح C): العنوانُ والسطران في طرف البداية والكرةُ تدور في الطرف الآخر،
   * ثمّ «أظهرني» بعرض الرأس، ثمّ الشريطُ الذهبيّ.
   */
  const header = (
    <View style={{ paddingHorizontal: side }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: "#fff", fontSize: 24, fontWeight: "800", lineHeight: 32 }}>اكتشف العالم</Text>
          <Text style={{ color: "rgba(255,255,255,.78)", fontSize: 13.5, marginTop: 4, lineHeight: 21 }}>
            تعرّف على أشخاص جدد من حول العالم
          </Text>
          {ok ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8 }}>
              <LockIcon size={12} color="rgba(255,255,255,.6)" />
              <Text style={{ color: "rgba(255,255,255,.6)", fontSize: 11.5, flex: 1 }}>ظهورك اختياري، وملفك يظل مغلقاً</Text>
            </View>
          ) : null}
        </View>
        <WorldGlobe size={104} />
      </View>
      {ok ? <PlusBanner plus={plus} onPress={() => router.push("/subscribe" as never)} /> : null}
    </View>
  );

  /** «أظهرني» وما تحته يثبت فوق القائمة، والبطاقاتُ تمرّ تحته (القاعدة ٥١٣). */
  const pinBar = (
    <View style={{ paddingHorizontal: side, paddingBottom: 14 }}>
      {ok ? (
        <>
          <Pressable
            accessibilityRole="button"
            onPress={() => (shown ? setManaging(true) : setConsenting(true))}
            style={{
              marginTop: 12,
              alignSelf: "stretch",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              height: 48,
              borderRadius: 24,
              backgroundColor: shown ? GLASS : CREAM,
              borderWidth: shown ? 1 : 0,
              borderColor: GLASS_LINE,
            }}
          >
            {shown ? <CheckIcon size={16} color={AMBER} /> : <UserPlusIcon size={18} color={INK} />}
            <Text style={{ color: shown ? "#fff" : INK, fontSize: 15, fontWeight: "800" }}>
              {shown ? (state.data?.hidden ? "ظهورك موقوف من الإدارة" : "ظهورك مفعّل") : "أظهرني في اكتشف العالم"}
            </Text>
          </Pressable>
          {savedView || filter.length ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setSavedView(false);
                setFilter([]);
              }}
              style={{ marginTop: 10, alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 6, height: 30, paddingHorizontal: 12, borderRadius: 15, backgroundColor: GLASS, borderWidth: 1, borderColor: GLASS_LINE }}
            >
              <Text style={{ color: "#fff", fontSize: 12, fontWeight: "700" }}>
                {savedView ? "المحفوظون" : `تصفية بـ${filter.length} اهتمام`}
              </Text>
              <Text style={{ color: AMBER, fontSize: 12, fontWeight: "700" }}>· عرض الكل</Text>
            </Pressable>
          ) : null}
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
        <Text style={{ color: "#fff", fontSize: 18, fontWeight: "800" }}>{ok ? "" : "اكتشف العالم"}</Text>
        {ok ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Pressable
              accessibilityLabel="المحفوظون"
              onPress={() => plusOnly("الحسابات المحفوظة", () => setSavedView((was) => !was))}
              hitSlop={8}
              style={{ width: 38, height: 40, alignItems: "center", justifyContent: "center" }}
            >
              <BookmarkIcon size={21} color={savedView ? AMBER : "#fff"} filled={savedView} />
            </Pressable>
            <Pressable
              accessibilityLabel="تصفية بالاهتمامات"
              onPress={() => plusOnly("تصفية الاكتشاف بالاهتمامات", () => setFiltering(true))}
              hitSlop={8}
              style={{ width: 38, height: 40, alignItems: "center", justifyContent: "center" }}
            >
              <SlidersIcon size={21} color={filter.length ? AMBER : "#fff"} />
            </Pressable>
          </View>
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
        <Gate {...BLOCKED[state.data.access]}>
          {state.data.access === "minor" || state.data.access === "review" ? (
            <CorrectionBox
              correction={state.data.correction ?? null}
              onDone={(next) => client.setQueryData(["world", "state"], next)}
            />
          ) : null}
        </Gate>
      ) : (
        <View style={{ flex: 1 }}>
          {/* الرأسُ ثابتٌ كلُّه — العنوانُ والكرةُ والشريطُ و«أظهرني» — والبطاقاتُ تمرّ تحت الزرّ (القاعدة ٥١٣). */}
          {header}
          {pinBar}
          <View style={{ flex: 1, overflow: "hidden" }}>
          <FlatList
            data={people}
            key={cols}
            keyExtractor={(p) => p.id}
            numColumns={cols}
            columnWrapperStyle={{ gap, paddingHorizontal: side }}
            contentContainerStyle={{ gap, paddingBottom: insets.bottom + 30 }}
            ListHeaderComponent={<View style={{ height: 2 }} />}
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
                  {savedView
                    ? "لم تحفظ أحداً بعد — اقلب البطاقة واضغط «حفظ»."
                    : filter.length
                      ? "لا أحد بهذه الاهتمامات الآن — جرّب غيرها."
                      : "لا أحد هنا بعد — كن أوّل من يظهر."}
                </Text>
              )
            }
            ListFooterComponent={pages.isFetchingNextPage ? <Spinner color="#fff" style={{ marginTop: 12 }} /> : undefined}
            renderItem={({ item }) => (
              <FlipCard
                person={item}
                width={cardWidth}
                plus={plus}
                flipped={flipped === item.id}
                onFlip={(on) => setFlipped(on ? item.id : null)}
                onProfile={() => go(router, `/u/${item.id}`)}
                onReport={() => setReporting(item.id)}
                onPlusOnly={(what) => setPlusAsk(what)}
              />
            )}
          />
          </View>
        </View>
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
      <PlusOnlyModal
        what={plusAsk}
        onClose={() => setPlusAsk(null)}
        onSubscribe={() => {
          setPlusAsk(null);
          router.push("/subscribe" as never);
        }}
      />
      <FilterModal
        visible={filtering}
        initial={filter}
        mine={myInterests}
        onClose={() => setFiltering(false)}
        onApply={(next) => {
          setFiltering(false);
          setSavedView(false);
          setFilter(next);
        }}
      />
      {reporting ? <ReportSheet target="USER" targetId={reporting} onClose={() => setReporting(null)} /> : null}
    </View>
  );
}

/** ٢٠٦ مربّعُ المدار في شاشة الدخول؛ هنا ثلاثةُ أخماسه — الشاشةُ للبطاقات لا للمدار. */
function Gate({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) {
  return (
    <View style={{ flex: 1, alignItems: "center", paddingHorizontal: 30, paddingTop: 10 }}>
      <Orbit enter={false} center={<Text style={{ fontSize: 58, lineHeight: 70 }}>🌍</Text>} />
      <Text style={{ color: "#fff", fontSize: 20, fontWeight: "800", marginTop: 14, textAlign: "center" }}>{title}</Text>
      <Text style={{ color: "rgba(255,255,255,.75)", fontSize: 14, marginTop: 8, textAlign: "center", lineHeight: 23 }}>{body}</Text>
      {children}
    </View>
  );
}

/**
 * طلبُ تصحيح تاريخ الميلاد (القاعدة ٥٠٣) لمن أغلقه عمرُه أو عُلّم للمراجعة: التاريخُ الصحيح وسببُه،
 * ويحسمه المشرف من اللوحة. وما دام معلّقاً يُقال ذلك، والرفضُ يُقال بسببه ومتى يُطلب ثانيةً.
 */
function CorrectionBox({ correction, onDone }: { correction: Correction | null; onDone: (state: State) => void }) {
  const [open, setOpen] = useState(false);
  const [birth, setBirth] = useState("");
  const [note, setNote] = useState("");
  const send = useMutation({
    mutationFn: () =>
      api<State>("/v1/me/birth/correction", { method: "POST", body: JSON.stringify({ date: birth, note: note.trim() }) }),
    onSuccess: (next) => {
      setOpen(false);
      onDone(next);
    },
  });

  const pending = correction?.state === "PENDING";
  const waiting = Boolean(correction?.retryAt);
  return (
    <View style={{ alignSelf: "stretch", marginTop: 18, alignItems: "center", gap: 8 }}>
      {pending ? (
        <View style={{ alignSelf: "stretch", padding: 14, borderRadius: 18, backgroundColor: GLASS, borderWidth: 1, borderColor: GLASS_LINE }}>
          <Text style={{ color: AMBER, fontSize: 14.5, fontWeight: "800", textAlign: "center" }}>طلب التصحيح قيد المراجعة</Text>
          <Text style={{ color: "rgba(255,255,255,.7)", fontSize: 12.5, textAlign: "center", marginTop: 4, lineHeight: 20 }}>
            ستراجعه الإدارة، ويتغيّر هذا الباب حين يُحسم.
          </Text>
        </View>
      ) : (
        <>
          {correction?.state === "REJECTED" ? (
            <Text style={{ color: "rgba(255,255,255,.75)", fontSize: 12.5, textAlign: "center", lineHeight: 20 }}>
              رُفض طلبك الأخير{correction.reason ? `: ${correction.reason}` : ""}
              {waiting ? " — يمكنك تقديم طلب جديد بعد أسبوع من الرفض." : ""}
            </Text>
          ) : null}
          <Pressable
            accessibilityRole="button"
            disabled={waiting}
            onPress={() => setOpen(true)}
            style={{ height: 46, paddingHorizontal: 22, borderRadius: 23, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: GLASS_LINE, opacity: waiting ? 0.45 : 1 }}
          >
            <Text style={{ color: "#fff", fontSize: 14.5, fontWeight: "800" }}>تاريخ ميلادي خطأ؟ اطلب تصحيحه</Text>
          </Pressable>
        </>
      )}

      <Modal visible={open} transparent animationType="fade" supportedOrientations={ORIENTATIONS} onRequestClose={() => setOpen(false)}>
        <Pressable onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: "rgba(6,12,18,.6)", alignItems: "center", justifyContent: "center", padding: 22 }}>
          <Pressable onPress={() => {}} style={{ width: "100%", maxWidth: 420, borderRadius: 26, backgroundColor: "#FBF8F2", padding: 20, gap: 12 }}>
            <Text style={{ color: INK, fontSize: 19, fontWeight: "800", textAlign: "center" }}>تصحيح تاريخ الميلاد</Text>
            <Text style={{ color: MUTED, fontSize: 13, textAlign: "center", lineHeight: 21 }}>
              تراجعه الإدارة قبل أن يُعتمد، وقد تطلب منك ما يثبته عبر الدعم. والتاريخ لا يظهر لأحد.
            </Text>
            <BirthFields
              onChange={setBirth}
              labelColor={MUTED}
              placeholderColor="#9AA0A6"
              fieldStyle={{ height: 48, borderRadius: 12, paddingHorizontal: 10, fontSize: 15.5, color: INK, backgroundColor: "#EFE9DD" }}
            />
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder="ما الخطأ؟ مثلاً: اخترت السنة خطأً"
              placeholderTextColor="#9AA0A6"
              multiline
              maxLength={300}
              style={{ minHeight: 76, borderRadius: 12, padding: 12, fontSize: 15, color: INK, backgroundColor: "#EFE9DD", textAlignVertical: "top" }}
            />
            {send.error instanceof Error ? <Text style={{ color: colors.live, fontSize: 12.5, textAlign: "center" }}>{send.error.message}</Text> : null}
            <Pressable
              accessibilityRole="button"
              disabled={!birth || note.trim().length < 5 || send.isPending}
              onPress={() => send.mutate()}
              style={{ height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center", backgroundColor: "#1E2328", opacity: birth && note.trim().length >= 5 ? 1 : 0.45 }}
            >
              {send.isPending ? <Spinner color={AMBER} /> : <Text style={{ color: AMBER, fontSize: 15.5, fontWeight: "800" }}>أرسل الطلب</Text>}
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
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

/**
 * البطاقةُ تنقلب بحركةٍ ثلاثيّة: الوجهُ للتعريف وتحت نبذته «إضافة» و«المزيد»، والمزيدُ يقلبها إلى
 * عرض الملف والحفظ والبلاغ والرجوع (القاعدة ٥٢٢) — **بقرار المالك**: الإضافةُ لا تحتاج قلباً.
 * **ومشتركُ آثار+ بإطارٍ ذهبيّ وتاجٍ** فوق شارته ووسمه بجانب اسمه (القاعدة ٥٠٢).
 */
function FlipCard({
  person,
  width,
  plus,
  flipped,
  onFlip,
  onProfile,
  onReport,
  onPlusOnly,
}: {
  person: Person;
  width: number;
  plus: boolean;
  flipped: boolean;
  onFlip: (on: boolean) => void;
  onProfile: () => void;
  onReport: () => void;
  onPlusOnly: (what: string) => void;
}) {
  const flip = useRef(new Animated.Value(0)).current;
  const [sent, setSent] = useState(person.sent);
  const [saved, setSaved] = useState(Boolean(person.saved));
  const [problem, setProblem] = useState<string | null>(null);
  const [noting, setNoting] = useState(false);
  const add = useMutation({
    mutationFn: (note?: string) =>
      api<{ status: string }>(`/v1/world/${person.id}/add`, { method: "POST", body: JSON.stringify(note ? { note } : {}) }),
    onSuccess: () => {
      setSent(true);
      setNoting(false);
    },
    onError: (error) => setProblem(error instanceof Error ? error.message : "تعذّرت الإضافة"),
  });
  const save = useMutation({
    mutationFn: (on: boolean) => api<{ saved: boolean }>(`/v1/world/${person.id}/save`, { method: "PUT", body: JSON.stringify({ on }) }),
    onSuccess: (res) => setSaved(res.saved),
    onError: (error) => setProblem(error instanceof Error ? error.message : "تعذّر الحفظ"),
  });

  // القلبُ بيد الشاشة لا البطاقة: بطاقةٌ تُقلب تُرجع ما قبلها.
  const back = flipped;
  useEffect(() => {
    Animated.timing(flip, { toValue: flipped ? 1 : 0, duration: 420, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }).start();
  }, [flip, flipped]);
  const turn = onFlip;
  const front = useMemo(() => flip.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] }), [flip]);
  const rear = useMemo(() => flip.interpolate({ inputRange: [0, 1], outputRange: ["180deg", "360deg"] }), [flip]);

  // أطولُ قليلاً من ١٫٥ ليتّسع صفُّ «إضافة» و«المزيد» تحت النبذة (القاعدة ٥٢٢).
  const height = Math.round(width * 1.62);
  const cover = Math.round(width * 0.62);
  const face = Math.round(width * 0.44);
  const gold = Boolean(person.isPlus);
  const shell = {
    position: "absolute" as const,
    inset: 0,
    borderRadius: 20,
    overflow: "hidden" as const,
    backfaceVisibility: "hidden" as const,
    backgroundColor: CARD,
    borderWidth: gold ? 2.5 : 1,
    borderColor: gold ? GOLD : "rgba(255,255,255,.5)",
  };

  const onAdd = () => {
    if (sent || add.isPending) return;
    setProblem(null);
    if (plus) setNoting(true);
    else add.mutate(undefined);
  };

  return (
    <View style={{ width, height }}>
      <Animated.View pointerEvents={back ? "none" : "auto"} style={[shell, { transform: [{ perspective: 900 }, { rotateY: front }] }]}>
        <View style={{ flex: 1 }}>
          <View style={{ height: cover, backgroundColor: "#2a3a46" }}>
            {person.coverMediaId ? (
              <MediaImage mediaId={person.coverMediaId} position={{ x: person.coverX, y: person.coverY }} style={{ width: "100%", height: "100%" }} />
            ) : null}
          </View>
          <View style={{ alignItems: "center", marginTop: -face / 2, paddingHorizontal: 8 }}>
            {person.frame ? (
              <Avatar name={person.name} size={face} mediaId={person.avatarMediaId} frame={person.frame} charm={person.charm} />
            ) : (
              <View style={{ borderRadius: face, borderWidth: 3, borderColor: gold ? GOLD : CARD }}>
                <Avatar name={person.name} size={face} mediaId={person.avatarMediaId} charm={person.charm} />
              </View>
            )}
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, marginTop: 6, maxWidth: "100%" }}>
              <Text numberOfLines={1} style={{ flexShrink: 1, color: INK, fontSize: 15, fontWeight: "800" }}>
                {person.name}
              </Text>
              <NameTag isPlus={person.isPlus} isLite={person.isLite} tag={person.tag} size={10} userId={person.id} />
            </View>
            {person.bio ? (
              <Text numberOfLines={2} style={{ color: MUTED, fontSize: 12, marginTop: 4, textAlign: "center", lineHeight: 18 }}>
                {person.bio}
              </Text>
            ) : null}
          </View>
          {/* «إضافة» و«المزيد» في أسفل الوجه — مكانُهما واحدٌ مهما طالت النبذة. */}
          <View style={{ position: "absolute", left: 8, right: 8, bottom: 8, flexDirection: "row", gap: 6 }}>
            <Pill
              strong={!sent && !person.friend}
              busy={add.isPending}
              label={person.friend ? "صديقك" : sent ? "أُرسل" : "إضافة"}
              icon={person.friend || sent ? <CheckIcon size={14} color="#B7791F" /> : <UserPlusIcon size={14} color="#fff" />}
              onPress={person.friend ? onProfile : onAdd}
            />
            <Pill label="المزيد" onPress={() => turn(true)} />
          </View>
        </View>
      </Animated.View>

      <Animated.View pointerEvents={back ? "auto" : "none"} style={[shell, { backgroundColor: "#13222D", borderColor: gold ? GOLD : GLASS_LINE, transform: [{ perspective: 900 }, { rotateY: rear }] }]}>
        <View style={{ flex: 1, padding: 10, justifyContent: "center", gap: 8 }}>
          <Text numberOfLines={1} style={{ color: "#fff", fontSize: 15, fontWeight: "800", textAlign: "center", marginBottom: 2 }}>
            {person.name}
          </Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Action icon={<UserIcon size={20} color="#fff" />} label="عرض الملف" onPress={onProfile} />
            <Action
              icon={<BookmarkIcon size={20} color={saved ? AMBER : "#fff"} filled={saved} />}
              label={saved ? "محفوظ" : "حفظ"}
              busy={save.isPending}
              onPress={() => {
                if (save.isPending) return;
                setProblem(null);
                if (!plus && !saved) onPlusOnly("حفظ الحسابات");
                else save.mutate(!saved);
              }}
            />
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Action icon={<FlagIcon size={19} color="#FF9D84" />} label="بلاغ" onPress={onReport} />
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => turn(false)}
            style={{ height: 40, borderRadius: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: GLASS, borderWidth: 1, borderColor: GLASS_LINE }}
          >
            <BackChevron color="#fff" />
            <Text style={{ color: "#fff", fontSize: 12.5, fontWeight: "700" }}>رجوع</Text>
          </Pressable>
          {problem ? <Text style={{ color: "#FF9D84", fontSize: 11, textAlign: "center" }}>{problem}</Text> : null}
        </View>
      </Animated.View>

      {!back && person.rank && person.rank <= 3 ? (
        // خارج الصندوق المقصوص (البطاقة `overflow:hidden`) فلا يُقصّ: أكثرُه فوق الحافّة،
        // ومائلٌ كأنّه ملبوسٌ على ركن البطاقة.
        <View pointerEvents="none" style={{ position: "absolute", top: -18, right: 10, zIndex: 10, transform: [{ rotate: "16deg" }] }}>
          <RankCrown size={38} metal={RANK_METAL[person.rank]} />
        </View>
      ) : null}

      <NoteModal
        visible={noting}
        name={person.name}
        busy={add.isPending}
        error={noting ? problem : null}
        onClose={() => setNoting(false)}
        onSend={(note) => add.mutate(note || undefined)}
      />
    </View>
  );
}

/** زرُّ وجه البطاقة: صغيرٌ يتّسع لعمودٍ من ستّة (القاعدة ٥٢٢). */
function Pill({ icon, label, onPress, strong = false, busy = false }: { icon?: React.ReactNode; label: string; onPress: () => void; strong?: boolean; busy?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{ flex: 1, height: 34, borderRadius: 17, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, backgroundColor: strong ? INK : "rgba(30,35,40,.06)", borderWidth: strong ? 0 : 1, borderColor: "rgba(30,35,40,.14)" }}
    >
      {busy ? <Spinner size="small" color={strong ? "#fff" : INK} /> : icon}
      <Text numberOfLines={1} style={{ color: strong ? "#fff" : INK, fontSize: 12, fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );
}

function Action({ icon, label, onPress, strong = false, busy = false }: { icon: React.ReactNode; label: string; onPress: () => void; strong?: boolean; busy?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{ flex: 1, height: 62, borderRadius: 16, alignItems: "center", justifyContent: "center", gap: 5, backgroundColor: strong ? CREAM : GLASS, borderWidth: strong ? 0 : 1, borderColor: GLASS_LINE }}
    >
      {busy ? <Spinner color={strong ? INK : "#fff"} /> : icon}
      <Text style={{ color: strong ? INK : "#fff", fontSize: 12, fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );
}

function Panel({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: React.ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType="fade" supportedOrientations={ORIENTATIONS} onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(6,12,18,.6)", alignItems: "center", justifyContent: "center", padding: 22 }}>
        <Pressable onPress={() => {}} style={{ width: "100%", maxWidth: 420, maxHeight: "82%", borderRadius: 26, backgroundColor: "#FBF8F2", padding: 22, alignItems: "center" }}>
          {children}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** ما لمشتركي آثار+ وحدهم: نافذةٌ تقول لمن هو، وبابُ الاشتراك (القاعدة ٥٠٢). */
function PlusOnlyModal({ what, onClose, onSubscribe }: { what: string | null; onClose: () => void; onSubscribe: () => void }) {
  return (
    <Panel visible={what !== null} onClose={onClose}>
      <View style={{ width: 62, height: 62, borderRadius: 31, alignItems: "center", justifyContent: "center", backgroundColor: "#FCEFD2", borderWidth: 2, borderColor: "#F3DDA6" }}>
        <SparkIcon size={28} color="#C98A12" />
      </View>
      <Text style={{ color: INK, fontSize: 19, fontWeight: "800", marginTop: 12, textAlign: "center" }}>حصرياً لمشتركي آثار+</Text>
      <Text style={{ color: MUTED, fontSize: 14, textAlign: "center", lineHeight: 23, marginTop: 8 }}>
        {what ? `«${what}» ميزةٌ لمشتركي آثار+.` : ""} اشترك لتظهر لأشخاص أكثر، وتصفّي الاكتشاف باهتماماتك، وتحفظ من لفت انتباهك، وترفق رسالة تعريف مع طلبك.
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={onSubscribe}
        style={{ alignSelf: "stretch", marginTop: 16, height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center", backgroundColor: "#1E2328" }}
      >
        <Text style={{ color: AMBER, fontSize: 15.5, fontWeight: "800" }}>زيارة صفحة الاشتراك</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={onClose} style={{ alignSelf: "stretch", marginTop: 10, height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: "#C9A15A" }}>
        <Text style={{ color: INK, fontSize: 15.5, fontWeight: "800" }}>ليس الآن</Text>
      </Pressable>
    </Panel>
  );
}

/** التصفيةُ بالاهتمامات (القاعدة ٥٠٢): قائمةُ اللوحة بتصنيفاتها، و«اهتماماتي» تختار ما اختاره صاحبُها. */
function FilterModal({
  visible,
  initial,
  mine,
  onClose,
  onApply,
}: {
  visible: boolean;
  initial: string[];
  mine: string[];
  onClose: () => void;
  onApply: (ids: string[]) => void;
}) {
  const { groups, index } = useInterestCatalog();
  const [picked, setPicked] = useState<string[]>(initial);
  const known = mine.filter((id) => index.has(id));
  const toggle = (id: string) => setPicked((was) => (was.includes(id) ? was.filter((v) => v !== id) : was.length >= 25 ? was : [...was, id]));

  return (
    <Panel visible={visible} onClose={onClose}>
      <Text style={{ color: INK, fontSize: 18, fontWeight: "800" }}>تصفية بالاهتمامات</Text>
      <Text style={{ color: MUTED, fontSize: 12.5, textAlign: "center", marginTop: 4 }}>يظهر من يشاركك واحداً منها على الأقل، والأقرب أولاً</Text>
      {known.length ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setPicked(known.slice(0, 25))}
          style={{ marginTop: 10, height: 34, paddingHorizontal: 14, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: "#FCEFD2" }}
        >
          <Text style={{ color: "#8A5A00", fontSize: 13, fontWeight: "800" }}>مقاربة لاهتماماتي</Text>
        </Pressable>
      ) : null}
      <ScrollView style={{ alignSelf: "stretch", marginTop: 12 }} contentContainerStyle={{ gap: 12 }}>
        {groups.map((group) => (
          <View key={group.id} style={{ gap: 6 }}>
            <Text style={{ color: INK, fontSize: 13, fontWeight: "800" }}>
              {group.emoji} {group.label}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {group.items.map((item) => {
                const on = picked.includes(item.id);
                return (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    onPress={() => toggle(item.id)}
                    style={{ height: 32, paddingHorizontal: 12, borderRadius: 16, justifyContent: "center", backgroundColor: on ? "#16212B" : "#EFE9DD" }}
                  >
                    <Text style={{ color: on ? AMBER : INK, fontSize: 12.5, fontWeight: on ? "800" : "600" }}>{item.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
      </ScrollView>
      <View style={{ flexDirection: "row", gap: 8, alignSelf: "stretch", marginTop: 14 }}>
        <Pressable
          accessibilityRole="button"
          onPress={() => onApply(picked)}
          style={{ flex: 1, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: "#1E2328" }}
        >
          <Text style={{ color: AMBER, fontSize: 15, fontWeight: "800" }}>{picked.length ? "طبّق التصفية" : "عرض الكل"}</Text>
        </Pressable>
        {picked.length ? (
          <Pressable accessibilityRole="button" onPress={() => setPicked([])} style={{ height: 48, paddingHorizontal: 16, borderRadius: 24, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: "#C9A15A" }}>
            <Text style={{ color: INK, fontSize: 14, fontWeight: "800" }}>مسح</Text>
          </Pressable>
        ) : null}
      </View>
    </Panel>
  );
}

/** رسالةُ التعريف مع الطلب (القاعدة ٥٠٢) — اختياريّة، و«أرسل بلا رسالة» بابٌ ظاهر. */
function NoteModal({
  visible,
  name,
  busy,
  error,
  onClose,
  onSend,
}: {
  visible: boolean;
  name: string;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSend: (note: string) => void;
}) {
  const [note, setNote] = useState("");
  return (
    <Panel visible={visible} onClose={onClose}>
      <Text style={{ color: INK, fontSize: 18, fontWeight: "800", textAlign: "center" }}>رسالة تعريف إلى {name}</Text>
      <Text style={{ color: MUTED, fontSize: 12.5, textAlign: "center", marginTop: 4 }}>تصل مع طلب الصداقة — اختيارية</Text>
      <TextInput
        value={note}
        onChangeText={(text) => setNote(text.slice(0, NOTE_MAX))}
        placeholder="مرحباً! لفتتني نبذتك…"
        placeholderTextColor="#9A9FA6"
        multiline
        maxLength={NOTE_MAX}
        style={{ alignSelf: "stretch", marginTop: 12, minHeight: 90, borderRadius: 14, padding: 12, fontSize: 14.5, color: INK, backgroundColor: "#EFE9DD", textAlignVertical: "top" }}
      />
      <Text style={{ alignSelf: "stretch", color: MUTED, fontSize: 11, marginTop: 4 }}>{NOTE_MAX - note.length}</Text>
      {error ? <Text style={{ color: colors.live, fontSize: 12.5, marginTop: 6, textAlign: "center" }}>{error}</Text> : null}
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={() => onSend(note.trim())}
        style={{ alignSelf: "stretch", marginTop: 12, height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center", backgroundColor: "#1E2328" }}
      >
        {busy ? <Spinner color={AMBER} /> : <Text style={{ color: AMBER, fontSize: 15.5, fontWeight: "800" }}>{note.trim() ? "أرسل الطلب مع الرسالة" : "أرسل الطلب بلا رسالة"}</Text>}
      </Pressable>
      <Pressable accessibilityRole="button" onPress={onClose} style={{ alignSelf: "stretch", marginTop: 10, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ color: MUTED, fontSize: 14.5, fontWeight: "700" }}>إلغاء</Text>
      </Pressable>
    </Panel>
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
