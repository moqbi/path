import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert } from "react-native";
import { api } from "./api";

/**
 * أسئلة الخادم في مكانٍ واحد.
 *
 * المفاتيح مكتوبةٌ هنا لا في الشاشات: شاشتان تكتبان `["feed"]` و
 * `["timeline"]` لنفس الشيء تعنيان ذاكرتين لا تتفقان أبداً.
 */
export const keys = {
  feed: (view: string) => ["feed", view] as const,
  moment: (id: string) => ["moment", id] as const,
  circle: ["circle"] as const,
  suggestions: ["circle", "suggestions"] as const,
  notes: ["notes"] as const,
  coinPacks: ["coinPacks"] as const,
  noteCount: ["notes", "count"] as const,
  store: ["store"] as const,
  me: ["me"] as const,
  user: (id: string) => ["user", id] as const,
  userMoments: (id: string) => ["user", id, "moments"] as const,
  dm: ["dm"] as const,
  thread: (id: string) => ["dm", id] as const,
  // تحت «dm» لتتحدّث مع المحادثات وشارتها (القاعدة ٢١٥).
  groups: ["dm", "groups"] as const,
  group: (id: string) => ["dm", "group", id] as const,
};

export type Person = {
  id: string;
  name: string;
  isPlus: boolean;
  /** «آثار لايت» (القاعدة ٥٨٣) — لوسمه الفضّيّ. */
  isLite?: boolean;
  avatarMediaId: string | null;
  frame: { spec: string; mediaId: string | null; frameHole?: number | null } | null;
  charm: { spec: string; mediaId: string | null } | null;
  tag: { name: string; bg: string; fg: string } | null;
};

/** لعبةٌ داخل اللحظة (القاعدة ٥٤١) — اكس او: «.» فارغة، «X» المضيف، «O» الخصم. */
export type GamePerson = { id: string; name: string; avatarMediaId: string | null; frame: Person["frame"] };

export type JackMarble = { at: "yard" | "track" | "lane"; t: number; k?: number };
export type JackMove = {
  s: number;
  i: number;
  to?: { at: "track" | "lane"; t: number; k?: number };
  kill?: { s: number; i: number };
  swap?: { s: number; i: number };
  label: string;
};
export type BalootView = {
  v: string;
  seat: number | null;
  phase: "bid1" | "bid2" | "play";
  dealer: number;
  face: string | null;
  bidTurn: number;
  bids: (string | null)[];
  hokmBy: number | null;
  mode: "sun" | "hokm" | null;
  trump: string | null;
  buyer: number | null;
  turn: number;
  trick: { seat: number; card: string }[];
  lastTrick: { seat: number; card: string }[] | null;
  lastWinner: number | null;
  tricks: [number, number];
  projects: { seat: number; name: string; value: number; belote: boolean }[];
  score: [number, number];
  rounds: { mode: "sun" | "hokm"; buyer: number; points: [number, number]; raw: [number, number]; note: string }[];
  over: number | null;
  log: string;
  counts: number[];
  hand: string[];
  legal: number[] | null;
  options: { bid: "pass" | "hokm" | "sun"; suit?: string }[] | null;
};
export type LudoView = {
  v: string;
  colors: number[];
  pos: number[][];
  turn: number;
  roll: number | null;
  die: number;
  log: string;
  last: { c: number; i: number; from: number; to: number } | null;
  over: number | null;
  canRoll: boolean;
  moves: { i: number; to: number }[] | null;
};
export type JackView = {
  v: string;
  marbles: JackMarble[][];
  turn: number;
  over: number | null;
  log: string;
  last: { s: number; i: number } | null;
  deck: number;
  counts: number[];
  owner: number;
  hands: { color: number; cards: string[] }[];
  moves: JackMove[][] | null;
  burn: boolean;
};

export type GameState = {
  id: string;
  kind: "XO" | "CONNECT4" | "DOTS" | "LETTERS" | "JACKAROO" | "LUDO" | "BALOOT";
  board: string;
  status: "WAITING" | "PLAYING" | "DONE";
  turnId: string | null;
  winnerId: string | null;
  winLine: number[];
  round: number;
  hostWins: number;
  guestWins: number;
  draws: number;
  updatedAt: string;
  host: GamePerson;
  guest: GamePerson | null;
  /** مقاعدُ الألعاب الجماعيّة (القاعدة ٥٤٣) — فارغةٌ في لعبتي الاثنين. */
  players?: {
    seat: number;
    score: number;
    submitted: boolean;
    started: boolean;
    words?: string[];
    points?: number[];
    /** ما ردّه حكَمُ «إنسان حيوان جماد» (القاعدة ٥٤٤) — `false` خطأ ولو بدأ بالحرف. */
    valid?: boolean[] | null;
    /** فريقُ جاكارو: المقعدُ الزوجيّ فريقٌ والفرديُّ فريق. */
    team?: number;
    user: GamePerson;
  }[];
  /** من يحقّ له «ابدأ» الآن (القاعدة ٥٦٤) — خادمٌ قبلها لا يرسله فيبقى لكلّ جالس. */
  beginBy?: string[];
  beginNextAt?: number;
  /** «إنهاء ونشر النتيجة» (القاعدة ٥٤٤): بعده لا جولة — اللعبُ من جديد لعبةٌ جديدة. */
  closedAt?: string | null;
  /** جاكارو (القاعدة ٥٤٤): الأحجارُ للجميع، والأوراقُ لصاحبها، والحركاتُ لمن عليه الدور. */
  jack?: JackView | null;
  /** لودو (القاعدة ٥٥٢): المواضعُ والنردُ للجميع، والأحجارُ التي تتحرّك لمن عليه الدور ورمى. */
  ludo?: LudoView | null;
  /** البلوت (القاعدة ٥٥٣): الأوراقُ لصاحبها، والمسموحُ وما يُقال لمن عليه الدور. */
  baloot?: BalootView | null;
  /** النقاط: مالكُ كلّ مربّع (رقمُ مقعده أو «.») وعددُ مربّعات كلّ مقعد. */
  boxes?: string;
  boxCounts?: number[];
  /** إنسان حيوان جماد: الحرفُ لمن كشفه، والخانات، ووقتُ كلّ لاعب، وما بقي لك. */
  letter?: string | null;
  categories?: string[];
  seconds?: number;
  myLeft?: number | null;
  /** يُتاح لك أن تنضمّ وتلعب — من `/v1/games/:id` وحده. */
  canPlay?: boolean;
};

export type Moment = {
  id: string;
  kind: string;
  text: string | null;
  placeName: string | null;
  placeCity: string | null;
  /** للخرائط — اختياريٌّ لخادمٍ أقدم، وبلاه يُبحث بالاسم. */
  lat?: number | null;
  lng?: number | null;
  musicTitle: string | null;
  musicArtist: string | null;
  musicUrl: string | null;
  musicThumb: string | null;
  imageSpec: string | null;
  /** موضعُ الصورة في إطار البطاقة بالمئة — `null` وسطٌ (قبل الحقل). */
  photoX?: number | null;
  photoY?: number | null;
  mediaId: string | null;
  /** مقطعُ اللحظة و`mediaId` غلافُه (القاعدة ٤٣٤) — خادمٌ قديم لا يرسله. */
  videoId?: string | null;
  /** الصورُ بعد الأولى (القاعدة ٣٤٣) — خادمٌ قديم لا يرسلها. */
  morePhotos?: string[];
  /** موضعُ كلٍّ منها (القاعدة ٣٤٨) — خادمٌ قديم لا يرسله فالوسط. */
  morePhotoPos?: { x: number; y: number }[];
  /** مقطعٌ في موضع كلٍّ منها (القاعدة ٥٤٢) — `morePhotos` غلافُه. خادمٌ قديم لا يرسله. */
  moreVideos?: (string | null)[];
  /** نسبةُ إطار لحظة آثار+ (القاعدة ٤٧٤) — `null` أو غائبةٌ فالمربّع. */
  ratio?: number | null;
  /** قفلُ التعليقات بيد صاحبها — اختياريٌّ لخادمٍ أقدم لا يرسله. */
  commentsLocked?: boolean;
  /** عدّلها صاحبُها (القاعدة ٣١٩) — خادمٌ قديم لا يرسله. */
  editedAt?: string | null;
  /** ملصقُ اللحظة (القاعدة ٥٦٧) — ونصُّها «ملصق» لنسخةٍ قديمة لا تعرفه. */
  sticker?: { mediaId: string } | null;
  /** الجمهور: الدائرة كلّها، أو تصنيف، أو أشخاصٌ بأعيانهم — اختياريٌّ لخادمٍ أقدم. */
  audience?: "CIRCLE" | "GROUP" | "PICKED" | "EXCEPT";
  /** ذكرى شاركها صاحبُها: تاريخُ الأصل (القاعدة ٢٣٥). */
  memoryOf?: string | null;
  /** «آثري في ٢٠٢٦» — ملخّصُ سنةٍ شاركه، والأرقامُ في `text`. */
  recapYear?: number | null;
  /** خياراتُ استطلاع المشرف (القاعدة ٢٨٩) — اختياريٌّ لخادمٍ أقدم. */
  pollOptions?: string[];
  pollEndsAt?: string | null;
  /** المود (القاعدة ٤٨٤) — خادمٌ قديم لا يرسله. */
  mood?: { id: string; emoji: string; name: string; color: string; mediaId: string | null } | null;
  /** سؤالٌ إجاباتُه لصاحبه ولكاتب كلٍّ منها وحدهما. */
  answersPrivate?: boolean;
  /** اللعبة (القاعدة ٥٤١) — خادمٌ قديم لا يرسلها. */
  game?: GameState | null;
  /** السؤال (القاعدة ٥٣٧): كم أجاب، وهل الإجاباتُ مغطّاةٌ عن القارئ حتى يجيب، وأفضلُها. خادمٌ قديم لا يرسلها. */
  answers?: number;
  answerLocked?: boolean;
  bestAnswer?: {
    id: string;
    body: string;
    stickerId: string | null;
    user: { id: string; name: string; avatarMediaId: string | null; frame?: { spec: string; mediaId: string | null; frameHole?: number | null; fit?: string | null } | null };
  } | null;
  createdAt: string;
  author: Person;
  tags: { id: string; name: string }[];
  reactions: {
    userId: string;
    kind: string;
    emoji: string | null;
    name: string;
    avatarMediaId: string | null;
    mine: boolean;
  }[];
  comments: {
    id: string;
    body: string;
    createdAt: string;
    /** ملصقٌ بدل النصّ (القاعدة ٢٩١) — والنصُّ «ملصق» لنسخةٍ لا تعرفه. */
    sticker?: { mediaId: string } | null;
    editedAt?: string | null;
    /** من أُشير إليه بـ@ (القاعدة ٣٨٧) — خادمٌ قديم لا يرسله. */
    mentionIds?: string[];
    /** الردُّ المقتبِس تحت تعليقٍ (القاعدة ٥٢٤). */
    replyToId?: string | null;
    replyTo?: { id: string; body: string; user: { id: string; name: string } } | null;
    /** التفاعلُ على التعليق (القاعدة ٥٢٤). */
    reactions?: CommentReaction[];
    /*
      الخادم يرسل الاشتراك والوسم مع كل تعليق منذ بُني، والجوّال كان
      يُسقطهما من النوع فلا يُرسمان — والويب يرسمهما (القاعدة ٥٨).
    */
    user: {
      id: string;
      name: string;
      avatarMediaId: string | null;
      isPlus?: boolean;
      isLite?: boolean;
      tag?: { name: string; bg: string; fg: string } | null;
      frame?: { spec: string; mediaId: string | null; frameHole?: number | null } | null;
      charm?: { spec: string; mediaId: string | null } | null;
    };
  }[];
  _count: { views: number; comments: number; reactions: number };
  /** وجوهُ اللحظة في صفّين (القاعدة ٥٢٦) — خادمٌ قديمٌ لا يرسلها فيُرسم الصفُّ القديم. */
  faces?: Face[];
  /** عددُ من لمسها كلّهم — لـ«+N». */
  people?: number;
  /** في مفضّلة القارئ (القاعدة ٥٢٥). */
  saved?: boolean;
  /** كم حفظها (القاعدة ٥٤٦) — عددٌ بلا أسماء، وخادمٌ قديمٌ لا يرسله. */
  savers?: number;
};

/** وجهٌ تحت اللحظة: تفاعلُه، أو فقاعةُ تعليقٍ إن علّق بلا تفاعل، أو لا شيء إن شاهد فقط. */
export type Face = {
  id: string;
  name: string;
  avatarMediaId: string | null;
  frame?: { spec: string; mediaId: string | null; frameHole?: number | null } | null;
  reaction: { kind: string; emoji: string | null } | null;
  commented: boolean;
};

/** تفاعلُ تعليق (القاعدة ٥٢٤). */
export type CommentReaction = { kind: string; emoji: string | null; userId: string };

type Page = { moments: Moment[]; nextCursor?: string };

/**
 * الخطّ الزمني بصفحاتٍ بمؤشّر.
 *
 * المؤشّر لا الرقم: لحظةٌ تُنشر أثناء التصفّح تزيح كل شيء صفحةً، فيتكرّر
 * ما قُرئ ويسقط ما لم يُقرأ.
 */
/**
 * لحظاتُ ملفٍّ بصفحاتٍ بمؤشّر — «أنا» وملفُّ الصديق. كانت صفحةً واحدة (٤٠ ثمّ ٢٠)
 * فلا يُحمَّل ما قبلها مهما نزل صاحبُها. `more()` يجلب التالية ببلوغ آخر القائمة،
 * والمكرّرُ بين صفحتين يُطوى بمعرّفه.
 */
export function usePagedMoments(queryKey: readonly unknown[], path: string, enabled = true) {
  const query = useInfiniteQuery({
    queryKey,
    enabled,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ limit: "20" });
      if (pageParam) params.set("cursor", pageParam);
      return api<Page>(`${path}?${params}`);
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const seen = new Set<string>();
  const moments: Moment[] = [];
  for (const page of query.data?.pages ?? []) {
    for (const moment of page.moments) {
      if (seen.has(moment.id)) continue;
      seen.add(moment.id);
      moments.push(moment);
    }
  }
  return {
    moments,
    isLoading: query.isLoading,
    loadingMore: query.isFetchingNextPage,
    refetch: query.refetch,
    more: () => {
      if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
    },
  };
}

export function useFeed(view: "" | "private" | "saved" = "") {
  return useInfiniteQuery({
    queryKey: keys.feed(view),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => {
      // «المفضلة» (القاعدة ٥٢٥): ما حفظه القارئ بعلامة أسفل البطاقة.
      const path = view === "private" ? "/v1/feed/private" : view === "saved" ? "/v1/feed/saved" : "/v1/feed";
      const query = new URLSearchParams({ limit: "20" });
      if (pageParam) query.set("cursor", pageParam);
      return api<Page>(`${path}?${query}`);
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}

/**
 * «آثارنا»: ما يجمعك بصديقٍ بعينه.
 *
 * صفحةٌ واحدة بلا مؤشّر — الخادم يردّ ثمانين لحظة كما في الويب: ما
 * يجمع اثنين ليس تدفّقاً لا ينتهي.
 */
export const useTogether = (friendId: string) =>
  useQuery({
    queryKey: ["feed", "together", friendId],
    enabled: friendId.length > 0,
    queryFn: () =>
      api<{ moments: Moment[]; since: string | null }>(`/v1/feed/together/${friendId}`),
  });

export const useMoment = (id: string) =>
  useQuery({ queryKey: keys.moment(id), queryFn: () => api<{ moment: Moment }>(`/v1/moments/${id}`) });

export const useCircle = () =>
  useQuery({
    queryKey: keys.circle,
    queryFn: () =>
      api<{
        members: (Person & {
          memberNo: number;
          city: string | null;
          lastSeenAt: string | null;
          /** تصنيفُ هذا الصديق عندك — يراه صاحبه وحده. */
          groupId: string | null;
          /** حسابُ الإدارة أو من له اللوحة كلّها — لا يُحظر (القاعدة ٣١٨). خادمٌ قديم لا يرسله. */
          staff?: boolean;
        })[];
        requests: { id: string; createdAt: string; note?: string | null; requester: Person & { memberNo: number } }[];
        groups: { id: string; name: string; count: number }[];
        cap: number;
        left: number;
      }>("/v1/circle"),
    // «متصل» يتبدّل كل دقيقة، فالقائمةُ تُسأل كل دقيقة ما دامت ظاهرة.
    refetchInterval: 60_000,
  });

export type Note = {
  id: string;
  kind: "REACTION" | "COMMENT" | "TAG" | "FRIEND" | "MESSAGE" | "GIFT" | "STORE";
  at: string;
  text: string;
  href: string;
  /** خبرُ المتجر لا صاحب له، فيجلس رسمُ الصنف مكان الصورة. */
  person?: { id: string; name: string; avatarMediaId: string | null };
  item?: { spec: string; mediaId: string | null };
  emoji?: string | null;
  reaction?: string;
  thumb?: string | null;
  /** صفٌّ مجمّع (القاعدة ٥٦٥) — خادمٌ قبلها لا يرسلها، فيُقرأ الصفُّ مفرداً. */
  quote?: string | null;
  people?: { id: string; name: string; avatarMediaId: string | null }[];
  count?: number;
  faces?: { reaction: string; emoji: string | null }[];
  ids?: string[];
};

export const useNotes = () =>
  useQuery({
    queryKey: keys.notes,
    queryFn: () => api<{ notes: Note[]; seenAt?: string | null }>("/v1/notifications?grouped=1"),
  });

export const useNoteCount = () =>
  useQuery({
    queryKey: keys.noteCount,
    queryFn: () => api<{ unseen: number }>("/v1/notifications/count"),
    refetchInterval: 60_000,
  });

/**
 * عددُ الرسائل غير المقروءة — لشارة المحادثات في رأس اللحظات.
 * ومفتاحُه تحت `["dm"]`، فكلُّ إبطالٍ للمحادثات بعد قراءةٍ يُعيد عدّه.
 */
export const useUnreadDm = () =>
  useQuery({
    queryKey: [...keys.dm, "unread"],
    queryFn: () => api<{ unread: number }>("/v1/dm/unread"),
    refetchInterval: 60_000,
  });

export type StoreItem = {
  id: string;
  kind: "FRAME" | "BACKGROUND" | "THEME" | "CHARM" | "BUNDLE" | "GALLERY" | "BOOK";
  name: string;
  priceCoins: number;
  /** ثوبُ غلاف الكتاب (القاعدة ٤٠٥) — لصنف `BOOK`. */
  bookSkin?: string | null;
  spec: string;
  mediaId: string | null;
  /** اتّساعُ فراغ الإطار الأوسط: الوجه يجلس فيه لا في مربّع الرسم. */
  frameHole?: number | null;
  plusOnly: boolean;
  earnedAfterDays: number | null;
  limited: boolean;
  categoryId: string | null;
  /** المجموعةُ داخل نوعه — «مجموعة الورود» في التشارمز. */
  collectionId?: string | null;
  /** مُدَدُ الشراء وأسعارُها — فارغةٌ لصنفٍ يُشترى مرّةً ويبقى. */
  plans?: { id: string; days: number; priceCoins: number }[];
  palette: string | null;
  /** ما تحمله الحزمة — فارغٌ لما ليس حزمة. */
  holds?: { item: { id: string; name: string; kind: string; spec: string; mediaId: string | null } }[];
  /** صورةُ إعلان الحزمة: بطاقتُها في المتجر تعرضها بدل رسوم ما فيها. */
  promoMediaId?: string | null;
};

export const useStore = () =>
  useQuery({
    queryKey: keys.store,
    queryFn: () =>
      api<{
        categories: { id: string; name: string; slug: string }[];
        collections?: { id: string; name: string; kind: string }[];
        items: StoreItem[];
        owned: string[];
        /** متى ينتهي ما اشتُري بمدّة — بمعرّف الصنف. */
        expires?: Record<string, string>;
        rows: {
          fresh: StoreItem[];
          charms?: StoreItem[];
          frames?: StoreItem[];
          /** أثوابُ قاعة المعرض (القاعدة ٣٤٨) — لمن يقول `x-store-kinds: gallery` وحده. */
          halls?: StoreItem[];
          /** أغلفةُ كتاب السنة (القاعدة ٤٠٥) — لمن يقول `x-store-kinds: book`. */
          books?: StoreItem[];
          themes: StoreItem[];
          bundles: StoreItem[];
          limited: StoreItem[];
        };
        coins: number;
        isPlus: boolean;
        /** خصمُ صاحب الحساب (القاعدة ٥٨٣) — وخادمٌ قديم لا يرسله. */
        discount?: number;
        daysHere: number;
        equipped: { frame: string | null; theme: string | null; charm: string | null; hall?: string | null };
      }>("/v1/store"),
  });

/**
 * باقات النقاط المعروضة.
 *
 * السعر يأتي من الخادم للعرض، لكنّ ما يُخصم فعلاً يقرّره المتجر بعملة
 * المشتري — ولذلك تُقرأ الأسعار من المتجر نفسه في شاشة الشحن حين تتوفّر.
 */
export type CoinPack = {
  id: string;
  name: string;
  coins: number;
  priceHalalas: number;
  sku: string;
};

export const useCoinPacks = () =>
  useQuery({
    queryKey: keys.coinPacks,
    queryFn: () => api<{ packs: CoinPack[] }>("/v1/coins/packs"),
  });

/** المقترحون: من يجمعك بهم صديقٌ مشترك — لا بحث بالاسم ولا بالبريد. */
export const useSuggestions = () =>
  useQuery({
    queryKey: keys.suggestions,
    queryFn: () => api<{ people: (Person & { mutual: number })[] }>("/v1/circle/suggestions"),
  });

export const useProfile = (id: string) =>
  useQuery({ queryKey: keys.user(id), queryFn: () => api<{ person: Record<string, unknown> }>(`/v1/users/${id}`) });

/**
 * التفاعل: يُكتب في الشاشة قبل أن يصل الخادم.
 *
 * ضغطةٌ تنتظر ردّ الشبكة تبدو معطّلة على شبكةٍ بطيئة. والخطأ يُرجع
 * الحالة كما كانت — لا يُترك وجهٌ ظاهرٌ لم يُسجَّل.
 */
export function useReact(momentId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { kind: string; emoji?: string }) =>
      api<{ reacted: boolean }>(`/v1/moments/${momentId}/react`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    /*
      الرفضُ يُقال (القاعدة ٩٠): الخادمُ يردّ تفاعلاً حصره صاحبُ اللحظة في
      تصنيف، أو إيموجي حرّاً بعد انتهاء آثار+ — وكانت اللوحة تُطوى بصمت
      فيُقرأ ذلك «ضغطتُ ولم يحدث شيء».
    */
    onError: (error) => Alert.alert("ما تمّ التفاعل", error instanceof Error ? error.message : undefined),
    /*
      كلُّ قائمةٍ تحمل اللحظة: الخطُّ الزمنيّ، وصفحتُها، وملفُّ الصديق،
      و«أنا». كان التحديثُ للأوّلين وحدهما، فالتفاعلُ من ملفّ صديقٍ لا يظهر.
    */
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ["feed"] });
      void client.invalidateQueries({ queryKey: keys.moment(momentId) });
      void client.invalidateQueries({ queryKey: ["user"] });
      void client.invalidateQueries({ queryKey: ["me", "moments"] });
    },
  });
}

export function useComment(momentId: string) {
  const client = useQueryClient();
  return useMutation({
    // نصٌّ أو ملصق (القاعدة ٢٩١): الملصقُ يُرسَل بمعرّفه والخادمُ يكتب نصَّه.
    // ومعه من أُشير إليه بـ@ (القاعدة ٣٨٧).
    mutationFn: (input: string | { stickerId: string } | { body: string; mentions?: string[]; replyTo?: string }) =>
      api(`/v1/moments/${momentId}/comments`, {
        method: "POST",
        body: JSON.stringify(typeof input === "string" ? { body: input } : input),
      }),
    // كالتفاعل: تعليقٌ رُدّ (قفلٌ، أو كلمةٌ ممنوعة) يُقال ولا يختفي بصمت.
    onError: (error) => Alert.alert("ما أُرسل التعليق", error instanceof Error ? error.message : undefined),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: keys.moment(momentId) });
      void client.invalidateQueries({ queryKey: ["feed"] });
      void client.invalidateQueries({ queryKey: ["user"] });
      void client.invalidateQueries({ queryKey: ["me", "moments"] });
    },
  });
}

/** لوحةُ صاحب اللحظة: من شاهد ومن تفاعل، وقفلُ التعليقات. */
export type Audience = {
  commentsLocked: boolean;
  views: number;
  people: {
    user: {
      id: string;
      name: string;
      avatarMediaId: string | null;
      frame: { spec: string; mediaId: string | null; frameHole?: number | null } | null;
    };
    reaction: { kind: string; emoji: string | null } | null;
  }[];
};

export const useAudience = (momentId: string, enabled: boolean) =>
  useQuery({
    queryKey: ["audience", momentId],
    queryFn: () => api<Audience>(`/v1/moments/${momentId}/audience`),
    enabled,
  });

export function useLockComments(momentId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (locked: boolean) =>
      api(`/v1/moments/${momentId}/comments-lock`, { method: "POST", body: JSON.stringify({ locked }) }),
    onMutate: (locked) => {
      client.setQueryData<Audience>(["audience", momentId], (old) => (old ? { ...old, commentsLocked: locked } : old));
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ["audience", momentId] });
      void client.invalidateQueries({ queryKey: keys.moment(momentId) });
      void client.invalidateQueries({ queryKey: ["feed"] });
      void client.invalidateQueries({ queryKey: ["me", "moments"] });
    },
  });
}

export type StoryRing = {
  userId: string;
  name: string;
  avatarMediaId: string | null;
  frame: { spec: string; mediaId: string | null; frameHole?: number | null } | null;
  fresh: boolean;
  count: number;
  /** فيها قصّةٌ خاصّة — قفلٌ على الحلقة (القاعدة ٢١٩). اختياريٌّ لخادمٍ أقدم. */
  private?: boolean;
};

export const useRings = () =>
  useQuery({ queryKey: ["stories"], queryFn: () => api<{ rings: StoryRing[] }>("/v1/stories") });
