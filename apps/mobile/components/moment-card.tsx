import { StickerImage } from "./sticker-panel";
import { TagSpans } from "./tag-text";
import { PulseRing } from "./pulse-ring";
import { mentionPeople } from "../lib/mentions";
import { View, Pressable, Image, type StyleProp, type ViewStyle } from "react-native";
import { Text } from "./type";
import { useRouter } from "expo-router";
import { Avatar, firstColor } from "./avatar";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { MediaImage } from "./media-image";
import { viewPhoto } from "./photo-viewer";
import { PhotoCarousel } from "./photo-carousel";
import { MomentVideo } from "./moment-video";
import { AthrMark } from "./brand";
import { SwipeRow } from "./swipe-row";
import { openEdit } from "./edit-sheet";
import { DEV_FEATURES } from "../lib/dev-features";
import { PencilIcon, CameraIcon, TagIcon, PinIcon, PlayIcon, WithIcon, SunIcon, MoonIcon, PlaneIcon, GiftIcon, SparkIcon, PrivateIcon, ClockIcon } from "./icons";
import { MomentBar } from "./moment-bar";
import { openReactSheet } from "./react-sheet";
import { LinearGradient } from "expo-linear-gradient";
import { Poll } from "./poll";
import { GameCard } from "./game-card";
import { SpoilerLine } from "./spoiler";
import { SelectableText } from "./selectable-text";
import { LinkPreview } from "./link-preview";
import { PHOTO_RATIO } from "./photo-frame";
import { AuthorFaces, Bubble, CommentList, Reactors } from "./reactors";
import { FaceRows, MomentActions } from "./faces";
import { colors } from "../theme/tokens";
import { openIn } from "../lib/browse";
import { openMaps } from "../lib/maps";
import { showVisitors } from "./place-visitors";
import { ar, MONTHS, relative, timeOfDay } from "../lib/format";
import { useCircle, useRings, type Moment } from "../lib/queries";
import { openNote, useStatusNotes } from "../lib/status-notes";
import { go } from "../lib/pane";

/** عمود الصور على محور الخط: نفس ٥٦ التي في الويب (`w-14`). */

/** تعليقٌ واحد تحت اللحظة في الخطّ، والباقي بفتحها — **بقرار المالك**. */
export const FEED_COMMENTS = 1;

export const SPINE_W = 56;

/** قطعةُ الخيط في عمود الصور: من أعلى الصفّ إلى أسفله، في وسط العمود (القاعدة ٣٣٢). */
export function SpineThread({ top = 0, bottom = 0 }: { top?: number; bottom?: number }) {
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top,
        bottom,
        // `right` يمينٌ حقيقيّ (انظر «اتجاه التطبيق على الجوّال»): العمودُ أوّلُ الصفّ من اليمين.
        right: SPINE_W / 2 - 1,
        width: 2,
        borderRadius: 1,
        backgroundColor: colors.groundInk,
        opacity: 0.28,
      }}
    />
  );
}

/**
 * ما يُقرأ سطراً لا بطاقة.
 *
 * «وصل إلى الرياض» و«نمت» خبرٌ في سطرٍ على ورق الخط نفسه، لا بطاقةٌ
 * بإطار. والتفريق في العرض لا في الخادم.
 */
const EVENTS = new Set([
  "CITY", "PLACE", "SLEEP", "WAKE", "MUSIC", "FRIEND_ADDED", "GIFT_SENT", "GIFT_GOT", "JOINED", "TAG_GRANTED", "AVATAR_CHANGED", "COINS_GRANTED",
]);

/** ما له متنٌ يكتبه صاحبُه فيُعدَّل (القاعدة ٣١٩) — كـ`EDITABLE` في الخادم. */
const EDITABLE = new Set(["THOUGHT", "PHOTO"]);

const EVENT_STYLE: Record<string, { bg: string; ink: string }> = {
  CITY: { bg: colors.night, ink: "#f7f5ef" },
  PLACE: { bg: colors.liveSoft, ink: colors.live },
  SLEEP: { bg: colors.night2, ink: "#f7f5ef" },
  WAKE: { bg: colors.goldSoft, ink: colors.goldInk },
  MUSIC: { bg: colors.clay, ink: colors.onBrand },
  FRIEND_ADDED: { bg: colors.goldSoft, ink: colors.goldInk },
  GIFT_SENT: { bg: colors.claySoft, ink: colors.clayInk },
  GIFT_GOT: { bg: colors.claySoft, ink: colors.clayInk },
  JOINED: { bg: colors.night, ink: "#f7f5ef" },
  TAG_GRANTED: { bg: colors.goldSoft, ink: colors.goldInk },
  AVATAR_CHANGED: { bg: colors.claySoft, ink: colors.clayInk },
  COINS_GRANTED: { bg: colors.goldSoft, ink: colors.goldInk },
};

function EventIcon({ kind }: { kind: string }) {
  const style = EVENT_STYLE[kind] ?? EVENT_STYLE.PLACE;
  const glyph =
    kind === "CITY" ? <PlaneIcon size={16} color={style.ink} />
    : kind === "SLEEP" ? <MoonIcon size={16} color={style.ink} />
    : kind === "WAKE" ? <SunIcon size={16} color={style.ink} />
    : kind === "MUSIC" ? <PlayIcon size={14} color={style.ink} />
    : kind === "FRIEND_ADDED" ? <WithIcon size={15} color={style.ink} />
    : kind === "GIFT_SENT" || kind === "GIFT_GOT" ? <GiftIcon size={15} color={style.ink} />
    : kind === "JOINED" ? <AthrMark size={20} />
    : kind === "TAG_GRANTED" ? <TagIcon size={15} color={style.ink} />
    : kind === "AVATAR_CHANGED" ? <CameraIcon size={16} color={style.ink} />
    : kind === "COINS_GRANTED" ? <GiftIcon size={15} color={style.ink} />
    : <PinIcon size={16} color={style.ink} />;

  return (
    <View
      style={{
        width: 32,
        height: 32,
        borderRadius: 16,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: style.bg,
      }}
    >
      {glyph}
    </View>
  );
}

/** نصّ الخبر — منقولٌ من الويب لا مترجماً عنه. */
function eventText(moment: Moment, withNames: string[], viewerId = "") {
  switch (moment.kind) {
    case "CITY":
      return { title: `وصل إلى ${moment.text ?? "مدينة"}`, subtitle: null };
    case "SLEEP":
      return { title: "نمت", subtitle: "تصبح على خير" };
    case "WAKE":
      // ساعتُه خبرُه: تُقرأ من الطابع لا من نصٍّ محفوظ يتجمّد.
      return { title: "صحيت", subtitle: `الساعة ${timeOfDay(new Date(moment.createdAt))}` };
    case "FRIEND_ADDED":
      return { title: `أصبح صديق ${moment.text ?? "أحدهم"}`, subtitle: null };
    case "GIFT_SENT":
      return { title: `أهديت ${withNames[0] ?? "صديقاً"} ${moment.text ?? "هدية"}`, subtitle: null };
    case "GIFT_GOT":
      return { title: `وصلتك هدية من ${withNames[0] ?? "صديق"}: ${moment.text ?? "هدية"}`, subtitle: null };
    case "TAG_GRANTED":
      // بلسانه لصاحبه، وبالغائب لدائرته — كبقية أسطر الأحداث.
      return {
        title:
          moment.author.id === viewerId
            ? `تهانينا — حصلت على وسم «${moment.text ?? ""}» من الإدارة`
            : `تهانينا — حصل على وسم «${moment.text ?? ""}» من الإدارة`,
        subtitle: null,
      };
    case "COINS_GRANTED": {
      // بلسانه لصاحبه، وبالغائب لدائرته (القاعدة ٢٢٤). والعددُ بأرقامٍ عربيّة.
      const coins = ar(Number(moment.text) || 0);
      return {
        title:
          moment.author.id === viewerId
            ? `لأنك تستحق — تمّ منحك ${coins} نقطة من قبل الإدارة`
            : `لأنه يستحق — تمّ منحه ${coins} نقطة من قبل الإدارة`,
        subtitle: null,
      };
    }
    case "AVATAR_CHANGED":
      // بلسانه لصاحبه، وبالغائب لدائرته (القاعدة ٢١٤).
      return {
        title: moment.author.id === viewerId ? "غيّرت صورتك" : `${moment.author.name} غيّر صورته`,
        subtitle: null,
      };
    case "JOINED":
      return { title: `انضم ${moment.author.name} إلى آثار مومنتس`, subtitle: null };
    case "MUSIC":
      return {
        title: `يسمع ${moment.musicTitle ?? "أغنية"}${moment.musicArtist ? ` لـ${moment.musicArtist}` : ""}`,
        subtitle: null,
      };
    default:
      return {
        title: `في ${moment.placeName ?? "مكان"}`,
        subtitle: [moment.placeCity, moment.text].filter(Boolean).join(" · ") || null,
      };
  }
}

/**
 * «ذكرى من ٣ أكتوبر ٢٠٢٥» — لحظةٌ شاركها صاحبُها من ذكرياته (القاعدة ٢٣٥):
 * تاريخُها اليوم وما فيها من يومٍ مضى، فيُقال ذلك قبل أن يُقرأ «كنت في…»
 * خبراً عن الآن.
 */
function MemoryTag({ at }: { at: string }) {
  const date = new Date(at);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5, marginBottom: 6 }}>
      <ClockIcon size={12} color={colors.clayInk} />
      <Text style={{ color: colors.clayInk, fontSize: 11.5, fontWeight: "700" }}>
        ذكرى من {ar(date.getDate())} {MONTHS[date.getMonth()]} {ar(date.getFullYear())}
      </Text>
    </View>
  );
}

/**
 * «آثري في ٢٠٢٦» كما شاركه صاحبُه: السطرُ الأوّل عنوانٌ كبير والبقيّةُ أرقام —
 * على الأرضية الداكنة نفسها التي تُعرض عليها شرائحُ الملخّص.
 */
function RecapBlock({ text }: { text: string }) {
  const [first, ...rest] = text.split("\n");
  return (
    <View style={{ borderRadius: 14, backgroundColor: colors.night, padding: 14, marginBottom: 8, gap: 4 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 4 }}>
        <SparkIcon size={16} color="#F6B93B" />
        <Text style={{ color: "#f7f5ef", fontSize: 16, fontWeight: "800" }}>{first}</Text>
      </View>
      {rest.map((line) => (
        <Text key={line} style={{ color: "rgba(247,245,239,.85)", fontSize: 12.5, lineHeight: 20 }}>
          {line}
        </Text>
      ))}
    </View>
  );
}

/**
 * صفُّ اللحظة: عمودُ الصورة والساعة على محور الخط، ثم المتن، ثم زرّ
 * التفاعل في الطرف — ترتيبُ الويب نفسه.
 */
export function MomentCard({
  moment,
  viewerId,
  isPlus,
  /**
   * صلاحية الإشراف: يُضاف «احذفها» إلى لوحة التفاعل على لحظة غيره.
   *
   * تُمرَّر من الشاشة لا تُقرأ هنا: البطاقة تُرسم في الخط الزمني وفي
   * ملف الصديق وفي صفحة اللحظة، وقراءةُ الجلسة في كلٍّ منها تعني
   * ثلاثة استعلامات لسؤالٍ واحد.
   */
  moderate = false,
  here = false,
}: {
  moment: Moment;
  viewerId: string;
  isPlus: boolean;
  moderate?: boolean;
  /** البطاقة في صفحة اللحظة نفسها: الضغطُ عليها لا يفتح الصفحةَ فوقها ثانيةً. */
  here?: boolean;
}) {
  const router = useRouter();
  const circle = useCircle();
  const withNames = moment.tags.map((t) => t.name);
  /*
    «مع فلان» أسماءٌ تُضغط كـ«أصبح صديق فلان» (القاعدة ٢٢٩): كلُّ اسمٍ إلى
    ملفّه، واسمُك إلى «أنا». والضغطةُ على الاسم لا تفتح اللحظة تحته.
  */
  const withLinks = (
    <>
      {"مع "}
      {moment.tags.map((person, index) => (
        <Text key={person.id}>
          {index > 0 ? " و" : ""}
          <Text
            accessibilityRole="link"
            onPress={() => go(router, (person.id === viewerId ? "/me" : `/u/${person.id}`) as never)}
            style={{ color: colors.clayInk, fontWeight: "700" }}
          >
            {person.name}
          </Text>
        </Text>
      ))}
    </>
  );
  const client = useQueryClient();
  const open = () => {
    if (!here) go(router, `/m/${moment.id}` as never);
  };
  // الذكرى المُشارَكة بطاقةٌ ولو كان أصلُها سطرَ حدث (القاعدة ٤٣٠): شاركها صاحبُها
  // ليُقرأ ما عاشه، وسطرٌ على الورق بين أسطر اليوم لا يقول إنّها ذكرى.
  const isEvent = EVENTS.has(moment.kind) && !moment.memoryOf;
  const memoryEvent = EVENTS.has(moment.kind) && Boolean(moment.memoryOf);
  const found = moment.reactions.find((r) => r.mine);
  const mineReaction = found ? { kind: found.kind, emoji: found.emoji } : null;

  /*
    قصّةٌ أو نوتٌ لم تُشاهَد لصاحب اللحظة (القاعدة ٣١٩): دوائرُ تنبض حول صورته،
    والضغطُ يفتحها مباشرةً بدل ملفّه — وبالمشاهدة تذهب
    العلامةُ ويعود الضغطُ إلى الملفّ. من استعلامَي الشريط نفسيهما فلا طلبَ زائد.
  */
  const rings = useRings();
  const notes = useStatusNotes();
  const others = DEV_FEATURES && moment.author.id !== viewerId;
  const freshStory = others && Boolean(rings.data?.rings.find((r) => r.userId === moment.author.id && r.fresh));
  const freshNote = others ? notes.data?.notes.find((n) => n.authorId === moment.author.id && !n.seen) ?? null : null;

  const spine = (
    <View style={{ width: SPINE_W, alignItems: "center", gap: 5 }}>
      <Pressable
        accessibilityLabel={freshStory ? `قصة ${moment.author.name}` : freshNote ? `نوت ${moment.author.name}` : undefined}
        onPress={() => {
          if (freshStory) router.push(`/stories/${moment.author.id}` as never);
          else if (freshNote) openNote(freshNote.id);
          else go(router, (moment.author.id === viewerId ? "/me" : `/u/${moment.author.id}`) as never);
        }}
      >
        {/* دوائرُ تنبض حول الصورة للقصّة والنوت سواء — **بقرار المالك** (`PulseRing`). */}
        {freshStory || freshNote ? <PulseRing size={46} /> : null}
        <Avatar
          name={moment.author.name}
          size={46}
          mediaId={moment.author.avatarMediaId}
          frame={moment.author.frame}
          charm={moment.author.charm}
        />
      </Pressable>
      <Text style={{ color: colors.groundMuted, fontSize: 10, fontWeight: "600", backgroundColor: colors.groundSolid, paddingHorizontal: 3, borderRadius: 4, overflow: "hidden" }}>
        {timeOfDay(new Date(moment.createdAt))}
      </Text>
      {/*
        «خاصة» تحت الساعة — يراها صاحبُها ومن اختارهم، فيعرف كلٌّ منهم أنّ
        اللحظة لم تُوجَّه إلى الدائرة كلّها (القاعدة ٢٠٦).
      */}
      {moment.audience === "PICKED" || moment.audience === "GROUP" ? (
        <View
          accessibilityLabel="لحظة خاصة"
          style={{
            maxWidth: SPINE_W,
            flexDirection: "row",
            alignItems: "center",
            gap: 2,
            paddingHorizontal: 6,
            paddingVertical: 1,
            borderRadius: 999,
            borderWidth: 1,
            borderColor: colors.line,
            backgroundColor: colors.card,
          }}
        >
          <PrivateIcon size={11} color={colors.clayInk} />
          <Text numberOfLines={1} style={{ color: colors.clayInk, fontSize: 9.5, fontWeight: "700", flexShrink: 1 }}>خاصة</Text>
        </View>
      ) : null}
    </View>
  );

  /*
    **الخيطُ الذي تتعلّق به اللحظات** (القاعدة ٣٣٢): كان `SpineLine` مكتوباً ولا يُرسم في أيّ
    قائمة، فلا يُرى من المخطّط إلا نقاطُ الأيام. فكلُّ بطاقةٍ ترسم قطعتَها بطولها وحشوتِها، والصورةُ
    فوقها عقدةٌ عليها — وقطعُ البطاقات المتتالية خيطٌ واحد. بحبر الأرضية لا بخطّها الباهت.
  */
  // وفي صفحة اللحظة نفسها لا خيطَ: بطاقةٌ وحدها لا مخطّطَ تتعلّق به.
  const thread = here ? null : <SpineThread />;

  if (isEvent) {
    const { title, subtitle } = eventText(moment, withNames, viewerId);
    /*
      اسمُ الطرف الآخر رابطٌ إلى ملفّه — في «أصبح صديق فلان» و«أهديت فلاناً»
      و«وصلتك هدية من فلان». الطرفُ إشارةٌ على اللحظة (معرّفُه معها)، وما
      كُتب قبل أن تُحفظ الإشارة يُعرف من دائرتك بالاسم نفسه.
    */
    const other =
      moment.tags[0] ??
      (moment.kind === "FRIEND_ADDED" && moment.text
        ? (circle.data?.members ?? []).find((person) => person.name === moment.text) ?? null
        : null);
    const linked = other
      ? moment.kind === "FRIEND_ADDED"
        ? { before: "أصبح صديق ", id: other.id, name: other.name, after: "" }
        : moment.kind === "GIFT_SENT"
          ? { before: "أهديت ", id: other.id, name: other.name, after: ` ${moment.text ?? "هدية"}` }
          : moment.kind === "GIFT_GOT"
            ? { before: "وصلتك هدية من ", id: other.id, name: other.name, after: `: ${moment.text ?? "هدية"}` }
            : null
      : null;

    const line = (
      <Pressable onPress={open} style={{ flexDirection: "row", gap: 10 }}>
        <EventIcon kind={moment.kind} />
        <View style={{ flex: 1, paddingTop: 2 }}>
          {moment.memoryOf ? <MemoryTag at={moment.memoryOf} /> : null}
          <Text style={{ color: colors.groundInk, fontSize: 13.5, fontWeight: "600", lineHeight: 21 }}>
            {/*
              اسمُ الصديق الجديد رابطٌ إلى ملفّه: الإشارةُ تحمل معرّفه، فمن قرأ
              «أصبح صديق فلان» يصل إلى فلان بضغطة. واللحظاتُ القديمة بلا إشارة
              تبقى نصّاً.
            */}
            {linked ? (
              <>
                {linked.before}
                <Text
                  onPress={() => go(router, `/u/${linked.id}` as never)}
                  style={{ color: colors.clayInk, fontWeight: "700" }}
                >
                  {linked.name}
                </Text>
                {linked.after}
              </>
            ) : moment.kind === "PLACE" && moment.placeName ? (
              /* اسمُ المكان يفتح «من كان هنا» وفيها الخرائط (القاعدة ٤٨٥)، وبقيّةُ السطر تفتح اللحظة. */
              <>
                {"في "}
                <Text
                  accessibilityRole="link"
                  onPress={() => showVisitors(moment)}
                  style={{ color: colors.clayInk, fontWeight: "700" }}
                >
                  {moment.placeName}
                </Text>
              </>
            ) : (
              title
            )}
          </Text>
          {subtitle ? (
            <Text style={{ color: colors.groundInk2, fontSize: 12, fontWeight: "500", marginTop: 2 }}>
              {subtitle}
            </Text>
          ) : null}
          {withNames.length > 0 &&
          moment.kind !== "GIFT_SENT" &&
          moment.kind !== "GIFT_GOT" &&
          moment.kind !== "FRIEND_ADDED" ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5, marginTop: 2 }}>
              <WithIcon size={12} color={colors.groundInk2} />
              <Text style={{ color: colors.groundInk2, fontSize: 11.5, fontWeight: "500" }}>
                {withLinks}
              </Text>
            </View>
          ) : null}
        </View>

        {/*
          صورة الأغنية هي زرّ تشغيلها: زرٌّ ثالثٌ بجانبها كان يزاحم زرّ
          التفاعل في الطرف نفسه. والمثلّث في وسطها: هناك يُقرأ «شغّل»
          بلا تفكير، وفي الركن يُقرأ شارةً على الصورة.
        */}
        {moment.kind === "MUSIC" && moment.musicThumb ? (
          <Pressable
            accessibilityLabel="استمع"
            disabled={!moment.musicUrl}
            onPress={() => moment.musicUrl && void openIn(moment.musicUrl)}
            style={{ width: 44, height: 44, borderRadius: 12, overflow: "hidden", backgroundColor: colors.chip }}
          >
            <Image source={{ uri: moment.musicThumb }} style={{ width: 44, height: 44 }} resizeMode="cover" />
            {moment.musicUrl ? (
              <View
                style={{
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  left: 0,
                  right: 0,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <View
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 11,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: "rgba(14,26,36,.68)",
                  }}
                >
                  <PlayIcon size={11} color="#fff" />
                </View>
              </View>
            ) : null}
          </Pressable>
        ) : null}
      </Pressable>
    );

    return (
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8, paddingBottom: 20 }}>
        {thread}
        {spine}
        <View style={{ flex: 1 }}>
          <MomentBar
            momentId={moment.id}
            momentKind={moment.kind}
            mine={mineReaction}
            isPlus={isPlus}
            author={moment.author.id === viewerId}
            moderate={moderate && moment.author.id !== viewerId}
          locked={moment.commentsLocked ?? false}
          people={mentionPeople(moment, viewerId)}
            head={line}
            extra={
              <>
                {moment.videoId && !moment.morePhotos?.length ? (
                  <MomentVideo videoId={moment.videoId} posterId={moment.mediaId} ratio={moment.ratio} style={{ marginTop: 10 }} />
                ) : moment.mediaId && moment.morePhotos?.length ? (
                  <PhotoCarousel
                    ratio={moment.ratio}
                    ids={[moment.mediaId, ...moment.morePhotos]}
                    videos={[moment.videoId ?? null, ...(moment.moreVideos ?? [])]}
                    position={{ x: moment.photoX ?? 50, y: moment.photoY ?? 50 }}
                    positions={[{ x: moment.photoX ?? 50, y: moment.photoY ?? 50 }, ...(moment.morePhotoPos ?? [])]}
                    style={{ marginTop: 10 }}
                  />
                ) : moment.mediaId ? (
                  <Pressable accessibilityLabel="افتح الصورة" onPress={() => viewPhoto(moment.mediaId)}>
                    <MediaImage
                      mediaId={moment.mediaId}
                      position={{ x: moment.photoX ?? 50, y: moment.photoY ?? 50 }}
                      style={{ width: "100%", aspectRatio: moment.ratio ?? PHOTO_RATIO, borderRadius: 14, marginTop: 10 }}
                    />
                  </Pressable>
                ) : null}
                <Bubble moment={moment} viewerId={viewerId} moderate={moderate} limit={here ? undefined : FEED_COMMENTS} />
              </>
            }
          />
        </View>
      </View>
    );
  }

  /* الصورة تفتح نفسها كاملةً (القاعدة ٣٠)، والنصُّ تحتها يفتح اللحظة. */
  /*
    الصورةُ في أعلى البطاقة وزرُّ التفاعل في ركنها فوقها، والنصُّ تحتها — في
    إطارٍ بنسبة المحرّر (`PHOTO_RATIO`) وبالموضع الذي ضبطه صاحبُها، فما رآه
    قبل النشر هو ما تراه دائرته.
  */
  const media = moment.kind === "MOOD" && moment.mood ? (
    <MoodArt mood={moment.mood} text={moment.text} />
  ) : moment.videoId && !moment.morePhotos?.length ? (
    // مقطعُ اللحظة في إطار صورتها (القاعدة ٤٣٤).
    <MomentVideo videoId={moment.videoId} posterId={moment.mediaId} ratio={moment.ratio} style={{ marginTop: 12, marginHorizontal: 12, width: undefined, alignSelf: "stretch" }} />
  ) : moment.mediaId && moment.morePhotos?.length ? (
    // خمسُ صورٍ تُقلَّب يميناً ويساراً (القاعدة ٣٤٣).
    // ومعها مقاطعُ في مواضعها (القاعدة ٥٤٢).
    <PhotoCarousel
      ratio={moment.ratio}
      ids={[moment.mediaId, ...moment.morePhotos]}
      videos={[moment.videoId ?? null, ...(moment.moreVideos ?? [])]}
      position={{ x: moment.photoX ?? 50, y: moment.photoY ?? 50 }}
      positions={[{ x: moment.photoX ?? 50, y: moment.photoY ?? 50 }, ...(moment.morePhotoPos ?? [])]}
      style={{ marginTop: 12, marginHorizontal: 12, width: undefined, alignSelf: "stretch" }}
    />
  ) : moment.mediaId ? (
    <Pressable
      accessibilityLabel="افتح الصورة"
      onPress={() => viewPhoto(moment.mediaId)}
      style={{ marginTop: 12, marginHorizontal: 12, borderRadius: 14, overflow: "hidden" }}
    >
      <MediaImage
        mediaId={moment.mediaId}
        position={{ x: moment.photoX ?? 50, y: moment.photoY ?? 50 }}
        style={{ width: "100%", aspectRatio: moment.ratio ?? PHOTO_RATIO }}
      />
    </Pressable>
  ) : moment.imageSpec ? (
    <View
      style={{
        marginTop: 12,
        marginHorizontal: 12,
        borderRadius: 14,
        aspectRatio: PHOTO_RATIO,
        backgroundColor: firstColor(moment.imageSpec, colors.chip),
      }}
    />
  ) : null;

  /*
    تعديلُ النصّ بالسحب من اليسار إلى اليمين على متنها (القاعدة ٣١٩) — لصاحبها، وفي
    الأنواع التي لها متنٌ يُكتب. والسحبُ على المتن وحده لا البطاقة كلّها: تحته وجوهٌ
    تُمرَّر أفقياً وتعليقاتٌ تُسحب، والصفُّ الأبُ يلتقط قبل أبنائه فيبتلعها.
  */
  const editable =
    DEV_FEATURES &&
    moment.author.id === viewerId &&
    EDITABLE.has(moment.kind) &&
    !moment.recapYear &&
    !(moment.pollOptions?.length ?? 0);
  const body = (
    <View>
      {/*
        بلا صورةٍ يبدأ النصّ من أعلى البطاقة ويترك يسارَه لزرّ التفاعل في
        ركنها، ومع الصورة يأتي تحتها بعرض البطاقة.
      */}
      <Pressable
        onPress={open}
        style={
          // لوحةُ المود تحمل نصّها: بلا «مع» ولا ذكرى لا حشوةَ تحتها تُرى شريطاً فارغاً.
          moment.kind === "MOOD" && media && !withNames.length && !moment.memoryOf
            ? { paddingHorizontal: 14 }
            : media
            ? { paddingHorizontal: 14, paddingTop: 10, minHeight: editable ? 40 : undefined }
            : { paddingRight: 14, paddingLeft: 52, paddingTop: 14, minHeight: 50 }
        }
      >
        {moment.memoryOf ? <MemoryTag at={moment.memoryOf} /> : null}
        {memoryEvent ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8 }}>
            <EventIcon kind={moment.kind} />
            <Text style={{ flex: 1, color: colors.ink, fontSize: 13.5, fontWeight: "600", lineHeight: 21 }}>
              {eventText(moment, [], viewerId).title}
            </Text>
          </View>
        ) : null}
        {moment.kind === "QUESTION" ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 6 }}>
            <Image source={QUESTION_ART} style={{ width: 18, height: 18 }} resizeMode="contain" />
            <Text style={{ color: colors.clayInk, fontSize: 12, fontWeight: "700" }}>سؤال لدائرته</Text>
          </View>
        ) : null}
        {moment.kind === "GAME" ? (
          // لعبةٌ داخل اللحظة (القاعدة ٥٤١): رأسٌ يقول ما هي، واللوحةُ تحته.
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 6 }}>
            <Image source={GAME_ART} style={{ width: 18, height: 18 }} resizeMode="contain" />
            <Text style={{ color: colors.clayInk, fontSize: 12, fontWeight: "700" }}>
              {GAME_LINE[moment.game?.kind ?? "XO"] ?? GAME_LINE.XO}
            </Text>
          </View>
        ) : null}
        {moment.kind === "GAME" && moment.game ? (
          // بطاقةٌ تدعو وتقول الحال، واللعبُ على الطاولة بملء الشاشة (القاعدة ٥٤٥).
          // تمتدّ يساراً تحت ركن زرّ التفاعل (القاعدة ٥٧٤): متنُ اللحظة يترك ٥٢ للزرّ، والبطاقةُ تحت سطره —
          // بلا ذلك تُخفي وجوهُ الأربعة زرَّ الطاولة.
          <View style={{ marginLeft: -38 }}>
            <GameCard momentId={moment.id} initial={moment.game} />
          </View>
        ) : null}
        {moment.sticker ? (
          // ملصقُ اللحظة (القاعدة ٥٦٧) بلا قالبٍ تحته — كالملصق في التعليق.
          <View style={{ marginBottom: 8, alignSelf: "flex-start" }}>
            <StickerImage mediaId={moment.sticker.mediaId} size={120} />
          </View>
        ) : null}
        {memoryEvent || moment.kind === "MOOD" || (moment.sticker && moment.text === "ملصق") ? null : moment.recapYear && moment.text ? (
          <RecapBlock text={moment.text} />
        ) : moment.text ? (
          DEV_FEATURES ? (
            // يُحدَّد ويُنسخ بقائمة النظام، والنقرةُ تفتح اللحظة كما كانت (القاعدة ٣٦٦).
            <View style={{ marginBottom: 8 }}>
              <SelectableText
                text={moment.text}
                onTap={open}
                style={{ color: colors.ink, fontSize: 13.5, lineHeight: 23 }}
              />
              {moment.editedAt ? <Text style={{ color: colors.faint, fontSize: 11 }}>عُدّلت</Text> : null}
            </View>
          ) : (
            <Text style={{ color: colors.ink, fontSize: 13.5, lineHeight: 23, marginBottom: 8 }}>
              <TagSpans text={moment.text} />
              {moment.editedAt ? <Text style={{ color: colors.faint, fontSize: 11 }}> · عُدّلت</Text> : null}
            </Text>
          )
        ) : null}
        {moment.recapYear ? null : <LinkPreview text={moment.text} />}
        {moment.kind === "QUESTION" ? (
          <QuestionAsk
            moment={moment}
            viewerId={viewerId}
            onAnswer={() =>
              openReactSheet({
                momentId: moment.id,
                momentKind: moment.kind,
                mine: mineReaction,
                isPlus,
                author: moment.author.id === viewerId,
                moderate: moderate && moment.author.id !== viewerId,
                locked: moment.commentsLocked ?? false,
                people: mentionPeople(moment, viewerId),
              })
            }
          />
        ) : null}
        {moment.pollOptions?.length ? (
          <Poll momentId={moment.id} options={moment.pollOptions} endsAt={moment.pollEndsAt} author={moment.author.id === viewerId} />
        ) : null}

        {/* الموقع على لحظةٍ أو صورة: سطرٌ صغير، لا حدثُ مكانٍ مستقل. */}
        {/* ويُضغط فيفتح الخرائط (القاعدة ٢١١). */}
        {moment.placeName ? (
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={`من كان في ${moment.placeName}`}
            onPress={() => showVisitors(moment)}
            hitSlop={6}
            style={{ flexDirection: "row", alignItems: "center", gap: 5, marginBottom: 8, alignSelf: "flex-start" }}
          >
            <PinIcon size={12} color={colors.clayInk} />
            <Text style={{ color: colors.clayInk, fontSize: 12, fontWeight: "600" }}>{moment.placeName}</Text>
          </Pressable>
        ) : null}

        {withNames.length > 0 ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <WithIcon size={13} color={colors.muted} />
            <Text style={{ color: colors.muted, fontSize: 12 }}>{withLinks}</Text>
          </View>
        ) : null}
      </Pressable>
    </View>
  );
  const head = editable ? (
    <SwipeRow
      surface={colors.card}
      width={64}
      // بلا صورةٍ يجلس زرُّ التفاعل على المتن في ركنه (١٢ + ٣٠)، فالقلمُ بعده.
      start={media ? 0 : 48}
      tint={colors.clay}
      confirmLabel="عدّل اللحظة"
      icons={{ delete: <PencilIcon size={22} color={colors.onBrand} /> }}
      onDelete={() =>
        openEdit({ kind: "moment", id: moment.id, text: moment.text ?? "", required: moment.kind === "THOUGHT" })
      }
    >
      {body}
    </SwipeRow>
  ) : (
    body
  );

  return (
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8, paddingBottom: 20 }}>
      {thread}
      {spine}

      <View
        style={{
          flex: 1,
          borderRadius: 16,
          borderWidth: 1,
          borderColor: colors.line,
          backgroundColor: colors.card,
          overflow: "hidden",
        }}
      >
        {/* زرّ التفاعل في ركن البطاقة: يُلمس قبل القراءة لا بعدها. */}
        <MomentBar
          momentId={moment.id}
          momentKind={moment.kind}
          mine={mineReaction}
          isPlus={isPlus}
          author={moment.author.id === viewerId}
          moderate={moderate && moment.author.id !== viewerId}
          locked={moment.commentsLocked ?? false}
          people={mentionPeople(moment, viewerId)}
          inset
          media={media}
          extra={head}
          footer={
            <View style={{ paddingHorizontal: 14, paddingBottom: 12, paddingTop: 8 }}>
              {moment.faces ? (
                /* صفّان للجميع: من تفاعل ومن علّق ومن شاهد (القاعدة ٥٢٦). */
                <FaceRows momentId={moment.id} faces={moment.faces} people={moment.people ?? moment.faces.length} />
              ) : moment.author.id === viewerId ? (
                /* لصاحبها صفٌّ واحد: من تفاعل ومن شاهد باهتاً (القاعدة ٢٠٢). */
                <AuthorFaces momentId={moment.id} count={moment._count.reactions} />
              ) : moment.reactions.length > 0 ? (
                // صفٌّ يُمرَّر بلا «وفلانٌ غيرهم»: ما بعد الأربعين يُجلب ببلوغ آخره (القاعدة ٤٥٠).
                <Reactors reactions={moment.reactions} viewerId={viewerId} momentId={moment.id} total={moment._count.reactions} />
              ) : null}
              {moment.comments.length > 0 ? (
                <View style={{ marginTop: 10, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 10 }}>
                  <CommentList
                    comments={here ? moment.comments : moment.comments.slice(0, FEED_COMMENTS)}
                    viewerId={viewerId}
                    moderate={moderate}
                    ownerId={moment.author.id}
                    people={mentionPeople(moment, null)}
                    momentId={moment.id}
                    replyHere={here}
                    best={
                      moment.kind === "QUESTION" && moment.author.id === viewerId
                        ? { id: moment.bestAnswer?.id ?? null, onPick: (commentId) => void pickBest(client, moment.id, commentId) }
                        : undefined
                    }
                  />
                  {!here && moment._count.comments > FEED_COMMENTS ? (
                    <Pressable onPress={open} style={{ marginTop: 8 }}>
                      <Text style={{ color: colors.clayInk, fontSize: 12, fontWeight: "600" }}>
                        عرض كل التعليقات ({ar(moment._count.comments)})
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
              {moment.faces ? (
                <MomentActions momentId={moment.id} comments={moment._count.comments} saved={moment.saved ?? false} savers={moment.savers ?? 0} onComments={open} />
              ) : null}
            </View>
          }
        />
      </View>
    </View>
  );
}

const GAME_ART = require("../assets/composer/games.png");
const GAME_LINE: Record<string, string> = {
  XO: "تحدّى دائرته في اكس او",
  CONNECT4: "تحدّى دائرته في كونكت فور",
  DOTS: "يجمع دائرته في النقاط والمربعات",
  LETTERS: "يجمع دائرته في إنسان حيوان جماد",
  JACKAROO: "يجمع دائرته في جاكارو",
  LUDO: "يجمع دائرته في لودو",
  BALOOT: "يجمع دائرته على البلوت",
};
const QUESTION_ART = require("../assets/composer/question.png");

/**
 * لوحةُ المود (القاعدة ٤٨٤): صورةُ المود تملأ أعلى البطاقة من حافّةٍ إلى حافّة،
 * وفوقها حجابٌ بلون شريط الثيم (`colors.night`) يشتدّ نحو الأسفل فيُقرأ الوجهُ
 * والاسمُ والعبارة على أيّ صورة. وبلا صورةٍ لونُ المود نفسُه.
 */
export function MoodArt({
  mood,
  text,
  style,
}: {
  // المعرضُ والكتابُ يمرّران ما في الأرشيف — لونُه وصورتُه قد يغيبان من خادمٍ قديم (القاعدة ٤٩٩).
  mood: { emoji: string; name: string; color?: string | null; mediaId?: string | null };
  text: string | null;
  /** معاينةُ نافذة النشر: بحوافٍّ مستديرة ونسبةٍ أعرض. */
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ width: "100%", aspectRatio: 1.25, maxHeight: 380, backgroundColor: mood.color ?? colors.clay, overflow: "hidden" }, style]}>
      {mood.mediaId ? (
        <MediaImage mediaId={mood.mediaId} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} />
      ) : null}
      <LinearGradient
        colors={[`${colors.night}1F`, `${colors.night}66`, `${colors.night}D9`]}
        locations={[0, 0.45, 1]}
        style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
      />
      <View style={{ flex: 1, justifyContent: "flex-end", padding: 18, gap: 4 }}>
        <Text style={{ fontSize: 54, lineHeight: 64 }}>{mood.emoji}</Text>
        <Text style={{ color: "#fff", fontSize: 12, fontWeight: "600", opacity: 0.85 }}>مودي اليوم</Text>
        <Text style={{ color: "#fff", fontSize: 24, fontWeight: "800", textShadowColor: "rgba(0,0,0,.35)", textShadowRadius: 6 }}>
          {mood.name}
        </Text>
        {text ? (
          <Text style={{ color: "#fff", fontSize: 14.5, lineHeight: 23, marginTop: 2, textShadowColor: "rgba(0,0,0,.35)", textShadowRadius: 6 }}>
            {text}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** أفضلُ إجابة (القاعدة ٥٣٧): تُكتب ثمّ تُعاد قراءةُ الخطّ واللحظة. */
async function pickBest(client: QueryClient, momentId: string, commentId: string | null) {
  try {
    await api(`/v1/moments/${momentId}/best`, { method: "POST", body: JSON.stringify({ commentId }) });
  } catch {
    return;
  }
  void client.invalidateQueries({ queryKey: ["feed"] });
  void client.invalidateQueries({ queryKey: ["moment"] });
  void client.invalidateQueries({ queryKey: ["me", "moments"] });
}

/** «أضف إجابتك»: الإجاباتُ تعليقاتُ اللحظة، والزرُّ يفتح حقلها (القاعدة ٤٨٤). */
function QuestionAsk({ moment, viewerId, onAnswer }: { moment: Moment; viewerId: string; onAnswer: () => void }) {
  const mine = moment.author.id === viewerId;
  const count = moment._count.comments;
  const best = moment.bestAnswer ?? null;
  const answers = moment.answers ?? 0;
  return (
    <View style={{ gap: 6, marginBottom: 8 }}>
      {/* أفضلُ إجابة تحت السؤال في الخطّ (القاعدة ٥٣٧). */}
      {best ? (
        <View style={{ borderRadius: 14, padding: 10, gap: 6, backgroundColor: colors.goldSoft, borderWidth: 1, borderColor: colors.goldLine }}>
          <Text style={{ color: colors.goldInk, fontSize: 11.5, fontWeight: "700" }}>
            ★ أفضل إجابة{mine ? "" : ` اختارها ${moment.author.name}`}
          </Text>
          <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
            <Avatar name={best.user.name} size={24} mediaId={best.user.avatarMediaId} frame={best.user.frame ?? null} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ color: colors.ink, fontSize: 12, fontWeight: "700", writingDirection: "auto" }}>{best.user.name}</Text>
              <Text style={{ color: colors.ink2, fontSize: 12.5, lineHeight: 20 }}>{best.stickerId ? "ملصق" : best.body}</Text>
            </View>
          </View>
        </View>
      ) : null}
      {/* أجب لترى إجاباتهم (القاعدة ٥٣٧): العددُ ظاهر، والإجاباتُ بعد إجابتك. */}
      {moment.answerLocked && answers > 0 ? (
        <View style={{ gap: 8, paddingHorizontal: 4, paddingVertical: 4 }}>
          {Array.from({ length: Math.min(answers, 3) }, (_, i) => (
            <SpoilerLine key={i} seed={moment.id.charCodeAt(i + 3) * 131 + i * 977} width={[230, 190, 150][i]!} />
          ))}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 }}>
            <PrivateIcon size={13} color={colors.goldInk} />
            <Text style={{ flex: 1, color: colors.goldInk, fontSize: 12, fontWeight: "600" }}>
              جاوب عشان تشوف باقي الإجابات ({ar(answers)})
            </Text>
          </View>
        </View>
      ) : null}
      {moment.answersPrivate ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          <PrivateIcon size={12} color={colors.muted} />
          <Text style={{ color: colors.muted, fontSize: 11.5 }}>
            {mine ? "الإجابات لك وحدك" : "إجابتك يراها صاحب السؤال وحده"}
          </Text>
        </View>
      ) : null}
      {moment.commentsLocked ? null : (
        <Pressable
          accessibilityRole="button"
          onPress={onAnswer}
          style={{
            alignSelf: "flex-start",
            paddingHorizontal: 14,
            height: 34,
            borderRadius: 17,
            justifyContent: "center",
            backgroundColor: colors.claySoft,
            borderWidth: 1,
            borderColor: colors.clay,
          }}
        >
          <Text style={{ color: colors.clayInk, fontSize: 12.5, fontWeight: "700" }}>
            {mine ? (count ? `${ar(count)} إجابة` : "ما فيه إجابات بعد") : "أضف إجابتك"}
          </Text>
        </Pressable>
      )}
    </View>
  );
}
