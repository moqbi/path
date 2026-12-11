import Link from "next/link";
import { SpoilerLine } from "./spoiler";
import { mentionPeople } from "@/lib/mentions";
import { LinkPreview } from "@/components/link-preview";
import { WithNames } from "@/components/with-names";
import { Avatar, type Frame } from "@/components/ui";
import {
  MoonIcon,
  SunIcon,
  MusicIcon,
  PinIcon,
  PlaneIcon,
  PlayIcon,
  GiftIcon,
  WithIcon,
  TagIcon,
  CameraIcon,
  PrivateIcon,
  ClockIcon,
  SparkIcon,
} from "@/components/icons";
import { MomentBar } from "@/components/moment-bar";
import { Poll } from "@/components/poll";
import { AthrMark } from "@/components/brand";
import { Photo } from "@/components/photo";
import { momentRatio, PHOTO_RATIO } from "@/lib/photo";
import { mapsUrl } from "@/lib/maps";
import { PlaceLink } from "@/components/place-link";
import { Reactors } from "@/components/reactions";
import { AuthorFaces } from "@/components/author-panel";
import { FaceRows, MomentActions } from "@/components/faces";
import { CommentList } from "@/components/comments";
import { MomentEditSwipe } from "@/components/edit-sheet";
import { PulseRings } from "@/components/pulse-rings";
import { NoteMark, type StripNote } from "@/components/circle-strip";
import { ar, relative, timeOfDay } from "@/lib/format";
import type { FeedMoment } from "@/lib/feed";
import { MomentVideo } from "@/components/moment-video";
import { asset } from "@/lib/base";
import { MoodArt } from "@/components/mood-art";

/** بعد هذا العدد تُفتح اللحظة لقراءة بقية التعليقات، وقبله لا داعي. */
const INLINE_COMMENTS = 3;

/**
 * الأحداث تُكتب سطراً على الورق لا بطاقةً: وصولٌ إلى مدينة، نوم، مكان،
 * صديق جديد، أغنية. البطاقة تُحفظ لما له متن — صورة أو خاطرة — وهكذا
 * كان Path: الخطّ الزمني يوميّات، والأحداث أسطرٌ فيها.
 */
export const EVENTS = new Set([
  "CITY",
  "PLACE",
  "SLEEP",
  "WAKE",
  "MUSIC",
  "FRIEND_ADDED",
  "GIFT_SENT",
  "GIFT_GOT",
  "JOINED",
  "TAG_GRANTED",
  "AVATAR_CHANGED",
  "COINS_GRANTED",
]);

const EVENT_STYLE: Record<string, { bg: string; ink: string }> = {
  CITY: { bg: "var(--color-night)", ink: "#f7f5ef" },
  PLACE: { bg: "var(--color-live-soft)", ink: "var(--color-live)" },
  SLEEP: { bg: "var(--color-night-2)", ink: "#f7f5ef" },
  WAKE: { bg: "var(--color-gold-soft)", ink: "var(--color-gold-ink)" },
  MUSIC: { bg: "var(--color-clay)", ink: "var(--color-on-brand)" },
  FRIEND_ADDED: { bg: "var(--color-gold-soft)", ink: "var(--color-gold-ink)" },
  GIFT_SENT: { bg: "var(--color-clay-soft)", ink: "var(--color-clay-ink)" },
  GIFT_GOT: { bg: "var(--color-clay-soft)", ink: "var(--color-clay-ink)" },
  JOINED: { bg: "var(--color-night)", ink: "#f7f5ef" },
  TAG_GRANTED: { bg: "var(--color-gold-soft)", ink: "var(--color-gold-ink)" },
  AVATAR_CHANGED: { bg: "var(--color-clay-soft)", ink: "var(--color-clay-ink)" },
  COINS_GRANTED: { bg: "var(--color-gold-soft)", ink: "var(--color-gold-ink)" },
};

function EventIcon({ kind }: { kind: string }) {
  const style = EVENT_STYLE[kind] ?? EVENT_STYLE.PLACE;
  const glyph =
    kind === "CITY" ? (
      <PlaneIcon size={16} />
    ) : kind === "SLEEP" ? (
      <MoonIcon size={16} />
    ) : kind === "WAKE" ? (
      <SunIcon size={16} />
    ) : kind === "MUSIC" ? (
      <MusicIcon size={16} />
    ) : kind === "FRIEND_ADDED" ? (
      <WithIcon size={16} />
    ) : kind === "GIFT_SENT" || kind === "GIFT_GOT" ? (
      <GiftIcon size={16} />
    ) : kind === "JOINED" ? (
      <AthrMark size={20} />
    ) : kind === "TAG_GRANTED" ? (
      <TagIcon size={16} />
    ) : kind === "AVATAR_CHANGED" ? (
      <CameraIcon size={16} />
    ) : kind === "COINS_GRANTED" ? (
      <GiftIcon size={16} />
    ) : (
      <PinIcon size={16} />
    );

  return (
    <span
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
      style={{ background: style.bg, color: style.ink }}
    >
      {glyph}
    </span>
  );
}

function Spine({
  authorId,
  viewerId,
  name,
  frame,
  mediaId,
  charm,
  at,
  hidden = false,
  mark,
}: {
  authorId: string;
  viewerId: string;
  name: string;
  frame?: Frame;
  mediaId?: string | null;
  charm?: { spec: string; mediaId: string | null } | null;
  at: Date;
  /** لحظةٌ لتصنيفٍ أو لأشخاصٍ بأعيانهم — لا للدائرة كلّها. */
  hidden?: boolean;
  mark?: Mark;
}) {
  const avatar = <Avatar name={name} size={46} frame={frame} mediaId={mediaId} charm={charm} />;
  /*
    قصّةٌ أو نوتٌ لم تُشاهَد لصاحب اللحظة (القاعدة ٣١٩): دوائرُ تنبض حول صورته
    (القاعدة ٣٢٠)، والضغطُ يفتحها بدل ملفّه — وبالمشاهدة تذهب العلامة.
  */
  const others = authorId !== viewerId;
  return (
    <div className="flex w-14 shrink-0 flex-col items-center gap-1.5">
      {others && mark?.story ? (
        <Link href={`/stories/${authorId}`} aria-label={`قصة ${name}`} className="relative">
          <PulseRings />
          <span className="relative">{avatar}</span>
        </Link>
      ) : others && mark?.note ? (
        <NoteMark note={mark.note} label={`نوت ${name}`}>
          {avatar}
        </NoteMark>
      ) : (
        <Link
          href={authorId === viewerId ? "/me" : `/u/${authorId}`}
          aria-label={`ملف ${name}`}
        >
          {avatar}
        </Link>
      )}
      <span className="relative rounded px-[3px] text-[10px] font-semibold text-ground-muted" style={{ background: "var(--color-ground)" }}>{timeOfDay(at)}</span>
      {/*
        «خاصة» تحت الساعة — يراها صاحبُها ومن اختارهم، فيعرف كلٌّ منهم أنّ
        اللحظة لم تُوجَّه إلى الدائرة كلّها (القاعدة ٢٠٦).
      */}
      {hidden ? (
        <span
          title="لحظة خاصة"
          className="flex items-center gap-0.5 rounded-full border border-line bg-card px-1.5 py-px text-[9.5px] font-bold"
          style={{ color: "var(--color-clay-ink)" }}
        >
          <PrivateIcon size={11} />
          خاصة
        </span>
      ) : null}
    </div>
  );
}

/**
 * التعليقات داخل الخط الزمني.
 * تُعرض ثلاثة، وما زاد يُقرأ بفتح اللحظة — فلا تبتلع لحظةٌ واحدة الشاشة.
 */
function Comments({
  moment,
  viewerId,
  moderate = false,
  trial = false,
  isPlus = false,
}: {
  moment: FeedMoment;
  viewerId: string;
  moderate?: boolean;
  trial?: boolean;
  isPlus?: boolean;
}) {
  if (moment.comments.length === 0) return null;
  const hidden = moment._count.comments - moment.comments.length;

  return (
    <div className="flex flex-col gap-2">
      <CommentList
        comments={moment.comments}
        viewerId={viewerId}
        momentAuthorId={moment.author.id}
        moderate={moderate}
        trial={trial}
        people={mentionPeople(moment, null)}
        isPlus={isPlus}
        momentId={moment.id}
      />
      {hidden > 0 ? (
        <Link href={`/m/${moment.id}`} className="text-[11.5px] font-semibold text-clay-ink">
          اقرأ {ar(hidden)} تعليقاً آخر
        </Link>
      ) : null}
    </div>
  );
}

/**
 * صندوق ما تحت الحدث: من تفاعل وما كُتب.
 * الحدث نفسه سطرٌ عارٍ، وما يجتمع حوله من ناس يجلس في قالبٍ أبيض تحته —
 * فيُقرأ الفرق بين ما قاله صاحبه وما ردّ به الناس.
 */
function Bubble({
  moment,
  viewerId,
  moderate = false,
  trial = false,
  isPlus = false,
}: {
  moment: FeedMoment;
  viewerId: string;
  moderate?: boolean;
  trial?: boolean;
  isPlus?: boolean;
}) {
  const hasComments = moment.comments.length > 0;
  const hasFaces = moment.faces ? moment.faces.length > 0 : moment.author.id === viewerId || moment.reactions.length > 0;
  if (!hasComments && !hasFaces) return null;

  return (
    <div className="mt-2 rounded-2xl border border-line bg-card px-3 py-2.5 empty:hidden">
      <MomentFaces moment={moment} viewerId={viewerId} />
      {hasFaces && hasComments ? <div className="my-2.5 h-px bg-line" /> : null}
      <Comments moment={moment} viewerId={viewerId} moderate={moderate} trial={trial} isPlus={isPlus} />
    </div>
  );
}

/**
 * وجوهُ اللحظة (القاعدة ٥٢٦): صفّان بـ«+N» للجميع حين تحملها الصفحة (`withFaces`)، وإلّا ما كان —
 * لصاحبها صفُّ من شاهد، ولغيره من تفاعل.
 */
function MomentFaces({ moment, viewerId }: { moment: FeedMoment; viewerId: string }) {
  if (moment.faces) return <FaceRows momentId={moment.id} faces={moment.faces} people={moment.people ?? moment.faces.length} />;
  if (moment.author.id === viewerId) return <AuthorFaces momentId={moment.id} />;
  return moment.reactions.length > 0 ? <Reactors reactions={moment.reactions} viewerId={viewerId} /> : null;
}

/** علامةُ القصّة والنوت على صورة صاحب اللحظة (القاعدة ٣١٩). */
export type Mark = { story: boolean; note: StripNote | null };
export type Marks = { stories: string[]; notes: StripNote[] };

function markOf(marks: Marks | undefined, authorId: string): Mark | undefined {
  if (!marks) return undefined;
  return {
    story: marks.stories.includes(authorId),
    note: marks.notes.find((note) => note.authorId === authorId && !note.seen) ?? null,
  };
}

function Row({
  moment,
  viewerId,
  marks,
  children,
}: {
  moment: FeedMoment;
  viewerId: string;
  marks?: Marks;
  children: React.ReactNode;
}) {
  return (
    <article data-moment={moment.id} className="relative flex items-start gap-2 pb-5">
      <Spine
        authorId={moment.author.id}
        viewerId={viewerId}
        name={moment.author.name}
        frame={moment.author.frame}
        mediaId={moment.author.avatarMediaId}
        charm={moment.author.charm}
        at={moment.createdAt}
        hidden={moment.audience === "PICKED" || moment.audience === "GROUP"}
        mark={markOf(marks, moment.author.id)}
      />
      <div className="min-w-0 grow">{children}</div>
    </article>
  );
}

/** عنوان الحدث وسطره الثاني — بلا إطار، على ورق الخط الزمني نفسه. */
const MONTH_NAMES = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
];

/** «ذكرى من ٣ أكتوبر ٢٠٢٥» — لحظةٌ شاركها صاحبُها من ذكرياته (القاعدة ٢٣٥). */
function MemoryTag({ at }: { at: Date }) {
  return (
    <p className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-bold text-clay-ink">
      <ClockIcon size={12} />
      ذكرى من {ar(at.getDate())} {MONTH_NAMES[at.getMonth()]} {ar(at.getFullYear())}
    </p>
  );
}

/** «آثري في ٢٠٢٦» كما شاركه صاحبُه: عنوانٌ ثمّ أرقام على أرضية الملخّص الداكنة. */
function RecapBlock({ text }: { text: string }) {
  const [first, ...rest] = text.split("\n");
  return (
    <div className="mb-2 rounded-2xl p-3.5" style={{ background: "var(--color-night)" }}>
      <p className="mb-1 flex items-center gap-2 text-[16px] font-extrabold" style={{ color: "#f7f5ef" }}>
        <span style={{ color: "#F6B93B" }}><SparkIcon size={16} /></span>
        {first}
      </p>
      {rest.map((line) => (
        <p key={line} className="text-[12.5px] leading-relaxed" style={{ color: "rgba(247,245,239,.85)" }}>
          {line}
        </p>
      ))}
    </div>
  );
}

export function EventLine({
  moment,
  withNames,
  href,
  viewerId,
  onCard = false,
}: {
  moment: FeedMoment;
  withNames: string[];
  /** ذكرى مُشارَكة تُرسم في بطاقة (القاعدة ٤٣٠): حبرُ البطاقة لا حبرُ الأرضية. */
  onCard?: boolean;
  /** القارئ: اسمُه في «مع …» يفتح «أنا» لا ملفّه بعين غيره. */
  viewerId?: string;
  /** وجهة الفتح حين تُفتح اللحظة في صفحتها — على النصّ وحده لا على الصفّ. */
  href?: string;
}) {
  const { kind } = moment;

  /*
    اسمُ الطرف الآخر رابطٌ إلى ملفّه — كالجوّال (القاعدة ١٦٥): «أصبح صديق فلان»
    و«أهديت فلاناً» و«وصلتك هدية من فلان». الطرفُ إشارةٌ على اللحظة (معرّفُه
    معها)، وما كُتب قبل الإشارة يبقى نصّاً.
  */
  const other =
    kind === "FRIEND_ADDED" || kind === "GIFT_SENT" || kind === "GIFT_GOT"
      ? (moment.tags[0]?.user ?? null)
      : null;
  const who = (fallback: string) =>
    other ? (
      <Link href={`/u/${other.id}`} className="font-bold text-clay-ink hover:underline">
        {other.name}
      </Link>
    ) : (
      <span className="font-bold">{fallback}</span>
    );

  const title =
    kind === "CITY" ? (
      <>
        وصل إلى <span className="font-bold">{moment.text ?? "مدينة"}</span>
      </>
    ) : kind === "SLEEP" ? (
      <span className="font-bold">نمت</span>
    ) : kind === "WAKE" ? (
      <span className="font-bold">صحيت</span>
    ) : kind === "FRIEND_ADDED" ? (
      <>
        أصبح صديق {who(moment.text ?? "أحدهم")}
      </>
    ) : kind === "GIFT_SENT" ? (
      <>
        أهديت {who(withNames[0] ?? "صديقاً")}{" "}
        <span className="font-bold">{moment.text ?? "هدية"}</span>
      </>
    ) : kind === "GIFT_GOT" ? (
      <>
        وصلتك هدية من {who(withNames[0] ?? "صديق")}:{" "}
        <span className="font-bold">{moment.text ?? "هدية"}</span>
      </>
    ) : kind === "TAG_GRANTED" ? (
      <>
        تهانينا — حصل على وسم <span className="font-bold">«{moment.text ?? ""}»</span> من الإدارة
      </>
    ) : kind === "AVATAR_CHANGED" ? (
      <>
        <span className="font-bold">{moment.author.name}</span> غيّر صورته
      </>
    ) : kind === "COINS_GRANTED" ? (
      // القاعدة ٢٢٤: البطاقةُ هنا لا تعرف قارئها، فبالغائب واسمِه.
      <>
        لأنه يستحق — تمّ منح <span className="font-bold">{moment.author.name}</span>{" "}
        {ar(Number(moment.text) || 0)} نقطة من قبل الإدارة
      </>
    ) : kind === "JOINED" ? (
      <>
        انضم <span className="font-bold">{moment.author.name}</span> إلى آثار مومنتس
      </>
    ) : kind === "MUSIC" ? (
      <>
        يسمع <span className="font-bold">{moment.musicTitle ?? "أغنية"}</span>
        {moment.musicArtist ? (
          <>
            {" "}
            لـ<span className="font-bold">{moment.musicArtist}</span>
          </>
        ) : null}
      </>
    ) : (
      <>
        في{" "}
        {/* اسمُ المكان يفتح الخرائط (القاعدة ٢١١). */}
        {mapsUrl(moment) ? (
          <PlaceLink
            url={mapsUrl(moment)}
            visitors={{ momentId: moment.id, place: moment.placeName! }}
            className="font-bold text-clay-ink hover:underline"
          >
            {moment.placeName}
          </PlaceLink>
        ) : (
          <span className="font-bold">{moment.placeName ?? "مكان"}</span>
        )}
      </>
    );

  const subtitle =
    kind === "MUSIC"
      ? null
      : kind === "PLACE"
        ? [moment.placeCity, moment.text].filter(Boolean).join(" · ") || null
        : kind === "SLEEP"
          ? "تصبح على خير"
          // خبر «صحيت» ساعتُه: تُقرأ من طابع اللحظة لا من نصٍّ محفوظ.
          : kind === "WAKE"
            ? `الساعة ${timeOfDay(moment.createdAt)}`
            : null;

  const body = (
    <>
      <EventIcon kind={kind} />
      <div className="min-w-0 grow pt-1">
        {moment.memoryOf && !onCard ? <MemoryTag at={moment.memoryOf} /> : null}
        <p dir="auto" className={`text-[13.5px] font-semibold leading-snug ${onCard ? "text-ink" : "text-ground-ink"}`}>
          {title}
        </p>
        {subtitle ? (
          <p dir="auto" className={`mt-0.5 truncate text-[12px] font-medium ${onCard ? "text-ink-2" : "text-ground-ink-2"}`}>
            {subtitle}
          </p>
        ) : null}
        {withNames.length > 0 && kind !== "GIFT_SENT" && kind !== "GIFT_GOT" && kind !== "FRIEND_ADDED" ? (
          <p className="mt-0.5 flex items-center gap-1.5 text-[11.5px] font-medium text-ground-ink-2">
            <WithIcon size={12} />
            <WithNames people={moment.tags.map((t) => t.user)} viewerId={viewerId} />
          </p>
        ) : null}
      </div>
    </>
  );

  return (
    <div className="flex items-start gap-2.5">
      {/*
        الفتحُ على النصّ وحده: لفُّ الصفّ كلّه برابطٍ يضع رابط الأغنية داخل
        رابط — وهو غير جائز في HTML، وكان يُصلَح بمعالج ضغطٍ يوقف الصعود،
        ومكوّن الخادم لا يملك أن يمرّر معالجاً فيسقط العرض كلّه.
      */}
      {/* ورابطُ الاسم لا يُلفّ برابطٍ ثانٍ — رابطٌ داخل رابطٍ لا يجوز في HTML. */}
      {href && !other ? (
        <Link href={href} className="flex min-w-0 grow items-start gap-2.5">
          {body}
        </Link>
      ) : (
        body
      )}

      {/*
        صورة الأغنية هي زرّ التشغيل: زرٌّ ثالثٌ بجانبها كان يزاحم زرّ
        التفاعل في الطرف نفسه. والمثلّث يظهر فوقها فيُعرف أنها تُضغط.
      */}
      {moment.kind === "MUSIC" && moment.musicThumb ? (
        moment.musicUrl ? (
          <a
            href={moment.musicUrl}
            target="_blank"
            rel="noreferrer noopener"
            aria-label="استمع"
            className="relative block h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-cover bg-center"
            style={{ backgroundImage: `url(${moment.musicThumb})` }}
          >
            {/* المثلّث فوق الصورة لا في وسطها: الوسط يحجب وجهها. */}
            <span
              className="absolute flex h-5 w-5 items-center justify-center rounded-full"
              style={{
                top: 3,
                insetInlineStart: 3,
                background: "rgba(14,26,36,.68)",
                color: "#fff",
              }}
            >
              <PlayIcon size={11} />
            </span>
          </a>
        ) : (
          <span
            className="h-11 w-11 shrink-0 rounded-xl bg-cover bg-center"
            style={{ backgroundImage: `url(${moment.musicThumb})` }}
          />
        )
      ) : null}
    </div>
  );
}

/**
 * أفضلُ إجابة، و«أجب لترى إجاباتهم» (القاعدة ٥٣٧) — من `withFaces` حيث تحملها الصفحة.
 */
export function QuestionExtras({ moment }: { moment: FeedMoment }) {
  const extra = moment as FeedMoment & {
    answers?: number;
    answerLocked?: boolean;
    bestAnswer?: { id: string; body: string; stickerId: string | null; user: { id: string; name: string; avatarMediaId: string | null } } | null;
  };
  const best = extra.bestAnswer ?? null;
  return (
    <>
      {best ? (
        <div className="flex w-full flex-col gap-1.5 rounded-2xl border p-2.5" style={{ background: "var(--color-gold-soft, #faedd6)", borderColor: "var(--color-gold-line, #ecdcb6)" }}>
          <p className="text-[11.5px] font-bold text-gold-ink">★ أفضل إجابة اختارها {moment.author.name}</p>
          <div className="flex items-start gap-2">
            <Avatar name={best.user.name} size={24} mediaId={best.user.avatarMediaId} />
            <div className="min-w-0 grow">
              <p dir="auto" className="truncate text-[12px] font-bold">{best.user.name}</p>
              <p dir="auto" className="break-words text-[12.5px] leading-relaxed text-ink-2">{best.stickerId ? "ملصق" : best.body}</p>
            </div>
          </div>
        </div>
      ) : null}
      {extra.answerLocked && (extra.answers ?? 0) > 0 ? (
        <div className="flex w-full flex-col gap-2 px-1 py-1 text-ink">
          {Array.from({ length: Math.min(extra.answers ?? 0, 3) }, (_, i) => (
            <SpoilerLine key={i} seed={moment.id.charCodeAt(i + 3) * 131 + i * 977} width={[230, 190, 150][i]!} />
          ))}
          <p className="mt-0.5 flex items-center gap-1.5 text-[12px] font-semibold text-gold-ink">
            <PrivateIcon size={13} /> جاوب عشان تشوف باقي الإجابات ({ar(extra.answers ?? 0)})
          </p>
        </div>
      ) : null}
    </>
  );
}

export function MomentCard({
  moment,
  viewerId,
  isPlus,
  /** صلاحية الإشراف: تُضاف «احذفها» إلى لوحة التفاعل على لحظة غيره. */
  moderate = false,
  marks,
  trial = false,
}: {
  moment: FeedMoment;
  viewerId: string;
  isPlus: boolean;
  moderate?: boolean;
  /** تعديلُ اللحظة والتعليق بالسحب (القاعدة ٣١٩) — للمشرفين أوّلاً (`canTryStickers`). */
  trial?: boolean;
  /** قصصُ الدائرة ونوتُها لعلامة الخطّ الزمنيّ (القاعدة ٣١٩) — من الصفحة لا من كلّ بطاقة. */
  marks?: Marks;
}) {
  const { author, kind } = moment;
  const withNames = moment.tags.map((t) => t.user.name);
  const mine = moment.reactions.find((r) => r.userId === viewerId) ?? null;
  // الفتح في صفحة مستقلة له معنى واحد: تعليقات لم تسعها البطاقة.
  const opens = moment._count.comments > INLINE_COMMENTS;

  // الذكرى المُشارَكة بطاقةٌ ولو كان أصلُها سطرَ حدث (القاعدة ٤٣٠).
  const memoryEvent = EVENTS.has(kind) && Boolean(moment.memoryOf);
  if (EVENTS.has(kind) && !memoryEvent) {
    const line = (
      <EventLine
        moment={moment}
        withNames={withNames}
        viewerId={viewerId}
        href={opens ? `/m/${moment.id}` : undefined}
      />
    );

    return (
      <Row moment={moment} viewerId={viewerId} marks={marks}>
        <MomentBar
          momentId={moment.id}
          momentKind={kind}
          mine={mine}
          isPlus={isPlus}
          author={moment.author.id === viewerId}
          moderate={moderate && moment.author.id !== viewerId}
          locked={moment.commentsLocked}
          people={mentionPeople(moment, viewerId)}
          head={line}
          extra={
            <>
              {moment.videoId && !moment.photos?.length ? (
                <div className="mt-2.5">
                  <MomentVideo videoId={moment.videoId} posterId={moment.mediaId} ratio={momentRatio(moment)} />
                </div>
              ) : moment.mediaId ? (
                <div className="mt-2.5">
                  <Photo mediaId={moment.mediaId} ratio={momentRatio(moment)} rounded x={moment.photoX ?? 50} y={moment.photoY ?? 50} more={moment.photos?.map((photo) => photo.mediaId)} morePos={moment.photos?.map((photo) => ({ x: photo.x ?? 50, y: photo.y ?? 50 }))} videos={[moment.videoId ?? null, ...(moment.photos?.map((photo) => photo.videoId ?? null) ?? [])]} />
                </div>
              ) : null}
              <Bubble moment={moment} viewerId={viewerId} moderate={moderate} trial={trial} isPlus={isPlus} />
            </>
          }
        />
      </Row>
    );
  }

  // ما له متن — صورة أو خاطرة — يبقى في بطاقته.
  // الصورةُ في أعلى البطاقة وزرُّ التفاعل في ركنها فوقها، بإطار المحرّر وموضعه.
  const media = kind === "MOOD" && moment.mood ? (
    <MoodArt mood={moment.mood} text={moment.text} />
  ) : moment.videoId && !moment.photos?.length ? (
    <div className="px-3 pt-3">
      <MomentVideo videoId={moment.videoId} posterId={moment.mediaId} ratio={momentRatio(moment)} />
    </div>
  ) : moment.mediaId ? (
    // حشوةٌ لا هامش: هامشُ أوّل ابنٍ ينهار عبر أبيه فيُزيح البطاقة كلّها.
    <div className="px-3 pt-3">
      <Photo mediaId={moment.mediaId} ratio={momentRatio(moment)} rounded x={moment.photoX ?? 50} y={moment.photoY ?? 50} more={moment.photos?.map((photo) => photo.mediaId)} morePos={moment.photos?.map((photo) => ({ x: photo.x ?? 50, y: photo.y ?? 50 }))} videos={[moment.videoId ?? null, ...(moment.photos?.map((photo) => photo.videoId ?? null) ?? [])]} />
    </div>
  ) : moment.imageSpec ? (
    <div className="px-3 pt-3">
      <div className="rounded-2xl" style={{ aspectRatio: PHOTO_RATIO, background: moment.imageSpec }} />
    </div>
  ) : null;

  const body = (
    <>
      {/* بلا صورةٍ يبدأ النصّ من أعلى البطاقة بجانب الزرّ، ومعها يأتي تحتها. */}
      <div className={kind === "MOOD" && media ? "px-4 empty:hidden [&:not(:empty)]:pt-3" : media ? "px-4 pt-3" : "min-h-[50px] pl-[52px] pr-4 pt-3.5"}>
        {moment.memoryOf ? <MemoryTag at={moment.memoryOf} /> : null}
        {kind === "GAME" ? (
          // لعبةٌ داخل اللحظة (القاعدة ٥٤١): تُلعب من التطبيق — الويبُ يقول ما هي ولا يرسم لوحتها.
          <p className="mb-2 flex items-center gap-1.5 text-[12.5px] font-bold text-clay-ink">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={asset("/composer/games.png")} alt="" className="h-[18px] w-[18px] object-contain" />
            {GAME_LINE[(moment as { game?: { kind: string } | null }).game?.kind ?? "XO"] ?? GAME_LINE.XO} — العبها من التطبيق
          </p>
        ) : null}
        {kind === "QUESTION" ? (
          <p className="mb-1.5 flex items-center gap-1.5 text-[12px] font-bold text-clay-ink">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={asset("/composer/question.png")} alt="" className="h-[18px] w-[18px] object-contain" />
            سؤال لدائرته
          </p>
        ) : null}
        {memoryEvent ? (
          <div className="mb-2 flex gap-2.5">
            <EventLine moment={moment} withNames={withNames} viewerId={viewerId} onCard />
          </div>
        ) : kind === "MOOD" ? null : moment.recapYear && moment.text ? (
          <RecapBlock text={moment.text} />
        ) : moment.text ? (
          <p dir="auto" className="mb-2 text-[13.5px] leading-relaxed text-ink">
            {moment.text}
            {moment.editedAt ? <span className="text-[11px] text-faint"> · عُدّلت</span> : null}
          </p>
        ) : null}
        {moment.recapYear ? null : <LinkPreview text={moment.text} className="mb-2" />}
        {kind === "QUESTION" ? (
          <div className="mb-2 flex flex-col items-start gap-1.5">
            <QuestionExtras moment={moment} />
            {moment.answersPrivate ? (
              <p className="text-[11.5px] text-muted">
                {moment.author.id === viewerId ? "الإجابات لك وحدك" : "إجابتك يراها صاحب السؤال وحده"}
              </p>
            ) : null}
            {moment.commentsLocked ? null : (
              <Link
                href={`/m/${moment.id}`}
                className="rounded-full border border-clay bg-clay-soft px-3.5 py-1.5 text-[12.5px] font-bold text-clay-ink"
              >
                {moment.author.id === viewerId
                  ? moment._count.comments
                    ? `${ar(moment._count.comments)} إجابة`
                    : "ما فيه إجابات بعد"
                  : "أضف إجابتك"}
              </Link>
            )}
          </div>
        ) : null}
        {moment.pollOptions.length ? (
          <Poll momentId={moment.id} options={moment.pollOptions} endsAt={moment.pollEndsAt} author={moment.author.id === viewerId} />
        ) : null}

        {/* الموقع على لحظةٍ أو صورة: سطرٌ صغير، لا حدثُ مكانٍ مستقل. */}
        {/* ويُضغط فيفتح الخرائط (القاعدة ٢١١). */}
        {moment.placeName ? (
          <p dir="auto" className="mb-2 text-[12px]">
            <PlaceLink
              url={mapsUrl(moment)}
              visitors={{ momentId: moment.id, place: moment.placeName }}
              className="flex items-center gap-1.5 font-semibold text-clay-ink hover:underline"
            >
              <PinIcon size={12} />
              {moment.placeName}
            </PlaceLink>
          </p>
        ) : null}

        {withNames.length > 0 ? (
          <p className="flex items-center gap-1.5 text-[12px] text-muted">
            <WithIcon size={13} />
            <WithNames people={moment.tags.map((t) => t.user)} viewerId={viewerId} />
          </p>
        ) : null}
      </div>
    </>
  );
  /* تعديلُ المتن بالسحب لصاحبها (القاعدة ٣١٩) — المتنُ وحده لا البطاقة. */
  const editable =
    trial &&
    moment.author.id === viewerId && (kind === "THOUGHT" || kind === "PHOTO") && !moment.recapYear && moment.pollOptions.length === 0;
  const head = editable ? (
    <MomentEditSwipe momentId={moment.id} text={moment.text ?? ""} required={kind === "THOUGHT"} gap={media ? 0 : 48}>
      {body}
    </MomentEditSwipe>
  ) : (
    body
  );

  return (
    <Row moment={moment} viewerId={viewerId} marks={marks}>
      {/* زرّ التفاعل في أعلى البطاقة: يُلمس قبل القراءة لا بعدها. */}
      <div className="overflow-hidden rounded-2xl border border-line bg-card">
        <MomentBar
          momentId={moment.id}
          momentKind={kind}
          mine={mine}
          isPlus={isPlus}
          author={moment.author.id === viewerId}
          moderate={moderate && moment.author.id !== viewerId}
          locked={moment.commentsLocked}
          people={mentionPeople(moment, viewerId)}
          inset
          media={media}
          extra={
            opens ? (
              <Link href={`/m/${moment.id}`} className="block">
                {head}
              </Link>
            ) : (
              head
            )
          }
          footer={
            <div className="px-4 pb-3 pt-2">
              <MomentFaces moment={moment} viewerId={viewerId} />
              {moment.comments.length > 0 ? (
                <div className="mt-2.5 border-t border-line pt-2.5">
                  <Comments moment={moment} viewerId={viewerId} moderate={moderate} trial={trial} isPlus={isPlus} />
                </div>
              ) : null}
              {moment.faces ? (
                <MomentActions momentId={moment.id} comments={moment._count.comments} saved={moment.saved ?? false} savers={moment.savers ?? 0} />
              ) : null}
            </div>
          }
        />
      </div>
    </Row>
  );
}

/** سطرُ اللعبة بنوعها (القاعدة ٥٤٣). */
const GAME_LINE: Record<string, string> = {
  XO: "تحدّى دائرته في اكس او",
  CONNECT4: "تحدّى دائرته في كونكت فور",
  DOTS: "يجمع دائرته في النقاط والمربعات",
  LETTERS: "يجمع دائرته في إنسان حيوان جماد",
  JACKAROO: "يجمع دائرته في جاكارو",
  LUDO: "يجمع دائرته في لودو",
  BALOOT: "يجمع دائرته على البلوت",
};
