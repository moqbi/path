import { Spinner } from "../components/spinner";
import { useCallback, useMemo, useRef, useState } from "react";
import { usePullLogo } from "../components/logo-refresh";
import { useBarSpace } from "../components/glass-bar";
import { scrolled } from "../lib/scrolled";
import { Alert } from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { SwipeRow } from "../components/swipe-row";
import { api } from "../lib/api";
import { keys } from "../lib/queries";
import { View, SectionList, Pressable } from "react-native";
import { RtlStrip } from "../components/rtl-strip";
import { Text } from "../components/type";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Avatar, firstColor } from "../components/avatar";
import { MediaImage } from "../components/media-image";
import { ScreenHeader } from "../components/screen-header";
import { ReactionGlyph } from "../components/reactions";
import { MessageIcon, SparkIcon, StoreIcon, TagIcon, WithIcon, TrashIcon } from "../components/icons";
import { useNotes, type Note } from "../lib/queries";
import { usePullRefresh } from "../lib/refresh";
import { dayLabel, relative } from "../lib/format";
import { colors } from "../theme/tokens";

/**
 * الوجهة تُفكّ هنا.
 *
 * الخادم يرسل وجهةً منطقية (`moment:<id>`) لا مسار صفحة: الويب والموبايل
 * يرتّبان شاشاتهما كما يشاءان، والخادم لا يعرف تسمية أيّهما.
 */
function go(href: string): string | null {
  const [kind, id] = href.split(":");
  if (kind === "moment" && id) return `/m/${id}`;
  if (kind === "user" && id) return `/u/${id}`;
  if (kind === "circle") return "/circle";
  if (kind === "me") return "/me";
  if (kind === "store") return "/store";
  return null;
}

/** الشرائح والتجميع بأعيانها من `src/app/notifications/page.tsx`. */
const FILTERS = [
  { key: "", label: "الكل" },
  { key: "reactions", label: "تفاعلات" },
  { key: "comments", label: "تعليقات وردود" },
  { key: "tags", label: "إشارات" },
  { key: "requests", label: "طلبات" },
  { key: "messages", label: "رسائل" },
  /*
    «آثار»: ما يأتي من التطبيق نفسه لا من صديق — جديدُ المتجر وما كان
    لفترةٍ محدودة، وما يُضاف بعدها من أخبار. خبرُ المتجر بين تفاعلات
    الأصدقاء يُقرأ إعلاناً في غير مكانه.
  */
  { key: "athar", label: "آثار" },
] as const;

const OF: Record<string, Note["kind"][]> = {
  reactions: ["REACTION"],
  comments: ["COMMENT"],
  tags: ["TAG"],
  requests: ["FRIEND"],
  messages: ["MESSAGE"],
  athar: ["STORE"],
};

/** لون دائرة النوع: التفاعل كهرماني، الإشارة مرجانية، الصداقة خضراء. */
const KIND_STYLE: Record<Note["kind"], { bg: string; ink: string }> = {
  REACTION: { bg: colors.claySoft, ink: colors.clayInk },
  COMMENT: { bg: colors.chip, ink: colors.ink2 },
  TAG: { bg: colors.liveSoft, ink: colors.live },
  FRIEND: { bg: "#e3f3e8", ink: "#2f9e58" },
  MESSAGE: { bg: colors.goldSoft, ink: colors.goldInk },
  GIFT: { bg: colors.goldSoft, ink: colors.goldInk },
  STORE: { bg: colors.claySoft, ink: colors.clayInk },
};

function KindBadge({ note }: { note: Note }) {
  const style = KIND_STYLE[note.kind];

  return (
    <View
      style={{
        position: "absolute",
        bottom: -4,
        left: -4,
        width: 20,
        height: 20,
        borderRadius: 10,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: style.bg,
        borderWidth: 1.5,
        borderColor: colors.card,
      }}
    >
      {note.kind === "REACTION" ? (
        <ReactionGlyph kind={note.faces?.[0]?.reaction ?? note.reaction ?? "SMILE"} emoji={note.faces?.[0]?.emoji ?? note.emoji} size={12} />
      ) : note.kind === "TAG" ? (
        <TagIcon size={11} color={style.ink} />
      ) : note.kind === "FRIEND" ? (
        <WithIcon size={11} color={style.ink} />
      ) : note.kind === "GIFT" ? (
        <SparkIcon size={11} color={style.ink} />
      ) : note.kind === "STORE" ? (
        <StoreIcon size={11} color={style.ink} />
      ) : (
        <MessageIcon size={11} color={style.ink} />
      )}
    </View>
  );
}

/**
 * الإشعارات — بالشكل نفسه في الويب والجوّال.
 *
 * شرائح التصفية، ثم عناوين الأيام، ثم صفٌّ في قالبٍ أبيض: الصورة ومعها
 * دائرة النوع (من فعل، وماذا فعل)، ثم النصّ والوقت، ثم مصغّرة اللحظة.
 * والصفّ العاري بلا قالبٍ كان يجعل الإشعارات تُقرأ قائمةً واحدة طويلة
 * لا أحداثاً منفصلة.
 *
 * ودائرةُ النوع تُستثنى من مقعد التشارم (القاعدة ٤٧): ركنُها مشغول.
 */
export default function Notifications() {
  // المحتوى يمرّ تحت الشريط الزجاجيّ، وآخرُه يُقرأ فوقه (القاعدة ٢٢٨).
  const barSpace = useBarSpace();
  const notes = useNotes();
  const pullRefresh = usePullRefresh(notes.refetch);
  const pull = usePullLogo({ ...pullRefresh, tint: colors.clay });
  const router = useRouter();
  const [filter, setFilter] = useState<string>("");

  /*
    فتحُ التبويب يقرأ الإشعارات (القاعدة ٢٣١): النقطةُ على الأيقونة لما جاء
    بعده وحده. وكلُّ جلبٍ جديدٍ والتبويبُ ظاهرٌ يُقرأ كذلك — ما رآه لا يعود نقطة.
  */
  const client = useQueryClient();
  const loadedAt = notes.dataUpdatedAt;
  // آخرُ قراءةٍ كما كانت ساعةَ فُتحت الشاشة — لا تتبدّل مع الختم الذي يليها.
  const seenAt = notes.data?.seenAt;
  const seenRef = useRef<number | null>(null);
  if (seenRef.current === null && notes.data) seenRef.current = seenAt ? new Date(seenAt).getTime() : notes.data.notes.some((n) => n.people) ? 0 : null;
  useFocusEffect(
    useCallback(() => {
      client.setQueryData(keys.noteCount, { unseen: 0 });
      void api("/v1/notifications/seen", { method: "POST" })
        .then(() => client.setQueryData(keys.noteCount, { unseen: 0 }))
        .catch(() => {});
    }, [client, loadedAt]),
  );

  /*
    الحذفُ — **بقرار المالك**: واحدٌ بالسحب، أو الكلُّ بزرّ. وهو حذفٌ من كل
    مكان: الخادمُ يستثني ما حُذف من الاشتقاق نفسه، فلا يعود في الويب ولا
    بعد تحديث. والصفُّ يختفي في الحال ولا ينتظر الجواب.
  */
  const [swiping, setSwiping] = useState(false);
  const [gone, setGone] = useState<Set<string>>(new Set());
  const dropOne = useMutation({
    // الصفُّ المجمّع يُحذف بمعرّفاته كلّها (القاعدة ٥٦٥)، والمفردُ بمعرّفه.
    mutationFn: (note: Note) =>
      note.ids && note.ids.length > 1
        ? api("/v1/notifications/dismiss", { method: "POST", body: JSON.stringify({ ids: note.ids }) })
        : api(`/v1/notifications/${encodeURIComponent(note.id)}`, { method: "DELETE" }),
    onSettled: () => void client.invalidateQueries({ queryKey: keys.notes }),
  });
  const dropAll = useMutation({
    mutationFn: () => api("/v1/notifications", { method: "DELETE" }),
    onSettled: () => void client.invalidateQueries({ queryKey: keys.notes }),
  });
  const askClear = () =>
    Alert.alert("حذف كل الإشعارات؟", "تُحذف من التطبيق والموقع معاً، ولا تعود.", [
      { text: "إلغاء", style: "cancel" },
      {
        text: "احذف الكل",
        style: "destructive",
        onPress: () => {
          setGone(new Set((notes.data?.notes ?? []).map((note) => note.id)));
          dropAll.mutate();
        },
      },
    ]);

  const fresh = (note: Note) => seenRef.current !== null && new Date(note.at).getTime() > seenRef.current;

  const days = useMemo(() => {
    const all = (notes.data?.notes ?? []).filter((note) => !gone.has(note.id));
    const kinds = filter ? OF[filter] : undefined;
    const shown = kinds ? all.filter((note) => kinds.includes(note.kind)) : all;

    /*
      «جديد» ما جاء بعد آخر فتحٍ للتبويب (القاعدة ٥٦٥) — يُقرأ من الخادم قبل أن يختمه هذا الفتح،
      فيبقى جديداً ما دامت الشاشةُ مفتوحة. ثمّ الأيامُ كما كانت.
    */
    const seen = seenRef.current;
    const out: { title: string; data: Note[] }[] = [];
    for (const note of shown) {
      const label = seen !== null && new Date(note.at).getTime() > seen ? "جديد" : dayLabel(new Date(note.at));
      const last = out.at(-1);
      if (last && last.title === label) last.data.push(note);
      else out.push({ title: label, data: [note] });
    }
    return out;
  }, [notes.data, filter, gone, seenAt]);

  return (
    <SafeAreaView edges={[]} style={{ flex: 1, backgroundColor: colors.ground }}>
      <ScreenHeader
        title="الإشعارات"
        back="/"
        right={
          (notes.data?.notes ?? []).some((note) => !gone.has(note.id)) ? (
            <Pressable onPress={askClear} hitSlop={8}>
              <Text style={{ color: colors.chromeMuted, fontSize: 12, fontWeight: "600" }}>حذف الكل</Text>
            </Pressable>
          ) : null
        }
      />

      {/* الشرائح خارج منطقة التمرير: تبقى تحت اليد مهما نزلت القائمة. */}
      <View style={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 4 }}>
        <RtlStrip contentContainerStyle={{ gap: 8 }}>
          {FILTERS.map((one) => {
            const on = filter === one.key;
            return (
              <Pressable
                key={one.key || "all"}
                onPress={() => setFilter(one.key)}
                style={{
                  borderRadius: 999,
                  paddingHorizontal: 16,
                  paddingVertical: 8,
                  backgroundColor: on ? colors.clay : colors.card,
                  borderWidth: 1,
                  borderColor: on ? colors.clay : colors.line,
                }}
              >
                <Text
                  style={{
                    color: on ? colors.onBrand : colors.ink2,
                    fontSize: 12.5,
                    fontWeight: "600",
                  }}
                >
                  {one.label}
                </Text>
              </Pressable>
            );
          })}
        </RtlStrip>
      </View>

      <View style={{ flex: 1 }}>
      <SectionList
        // التمريرُ يطوي صفّاً مسحوباً مفتوحاً (القاعدة ٢١٣).
        onScrollBeginDrag={scrolled}
        sections={days}
        keyExtractor={(item) => item.id}
        stickySectionHeadersEnabled={false}
        scrollEnabled={!swiping}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: barSpace + 8, flexGrow: 1 }}
        {...pull.props}
        renderSectionHeader={({ section }) => (
          <Text
            style={{
              color: colors.groundFaint,
              fontSize: 11.5,
              fontWeight: "600",
              letterSpacing: 0.3,
              paddingHorizontal: 4,
              paddingBottom: 8,
              textAlign: "right",
            }}
          >
            {section.title}
          </Text>
        )}
        renderItem={({ item }) => {
          const target = go(item.href);
          return (
            <View style={{ marginBottom: 8, borderRadius: 16, borderWidth: 1, borderColor: colors.line, overflow: "hidden" }}>
            <SwipeRow
              onDelete={() => {
                setGone((was) => new Set(was).add(item.id));
                dropOne.mutate(item);
              }}
              surface={fresh(item) ? colors.claySoft : colors.card}
              onSwiping={setSwiping}
              confirmLabel="حذف الإشعار"
              icons={{ delete: <TrashIcon size={22} color="#fff" /> }}
            >
            <Pressable
              onPress={() => target && router.push(target as never)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                backgroundColor: fresh(item) ? colors.claySoft : colors.card,
                padding: 12,
              }}
            >
              <View style={{ width: 48, height: 48 }}>
                {item.person && (item.people?.length ?? 0) > 1 ? (
                  // صورتان متراكبتان لمن جُمعوا: الأحدثُ في الأمام.
                  <>
                    <View style={{ position: "absolute", top: 0, right: 0 }}>
                      <Avatar name={item.people![1].name} size={34} mediaId={item.people![1].avatarMediaId} />
                    </View>
                    <View style={{ position: "absolute", bottom: 0, left: 0, borderRadius: 20, borderWidth: 2, borderColor: fresh(item) ? colors.claySoft : colors.card }}>
                      <Avatar name={item.people![0].name} size={34} mediaId={item.people![0].avatarMediaId} />
                    </View>
                  </>
                ) : item.person ? (
                  <Avatar
                    name={item.person.name}
                    size={44}
                    mediaId={item.person.avatarMediaId}
                  />
                ) : (
                  /*
                    خبرُ المتجر لا صاحب له، فرسمُ الصنف مكان الصورة — **كاملاً بشفافيته**
                    بلا قرصٍ ملوّنٍ تحته ولا قصّ: إطارٌ أو تشارم مرفوعةٌ PNG كانت تُحبس في
                    دائرةٍ بلون الصنف فتُقرأ زرّاً لا رسماً. والقرصُ لما لا رسمَ له إلا تدرّجه.
                  */
                  item.item?.mediaId ? (
                    <MediaImage
                      mediaId={item.item.mediaId}
                      resizeMode="contain"
                      style={{ width: 44, height: 44 }}
                    />
                  ) : (
                    <View
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 22,
                        backgroundColor: firstColor(item.item?.spec, colors.chip),
                      }}
                    />
                  )
                )}
                <KindBadge note={item} />
              </View>

              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  style={{ color: colors.ink, fontSize: 13.5, lineHeight: 21, textAlign: "right", fontWeight: fresh(item) ? "700" : "400" }}
                  numberOfLines={2}
                >
                  {item.text}
                </Text>
                {item.quote && item.kind !== "MESSAGE" ? (
                  <Text style={{ color: colors.muted, fontSize: 12.5, marginTop: 2, textAlign: "right" }} numberOfLines={1}>
                    {`“${item.quote}”`}
                  </Text>
                ) : null}
                <Text style={{ color: colors.faint, fontSize: 11, marginTop: 2, textAlign: "right" }}>
                  {relative(new Date(item.at))}
                </Text>
              </View>

              {(item.faces?.length ?? 0) > 1 ? (
                // وجوهُ التفاعل المختلفة متراكبةً كما في المرجع (القاعدة ٥٦٥).
                <View style={{ flexDirection: "row" }}>
                  {item.faces!.map((face, index) => (
                    <View key={`${face.reaction}${face.emoji ?? ""}`} style={{ marginLeft: index ? -6 : 0 }}>
                      <ReactionGlyph kind={face.reaction} emoji={face.emoji} size={22} />
                    </View>
                  ))}
                </View>
              ) : item.thumb ? (
                <MediaImage mediaId={item.thumb} style={{ width: 44, height: 44, borderRadius: 12 }} />
              ) : null}
              {fresh(item) ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.live }} /> : null}
            </Pressable>
            </SwipeRow>
            </View>
          );
        }}
        ListEmptyComponent={
          notes.isLoading ? (
            <View style={{ paddingTop: 60, alignItems: "center" }}>
              <Spinner color={colors.clay} />
            </View>
          ) : (
            <View style={{ paddingTop: 60, paddingHorizontal: 30, alignItems: "center", gap: 8 }}>
              <Text style={{ color: colors.ink, fontSize: 14.5, fontWeight: "700" }}>
                ما فيه إشعارات
              </Text>
              <Text
                style={{ color: colors.muted, fontSize: 12.5, lineHeight: 21, textAlign: "center" }}
              >
                حين يتفاعل أحدٌ من أصدقائك أو يشير إليك، يظهر هنا.
              </Text>
            </View>
          )
        }
      />
      {pull.overlay}
      </View>
    </SafeAreaView>
  );
}
