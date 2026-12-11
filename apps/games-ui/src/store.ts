import type { Game } from "./types";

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
  | { type: "party-off" };

export type FromHost =
  | { type: "init"; me: string; top?: number; bottom?: number; reduce?: boolean; pieces?: Record<string, string> }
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

export const haptic = (style: "light" | "medium" | "success" | "warning" = "light") => send({ type: "haptic", style });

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
  } else if (msg.type === "state") {
    store.game = msg.game;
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
