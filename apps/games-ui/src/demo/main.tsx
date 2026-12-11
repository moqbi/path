import { connect, host, start, winNow } from "./host";
import type { FromHost } from "../store";
import type { Kind } from "../types";

// المضيفُ قبل الطاولة: الطاولةُ ترسل «جاهز» ساعةَ تُحمَّل.
let receive: ((m: FromHost) => void) | null = null;
const queue: FromHost[] = [];
connect((m) => (receive ? receive(m) : queue.push(m)));
(window as any).__ATHAR_HOST__ = (m: any) => {
  if (m.type === "close") return;
  host(m);
};

void import("../app").then(() => {
  receive = (window as any).athar;
  for (const m of queue.splice(0)) receive!(m);
  bar();
  start("BALOOT");
});

const LIST: [Kind, string][] = [
  ["BALOOT", "بلوت"], ["JACKAROO", "جاكارو"], ["LUDO", "لودو"], ["XO", "اكس او"],
  ["CONNECT4", "كونكت فور"], ["DOTS", "النقاط"], ["LETTERS", "إنسان حيوان"],
];
function bar() {
  const nav = document.createElement("nav");
  nav.className = "demo-bar";
  nav.innerHTML =
    LIST.map(([k, n]) => `<button data-k="${k}"${k === "BALOOT" ? ' class="on"' : ""}>${n}</button>`).join("") +
    `<button data-win="1" class="win">🏆 الفوز</button>`;
  nav.addEventListener("click", (ev) => {
    const b = (ev.target as HTMLElement).closest("button");
    if (!b) return;
    if (b.dataset.win) return winNow();
    nav.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    start(b.dataset.k as Kind);
  });
  document.body.appendChild(nav);
  const style = document.createElement("style");
  style.textContent = `.demo-bar{position:fixed;left:0;right:0;bottom:0;z-index:99;display:flex;gap:6px;overflow-x:auto;padding:10px;background:rgba(5,12,18,.92);backdrop-filter:blur(10px)}
.demo-bar button{flex:none;height:38px;padding:0 14px;border-radius:19px;background:rgba(255,255,255,.08);color:#fdfcf8;font-weight:800;font-size:13px}
.demo-bar button.on{background:#f6b93b;color:#1b1408}.demo-bar .win{background:rgba(246,185,59,.18);color:#f6d49a}`;
  document.head.appendChild(style);
}
