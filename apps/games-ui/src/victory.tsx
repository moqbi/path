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

export function Victory({ game }: { game: Game }) {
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
  const title = !winners.length ? "تعادل" : mine ? (winners.length > 1 ? "فزتم!" : "فزت!") : winners.length > 1 ? `فاز ${winners.map((p) => p.name).join(" و")}` : `فاز ${winners[0].name}`;
  return (
    <div className="victory">
      <canvas className="confetti" ref={(el: HTMLCanvasElement) => setTimeout(() => confetti(el, key), 30)} />
      <div className="v-card">
        {winners.length ? (
          <div className="v-stage">
            <svg className={`rays${store.reduce ? "" : " spin6"}`} viewBox="-50 -50 100 100">
              {Array.from({ length: 12 }, (_, i) => {
                const a = (i / 12) * Math.PI * 2;
                const b = a + Math.PI / 12 / 1.4;
                return <path key={`r${i}`} d={`M0 0L${50 * Math.cos(a)} ${50 * Math.sin(a)}L${50 * Math.cos(b)} ${50 * Math.sin(b)}z`} />;
              })}
            </svg>
            <svg className="trophy rise" viewBox="0 0 96 96">
              <defs>
                <linearGradient id="cup" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFE08A" /><stop offset=".5" stop-color="#F6B93B" /><stop offset="1" stop-color="#C9861A" /></linearGradient>
              </defs>
              <path d="M22 18h52v10c0 17-11 30-26 32C33 58 22 45 22 28z" fill="url(#cup)" />
              <path d="M22 22H12c0 13 7 21 16 22M74 22h10c0 13-7 21-16 22" fill="none" stroke="url(#cup)" stroke-width="5" stroke-linecap="round" />
              <rect x="43" y="58" width="10" height="12" fill="#D99A23" />
              <path d="M32 70h32l4 10H28z" fill="url(#cup)" />
              <rect x="26" y="80" width="44" height="6" rx="3" fill="#B57716" />
              <path d="M34 24c0 10 4 18 10 22" fill="none" stroke="#FFF3C8" stroke-width="3" stroke-linecap="round" opacity=".7" />
            </svg>
          </div>
        ) : (
          <div className="v-draw">🤝</div>
        )}
        <div className="v-faces">
          {(winners.length ? winners : seats(game)).map((p) => <Face key={`w${p.id}`} person={p} size={winners.length > 1 ? 58 : 76} ring="#F6B93B" />)}
        </div>
        <h2>{title}</h2>
        <p className="v-sub">{NAMES[game.kind]} · {scoreLine(game)}</p>
        <div className="v-actions">
          {seated && !game.closedAt ? <button className="btn btn-gold" disabled={store.busy !== null} onClick={() => void act("finish")}>{store.busy === "finish" ? <span className="spin" /> : "شارك النتيجة في اللحظات"}</button> : null}
          {game.closedAt ? <p className="v-done">✓ نُشرت النتيجة في اللحظات</p> : null}
          {seated || game.canPlay ? <button className="btn btn-dark" onClick={() => send({ type: "new", kind: game.kind })}>لعبة جديدة</button> : null}
          <button className="btn btn-ghost" onClick={close}>شوف اللوحة</button>
        </div>
      </div>
    </div>
  );
}
