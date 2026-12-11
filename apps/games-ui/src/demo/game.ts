/**
 * صفحةُ لعبةٍ في المشاهدة الحيّة (القاعدة ٥٥٤): الطاولةُ نفسُها بمضيفٍ محلّيّ — قواعدُ الخادم في
 * المتصفّح ولاعبون آليّون. «رجوع» يُغلقها ويعود إلى نافذة الألعاب.
 */
import { connect, host, start, winNow } from "./host";
import type { FromHost } from "../store";
import type { Kind } from "../types";

declare const __KIND__: Kind;
let receive: ((m: FromHost) => void) | null = null;
const queue: FromHost[] = [];
connect((m) => (receive ? receive(m) : queue.push(m)));
(window as any).__ATHAR_HOST__ = (m: any) => {
  if (m.type === "close") return parent.postMessage({ demo: "close" }, "*");
  if (m.type === "new") return start(m.kind);
  host(m);
};
/** للعرض وحده: صورٌ كأنّها رُفعت من لوحة الألعاب (القاعدة ٥٥٩) — طاولةٌ وأحجارٌ وظهرُ ورق. */
const svg = (body: string, w: number, h: number) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`)}`;
const star = (x: number, y: number, r: number, c: string) =>
  `<g transform="translate(${x} ${y})" fill="none" stroke="${c}" stroke-width="2" opacity=".5"><rect x="${-r}" y="${-r}" width="${2 * r}" height="${2 * r}"/><rect x="${-r}" y="${-r}" width="${2 * r}" height="${2 * r}" transform="rotate(45)"/></g>`;
const SAMPLE = {
  table: svg(
    `<defs><radialGradient id="g" cx="50%" cy="20%" r="90%"><stop offset="0" stop-color="#2a1f45"/><stop offset="1" stop-color="#0d0a18"/></radialGradient></defs><rect width="1080" height="1920" fill="url(#g)"/>` +
      Array.from({ length: 40 }, (_, i) => star((i % 5) * 270 + (Math.floor(i / 5) % 2) * 135, Math.floor(i / 5) * 260, 60, i % 3 ? "#8a6cf0" : "#e8c35a")).join(""),
    1080, 1920,
  ),
  cardBack: svg(`<rect width="200" height="300" rx="16" fill="#2a1f45"/><rect x="10" y="10" width="180" height="280" rx="10" fill="none" stroke="#e8c35a" stroke-width="4"/>${star(100, 150, 40, "#e8c35a")}${star(100, 150, 20, "#8a6cf0")}`, 200, 300),
  pieces: Object.fromEntries(
    ["#e8c35a", "#ff6b9a", "#5ad1ff", "#7ef0a8"].map((c, i) => [
      String(i),
      svg(`<polygon points="50,6 90,30 90,70 50,94 10,70 10,30" fill="${c}" stroke="#1a1030" stroke-width="5"/><polygon points="50,22 74,36 74,64 50,78 26,64 26,36" fill="#fff" opacity=".35"/>`, 100, 100),
    ]),
  ),
};
let designed = false;

window.addEventListener("message", (e) => {
  if (e.data?.demo === "design") {
    designed = !designed;
    const d = designed ? SAMPLE : { table: "", cardBack: "", pieces: {} };
    (window as any).athar?.({ type: "init", me: "me", top: 0, bottom: 0, design: { table: d.table, cardBack: d.cardBack }, pieces: d.pieces });
  }
  if (e.data?.demo === "win") winNow();
  if (e.data?.demo === "restart") start(__KIND__);
});

export function boot() {
  receive = (window as any).athar;
  for (const m of queue.splice(0)) receive!(m);
  start(__KIND__);
}
