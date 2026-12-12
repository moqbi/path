import { Spinner } from "../../../components/spinner";
import { VideoBadge } from "../../../components/moment-video";
import { MoodArt } from "../../../components/moment-card";
import { GameResultCard } from "../../../components/game-result-card";
import { createContext, useContext, useState } from "react";
import { StudioPanel } from "../book-studio";
import { WIDE_MIN } from "../../../lib/pane";
import { View, FlatList, Pressable, Alert, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Text } from "../../../components/type";
import { ScreenHeader } from "../../../components/screen-header";
import { MediaImage } from "../../../components/media-image";
import { AthrMark } from "../../../components/brand";
import { PrivateIcon } from "../../../components/icons";
import { ReactionGlyph } from "../../../components/reactions";
import { api } from "../../../lib/api";
import { ar, MONTHS, timeOfDay } from "../../../lib/format";
import { momentLine, privateNote, withNames, type Book, type BookMoment } from "../../../lib/archive";
import { canDownloadBook, downloadBook } from "../../../lib/book-pdf";
import { colors } from "../../../theme/tokens";
import { SparkIcon } from "../../../components/icons";
import { BookCoverPage } from "../../../components/book-cover";
import { BOOK_PALETTE, BOOK_SECTION_LABEL, bookBlocks, bookPalette, DEFAULT_BOOK_PREFS, type BookPalette, type BookSection } from "@athar/shared";

type Day = { day: string; moments: BookMoment[] };

type Page =
  | { type: "cover" }
  | { type: "dedication"; text: string }
  | { type: "intro"; ids: BookSection[] }
  | { type: "month"; month: number; count: number }
  | { type: "day"; day: Day }
  | { type: "end" };

const WEEKDAYS = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

/** صفحاتُ الأيّام من الخادم، أو تُجمَّع هنا من قائمةٍ مسطّحة يردّها خادمٌ قديم. */
function daysOf(book: Book): Day[] {
  if (book.days) return book.days;
  const out: Day[] = [];
  for (const moment of book.moments) {
    const at = new Date(moment.createdAt);
    const key = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;
    const last = out.at(-1);
    if (last && last.day === key) last.moments.push(moment);
    else out.push({ day: key, moments: [moment] });
  }
  return out;
}

/**
 * «سنتك في كتاب» (القاعدة ٢٤٤) — **صفحةٌ لكلّ يوم** (القاعدة ٢٥٦، **بقرار المالك**):
 * «٥ أكتوبر» ولحظاتُه فيه مرقّمةً ١، ٢، ٣ بترتيبها، والخاصّةُ تقول لمن كانت.
 * غلافٌ ومقدّمةٌ وفاصلٌ لكلّ شهر وخاتمة. والصفحاتُ بطاقاتٌ بطولها لا شاشاتٌ
 * تُقلَب: يومٌ فيه عشرُ لحظاتٍ لا يتّسع لشاشةٍ واحدة، وتمريرٌ داخل تقليبٍ
 * من الاتجاه نفسه يتنازعان الإصبع. و**«تحميل PDF»** يحفظه كتاباً بصفحاتٍ حقيقيّة.
 * والحدُّ حدُّ الأرشيف: السنةُ كاملةً لآثار+، وآخرُ ستّة أشهر لغيره.
 */
export default function YearBook() {
  const router = useRouter();
  const { year } = useLocalSearchParams<{ year: string }>();
  const { width, height } = useWindowDimensions();
  /*
    الوضعُ الأفقيّ (القاعدة ٤٧٥) **والآيبادُ في الاتجاهين** (القاعدة ٥١٤): الكتابُ يساراً وتجهيزُه
    يميناً، لا الكتابُ بعرض الشاشة كلّها.
  */
  const side = (width > height && width >= 640) || width >= WIDE_MIN;
  const [saving, setSaving] = useState(false);

  const book = useQuery({
    queryKey: ["archive", "book", year],
    queryFn: () => api<Book>(`/v1/archive/book/${year}`),
  });

  const data = book.data;
  const pal = bookPalette(data?.coverSkin?.skin);
  const pages: Page[] = [];
  if (data) {
    const days = daysOf(data);
    // الأقسامُ بما اختاره صاحبُها (القاعدة ٣٧٨) — والأصلُ لغيره ولخادمٍ قديم.
    const prefs = data.prefs ?? DEFAULT_BOOK_PREFS;
    pages.push({ type: "cover" });
    if (prefs.dedication) pages.push({ type: "dedication", text: prefs.dedication });
    const months: Page[] = [];
    let last = -1;
    for (const day of days) {
      const month = Number(day.day.slice(5, 7)) - 1;
      if (month !== last) {
        const count = days
          .filter((d) => Number(d.day.slice(5, 7)) - 1 === month)
          .reduce((sum, d) => sum + d.moments.length, 0);
        months.push({ type: "month", month, count });
        last = month;
      }
      months.push({ type: "day", day });
    }
    for (const block of bookBlocks(prefs)) {
      if (Array.isArray(block)) pages.push({ type: "intro", ids: block });
      else if (block === "months") pages.push(...months);
      else pages.push({ type: "end" });
    }
  }

  const download = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await downloadBook(Number(year));
    } catch (problem) {
      Alert.alert("تعذّر تحميل الكتاب", problem instanceof Error ? problem.message : "حاول مرة ثانية");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView edges={["bottom"]} style={{ flex: 1, backgroundColor: colors.night }}>
      <ScreenHeader
        title={`كتاب ${ar(Number(year))}`}
        back="/me/archive"
        right={
          data ? (
            <View style={{ flexDirection: "row", gap: 8 }}>
            {/* تجهيزُ الكتاب (القاعدة ٣٧٨): لغير المشترك يفتح الشاشةَ نفسها مقفلةً بدعوة. */}
            {side ? null : <Pressable
              onPress={() => router.push(`/me/book-studio?year=${year}` as never)}
              accessibilityLabel="تجهيز الكتاب"
              style={{ height: 34, paddingHorizontal: 12, borderRadius: 17, flexDirection: "row", gap: 5, backgroundColor: "rgba(255,255,255,.12)", alignItems: "center", justifyContent: "center" }}
            >
              <SparkIcon size={12} color="#F6B93B" />
              <Text style={{ color: "#F6B93B", fontSize: 12.5, fontWeight: "700" }}>تجهيز</Text>
            </Pressable>}
            <Pressable
              onPress={download}
              disabled={saving}
              accessibilityLabel="تحميل الكتاب PDF"
              style={{ height: 34, paddingHorizontal: 12, borderRadius: 17, backgroundColor: "rgba(255,255,255,.12)", alignItems: "center", justifyContent: "center", opacity: canDownloadBook ? 1 : 0.6 }}
            >
              {saving ? (
                <Spinner size="small" color="#F6B93B" />
              ) : (
                <Text style={{ color: "#F6B93B", fontSize: 12.5, fontWeight: "700" }}>تحميل PDF</Text>
              )}
            </Pressable>
            </View>
          ) : null
        }
      />
      {!data ? (
        <Spinner style={{ marginTop: 40 }} color={colors.clay} />
      ) : (
        <View style={{ flex: 1, flexDirection: "row" }}>
        {side ? (
          <View style={{ width: Math.min(400, Math.round(width * 0.42)), backgroundColor: colors.ground }}>
            <StudioPanel year={String(year)} embedded />
          </View>
        ) : null}
        <Pal.Provider value={pal}>
        <FlatList
          style={{ flex: 1 }}
          data={pages}
          keyExtractor={(page, i) => (page.type === "day" ? page.day.day : page.type === "intro" ? `intro-${page.ids.join("-")}` : `${page.type}-${i}`)}
          contentContainerStyle={{ padding: 20, gap: 22, direction: "rtl" }}
          renderItem={({ item }) => (
            <View
              style={{
                minHeight: item.type === "day" || item.type === "intro" ? undefined : item.type === "month" || item.type === "dedication" ? height * 0.42 : height * 0.62,
                borderRadius: 6,
                backgroundColor: item.type === "end" ? pal.end : pal.paper,
                overflow: "hidden",
                shadowColor: "#000",
                shadowOpacity: 0.35,
                shadowRadius: 14,
                shadowOffset: { width: 0, height: 8 },
                elevation: 6,
              }}
            >
              {/* صورةُ الورق تحت كلّ صفحة، وصورةُ الخاتمة تحت صفحتها (القاعدة ٤٠٦). الغلافُ يرسم صورتَه بنفسه. */}
              {item.type === "cover" ? null : (item.type === "end" ? data.coverSkin?.endMediaId : data.coverSkin?.paperMediaId) ? (
                <MediaImage
                  mediaId={(item.type === "end" ? data.coverSkin!.endMediaId : data.coverSkin!.paperMediaId)!}
                  resizeMode="cover"
                  style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
                />
              ) : null}
              <PageBody page={item} book={data} onOpen={(id) => router.push(`/m/${id}` as never)} />
            </View>
          )}
        />
        </Pal.Provider>
        </View>
      )}
    </SafeAreaView>
  );
}

// ورقُ الكتاب وحبرُه — كالـPDF حرفاً بحرف (`book-print.ts`)، لا ألوانُ الثيم؛ ومع غلافٍ من
// المتجر ألوانُ ثوبه (القاعدة ٤٠٦) — `bookPalette` نفسها في الأوجه الثلاثة.
const Pal = createContext<BookPalette>(BOOK_PALETTE);

function Gold({ center }: { center?: boolean }) {
  const P = useContext(Pal);
  return <View style={{ width: 36, height: 2, borderRadius: 2, backgroundColor: P.gold, alignSelf: center ? "center" : "flex-start" }} />;
}

function PageBody({ page, book, onOpen }: { page: Page; book: Book; onOpen: (id: string) => void }) {
  const P = useContext(Pal);
  if (page.type === "cover") return <BookCoverPage book={book} skin={book.coverSkin} />;

  if (page.type === "dedication") {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32 }}>
        <Gold center />
        <Text face="display" style={{ color: P.ink2, fontSize: 19, fontWeight: "700", lineHeight: 34, textAlign: "center", marginTop: 16 }}>
          {page.text}
        </Text>
      </View>
    );
  }

  if (page.type === "intro") {
    return (
      <View style={{ padding: 24 }}>
        <Text style={{ color: P.kicker, fontSize: 10.5, letterSpacing: 3 }}>مقدّمة</Text>
        <Text face="display" style={{ color: P.ink, fontSize: 26, fontWeight: "700", marginTop: 2 }}>{BOOK_SECTION_LABEL[page.ids[0]]}</Text>
        {page.ids.map((id, at) => <IntroPart key={id} id={id} first={at === 0} book={book} />)}
        {book.partial ? (
          <Text style={{ color: P.muted, fontSize: 11, marginTop: 16 }}>هذا الكتاب من آخر ستة أشهر من سنتك — السنة كاملة مع آثار+.</Text>
        ) : null}
      </View>
    );
  }

  if (page.type === "month") {
    return (
      <View style={{ flex: 1, justifyContent: "flex-end", padding: 24, paddingBottom: 32 }}>
        <Text
          face="display"
          style={{ position: "absolute", top: 4, left: 16, color: P.ghost, fontSize: 150, fontWeight: "700", lineHeight: 170 }}
        >
          {ar(page.month + 1)}
        </Text>
        <Text style={{ color: P.kicker, fontSize: 11, letterSpacing: 3 }}>{ar(book.year)}</Text>
        <Text face="display" style={{ color: P.ink, fontSize: 46, fontWeight: "700", lineHeight: 56, marginTop: 2 }}>{MONTHS[page.month]}</Text>
        <View style={{ marginTop: 10 }}>
          <Gold />
        </View>
        <Text style={{ color: P.soft, fontSize: 12, marginTop: 10 }}>{ar(page.count)} لحظة</Text>
      </View>
    );
  }

  if (page.type === "end") {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24, backgroundColor: P.end }}>
        <AthrMark size={48} />
        <Text face="display" style={{ color: P.endInk, fontSize: 21, fontWeight: "700", marginTop: 18, textAlign: "center", lineHeight: 32 }}>
          {ar(book.stats.moments)} لحظة تركت أثرها{"\n"}في {ar(book.year)}
        </Text>
        <View style={{ marginTop: 14 }}>
          <Gold center />
        </View>
        <Text style={{ color: P.endSoft, fontSize: 12.5, marginTop: 12 }}>والصفحة الجاية تكتبها أنت.</Text>
      </View>
    );
  }

  const [y, m, d] = page.day.day.split("-").map(Number);
  const weekday = WEEKDAYS[new Date(y, m - 1, d).getDay()];
  const count = page.day.moments.length;
  return (
    <View style={{ padding: 20 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 12, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: P.rule, marginBottom: 16 }}>
        <Text face="display" style={{ color: P.ink, fontSize: 46, fontWeight: "700", lineHeight: 48 }}>{ar(d)}</Text>
        <View style={{ flex: 1, paddingBottom: 3 }}>
          <Text face="display" style={{ color: P.ink, fontSize: 17, fontWeight: "700" }}>{MONTHS[m - 1]}</Text>
          <Text style={{ color: P.soft, fontSize: 11.5 }}>{weekday}</Text>
        </View>
        <View style={{ borderWidth: 1, borderColor: P.rule, borderRadius: 20, paddingHorizontal: 9, paddingVertical: 2, marginBottom: 4 }}>
          <Text style={{ color: P.label, fontSize: 11 }}>
            {ar(count)} {count === 1 ? "لحظة" : "لحظات"}
          </Text>
        </View>
      </View>
      {page.day.moments.map((moment, index) => (
        <DayMoment key={moment.id} moment={moment} n={index + 1} last={index === count - 1} onOpen={onOpen} />
      ))}
    </View>
  );
}

/** لحظةٌ في صفحة يومها: رقمُها على خطّ اليوم، وساعتُها، وصورتُها، وسطرُها، ولمن كانت. */
function DayMoment({ moment, n, last, onOpen }: { moment: BookMoment; n: number; last: boolean; onOpen: (id: string) => void }) {
  const P = useContext(Pal);
  // الراوي (القاعدة ٢٥٩): ما فعله يُروى، وكلامُه هو يبقى كما كتبه. وخادمٌ قديمٌ بلا
  // جملةٍ يُرسم بسطره كما كان.
  const told = Boolean(moment.story);
  // المودُ بطاقتُه لا سطرُه (القاعدة ٤٩٩).
  const mood = moment.kind === "MOOD" ? moment.mood : null;
  const line = mood || moment.game
    ? ""
    : told
    ? moment.kind === "PHOTO" || moment.kind === "THOUGHT"
      ? (moment.text ?? "")
      : ""
    : momentLine(moment);
  const together = told ? null : withNames(moment);
  const note = privateNote(moment);
  const quote = moment.echo?.quote;
  return (
    <Pressable onPress={() => onOpen(moment.id)} style={{ flexDirection: "row", gap: 12 }}>
      <View style={{ width: 22, alignItems: "center" }}>
        <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: P.numBg, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: P.gold, fontSize: 11, fontWeight: "700" }}>{ar(n)}</Text>
        </View>
        {last ? null : <View style={{ flex: 1, width: 1, backgroundColor: P.rule, marginTop: 2 }} />}
      </View>
      <View style={{ flex: 1, minWidth: 0, paddingBottom: last ? 0 : 20 }}>
        <Text style={{ color: P.muted, fontSize: 11, marginBottom: 6, marginTop: 3 }}>
          {timeOfDay(new Date(moment.createdAt))}
          {moment.placeName && (told ? moment.kind === "PHOTO" : moment.kind !== "PLACE") ? ` · ${moment.placeName}` : ""}
        </Text>
        {told ? <Text style={{ color: P.story, fontSize: 13.5, lineHeight: 24, marginBottom: 8 }}>{moment.story}</Text> : null}
        {moment.mediaId ? (
          <View style={{ marginBottom: 8 }}>
            <MediaImage
              mediaId={moment.mediaId}
              style={{ width: "100%", aspectRatio: 5 / 4, borderRadius: 10 }}
              position={moment.photoX != null ? { x: moment.photoX, y: moment.photoY ?? 50 } : undefined}
            />
            {/* الكتابُ لا يُشغّل: غلافُ المقطع وعلامتُه (القاعدة ٤٣٤). */}
            {moment.videoId ? <VideoBadge /> : null}
          </View>
        ) : null}
        {mood ? <MoodArt mood={mood} text={moment.text ?? null} style={{ borderRadius: 10, marginBottom: 8 }} /> : null}
        {moment.game ? <GameResultCard game={moment.game} style={{ marginBottom: 8 }} /> : null}
        {line ? (
          moment.mediaId ? (
            <Text style={{ color: P.ink, fontSize: 14, lineHeight: 25 }}>{line}</Text>
          ) : (
            <Text face="display" style={{ color: P.ink, fontSize: 18, fontWeight: "700", lineHeight: 28 }}>{line}</Text>
          )
        ) : null}
        {together ? <Text style={{ color: P.ink2, fontSize: 12, marginTop: 4 }}>{together}</Text> : null}
        {moment.echoText ? (
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8, marginTop: 10 }}>
            {moment.echo?.top ? (
              <View style={{ marginTop: 2 }}>
                <ReactionGlyph kind={moment.echo.top.kind} emoji={moment.echo.top.emoji} size={20} />
              </View>
            ) : null}
            <Text style={{ flex: 1, color: P.ink2, fontSize: 12.5, lineHeight: 22 }}>{moment.echoText}</Text>
          </View>
        ) : null}
        {quote ? (
          <View style={{ marginTop: 6, paddingVertical: 8, paddingHorizontal: 12, borderRightWidth: 2, borderRightColor: P.gold, backgroundColor: P.quote, borderTopLeftRadius: 8, borderBottomLeftRadius: 8 }}>
            <Text style={{ color: P.ink, fontSize: 13.5, lineHeight: 24 }}>«{quote.text}»</Text>
            <Text style={{ color: P.label, fontSize: 11, marginTop: 2 }}>— {quote.name}</Text>
          </View>
        ) : null}
        {note ? (
          <View style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: P.privBg, borderWidth: 1, borderColor: P.privLine, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2, marginTop: 7 }}>
            {moment.private?.audience === "EXCEPT" ? null : <PrivateIcon size={11} color={P.privInk} />}
            <Text style={{ color: P.privInk, fontSize: 11 }}>{note}</Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

/** قسمٌ من المقدّمة (القاعدة ٣٧٨) — كالـPDF: الأرقام، والمدن والأماكن، والأغنية، والدائرة. */
function IntroPart({ id, first, book }: { id: BookSection; first: boolean; book: Book }) {
  const P = useContext(Pal);
  const s = book.stats;
  if (id === "numbers") {
    const days = daysOf(book).length;
    const tiles = (
      [
        [s.moments, "لحظة"],
        [days, "يوماً كتبت فيها"],
        [s.photos, "صورة"],
        [s.places, "مكان"],
        [s.songs, "أغنية"],
        [s.cities.length, "مدينة"],
      ] as [number, string][]
    ).filter(([n]) => n > 0);
    return (
      <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 20, borderTopWidth: 1, borderTopColor: P.rule }}>
        {tiles.map(([n, label], i) => (
          <View
            key={label}
            style={{
              width: "50%",
              paddingVertical: 16,
              paddingLeft: i % 2 ? 0 : 14,
              paddingRight: i % 2 ? 14 : 0,
              borderBottomWidth: 1,
              borderBottomColor: P.rule,
              borderLeftWidth: i % 2 ? 0 : 1,
              borderLeftColor: P.rule,
            }}
          >
            <Text face="display" style={{ color: P.ink, fontSize: 36, fontWeight: "700", lineHeight: 42 }}>{ar(n)}</Text>
            <Text style={{ color: P.soft, fontSize: 11.5 }}>{label}</Text>
          </View>
        ))}
      </View>
    );
  }
  if (id === "places" || id === "song") {
    const facts = (
      id === "places"
        ? [
            s.cities.length ? ["مدنك", s.cities.join("، ")] : null,
            s.topPlace ? ["أكثر مكان رجعت له", `${s.topPlace.name}${s.topPlace.visits > 1 ? ` — ${ar(s.topPlace.visits)} مرّات` : ""}`] : null,
          ]
        : [s.topSong ? ["أغنيتك", s.topSong] : null]
    ).filter(Boolean) as [string, string][];
    if (!facts.length) return null;
    return (
      <View style={{ marginTop: 18 }}>
        {facts.map(([k, v]) => (
          <View key={k} style={{ flexDirection: "row", gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: P.ruleSoft }}>
            <Text style={{ width: 92, color: P.label, fontSize: 11.5, paddingTop: 2 }}>{k}</Text>
            <Text style={{ flex: 1, color: P.ink, fontSize: 13.5 }}>{v}</Text>
          </View>
        ))}
      </View>
    );
  }
  if (id === "circle") {
    if (!s.circleLines?.length) return null;
    return (
      <View style={first ? { marginTop: 14 } : { marginTop: 20, paddingTop: 14, borderTopWidth: 1, borderTopColor: P.rule }}>
        {first ? null : <Text style={{ color: P.kicker, fontSize: 10.5, letterSpacing: 3, marginBottom: 6 }}>دائرتك</Text>}
        {s.circleLines.map((text) => (
          <Text key={text} style={{ color: P.ink2, fontSize: 13, lineHeight: 24 }}>
            {text}
          </Text>
        ))}
      </View>
    );
  }
  return null;
}

