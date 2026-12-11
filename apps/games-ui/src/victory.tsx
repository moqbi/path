import { h } from "./dom";
import { act, haptic, rerender, send, store } from "./store";
import { Face, NAMES, ar, seatedIn } from "./ui";
import type { Game, Person } from "./types";

/**
 * لحظةُ الفوز (القاعدة ٥٥٠) في كلّ لعبة: قصاصاتٌ تتساقط مرّةً على لوحةٍ رسم، وكأسٌ ذهبيّ خلفه
 * أشعّةٌ تدور ثوانيَ ثمّ تسكن، وصورةُ الفائز — أو صورتا الفريق في جاكارو والبلوت — ثمّ «شارك
 * النتيجة في اللحظات». والتعادلُ بلا كأس. ومن طلب «قلّل الحركة» يراه ساكناً.
 */
const CONFETTI = ["#F6B93B", "#FF7A5A", "#3DA5D9", "#6DBF73", "#FDFCF8", "#C58BF2"];

function seats(game: Game): Person[] {
  if (game.kind === "XO" || game.kind === "CONNECT4") return [game.host, ...(game.guest ? [game.guest] : [])];
  const players = (game.players ?? []).map((p) => p.user);
  return players.length ? players : [game.host];
}

export function winnersOf(game: Game): Person[] {
  if (!game.winnerId) return [];
  if (game.kind === "JACKAROO" || game.kind === "BALOOT") {
    const team = game.players?.find((p) => p.user.id === game.winnerId)?.team;
    const mates = (game.players ?? []).filter((p) => p.team === team).map((p) => p.user);
    if (mates.length) return mates;
  }
  const one = seats(game).find((p) => p.id === game.winnerId);
  return one ? [one] : [];
}

function scoreLine(game: Game) {
  if (game.kind === "XO" || game.kind === "CONNECT4") {
    const rounds = game.hostWins + game.guestWins + game.draws;
    return `${ar(game.hostWins)} – ${ar(game.guestWins)}${rounds > 1 ? ` · ${ar(rounds)} جولات` : ""}`;
  }
  if (game.kind === "JACKAROO") return "كل الأحجار في البيت";
  if (game.kind === "LUDO") return "وصّل أحجاره الأربعة";
  if (game.kind === "BALOOT" && game.baloot) {
    const s = game.baloot.score;
    return `${ar(Math.max(...s))} – ${ar(Math.min(...s))} في الصكّة`;
  }
  const top = [...(game.players ?? [])].sort((a, b) => b.score - a.score)[0];
  return top ? `${ar(top.score)} ${game.kind === "DOTS" ? "مربّع" : "نقطة"}` : "";
}

let fired = "";
function confetti(canvas: HTMLCanvasElement | null, key: string) {
  if (!canvas || fired === key || store.reduce) return;
  fired = key;
  const ctx = canvas.getContext("2d")!;
  const dpr = window.devicePixelRatio || 1;
  const W = (canvas.width = canvas.clientWidth * dpr);
  const H = (canvas.height = canvas.clientHeight * dpr);
  const bits = Array.from({ length: 140 }, () => ({
    x: Math.random() * W,
    y: -Math.random() * H * 0.6,
    vx: (Math.random() - 0.5) * 2.4 * dpr,
    vy: (2 + Math.random() * 3) * dpr,
    r: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.3,
    w: (6 + Math.random() * 6) * dpr,
    hgt: (9 + Math.random() * 8) * dpr,
    c: CONFETTI[Math.floor(Math.random() * CONFETTI.length)],
  }));
  const start = performance.now();
  const step = (now: number) => {
    ctx.clearRect(0, 0, W, H);
    for (const b of bits) {
      b.x += b.vx;
      b.y += b.vy;
      b.vy += 0.03 * dpr;
      b.r += b.vr;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.r);
      ctx.fillStyle = b.c;
      ctx.fillRect(-b.w / 2, -b.hgt / 2, b.w, b.hgt * Math.abs(Math.cos(b.r * 2)));
      ctx.restore();
    }
    if (now - start < 4200) requestAnimationFrame(step);
    else ctx.clearRect(0, 0, W, H);
  };
  requestAnimationFrame(step);
}

/** إكليلُ غارٍ ذهبيّ حول صورة الفائز. */
function Laurel({ size }: { size: number }) {
  const leaves = (side: 1 | -1) =>
    Array.from({ length: 7 }, (_, n) => {
      const a = (Math.PI * (0.62 + n * 0.115)) * side;
      const x = 50 + Math.sin(a) * 44;
      const y = 51 - Math.cos(a) * 44;
      const rot = (a * 180) / Math.PI + (side === 1 ? 35 : -35);
      return <ellipse key={`${side}${n}`} cx={x} cy={y} rx="5" ry="9" transform={`rotate(${rot} ${x} ${y})`} fill="url(#leaf)" stroke="#7a5310" stroke-width="1.1" />;
    });
  return (
    <svg className="laurel" viewBox="0 0 100 100" style={{ width: `${size}px`, height: `${size}px` }}>
      <defs>
        <linearGradient id="leaf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff2a8" /><stop offset=".5" stop-color="#f6c94a" /><stop offset="1" stop-color="#c48b16" /></linearGradient>
      </defs>
      {leaves(1)}
      {leaves(-1)}
      <path d="M44 93 Q50 88 56 93" stroke="#c48b16" stroke-width="3" fill="none" stroke-linecap="round" />
    </svg>
  );
}

/** رقمُ كلّ لاعبٍ في هذه اللعبة — يُكتب على صورته حيث له معنى. */
function badgeOf(game: Game, p: Person): number | null {
  if (game.kind === "XO" || game.kind === "CONNECT4") return p.id === game.host.id ? game.hostWins : game.guestWins;
  const seat = game.players?.find((x) => x.user.id === p.id);
  if (!seat) return null;
  if (game.kind === "DOTS") return game.boxCounts?.[seat.seat] ?? 0;
  if (game.kind === "LETTERS") return seat.score;
  if (game.kind === "LUDO" && game.ludo) {
    const sorted = [...(game.players ?? [])].sort((a, b) => a.seat - b.seat);
    const c = game.ludo.colors[sorted.findIndex((x) => x.user.id === p.id)];
    return c === undefined ? null : game.ludo.pos[c].filter((x) => x >= 56).length;
  }
  return null;
}

/**
 * شاشةُ النتيجة (القاعدة ٥٥٦) في كلّ لعبة: شريطٌ في رأسها — فوز أو هزيمة أو تعادل — ثمّ اللاعبون
 * بصورهم ورقمِ كلٍّ في اللعبة، والفائزُ بإكليل غار، ثمّ النتيجة، ثمّ «إعادة المباراة» و«مشاركة النتيجة»
 * و«رجوع». والقصاصاتُ تتساقط مرّةً للفائز. **ونقاطُ الخبرة** (القاعدة ٥٥٧): ما كسبه كلٌّ تحت اسمه، ومجموعُك. ولا مستويات: مؤجَّلة.
 */
export function Result({ game }: { game: Game }) {
  const winners = winnersOf(game);
  const mine = winners.some((p) => p.id === store.me);
  const seated = seatedIn(game);
  const key = `${game.id}:${game.round}`;
  if (fired !== key) haptic(mine ? "success" : "light");
  const close = () => {
    store.party = false;
    send({ type: "party-off" });
    rerender();
  };
  const tone = !winners.length ? "draw" : !seated ? "done" : mine ? "win" : "loss";
  const label = { draw: "تعادل", done: "انتهت", win: "فوز", loss: "هزيمة" }[tone];
  const everyone = seats(game);
  const big = everyone.length > 2 ? 58 : 84;
  const xp = game.xp ?? {};
  const myXp = xp[store.me];
  const line =
    tone === "win" ? (winners.length > 1 ? "فزتم! مبروك" : "فزت! مبروك")
      : tone === "loss" ? `فاز ${winners.map((p) => p.name).join(" و")} — المرّة الجاية لك`
        : tone === "draw" ? "ما فاز أحد هالمرّة" : `فاز ${winners.map((p) => p.name).join(" و")}`;
  return (
    <div className="result-wrap">
      {mine ? <canvas className="confetti" ref={(el: HTMLCanvasElement) => setTimeout(() => confetti(el, key), 30)} /> : null}
      <div className={`result tone-${tone}`}>
        <div className="result-pill">{label}</div>
        <div className={`result-people n${Math.min(everyone.length, 4)}`}>
          {everyone.map((p) => {
            const won = winners.some((w) => w.id === p.id);
            const badge = badgeOf(game, p);
            return (
              <div key={`r${p.id}`} className={`result-person${won ? " won" : ""}`}>
                {/* الإكليلُ حولَ الصورة لا فوقها: أوراقُه خارج حدّها، والصورةُ لا تُمسّ */}
                <div className="result-face" style={{ width: `${Math.round(big * 1.62)}px`, height: `${Math.round(big * 1.62)}px` }}>
                  {won ? <Laurel size={Math.round(big * 1.62)} /> : null}
                  <span className="result-photo" style={{ width: `${big}px`, height: `${big}px` }}>
                    <Face person={p} size={big - 8} />
                  </span>
                  {badge !== null ? <span className="result-badge">{ar(badge)}</span> : null}
                </div>
                <b>{p.id === store.me ? "أنت" : p.name}</b>
                {xp[p.id] ? <small className="result-xp">+{ar(xp[p.id].gain)} خبرة</small> : null}
              </div>
            );
          })}
        </div>
        <div className="result-panel">
          <p className="result-line">{line}</p>
          <p className="result-kind">{NAMES[game.kind]}</p>
          <p className="result-score">{scoreLine(game)}</p>
          {myXp ? (
            <div className="result-xpbox">
              <span>نقاط الخبرة</span>
              <b>{ar(myXp.total - myXp.gain)} <em>+ {ar(myXp.gain)}</em></b>
              <small>تظهر في ملفك وملف أصدقائك</small>
            </div>
          ) : null}
          <div className="result-actions">
            {seated || game.canPlay ? <button className="btn btn-gold" onClick={() => send({ type: "new", kind: game.kind })}>إعادة المباراة</button> : null}
            {seated && !game.closedAt ? (
              <button className="btn btn-gold" disabled={store.busy !== null} onClick={() => void act("finish")}>{store.busy === "finish" ? <span className="spin" /> : "مشاركة النتيجة"}</button>
            ) : game.closedAt ? <span className="result-done">✓ نُشرت في اللحظات</span> : null}
          </div>
        </div>
        <button className="btn btn-silver" onClick={close}>رجوع</button>
      </div>
    </div>
  );
}
