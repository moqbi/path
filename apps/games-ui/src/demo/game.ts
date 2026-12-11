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
window.addEventListener("message", (e) => {
  if (e.data?.demo === "win") winNow();
  if (e.data?.demo === "restart") start(__KIND__);
});

export function boot() {
  receive = (window as any).athar;
  for (const m of queue.splice(0)) receive!(m);
  start(__KIND__);
}
