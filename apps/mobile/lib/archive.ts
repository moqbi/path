import type { CoverSkin } from "../components/book-cover";
import type { BookPrefs } from "@athar/shared";
/** «أرشيفي» و«سنتك في كتاب» (القاعدة ٢٤٤) — ما يردّه `/v1/archive`. */
export type ArchiveMoment = {
  id: string;
  kind: string;
  text: string | null;
  placeName: string | null;
  placeCity: string | null;
  musicTitle: string | null;
  musicArtist: string | null;
  musicThumb: string | null;
  mediaId: string | null;
  /** مقطعٌ و`mediaId` غلافُه (القاعدة ٤٣٤) — خادمٌ قديم لا يرسله. */
  videoId?: string | null;
  photoX: number | null;
  photoY: number | null;
  createdAt: string;
  /** للمعرض (القاعدة ٣٤٩) — خادمٌ قديم لا يرسلها. */
  morePhotos?: string[];
  morePhotoPos?: { x: number; y: number }[];
  echo?: HallEcho;
  /** المود (القاعدة ٤٨٤) — خادمٌ قديم لا يرسله. */
  mood?: { emoji: string; name: string; color?: string | null; mediaId?: string | null } | null;
  /** نتيجةُ لعبةٍ نشرها وانتهت (القاعدة ٥٧٧) — لمن يرسل `x-archive-games`. */
  game?: ArchiveGame;
};

const GAME_TITLES: Record<string, string> = {
  XO: "اكس او",
  CONNECT4: "كونكت فور",
  DOTS: "النقاط والمربعات",
  LETTERS: "إنسان حيوان جماد",
  JACKAROO: "جاكارو",
  LUDO: "لودو",
  BALOOT: "بلوت",
};

/** بطاقةُ نتيجة اللعبة: الجولاتُ في اللعبتين الثنائيّتين، والمركزُ في الجماعيّة. */
export type ArchiveGame = {
  kind: string;
  result: "WIN" | "LOSS" | "DRAW";
  mine?: number;
  theirs?: number;
  score?: number;
  place?: number;
  of: number;
  /** الخصوم — `null` لمن لا يُسمّى (خارج دائرته اليوم أو محجوب). */
  with: (string | null)[];
};

/** صدى اللحظة في القاعة: كم تفاعلاً وتعليقاً، وأحدثُ من تفاعل بوجهه. */
export type HallEcho = {
  reactions: number;
  comments: number;
  faces: { kind: string; emoji: string | null; name: string; avatarMediaId: string | null }[];
};

export type HallImages = { wall: string | null; floor: string | null; frame: string | null };

export type ArchivePage = {
  moments: ArchiveMoment[];
  nextCursor?: string;
  limited: boolean;
  hidden: number;
  /** ثوبُ القاعة الملبوس — مع الصفحة الأولى (القاعدة ٣٤٨). */
  hallSkin?: string | null;
  /** صورُ الثوب (القاعدة ٣٥٠): نقشا الجدار والأرضيّة وإطارُ الصورة — كلٌّ اختياريّ. */
  hallImages?: HallImages | null;
};

/** لمن كانت اللحظة الخاصّة — يُكتب في الكتاب (القاعدة ٢٥٦). */
export type BookPrivate = { audience: "GROUP" | "PICKED" | "EXCEPT"; group: string | null; people: string[] };
/** صدى اللحظة في دائرتها (القاعدة ٢٥٩): أكثرُ تفاعلٍ وصلها وتعليقٌ يُقتبس. */
export type BookEcho = {
  reactions: number;
  top: { kind: string; emoji: string | null; count: number } | null;
  reactors: string[];
  comments: number;
  quote: { name: string; text: string } | null;
};
export type BookMoment = ArchiveMoment & {
  with?: string[];
  private?: BookPrivate | null;
  /** جملةُ الراوي — خادمٌ قديمٌ بلاها يُرسم بسطره كما كان. */
  story?: string;
  echoText?: string | null;
  echo?: BookEcho | null;
};

export type Book = {
  year: number;
  name: string;
  memberNo: number;
  avatarMediaId: string | null;
  partial: boolean;
  stats: {
    moments: number;
    photos: number;
    places: number;
    songs: number;
    thoughts: number;
    cities: string[];
    topPlace: { name: string; visits: number } | null;
    topSong: string | null;
    /** ما وصله من دائرته في السنة، أسطراً جاهزة (القاعدة ٢٥٩). */
    circleLines?: string[];
  };
  moments: BookMoment[];
  /** تجهيزُ الكتاب (القاعدة ٣٧٨): هل يملكه (آثار+)، وما اختاره — وخادمٌ قديم بلاهما فالأصل. */
  custom?: boolean;
  prefs?: BookPrefs;
  /** غلافُ المتجر المختار، وما يملكه منها (القاعدة ٤٠٥) — خادمٌ قديم بلاهما. */
  coverSkin?: CoverSkin | null;
  ownedCovers?: CoverSkin[];
  /** صفحةٌ لكلّ يوم بتوقيت الرياض — خادمٌ قديم بلاها يُجمَّع منه هنا. */
  days?: { day: string; moments: BookMoment[] }[];
};

const names = (list: string[]) =>
  list.length <= 1 ? list.join("") : `${list.slice(0, -1).join("، ")} و${list.at(-1)}`;

/** «لحظة خاصة — شاركتها مع نورة وخالد» بلسان صاحبها. */
export function privateNote(moment: BookMoment): string | null {
  const p = moment.private;
  if (!p) return null;
  if (p.audience === "PICKED") return p.people.length ? `لحظة خاصة — شاركتها مع ${names(p.people)}` : "لحظة خاصة";
  if (p.audience === "GROUP") return p.group ? `لحظة خاصة — لتصنيف ${p.group}` : "لحظة خاصة";
  // «الكل ما عدا» عامّةٌ لا خاصّة — بقرار المالك: يُقال لمن لم تكن، بلا «خاصة».
  return p.group ? `للكل ما عدا ${p.group}` : null;
}

export const withNames = (moment: BookMoment) => (moment.with?.length ? `مع ${names(moment.with)}` : null);

/** سطرُ اللحظة في البلاطة والكتاب: ما يُقرأ منها بلا صورة. */
export function momentLine(moment: ArchiveMoment): string {
  switch (moment.kind) {
    case "PLACE":
      return moment.placeName ?? "مكان";
    case "MUSIC":
      return moment.musicTitle ? `${moment.musicTitle}${moment.musicArtist ? ` — ${moment.musicArtist}` : ""}` : "أغنية";
    case "CITY":
      return `وصلت إلى ${moment.text ?? moment.placeCity ?? ""}`.trim();
    case "SLEEP":
      return "نمت";
    case "WAKE":
      return "صحيت";
    case "MOOD":
      return [moment.mood ? `${moment.mood.emoji} ${moment.mood.name}` : "مود", moment.text].filter(Boolean).join(" — ");
    case "GAME":
      return moment.game
        ? `${GAME_TITLES[moment.game.kind] ?? "لعبة"} · ${moment.game.result === "WIN" ? "فوز" : moment.game.result === "LOSS" ? "خسارة" : "تعادل"}`
        : "لعبة";
    default:
      return moment.text ?? "";
  }
}

/** ما يراه غيرُ المشترك من أرشيفه — `FREE_ARCHIVE_DAYS` في الخادم (القاعدة ٢٤٤). */
export const FREE_DAYS = 183;
