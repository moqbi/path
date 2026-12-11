import { AppState } from "react-native";
import { useEffect, useState } from "react";
import { baseUrl, currentAccess, renewAccess } from "./api";

/**
 * الخطُّ الحيّ للألعاب (القاعدة ٥٤٥): وصلةُ `/v1/live` واحدةٌ للتطبيق كلّه، تُفتح ما دام
 * مشتركٌ واحدٌ على الأقلّ (شاشةُ لعبةٍ أو بطاقتُها ظاهرة) وتُغلق بعد آخرهم — لا وصلةَ
 * مفتوحةً تأكل البطاريّة والتطبيقُ لا يعرض لعبة. وفي الخلفيّة تُغلق، وبالعودة تُفتح.
 *
 * **الخادمُ يرسل معرّفَ اللحظة وحده**، والحالُ تُقرأ من `/v1/games/:id` بشروط القارئ.
 * والسؤالُ الدوريّ يبقى شبكةَ أمان: يُبطَأ حين يقول الخادمُ في «ready» إنّه يدفع الألعاب
 * (`games: true`) — خادمٌ قبلها لا يقولها، فيبقى السؤالُ بسرعته.
 */

type Handler = (data: { momentId: string }) => void;

const handlers = new Set<Handler>();
const ready = new Set<(on: boolean) => void>();
let socket: WebSocket | null = null;
let up = false;
let wait = 1000;
let retry: ReturnType<typeof setTimeout> | null = null;
let foreground = AppState.currentState === "active";

const wsUrl = (token: string) => `${baseUrl.replace(/^http/, "ws")}/v1/live?token=${encodeURIComponent(token)}`;

function setUp(on: boolean) {
  if (up === on) return;
  up = on;
  for (const fn of ready) fn(on);
}

function close() {
  if (retry) clearTimeout(retry);
  retry = null;
  const was = socket;
  socket = null;
  setUp(false);
  if (was) {
    was.onclose = null;
    was.onerror = null;
    was.onmessage = null;
    try {
      was.close();
    } catch {
      /* مغلقةٌ أصلاً */
    }
  }
}

function later() {
  if (retry || handlers.size === 0 || !foreground) return;
  retry = setTimeout(() => {
    retry = null;
    open();
  }, wait);
  wait = Math.min(wait * 2, 30_000);
}

function open() {
  if (socket || handlers.size === 0 || !foreground) return;
  const token = currentAccess();
  if (!token) {
    later();
    return;
  }
  const ws = new WebSocket(wsUrl(token));
  socket = ws;
  ws.onmessage = (event) => {
    try {
      const { event: name, data } = JSON.parse(String(event.data)) as { event: string; data: unknown };
      if (name === "ready") {
        wait = 1000;
        setUp(Boolean((data as { games?: boolean } | null)?.games));
      } else if (name === "game" && data && typeof (data as { momentId?: unknown }).momentId === "string") {
        for (const fn of handlers) fn(data as { momentId: string });
      }
    } catch {
      /* حدثٌ لا نعرفه */
    }
  };
  ws.onclose = (event) => {
    if (socket !== ws) return;
    socket = null;
    setUp(false);
    // ٤٤٠١: التوكن انتهى — يُجدَّد ثمّ يُعاد الاتّصال، لا محاولاتٌ بتوكنٍ ميّت.
    if (event.code === 4401) void renewAccess().finally(later);
    else later();
  };
  ws.onerror = () => {
    /* يتبعه onclose */
  };
}

AppState.addEventListener("change", (state) => {
  const active = state === "active";
  if (active === foreground) return;
  foreground = active;
  if (active) {
    wait = 1000;
    open();
  } else close();
});

/** يستمع لحدث `game`، ويفتح الوصلة ما دام مستمعاً. */
export function onGame(fn: Handler): () => void {
  handlers.add(fn);
  open();
  return () => {
    handlers.delete(fn);
    if (handlers.size === 0) close();
  };
}

/** هل الخطُّ قائمٌ والخادمُ يدفع الألعاب — به وحده يُبطأ السؤالُ الدوريّ. */
export function useLiveGames(): boolean {
  const [on, setOn] = useState(up);
  useEffect(() => {
    ready.add(setOn);
    setOn(up);
    return () => {
      ready.delete(setOn);
    };
  }, []);
  return on;
}
