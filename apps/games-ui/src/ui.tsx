import { h, Fragment } from "./dom";
import { act, send, store } from "./store";
import type { Game, Person } from "./types";
void Fragment;

/** ألوانُ المقاعد ثابتةٌ لا تتبع الثيم: لونُ اللاعب علامتُه على اللوحة. */
export const SEAT_COLORS = ["#E9A21F", "#FF7A5A", "#3DA5D9", "#6DBF73"];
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

const TINTS = ["#E9A21F", "#FF7A5A", "#3DA5D9", "#6DBF73", "#9B7BD8", "#D86BA1"];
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
export function Lobby({ game, need = 2, note }: { game: Game; need?: number; note?: string }) {
  const players = game.players ?? [];
  const max = MAX[game.kind];
  const seated = seatedIn(game);
  const seats = Array.from({ length: max }, (_, i) => players.find((p) => p.seat === i));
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
              ? `${ar(players.length)} لاعبين جاهزين — ابدأ متى ما تبغى`
              : `${ar(players.length)} في الانتظار — انضم قبل ما تبدأ`)
        }
      />
      {!seated && players.length < max && game.canPlay !== false ? <Button label="انضم والعب" tag="join" onClick={() => void act("join")} /> : null}
      {seated && players.length >= need ? <Button label="ابدأ" tag="begin" onClick={() => void act("begin")} /> : null}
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
