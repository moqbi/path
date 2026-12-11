import { h, Fragment } from "./dom";
import { act, haptic, rerender, send, store } from "./store";
import type { Game, Person } from "./types";
void Fragment;

/** ألوانُ المقاعد ثابتةٌ لا تتبع الثيم: لونُ اللاعب علامتُه على اللوحة. */
export { SEAT_COLORS } from "./palette";
import { SEAT_COLORS } from "./palette";
export const ar = (n: number | string) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);
export const NAMES: Record<string, string> = {
  XO: "اكس او",
  CONNECT4: "كونكت فور",
  DOTS: "النقاط والمربعات",
  LETTERS: "إنسان حيوان جماد",
  JACKAROO: "جاكارو",
  LUDO: "لودو",
  BALOOT: "بلوت",
};
export const MAX: Record<string, number> = { XO: 2, CONNECT4: 2, DOTS: 4, LETTERS: 4, JACKAROO: 4, LUDO: 4, BALOOT: 4 };

const TINTS = ["#F6B93B", "#FF7A5A", "#4FB6E8", "#5CCB8A", "#9B7BD8", "#D86BA1"];
const tintOf = (name: string) => TINTS[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % TINTS.length];

export function Face({ person, size = 28, ring }: { person: Person; size?: number; ring?: string }) {
  const src = store.avatars[person.id];
  const style = { width: `${size}px`, height: `${size}px`, boxShadow: ring ? `0 0 0 2px ${ring}` : undefined };
  return src ? (
    <img className="face" src={src} alt="" style={style} />
  ) : (
    <span className="face face-letter" style={{ ...style, background: tintOf(person.name), fontSize: `${size * 0.46}px` }}>
      {[...person.name.trim()][0] ?? "؟"}
    </span>
  );
}

export function Chip({ person, tint, score, on, mark }: { person: Person; tint: string; score?: number; on?: boolean; mark?: any }) {
  return (
    <div className={`chip${on ? " on" : ""}`} style={{ "--tint": tint }}>
      <Face person={person} size={26} />
      <span className="chip-name">{person.name}</span>
      {mark ?? <span className="chip-dot" />}
      {score !== undefined ? <span className="chip-score">{ar(score)}</span> : null}
      {on ? <span className="chip-pulse" /> : null}
    </div>
  );
}

export const EmptySeat = ({ label = "مقعد فاضي" }: { label?: string }) => <div className="chip empty">{label}</div>;

export function Button({ label, tag, onClick, tone = "gold", disabled }: { label: string; tag?: string; onClick: () => void; tone?: "gold" | "dark" | "ghost"; disabled?: boolean }) {
  const busy = tag !== undefined && store.busy === tag;
  return (
    <button className={`btn btn-${tone}${busy ? " busy" : ""}`} disabled={disabled || busy || store.busy !== null} onClick={onClick}>
      {busy ? <span className="spin" /> : label}
    </button>
  );
}

export const Hint = ({ text, strong }: { text: string; strong?: boolean }) => <p className={`hint${strong ? " strong" : ""}`}>{text}</p>;

export const seatedIn = (g: Game) =>
  g.host.id === store.me || g.guest?.id === store.me || Boolean(g.players?.some((p) => p.user.id === store.me));

/** ردهةُ اللعبة الجماعيّة: المقاعد، و«انضم» لمن ليس فيها، و«ابدأ» لأيّ جالسٍ حين تكتمل. */
/**
 * الانتظارُ قبل البدء: من جلس يبدأ متى اكتمل اثنان (القاعدة ٥٦١) — لا انتظارَ لأربعة في لودو والنقاط
 * وإنسان حيوان جماد وجاكارو، والبلوتُ وحده بأربعة. و`block` يُخفي «ابدأ» حيث لا يصحّ العدد (جاكارو بثلاثة).
 */
export function Lobby({ game, need = 2, note, block }: { game: Game; need?: number; note?: string; block?: boolean }) {
  const players = game.players ?? [];
  const max = MAX[game.kind];
  const seated = seatedIn(game);
  const seats = Array.from({ length: max }, (_, i) => players.find((p) => p.seat === i));
  // البدءُ لمُنشئها، وإن غاب فلمن بعده (القاعدة ٥٦٤) — خادمٌ قبلها بلا `beginBy` يُبقيه لكلّ جالس.
  const mayBegin = seated && (!game.beginBy || game.beginBy.includes(store.me));
  const host = players.find((p) => p.seat === 0)?.user;
  const ready = players.length >= need && !block;
  return (
    <div className="lobby">
      <div className="seats">
        {seats.map((p, i) => (p ? <Chip key={`s${i}`} person={p.user} tint={SEAT_COLORS[i]} /> : <EmptySeat key={`e${i}`} />))}
      </div>
      <Hint
        text={
          note ??
          (players.length < need
            ? seated
              ? `بانتظار ${ar(need - players.length)} من دائرتك`
              : "فيه مقاعد فاضية — انضم والعب"
            : seated
              ? !mayBegin
                ? `${ar(players.length)} جاهزين — بانتظار ${host?.name ?? "صاحب اللعبة"} يبدأ`
                : players.length < max
                  ? `${ar(players.length)} جاهزين — ابدأ الحين، أو انتظر حتى ${ar(max)}`
                  : `${ar(players.length)} لاعبين جاهزين — ابدأ متى ما تبغى`
              : `${ar(players.length)} في الانتظار — انضم قبل ما تبدأ`)
        }
      />
      {!seated && players.length < max && game.canPlay !== false ? <Button label="انضم والعب" tag="join" onClick={() => void act("join")} /> : null}
      {mayBegin && ready ? (
        <Button label={players.length < max ? `ابدأ بـ${ar(players.length)}` : "ابدأ"} tag="begin" onClick={() => void act("begin")} />
      ) : null}
    </div>
  );
}

/** آخرُ الجولة: «إنهاء ونشر النتيجة» للجالس، ثمّ «لعبة جديدة» بعد النشر. */
export function End({ game }: { game: Game }) {
  if (game.status !== "DONE") return null;
  const seated = seatedIn(game);
  if (!game.closedAt) return seated ? <Button label="شارك النتيجة في اللحظات" tag="finish" onClick={() => void act("finish")} /> : null;
  return (
    <div className="end">
      <Hint text="✓ نُشرت النتيجة في اللحظات" />
      {seated || game.canPlay ? <Button label="لعبة جديدة" tone="dark" onClick={() => send({ type: "new", kind: game.kind })} /> : null}
    </div>
  );
}

export const ErrorLine = () => (store.error ? <p className="error">{store.error}</p> : null);

/** ما بين لاعبَين: شريحتان ومعهما «ضدّ». */
export function Pair({ game }: { game: Game }) {
  const on = (id?: string) => game.status === "PLAYING" && game.turnId === id;
  return (
    <div className="pair">
      <Chip person={game.host} tint={SEAT_COLORS[0]} score={game.hostWins} on={on(game.host.id)} />
      <span className="vs">ضدّ</span>
      {game.guest ? <Chip person={game.guest} tint={SEAT_COLORS[1]} score={game.guestWins} on={on(game.guest.id)} /> : <EmptySeat />}
    </div>
  );
}

// ── رأسُ الطاولة بصور اللاعبين (القاعدة ٥٥٧) ───────────────────────────
export const PHRASES = ["أحسنت 👏", "يا حظّك!", "دورك 😏", "استعجل شوي", "حركة حلوة!", "ههههه", "لعبة حلوة 🤝", "ثانية بس…"];

/** الرسالةُ الجاهزة الظاهرة الآن عند صورة صاحبها. */
export function bubbleFor(game: Game, userId: string) {
  const now = Date.now();
  const all = (game.says ?? []).filter((x) => x.userId === userId && store.saysAt + x.left > now);
  return all[all.length - 1] ?? null;
}
export const Bubble = ({ game, id, side = "below" }: { game: Game; id: string; side?: "below" | "above" | "side" }) => {
  const b = bubbleFor(game, id);
  return b ? <span key={`bb${b.id}`} className={`bubble-say ${side}`}>{b.text}</span> : null;
};

export type StageItem = { person: Person | null; on?: boolean; badge?: number | null; mark?: any; note?: string; tint?: string };

/**
 * صورُ اللاعبين كبيرةً في رأس كلّ طاولة: صاحبُ الدور بحلقةٍ بيضاء تنبض والآخرون باهتون، ورقمُ كلٍّ في
 * اللعبة على ركن صورته، وعلامتُه بجانبها، ورسالتُه الجاهزة فقاعةٌ تحتها. وفوقها شريطُ الجولة.
 */
export function Stage({ game, items, pill }: { game: Game; items: StageItem[]; pill?: string }) {
  const size = items.length <= 2 ? 96 : items.length === 3 ? 78 : 66;
  return (
    <div className="stage">
      <div className="round-pill">{pill ?? `الجولة ${ar(game.round || 1)}`}</div>
      <div className={`stage-people n${items.length}`}>
        {items.map((it, k) =>
          !it.person ? (
            <div key={`sp-e${k}`} className="sp">
              <div className="sp-face" style={{ width: `${size + 12}px`, height: `${size + 12}px` }}>
                <span className="sp-empty" style={{ width: `${size}px`, height: `${size}px` }}>؟</span>
              </div>
              <b className="sp-name muted">مقعد فاضي</b>
            </div>
          ) : (
          <div key={`sp${it.person.id}`} className={`sp${it.on ? " on" : ""}`} style={{ "--tint": it.tint ?? "#fff" }}>
            <div className="sp-face" style={{ width: `${size + 12}px`, height: `${size + 12}px` }}>
              <Face person={it.person} size={size} />
              {it.badge !== undefined && it.badge !== null ? <span className={`sp-badge b${k % 2}`}>{ar(it.badge)}</span> : null}
              {it.mark ? <span className="sp-mark">{it.mark}</span> : null}
            </div>
            <b className="sp-name">{it.person.id === store.me ? "أنت" : it.person.name}</b>
            {it.note ? <small className="sp-note">{it.note}</small> : null}
            <Bubble game={game} id={it.person.id} />
          </div>
          ),
        )}
      </div>
    </div>
  );
}

/** زرُّ الرسائل الجاهزة للجالسين: فقاعةٌ مستديرة في الركن، وقائمةٌ قصيرة فوقها. */
export function Phrases({ game }: { game: Game }) {
  if (!seatedIn(game) || game.status === "WAITING") return null;
  const open = store.phrases;
  const toggle = () => {
    store.phrases = !open;
    rerender();
  };
  return (
    <div className="phrases">
      {open ? (
        <div className="phrase-list">
          {PHRASES.map((t, i) => (
            <button
              key={`ph${i}`}
              className="phrase"
              onClick={() => {
                store.phrases = false;
                haptic("light");
                const at = Date.now();
                void act("say", { phrase: i }, "say", (g) => ({ ...g, says: [...(g.says ?? []).filter((x) => x.userId !== store.me), { userId: store.me, text: t, id: `${store.me}:${at}`, left: 8000 }] }));
                store.saysAt = at;
              }}
            >
              {t}
            </button>
          ))}
        </div>
      ) : null}
      <button className="round chat" aria-label="رسائل جاهزة" onClick={toggle}>
        <svg viewBox="0 0 24 24"><path d="M5 5h14a2 2 0 012 2v8a2 2 0 01-2 2h-7l-5 4v-4H5a2 2 0 01-2-2V7a2 2 0 012-2z" fill="#fff" stroke="none" /></svg>
      </button>
    </div>
  );
}
