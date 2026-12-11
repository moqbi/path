import { h, render } from "./dom";
import { onPaint, saveSound, send, soundNow, store } from "./store";
import { NAMES, Phrases } from "./ui";
import { SEAT_COLORS } from "./palette";
import { Result } from "./victory";
import type { Game } from "./types";

/**
 * طاولةُ لعبةٍ واحدة (القاعدة ٥٥٤): لكلّ لعبةٍ صفحتُها — تُفتح من نافذة الألعاب الزجاجيّة — والرأسُ
 * برجوعه واسمِ اللعبة و«مباشر»، ثمّ اللعبةُ على أرضها، وشاشةُ النتيجة فوقها. تُرسم بالحال التي يرسلها
 * المضيفُ وحدها.
 */
/** زرّا الموسيقى والمؤثّرات في رأس كلّ لعبة (القاعدة ٥٥٩) — يُحفظ اختيارُهما على الجهاز. */
function SoundToggles() {
  const now = soundNow();
  return (
    <div className="head-tools">
      <button className={`round tool${now.music ? " on" : " off"}`} aria-label={now.music ? "أطفئ الموسيقى" : "شغّل الموسيقى"} aria-pressed={now.music} onClick={() => saveSound({ music: !now.music })}>
        <svg viewBox="0 0 24 24"><path d="M9 18V6l10-2v12" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="16.5" cy="16" r="2.5" />{now.music ? null : <path d="M3 3l18 18" className="cut" />}</svg>
      </button>
      <button className={`round tool${now.sfx ? " on" : " off"}`} aria-label={now.sfx ? "أطفئ المؤثرات" : "شغّل المؤثرات"} aria-pressed={now.sfx} onClick={() => saveSound({ sfx: !now.sfx })}>
        <svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z" />{now.sfx ? <path d="M16.5 8.5a5 5 0 010 7M19 6a8.5 8.5 0 010 12" /> : <path d="M17 9l5 6M22 9l-5 6" />}</svg>
      </button>
    </div>
  );
}

export function mount(Body: (p: { game: Game }) => any) {
  function App() {
    const game = store.game;
    return (
      <div
        className={`table kind-${game?.kind ?? "none"}${store.tableImg ? " has-img" : ""}`}
        style={{
          "--top": `${store.top}px`, "--bottom": `${store.bottom}px`, "--table-img": store.tableImg ? `url("${store.tableImg}")` : "none",
          // ألوانُ اللاعبين ولونُ اللمسة من اللوحة (القاعدة ٥٦٠) — الأنماطُ تقرؤها بأسمائها.
          "--c0": SEAT_COLORS[0], "--c1": SEAT_COLORS[1], "--c2": SEAT_COLORS[2], "--c3": SEAT_COLORS[3], "--accent": store.accent || "#F6B93B",
        }}
      >
        <div className="dunes" />
        <header className="head">
          <button className="round" aria-label="رجوع" onClick={() => send({ type: "close" })}>
            <svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" /></svg>
          </button>
          <div className="title">
            <b>{game ? NAMES[game.kind] : "اللعبة"}</b>
            <span className={`live${store.live ? " on" : ""}`}>{store.live ? "مباشر" : "يتحدّث كل ثوانٍ"}</span>
          </div>
          <SoundToggles />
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
