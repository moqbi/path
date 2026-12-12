/** شكلُ الحال كما يردّها `/v1/games/:id` — نسخةُ `apps/mobile/lib/queries.ts`. */
export type Kind = "XO" | "CONNECT4" | "DOTS" | "LETTERS" | "JACKAROO" | "LUDO" | "BALOOT";
export type Person = { id: string; name: string; avatarMediaId: string | null };
export type JackMarble = { at: "yard" | "track" | "lane"; t: number; k?: number };
export type JackMove = {
  s: number;
  i: number;
  to?: { at: "track" | "lane"; t: number; k?: number };
  kill?: { s: number; i: number };
  swap?: { s: number; i: number };
  label: string;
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
export type Player = {
  seat: number;
  score: number;
  submitted: boolean;
  started: boolean;
  words?: string[];
  points?: number[];
  valid?: boolean[] | null;
  team?: number;
  user: Person;
};
export type Game = {
  id: string;
  kind: Kind;
  board: string;
  status: "WAITING" | "PLAYING" | "DONE";
  turnId: string | null;
  winnerId: string | null;
  winLine: number[];
  round: number;
  hostWins: number;
  guestWins: number;
  draws: number;
  host: Person;
  guest: Person | null;
  players?: Player[];
  /** من يحقّ له «ابدأ» الآن، ومتى ينتقل إلى المقعد التالي (القاعدة ٥٦٤). */
  beginBy?: string[];
  beginNextAt?: number;
  closedAt?: string | null;
  /** اكس او من خمس جولات (القاعدة ٥٧٥): آخرُ جولةٍ انتهت وعددُ جولات المباراة — خادمٌ أقدم لا يرسلهما. */
  lastRound?: { board: string; line: number[]; winnerId: string | null; round: number } | null;
  rounds?: number;
  jack?: JackView | null;
  ludo?: LudoView | null;
  baloot?: BalootView | null;
  boxes?: string;
  boxCounts?: number[];
  letter?: string | null;
  categories?: string[];
  seconds?: number;
  myLeft?: number | null;
  canPlay?: boolean;
  /** نقاطُ الخبرة حين تنتهي (القاعدة ٥٥٧): ما كسبه كلٌّ ومجموعُه. */
  xp?: Record<string, { gain: number; total: number }>;
  /** الرسائلُ الجاهزة الظاهرة الآن عند صور أصحابها. */
  says?: { userId: string; text: string; id: string; left: number }[];
};
