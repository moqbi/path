import { h, render } from "./dom";
import { onPaint, send, store } from "./store";
import { NAMES, Phrases } from "./ui";
import { Result } from "./victory";
import type { Game } from "./types";

/**
 * طاولةُ لعبةٍ واحدة (القاعدة ٥٥٤): لكلّ لعبةٍ صفحتُها — تُفتح من نافذة الألعاب الزجاجيّة — والرأسُ
 * برجوعه واسمِ اللعبة و«مباشر»، ثمّ اللعبةُ على أرضها، وشاشةُ النتيجة فوقها. تُرسم بالحال التي يرسلها
 * المضيفُ وحدها.
 */
export function mount(Body: (p: { game: Game }) => any) {
  function App() {
    const game = store.game;
    return (
      <div className={`table kind-${game?.kind ?? "none"}`} style={{ "--top": `${store.top}px`, "--bottom": `${store.bottom}px` }}>
        <div className="dunes" />
        <header className="head">
          <button className="round" aria-label="رجوع" onClick={() => send({ type: "close" })}>
            <svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" /></svg>
          </button>
          <div className="title">
            <b>{game ? NAMES[game.kind] : "اللعبة"}</b>
            <span className={`live${store.live ? " on" : ""}`}>{store.live ? "مباشر" : "يتحدّث كل ثوانٍ"}</span>
          </div>
        </header>
        <main className="tray">{game ? <Body game={game} /> : <div className="loading"><span className="spin big" /></div>}</main>
        {game ? <Phrases game={game} /> : null}
        {game && store.party && game.status === "DONE" ? <Result game={game} /> : null}
      </div>
    );
  }
  const root = document.getElementById("app")!;
  onPaint(() => render(<App />, root));
  render(<App />, root);
  send({ type: "ready" });
}
