import { Spinner } from "../../components/spinner";
import { chatRefused } from "../../lib/dm-closed";
import { useEffect, useState } from "react";
import { usePullLogo } from "../../components/logo-refresh";
import { useBarSpace } from "../../components/glass-bar";
import { scrolled } from "../../lib/scrolled";
import { markSeen } from "../../lib/seen";
import { View, Pressable, Animated } from "react-native";
import { Text } from "../../components/type";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ProfileHead } from "../../components/profile-head";
import { SharedInterests, type FriendInterests } from "../../components/interests-sheet";
import { GamesLine } from "../../components/game-stats-sheet";
import { COVER_HEIGHT, CoverLayer, StretchCover, useStretch } from "../../components/cover";
import { playRefresh } from "../../lib/sound";
import { MediaImage } from "../../components/media-image";
import { MomentCard } from "../../components/moment-card";
import { ScreenHeader } from "../../components/screen-header";
import { GiftButton } from "../../components/gift-sheet";
import { BellPlusIcon, MessageIcon, StarIcon, WithIcon } from "../../components/icons";
import { DEV_FEATURES } from "../../lib/dev-features";
import { api } from "../../lib/api";
import { keys, usePagedMoments, useRings, useTogether, type Moment } from "../../lib/queries";
import { showToast } from "../../components/accounts-sheet";
import { ar } from "../../lib/format";
import { Spot } from "../../components/spot";
import { tourSignal } from "../../components/tour";
import { useSession } from "../../lib/session";
import { useStatusNotes } from "../../lib/status-notes";
import { colors } from "../../theme/tokens";
import { useScrollLock } from "../../lib/scroll-lock";
import { go, useRouteId, useReplace, useEdgePad } from "../../lib/pane";
import { LIST_WINDOW } from "../../lib/list-window";

type Person = {
  id: string;
  memberNo: number;
  name: string;
  handle: string | null;
  city: string | null;
  bio: string | null;
  isPlus: boolean;
  /** حسابٌ مفتوح: يُقرأ ويُضاف بلا صديقٍ مشترك (القاعدة ٣٢ب). */
  isOpen?: boolean;
  createdAt: string;
  avatarMediaId: string | null;
  coverMediaId: string | null;
  coverX?: number;
  coverY?: number;
  coverZoom?: number;
  /** الثيمُ الملبوس — غلافُه يُرسم خلف غلافه (القاعدة ٢٨٨). */
  background?: { coverMediaId?: string | null } | null;
  /* الصنف الملبوس كاملاً: نافذةُ الصورة تعرض اسمه وسعره وتبيعه. */
  frame: {
    id: string;
    name: string;
    kind: string;
    spec: string;
    mediaId: string | null;
    priceCoins: number;
    plusOnly: boolean;
  } | null;
  charm: {
    id: string;
    name: string;
    kind: string;
    spec: string;
    mediaId: string | null;
    priceCoins: number;
    plusOnly: boolean;
  } | null;
  tag: { name: string; bg: string; fg: string } | null;
};

/**
 * ملفّ صديق.
 *
 * والشعار يبقى في الرأس ثم يأتي الاسم: كان الاسم يحلّ محلّ الشعار فتبدو
 * كل صفحةٍ تطبيقاً آخر.
 */
/*
  الشاشةُ تُبنى من جديد لكل ملفّ: هي شاشةٌ واحدة في مكدّس التبويبات
  تتبدّل معاملُها ولا تُفكّ، فكانت حالةُ «أُرسل الطلب» لملفٍّ تبقى على
  الملفّ التالي فيتعطّل زرُّ «أضفه» حتى يُغلق التطبيق.
*/
export default function ProfileScreen() {
  const id = useRouteId();
  // رابطُ المشاركة (`/u/<رقم العضوية>`) يفتح هذه الشاشة برقمٍ لا بمعرّف
  // (القاعدة ٢٢٥) — يُحلّ إلى المعرّف ثمّ يُستبدل المسار.
  if (/^\d+$/.test(id ?? "")) return <ByNumber memberNo={id} />;
  return <Profile key={id} />;
}

function ByNumber({ memberNo }: { memberNo: string }) {
  const replace = useReplace();
  const found = useQuery({
    queryKey: ["user-by-number", memberNo],
    queryFn: () => api<{ id: string }>(`/v1/users/no/${memberNo}`),
    retry: false,
  });
  const target = found.data?.id;
  useEffect(() => {
    if (target) replace(`/u/${target}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.ground, alignItems: "center", justifyContent: "center", gap: 10 }}>
      {found.isError ? (
        <Text style={{ color: colors.groundInk, fontSize: 13 }}>لا يوجد هذا الحساب</Text>
      ) : (
        <Spinner color={colors.muted} />
      )}
    </SafeAreaView>
  );
}

function Profile() {
  // المحتوى يمرّ تحت الشريط الزجاجيّ، وآخرُه يُقرأ فوقه (القاعدة ٢٢٨).
  const barSpace = useBarSpace();
  const listPad = useEdgePad(20);
  // النوتُ فوق الصورة (القاعدة ٢٦٩).
  const statusNotes = useStatusNotes();
  const me = useSession((state) => state.me);
  const client = useQueryClient();
  const router = useRouter();
  const id = useRouteId();

  const person = useQuery({
    queryKey: keys.user(id),
    queryFn: () =>
      api<{
        person: Person;
        friend: boolean;
        follower?: boolean;
        owned: string[];
        interests?: FriendInterests;
        pending?: { id: string; requesterId: string } | null;
      }>(`/v1/users/${id}`),
  });

  /** إضافةُ حسابٍ مفتوح: طلبُ الإضافة نفسه. */
  const add = useMutation({
    mutationFn: () => api<{ status: "PENDING" | "ACCEPTED" }>(`/v1/circle/${id}/request`, { method: "POST" }),
    // الحسابُ المفتوح يقبل في الحال (القاعدة ٢٢١): يُعاد جلبُ الملفّ فتظهر لحظاتُه.
    onSuccess: (row) => {
      // الجولةُ تنتظر هذه الإضافة لتمضي (القاعدة ٣٢٦).
      tourSignal("friend.added");
      if (row?.status === "ACCEPTED") {
        void person.refetch();
        void moments.refetch();
        void client.invalidateQueries({ queryKey: keys.circle });
      } else if (me) {
        // الطلبُ في ذاكرة الملفّ نفسه (القاعدة ٣٧٩): من خرج ورجع في اللحظة يُرسم من الذاكرة
        // قبل أن يصل الجلب — وكانت تقول «أضفه» كأنّه لم يُضغط.
        client.setQueryData(keys.user(id), (old: typeof person.data) =>
          old ? { ...old, pending: { id: "local", requesterId: me.id } } : old,
        );
        void client.invalidateQueries({ queryKey: keys.user(id) });
      }
    },
  });

  /**
   * رفضُ طلبه من ملفّه (القاعدة ٤٤٩): بالرفض يُغلق بابُ لحظاته فيُعاد الملفُّ مقفولاً. والقبولُ
   * «اقبل طلبه» — طلبٌ مقابلٌ يُقبل بنفسه (القاعدة ٢٨٠).
   */
  const reject = useMutation({
    mutationFn: (requestId: string) => api(`/v1/circle/requests/${requestId}/ignore`, { method: "POST" }),
    onSettled: () => {
      void person.refetch();
      void moments.refetch();
      void client.invalidateQueries({ queryKey: keys.circle });
    },
  });

  /** المحادثة تُفتح من هنا: تُنشأ إن لم تكن، ثم نذهب إليها. */
  const talk = useMutation({
    mutationFn: () => api<{ id: string }>(`/v1/dm/with/${id}`, { method: "POST" }),
    onSuccess: (row) => go(router, `/dm/${row.id}` as never),
    onError: (problem) => chatRefused(problem, person.data?.person.avatarMediaId ?? null),
  });
  /*
    الإشراف: بطاقةُ من ليس في دائرتك تُفتح بلا لحظات (القاعدة ٢٠)، وهذا
    يبقى كما هو لكلّ أحد — إلا لمن مُنح صلاحية الإشراف، فالبلاغ يصل على
    منشورٍ ولا بدّ أن يُقرأ ليُحكم فيه.

    وبابٌ ثانٍ ظاهرٌ لا توسعةٌ للأوّل: `/v1/moderation` من خلف
    `requireModerator`، و`/v1/users/:id/moments` يبقى على شرط الرؤية
    كما هو — فلا يحمل استعلامُ اللحظات العاديّ ثقباً.
  */
  // والمالكُ وممنوحُ اللوحة كلّها يقرآن كذلك (القاعدة ٥٧٩) — قراءةً، والحذفُ للإشراف وحده.
  const moderating = Boolean(me?.canReadAll ?? me?.canModerate) && person.data?.friend === false;

  // بصفحاتٍ لا عشرين وحدها: ما قبلها يُجلب ببلوغ آخر القائمة.
  const moments = usePagedMoments(
    [...keys.userMoments(id), moderating],
    moderating ? `/v1/moderation/users/${id}/moments` : `/v1/users/${id}/moments`,
    !!person.data,
  );

  const who = person.data?.person;
  // الطلبُ من الخادم لا من الضغطة وحدها (القاعدة ٣٧٩): ملفٌّ يُفتح ثانيةً يقرأ ما أُرسل.
  const pendingRow = person.data?.pending ?? null;
  const sent = add.isSuccess || Boolean(pendingRow && pendingRow.requesterId === me?.id);
  const incoming = Boolean(pendingRow && pendingRow.requesterId !== me?.id);

  /*
    ملفُّ الصديق بهيئة «الآن» (القاعدة ٣٢٠) — في نسخة التطوير وحدها (القاعدة ٢٩١):
    أفعالُه أقراصٌ بجانب اسمه، وقصّتُه على صورته، وتحت الرأس «لحظاتها | آثارنا».
  */
  const fresh = DEV_FEATURES && person.data?.friend === true;
  /*
    المشرفُ على ملفّ من ليس صديقه (القاعدة ٤٣١): بهيئة ملفّ الصديق — الإهداءُ والمحادثةُ على
    الغلاف — ومعها «أضفه». كان ملفّاً مقفولاً بلا أقراص، والخادمُ يقبل منه الإهداءَ والمحادثة.
  */
  const staffView = DEV_FEATURES && person.data?.friend === false && Boolean(me?.canGroups);
  const rings = useRings();
  const ring = fresh && who ? rings.data?.rings.find((r) => r.userId === who.id) ?? null : null;
  const [tab, setTab] = useState<"moments" | "together">("moments");
  const together = useTogether(fresh && tab === "together" ? id ?? "" : "");
  const list = tab === "together" ? together.data?.moments ?? [] : moments.moments;
  const listLoading = tab === "together" ? together.isLoading : moments.isLoading;

  // السحبُ من أعلى يمدّ الغلاف ويُعيد جلب الملف ولحظاته — كاللحظات و«أنا».
  const { y: scrollY, onScroll } = useStretch();
  // صورُ اللحظة تُسحب أفقياً: القائمةُ تقف ما دامت (`lib/scroll-lock.ts`).
  const scrollLocked = useScrollLock((state) => state.locked);
  const [refreshing, setRefreshing] = useState(false);
  const reload = () => {
    playRefresh();
    setRefreshing(true);
    void Promise.all([person.refetch(), moments.refetch()]).finally(() => setRefreshing(false));
  };
  const pull = usePullLogo({ refreshing, onRefresh: reload, tint: "#fff", y: scrollY });

  return (
    // شاشةٌ في المكدّس فوق الشريط (القاعدة ٢٦١): سحبةُ آبل الأصليّة رجوعُها.
    <>
    <SafeAreaView edges={[]} style={{ flex: 1, backgroundColor: colors.ground }}>
      {/*
        زرُّ رجوعٍ فوقه — **بقرار المالك**، ونقضاً للقاعدة ٤٢: الملفُّ يُفتح
        من صفّ صديق أو تعليقٍ أو لحظة، ومن فتحه يريد أن يعود حيث كان لا إلى
        رأس التبويب. والوجهةُ المكتوبة للفتح المباشر وحده (القاعدة ٧٧).
      */}
      {/* جرسُ قصصه ونوته في طرف الرأس الأيسر — **بقرار المالك** (القاعدة ٣٣٠)، والرجوعُ يمينه. */}
      <ScreenHeader
        title={who?.name ?? "ملف"}
        back="/circle"
        right={fresh && who ? <AlertBell friendId={who.id} name={who.name} avatarMediaId={who.avatarMediaId} chrome /> : undefined}
      />

      {person.isLoading ? (
        <Spinner style={{ marginTop: 50 }} color={colors.clay} />
      ) : !who ? (
        <Text style={{ color: colors.groundInk, fontSize: 13.5, textAlign: "center", marginTop: 50 }}>
          لا يوجد هذا الحساب.
        </Text>
      ) : (
        <View style={{ flex: 1 }}>
        <Animated.FlatList
          {...LIST_WINDOW}
          onScroll={onScroll}
          scrollEnabled={!scrollLocked}
          onScrollBeginDrag={scrolled}
          // حقلُ التعليق داخل القائمة: آبل تُزيح المحتوى بقدر الكيبورد وتُظهر
          // الحقلَ المركَّز فوقه، فيرى الكاتبُ ما يكتب.
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          scrollEventThrottle={16}
        {...pull.props}
          data={list}
          keyExtractor={(item) => item.id}
          onEndReachedThreshold={0.6}
          onEndReached={() => {
            if (tab === "moments") moments.more();
          }}
          ListFooterComponent={tab === "moments" && moments.loadingMore ? <Spinner style={{ marginVertical: 16 }} color={colors.clay} /> : undefined}
          onViewableItemsChanged={onViewable}
          viewabilityConfig={{ itemVisiblePercentThreshold: 50 }}
          /*
            والحذف داخل لوحة التفاعل لا زرّاً تحت البطاقة: البلاغ يصل على
            منشور، فيفتحه المشرف حيث يقرؤه الناس ويحكم في مكانه — ومعه
            زرُّ البلاغ في اللوحة نفسها.
          */
          renderItem={({ item }) => (
            <MomentCard
              moment={item}
              viewerId={me?.id ?? ""}
              isPlus={me?.isPlus ?? false}
              // صلاحيةُ الحذف للمشرف على كل لحظةٍ يقرؤها، صديقاً كان صاحبها
              // أو لا — `moderating` يقول من أيّ بابٍ جاءت اللحظات لا غير.
              moderate={me?.canModerate ?? false}
            />
          )}
          /*
            اللحظات تحتاج حشوة الخطّ الزمني نفسها: بدونها تلتصق البطاقات
            بالحافتين ويمشي عمود الصور خارج الخيط، فتُقرأ الصفحة مكسورة.
          */
          contentContainerStyle={{ ...listPad.pad, paddingBottom: barSpace + 8 }}
          ListHeaderComponent={<>
              {/*
                الغلاف طبقةٌ واحدة في كل الشاشات (القاعدة ٧١): صورةٌ ودرعٌ
                تحت قناع الذوبان نفسه. وصورةٌ عاريةٌ في مربّعٍ رماديّ تنتهي
                بحدٍّ حادّ، فيبدو الملف صفحةً من تطبيقٍ آخر.
              */}
              {/* بمقاس غلاف اللحظات و«أنا» (`COVER_HEIGHT`): كان ١٢٠ فيُقرأ ملفاً أصغر. */}
              <View style={listPad.bleed}>
                <StretchCover y={scrollY} height={COVER_HEIGHT}>
                  <CoverLayer mediaId={who.coverMediaId} themeMediaId={who.background?.coverMediaId} spec={null} height={COVER_HEIGHT} x={who.coverX} y={who.coverY} zoom={who.coverZoom} />
                </StretchCover>
                {fresh || staffView ? (
                  // الإهداءُ والمحادثةُ على الغلاف في طرفه الأيسر كأقراص «أنا» (القاعدة ٣٤٠):
                  // داكنةٌ لا شفّافة (القاعدة ٥٧)، والصورةُ في الطرف الآخر.
                  <View style={{ position: "absolute", top: COVER_HEIGHT - 48, left: 16, flexDirection: "row", gap: 8, zIndex: 5 }}>
                    <GiftButton
                      disc="cover"
                      friendId={who.id}
                      friendName={who.name}
                      friendIsPlus={who.isPlus}
                      friendOwned={person.data?.owned ?? []}
                    />
                    <Pressable
                      accessibilityLabel="محادثة"
                      onPress={() => talk.mutate()}
                      hitSlop={6}
                      style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(14,26,36,0.6)", borderWidth: 1, borderColor: "rgba(255,255,255,0.15)" }}
                    >
                      <MessageIcon size={16} color="#FFFFFF" />
                    </Pressable>
                  </View>
                ) : null}
              </View>

              {/* بهيئة «أنا» نفسها (القاعدة ٢٣٣): الصورةُ في طرف البداية والاسمُ بجانبها. */}
              <View style={{ marginHorizontal: -20 }}>
                <ProfileHead
                  note={statusNotes.data?.notes.find((row) => row.authorId === who.id) ?? null}
                  name={who.name}
                  userId={who.id}
                  isPlus={who.isPlus}
                  tag={who.tag}
                  handle={who.handle}
                  bio={who.bio}
                  memberNo={who.memberNo}
                  city={who.city}
                  since={who.createdAt}
                  mediaId={who.avatarMediaId}
                  frame={who.frame}
                  charm={who.charm}
                  frameItem={who.frame}
                  charmItem={who.charm}
                  story={ring ? { fresh: ring.fresh, open: () => router.push(`/stories/${who.id}` as never) } : null}
                />
              </View>

              <View style={{ alignItems: "stretch", marginTop: 14, marginBottom: 18 }}>
                {/* الاهتماماتُ المشتركة (القاعدة ٣٧٤) — للصديق وحده، والخادمُ لا يرسلها لغيره. */}
                {/* و«العاب فلان» جنب الاهتمامات المشتركة في سطرٍ واحد (القاعدة ٥٧٧) — للصديق وحده. */}
                {person.data?.friend && who.id !== me?.id ? (
                  // بلا اهتماماتٍ مسجّلة «العاب فلان» في اليمين (أوّل الصفّ) ونصفُه الآخر فارغ — كان صندوقُ
                  // الاهتمامات الفارغ يأخذ اليمين فتنزاح الألعابُ يساراً.
                  <View style={{ flexDirection: "row", gap: 12 }}>
                    {person.data.interests && person.data.interests.shared.length + person.data.interests.theirs.length > 0 ? (
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <SharedInterests name={who.name} data={person.data.interests} />
                      </View>
                    ) : null}
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <GamesLine userId={who.id} name={who.name} self={false} />
                    </View>
                    {person.data.interests && person.data.interests.shared.length + person.data.interests.theirs.length > 0 ? null : (
                      <View style={{ flex: 1 }} />
                    )}
                  </View>
                ) : null}
                {/*
                  ويُقال للمشرف إنّه يقرأ بصلاحية: من يرى لحظات من ليس في
                  دائرته بلا خبرٍ يظنّ الحدّ قد سقط عن الجميع.
                */}
                {moderating ? (
                  <View
                    style={{
                      marginBottom: 12,
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                      borderRadius: 12,
                      backgroundColor: colors.liveSoft,
                    }}
                  >
                    <Text style={{ color: colors.live, fontSize: 11.5, fontWeight: "700", textAlign: "center" }}>
                      تقرأ بصلاحية إشراف · كلّ حذفٍ يُسجَّل باسمك
                    </Text>
                  </View>
                ) : null}

                {/*
                  ثلاثة أفعال: إهداءٌ من مكانه، وآثارنا، ومحادثة. والحظر
                  ليس هنا — مكانه صفّ الصديق في الدائرة (القاعدة ٣٨).
                */}
                {fresh ? (
                  /*
                    «لحظاتها | آثارنا» — والهدايا في القرص فوق لا قسماً هنا (القاعدة ٣٢٠).
                    و«آثارنا» لمشتركي آثار+ (القاعدة ١٥٩): غيرُ المشترك يُؤخذ إلى صفحته.
                  */
                  <View accessibilityRole="tablist" style={{ flexDirection: "row", gap: 4, padding: 4, borderRadius: 22, backgroundColor: colors.chip }}>
                    {([["moments", "لحظاته"], ["together", "آثارنا"]] as const).map(([key, label]) => (
                      <Pressable
                        key={key}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: tab === key }}
                        onPress={() => {
                          if (key === "together" && !me?.isPlus) return router.push("/subscribe" as never);
                          setTab(key);
                        }}
                        style={{ flex: 1, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: tab === key ? colors.card : "transparent" }}
                      >
                        <Text style={{ color: colors.ink, fontSize: 13, fontWeight: "700" }}>{label}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : person.data?.friend ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                    <GiftButton
                      grow
                      friendId={who.id}
                      friendName={who.name}
                      friendIsPlus={who.isPlus}
                      friendOwned={person.data.owned ?? []}
                    />

                    <Pressable
                      onPress={() => router.push(`/together/${who.id}` as never)}
                      style={{ flexGrow: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 46, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card }}
                    >
                      <WithIcon size={16} color={colors.ink2} />
                      <Text style={{ color: colors.ink, fontSize: 13.5, fontWeight: "600" }}>آثارنا</Text>
                    </Pressable>

                    <Pressable
                      accessibilityLabel="محادثة"
                      onPress={() => talk.mutate()}
                      style={{ width: 46, height: 46, borderRadius: 12, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card }}
                    >
                      <MessageIcon size={17} color={colors.ink2} />
                    </Pressable>
                    {DEV_FEATURES ? <AlertBell friendId={who.id} name={who.name} /> : null}
                  </View>
                ) : (
                  /*
                    ومن لم يُضَف بعدُ يبقى له زرُّ إضافةٍ مكان أفعال
                    الأصدقاء الثلاثة — لا إهداءَ ولا محادثةَ ولا
                    «آثارنا» قبل أن يَقبل.
                  */
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <Spot id="profile.add" grow>
                  <Pressable
                    onPress={() => add.mutate()}
                    disabled={add.isPending || sent}
                    style={{
                      flexGrow: 1,
                      height: 46,
                      paddingHorizontal: 18,
                      borderRadius: 12,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: sent ? colors.chip : colors.clay,
                    }}
                  >
                    <Text
                      style={{
                        color: sent ? colors.muted : colors.onBrand,
                        fontSize: 13,
                        fontWeight: "700",
                      }}
                    >
                      {sent ? "أُرسل الطلب" : incoming ? "اقبل طلبه" : "أضفه"}
                    </Text>
                  </Pressable>
                  </Spot>
                  {incoming && pendingRow ? (
                    <Pressable
                      accessibilityLabel="رفض الطلب"
                      onPress={() => reject.mutate(pendingRow.id)}
                      disabled={reject.isPending}
                      style={{ height: 46, paddingHorizontal: 16, borderRadius: 12, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card }}
                    >
                      <Text style={{ color: colors.muted, fontSize: 13, fontWeight: "600" }}>رفض</Text>
                    </Pressable>
                  ) : null}
                  {/* والحسابُ المفتوح يُراسَل بلا إضافة (القاعدة ٢٢١) — حسابُ الدعم —
                      والمشرفُ يُراسل أيَّ حساب (القاعدة ٣١٧). */}
                  {(who.isOpen || me?.canGroups) && !staffView ? (
                    <Pressable
                      accessibilityLabel="محادثة"
                      onPress={() => talk.mutate()}
                      style={{ width: 46, height: 46, borderRadius: 12, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card }}
                    >
                      <MessageIcon size={17} color={colors.ink2} />
                    </Pressable>
                  ) : null}
                  </View>
                )}
              </View>
            </>}
          ListEmptyComponent={(listLoading ? null : tab === "together" ? (
              <Text style={{ color: colors.groundFaint, fontSize: 12.5, textAlign: "center", paddingVertical: 24 }}>
                ما جمعتكما لحظةٌ بعد.
              </Text>
            ) : person.data?.friend === false && !person.data?.follower && !moderating && !incoming ? (
              /* مكانُ اللحظات يقول لماذا لا تُرى — لا سطرٌ يُقرأ «ما نشر شي». */
              <View
                style={{
                  marginHorizontal: 20,
                  marginTop: 16,
                  padding: 16,
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: colors.line,
                  backgroundColor: colors.card,
                }}
              >
                <Text style={{ color: colors.muted, fontSize: 12.5, lineHeight: 22 }}>
                  لن تتمكّن من مشاهدة لحظاته حتى تضيفه إلى دائرتك ويقبل طلبك.
                  والمحادثة و«آثارنا» والإهداء تُفتح بعدها.
                </Text>
              </View>
            ) : (
              <Text style={{ color: colors.groundFaint, fontSize: 12.5, textAlign: "center", paddingVertical: 24 }}>
                لا لحظات تراها.
              </Text>
            )) ?? undefined}
        />
        {pull.overlay}
        </View>
      )}
    </SafeAreaView>
    </>
  );
}

/** ما مرّ على الشاشة من لحظاته يُكتب «شافها» (`lib/seen.ts`). */
const onViewable = ({ viewableItems }: { viewableItems: { item: { id: string } | null }[] }) =>
  markSeen(viewableItems.flatMap((row) => (row.item ? [row.item.id] : [])));

/**
 * «نبّهني بقصصه ونوته» (القاعدة ٣١٩): جرسٌ في صفّ أزرار الصديق، يُضيء بلون اللمسة
 * مفعّلاً. والخادمُ يقرع لمن يرى ما نُشر وحده.
 */
function AlertBell({ friendId, name, avatarMediaId, disc, chrome }: { friendId: string; name: string; avatarMediaId?: string | null; disc?: boolean; chrome?: boolean }) {
  const client = useQueryClient();
  const key = ["story-alert", friendId];
  const state = useQuery({ queryKey: key, queryFn: () => api<{ on: boolean }>(`/v1/circle/${friendId}/alert`) });
  const flip = useMutation({
    mutationFn: (on: boolean) => api<{ on: boolean }>(`/v1/circle/${friendId}/alert`, { method: "PUT", body: JSON.stringify({ on }) }),
    onMutate: (on) => client.setQueryData(key, { on }),
    onSuccess: (data) => {
      client.setQueryData(key, data);
      // سطرٌ زجاجيّ كـ«تمّ التبديل» (القاعدة ٣٢٠) يقول ما جرى ولمن.
      showToast({
        name,
        avatarMediaId: avatarMediaId ?? null,
        lead: data.on ? "تم تفعيل إشعارات القصص والنوت لـ" : "تم إيقاف إشعارات القصص والنوت لـ",
        place: "cover",
      });
    },
    onError: () => void client.invalidateQueries({ queryKey: key }),
  });
  const on = state.data?.on ?? false;
  return (
    <Pressable
      accessibilityLabel={on ? `أوقف تنبيهات قصص ${name} ونوته` : `نبّهني بقصص ${name} ونوته`}
      accessibilityState={{ selected: on }}
      disabled={state.isLoading || flip.isPending}
      onPress={() => flip.mutate(!on)}
      style={
        chrome
          ? {
              // قرصُ الرأس الداكن بمقاس أقراص الرؤوس (القاعدة ٥٢).
              width: 40,
              height: 40,
              borderRadius: 20,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: on ? colors.clay : "rgba(255,255,255,.08)",
            }
          : {
              width: disc ? 40 : 46,
              height: disc ? 40 : 46,
              borderRadius: disc ? 20 : 12,
              alignItems: "center",
              justifyContent: "center",
              borderWidth: 1,
              borderColor: on ? colors.clay : colors.line,
              backgroundColor: on ? colors.clay : colors.card,
            }
      }
    >
      <BellPlusIcon size={18} color={on ? colors.onBrand : chrome ? colors.chromeInk : colors.ink2} on={on} />
    </Pressable>
  );
}
