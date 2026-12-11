import type { Game } from "./types";
import { prefs as soundPrefs, setKind, setMusicUrl, setPrefs, sfx, type Sfx, type SoundPrefs } from "./sound";
import { setColors } from "./palette";

/**
 * الجسر بين الصفحة ومضيفها (القاعدة ٥٥٤). **الصفحةُ لا تحمل توكناً ولا تكلّم الخادم**: المضيفُ
 * — التطبيقُ في WebView، أو صفحةُ العرض — يرسل الحالَ كما ردّها الخادم، والصفحةُ ترسم وترسل
 * «افعل»، والمضيفُ ينادي الخادم بجلسته ثمّ يرسل الحالَ الجديدة. فالقواعدُ والصلاحيّةُ هناك.
 */
export type ToHost =
  | { type: "ready" }
  | { type: "act"; id: number; path: string; body?: object }
  | { type: "close" }
  | { type: "new"; kind: string }
  | { type: "haptic"; style: "light" | "medium" | "success" | "warning" }
  | { type: "party-off" }
  | { type: "prefs"; sound: SoundPrefs };

export type FromHost =
  | {
      type: "init"; me: string; top?: number; bottom?: number; reduce?: boolean; pieces?: Record<string, string>;
      /** تصميمُ اللعبة من لوحة التحكّم (القاعدة ٥٥٩): صورةُ الطاولة وظهرُ الورق — `data:` يجلبها المضيف. */
      design?: { table?: string; board?: string; cardBack?: string; music?: string; colors?: string[]; accent?: string };
      /** ما اختاره صاحبُ الجهاز للصوت آخرَ مرّة، يحفظه المضيف. */
      sound?: SoundPrefs;
    }
  | { type: "state"; game: Game; live?: boolean; avatars?: Record<string, string> }
  | { type: "celebrate" }
  | { type: "result"; id: number; ok: boolean; error?: string };

export const store = {
  me: "",
  game: null as Game | null,
  live: false,
  avatars: {} as Record<string, string>,
  top: 0,
  bottom: 0,
  reduce: typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches,
  busy: null as string | null,
  error: null as string | null,
  party: false,
  /** متى وصلت الحالُ — الفقاعاتُ تذهب بعد `left` منها. */
  saysAt: 0,
  phrases: false,
  /** صورُ الأحجار لكلّ لون (`data:` أو رابطٌ من الصفحة نفسها) — تُبدَّل بلا لمس الطاولة. فارغةً تُرسم الأحجارُ المرسومة. */
  pieces: {} as Record<string, string>,
  /** حالُ الواجهة لكلّ لعبة (الورقةُ المختارة…) — تُمسح مع كلّ نسخةٍ جديدةٍ من اللوحة. */
  ui: {} as Record<string, any>,
  uiKey: "",
  /** صورةُ الطاولة وظهرُ الورق من اللوحة — فارغين يُرسم «ليل آثار». */
  tableImg: "",
  /** صورةُ اللوح في الوسط (لوحُ لودو أو جاكارو، أو جوخُ البلوت…) تحلّ محلّ المرسوم. */
  boardImg: "",
  cardBack: "",
  /** لونُ اللمسة من اللوحة — الأزرارُ والحلقات. */
  accent: "",
  turnSeen: "" as string | null,
  soundSet: false,
};

let paint: () => void = () => {};
export const onPaint = (fn: () => void) => (paint = fn);
let queued = false;
export function rerender() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    paint();
  });
}

type Win = Window & {
  ReactNativeWebView?: { postMessage: (data: string) => void };
  __ATHAR_HOST__?: (msg: ToHost) => void;
  athar?: (msg: FromHost) => void;
};
const w = window as Win;

export function send(msg: ToHost) {
  if (w.__ATHAR_HOST__) w.__ATHAR_HOST__(msg);
  else if (w.ReactNativeWebView) w.ReactNativeWebView.postMessage(JSON.stringify(msg));
  else if (w.parent !== w) w.parent.postMessage(msg, "*");
}

const TOUCH: Record<string, Sfx> = { light: "tap", medium: "place", success: "win", warning: "error" };
/** لمسةُ الجهاز ومعها صوتُها — والصوتُ وحده يُطفأ من الرأس. */
export const haptic = (style: "light" | "medium" | "success" | "warning" = "light", sound?: Sfx) => {
  send({ type: "haptic", style });
  sfx(sound ?? TOUCH[style]);
};
export { sfx };

/** يحفظ المضيفُ اختيارَ الصوت لهذا الجهاز. */
export function saveSound(next: Partial<SoundPrefs>) {
  setPrefs(next);
  send({ type: "prefs", sound: { ...soundNow() } });
  rerender();
}
export const soundNow = () => ({ music: soundPrefs.music, sfx: soundPrefs.sfx });

const pending = new Map<number, (ok: boolean) => void>();
let seq = 0;

/**
 * يرسل الفعلَ إلى المضيف. `guess` يرسم الحركةَ قبل الردّ فلا ينتظرها الإصبع، والحالُ التي
 * تصل بعدها تكتب فوقها — وبالفشل يعيد المضيفُ الحالَ من الخادم.
 */
export function act(path: string, body?: object, tag = path, guess?: (g: Game) => Game) {
  if (store.busy) return Promise.resolve(false);
  store.busy = tag;
  store.error = null;
  if (guess && store.game) store.game = guess(store.game);
  rerender();
  const id = ++seq;
  return new Promise<boolean>((resolve) => {
    pending.set(id, resolve);
    send({ type: "act", id, path, body });
  });
}

export function receive(msg: FromHost) {
  if (msg.type === "init") {
    store.me = msg.me;
    store.top = msg.top ?? store.top;
    store.bottom = msg.bottom ?? store.bottom;
    if (msg.reduce !== undefined) store.reduce = msg.reduce;
    if (msg.pieces) store.pieces = msg.pieces;
    if (msg.design) {
      store.tableImg = msg.design.table ?? "";
      store.boardImg = msg.design.board ?? "";
      store.cardBack = msg.design.cardBack ?? "";
      store.accent = /^#[0-9a-fA-F]{6}$/.test(msg.design.accent ?? "") ? msg.design.accent! : "";
      setColors(msg.design.colors);
      setMusicUrl(msg.design.music ?? "");
    }
    // من طلب «قلّل الحركة» يبدأ صامتاً (القاعدة ٣٦) — وما اختاره بيده يسبق ذلك. مرّةً: «init» ثانٍ يحمل التصميم لا يُعيد الصوت.
    if (!store.soundSet) {
      store.soundSet = true;
      setPrefs(msg.sound ?? (store.reduce ? { music: false, sfx: false } : { music: true, sfx: true }));
    }
  } else if (msg.type === "state") {
    store.game = msg.game;
    setKind(msg.game.kind);
    // دورُك: نغمةٌ قصيرة حين يصير الدورُ لك — لا مع كلّ حالٍ تصل.
    const mine = msg.game.status === "PLAYING" && msg.game.turnId === store.me;
    if (mine && store.turnSeen !== store.me && store.turnSeen !== "") sfx("turn");
    store.turnSeen = mine ? store.me : msg.game.turnId;
    store.live = Boolean(msg.live);
    store.saysAt = Date.now();
    const soonest = Math.min(...(msg.game.says ?? []).map((x) => x.left));
    if (Number.isFinite(soonest)) setTimeout(rerender, soonest + 60);
    if (msg.avatars) store.avatars = { ...store.avatars, ...msg.avatars };
    const key = `${msg.game.id}:${msg.game.board}:${msg.game.jack?.v ?? ""}:${msg.game.ludo?.v ?? ""}:${msg.game.baloot?.v ?? ""}:${msg.game.status}`;
    if (key !== store.uiKey) {
      store.uiKey = key;
      const keep = store.ui.words;
      store.ui = keep ? { words: keep } : {};
    }
  } else if (msg.type === "celebrate") store.party = true;
  else if (msg.type === "result") {
    store.busy = null;
    if (!msg.ok) {
      store.error = msg.error ?? "تعذّر";
      haptic("warning");
    }
    pending.get(msg.id)?.(msg.ok);
    pending.delete(msg.id);
  }
  rerender();
}

w.athar = receive;
window.addEventListener("message", (e) => {
  const data = typeof e.data === "string" ? safeParse(e.data) : e.data;
  if (data && typeof data === "object" && "type" in data) receive(data as FromHost);
});
// أندرويد يرسل إلى `document` لا `window`.
document.addEventListener("message", (e) => {
  const data = safeParse((e as MessageEvent).data);
  if (data) receive(data as FromHost);
});
function safeParse(s: unknown) {
  if (typeof s !== "string") return null;
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

/*
 * لعبةٌ لا صفحةُ متصفّح (القاعدة ٥٦١): الضغطُ المطوّل لا يفتح قائمة، والإصبعان لا يكبّران (`gesturestart`
 * في آبل يتجاهل `user-scalable=no`)، والنقرتان لا تكبّران، والصورُ لا تُسحب.
 */
const stop = (e: Event) => e.preventDefault();
document.addEventListener("contextmenu", stop);
document.addEventListener("gesturestart", stop as EventListener, { passive: false } as AddEventListenerOptions);
document.addEventListener("gesturechange", stop as EventListener, { passive: false } as AddEventListenerOptions);
document.addEventListener("dragstart", stop);
document.addEventListener("dblclick", stop, { passive: false });
document.addEventListener(
  "touchmove",
  (e) => {
    if ((e as TouchEvent).touches.length > 1) e.preventDefault();
  },
  { passive: false },
);
