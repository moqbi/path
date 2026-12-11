import { h, render } from "./dom";
import { onPaint, send, store } from "./store";
import { NAMES } from "./ui";
import { XO } from "./games/xo";
import { Connect4 } from "./games/connect4";
import { Dots } from "./games/dots";
import { Letters } from "./games/letters";
import { Jackaroo } from "./games/jackaroo";
import { Ludo } from "./games/ludo";
import { Baloot } from "./games/baloot";
import { Victory } from "./victory";
import type { Game } from "./types";

/**
 * طاولةُ الألعاب صفحةً واحدة (القاعدة ٥٥٤): الرأسُ برجوعه واسمِ اللعبة و«مباشر»، ثمّ اللعبةُ على
 * أرضها، ومشهدُ الفوز فوقها. تُرسم بالحال التي يرسلها المضيف وحدها.
 */
const BODY: Record<string, (p: { game: Game }) => any> = {
  XO, CONNECT4: Connect4, DOTS: Dots, LETTERS: Letters, JACKAROO: Jackaroo, LUDO: Ludo, BALOOT: Baloot,
};

function App() {
  const game = store.game;
  const Body = game ? BODY[game.kind] : null;
  return (
    <div className={`table kind-${game?.kind ?? "none"}`} style={{ "--top": `${store.top}px`, "--bottom": `${store.bottom}px` }}>
      <header className="head">
        <button className="back" aria-label="رجوع" onClick={() => send({ type: "close" })}>
          <svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" /></svg>
        </button>
        <div className="title">
          <b>{game ? NAMES[game.kind] : "اللعبة"}</b>
          <span className={`live${store.live ? " on" : ""}`}>{store.live ? "مباشر" : "يتحدّث كل ثوانٍ"}</span>
        </div>
      </header>
      <main className="tray">{Body && game ? <Body game={game} /> : <div className="loading"><span className="spin big" /></div>}</main>
      {game && store.party && game.status === "DONE" ? <Victory game={game} /> : null}
    </div>
  );
}

const root = document.getElementById("app")!;
onPaint(() => render(<App />, root));
render(<App />, root);
send({ type: "ready" });
