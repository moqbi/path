import { Engrave } from "../engrave";
import { h } from "../dom";
import { act, haptic, rerender, sfx, store } from "../store";
import { Bubble, End, ErrorLine, Face, Hint, Lobby, SEAT_COLORS, ar } from "../ui";
import type { Game, LudoView, Player } from "../types";

/**
 * لودو (القاعدة ٥٥٩): «ليل آثار» — لوحٌ زجاجيّ داكن، والأحواشُ ألواحٌ بلون أصحابها وفي وسطها
 * حفرٌ للأحجار، والبيوتُ بلاطٌ ملوّنٌ بمعيّنٍ، والوسطُ أربعةُ مثلّثاتٍ ونجمة. بطاقةُ كلّ لاعبٍ عند ركنه
 * بصورته وما وصّل من أحجاره، والنردُ مكعّبٌ يتدحرج عند صاحب الدور حتى يقف على ما ردّه الخادم.
 * والأحجارُ تقفز خانةً خانة. **وصورُ الأحجار تُبدَّل** (`store.pieces`) بلا لمس الطاولة.
 * **النردُ على الخادم**: الصفحةُ ترسل «ارمِ» وتنتظر الرقم.
 */
const PATH: [number, number][] = [];
for (let x = 1; x <= 5; x++) PATH.push([x, 6]);
for (let y = 5; y >= 0; y--) PATH.push([6, y]);
PATH.push([7, 0], [8, 0]);
for (let y = 1; y <= 5; y++) PATH.push([8, y]);
for (let x = 9; x <= 14; x++) PATH.push([x, 6]);
PATH.push([14, 7], [14, 8]);
for (let x = 13; x >= 9; x--) PATH.push([x, 8]);
for (let y = 9; y <= 14; y++) PATH.push([8, y]);
PATH.push([7, 14], [6, 14]);
for (let y = 13; y >= 9; y--) PATH.push([6, y]);
for (let x = 5; x >= 0; x--) PATH.push([x, 8]);
PATH.push([0, 7], [0, 6]);
const START = [0, 13, 26, 39];
const STARS = [8, 21, 34, 47];
const LANE: [number, number][][] = [
  [1, 2, 3, 4, 5].map((x) => [x, 7] as [number, number]),
  [1, 2, 3, 4, 5].map((y) => [7, y] as [number, number]),
  [13, 12, 11, 10, 9].map((x) => [x, 7] as [number, number]),
  [13, 12, 11, 10, 9].map((y) => [7, y] as [number, number]),
];
const YARD: [number, number][] = [[0, 0], [9, 0], [9, 9], [0, 9]];
const HOME_AT: [number, number][] = [[6.7, 7.5], [7.5, 6.7], [8.3, 7.5], [7.5, 8.3]];
const C = 24;
const px = (u: number) => u * C;
const tint = (c: number) => SEAT_COLORS[c];

function shade(hex: string, k: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

function spot(color: number, p: number, i: number): [number, number] {
  if (p === -1) {
    const [bx, by] = YARD[color];
    return [bx + (i % 2 ? 3.85 : 2.15), by + (i < 2 ? 2.15 : 3.85)];
  }
  if (p >= 56) {
    const [hx, hy] = HOME_AT[color];
    const off = [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]][i];
    return [hx + off[0], hy + off[1]];
  }
  const [x, y] = p >= 51 ? LANE[color][p - 51] : PATH[(START[color] + p) % 52];
  return [x + 0.5, y + 0.5];
}

// ── البلاط والسجّاد ─────────────────────────────────────────────────────
const Tile = ({ x, y, fill, k }: { x: number; y: number; fill?: string; k: string }) => (
  <g key={k}>
    <rect x={px(x) + 1.2} y={px(y) + 1.2} width={C - 2.4} height={C - 2.4} rx="4" fill={fill ?? "url(#tile)"} stroke="rgba(255,255,255,.1)" stroke-width=".8" />
    <path d={`M${px(x) + 3.5} ${px(y) + 3.2}h${C - 7}`} stroke="rgba(255,255,255,.14)" stroke-width="1" stroke-linecap="round" />
  </g>
);
const Diamond = ({ x, y, fill, k }: { x: number; y: number; fill: string; k: string }) => {
  const cx = px(x + 0.5), cy = px(y + 0.5), r = C * 0.26;
  return <path key={k} d={`M${cx} ${cy - r}L${cx + r} ${cy}L${cx} ${cy + r}L${cx - r} ${cy}Z`} fill={fill} stroke="rgba(0,0,0,.18)" stroke-width=".6" />;
};
function Rosette({ x, y, k }: { x: number; y: number; k: string }) {
  const cx = px(x + 0.5), cy = px(y + 0.5);
  return (
    <g key={k}>
      {Array.from({ length: 8 }, (_, n) => {
        const a = (n * Math.PI) / 4;
        return <ellipse key={`p${n}`} cx={cx + Math.cos(a) * 4.6} cy={cy + Math.sin(a) * 4.6} rx="3.2" ry="1.7" transform={`rotate(${(n * 45)} ${cx + Math.cos(a) * 4.6} ${cy + Math.sin(a) * 4.6})`} fill="#F6B93B" opacity=".45" />;
      })}
      <circle cx={cx} cy={cy} r="2.4" fill="#F6B93B" />
    </g>
  );
}

function Rug({ c }: { c: number }) {
  const [bx, by] = YARD[c];
  const x = px(bx) + 4, y = px(by) + 4, w = px(6) - 8;
  const base = tint(c);
  return (
    <g key={`rug${c}`}>
      {/* حوشٌ زجاجيّ بلون صاحبه، وفي وسطه لوحٌ داكن بحفرٍ أربع */}
      <rect x={x} y={y} width={w} height={w} rx="14" fill={base} opacity=".92" />
      <rect x={x} y={y} width={w} height={w} rx="14" fill="url(#sheen)" />
      <rect x={px(bx + 1)} y={px(by + 1)} width={px(4)} height={px(4)} rx="12" fill="#0f1e29" stroke="rgba(255,255,255,.12)" stroke-width="1" />
      {[0, 1, 2, 3].map((i) => {
        const [hx, hy] = spot(c, -1, i);
        return <circle key={`h${i}`} cx={px(hx)} cy={px(hy)} r={C * 0.6} fill="url(#hole)" stroke={base} stroke-opacity=".45" stroke-width="1.2" />;
      })}
    </g>
  );
}

function Center() {
  const k = (pts: number[][]) => "M" + pts.map((p) => `${px(p[0])} ${px(p[1])}`).join("L") + "Z";
  const m = 7.5;
  const halves: [number, number[][], number[][]][] = [
    [0, [[6, 6], [m, m], [6, m]], [[6, m], [m, m], [6, 9]]],
    [1, [[9, 6], [m, m], [m, 6]], [[m, 6], [m, m], [6, 6]]],
    [2, [[9, 9], [m, m], [9, m]], [[9, m], [m, m], [9, 6]]],
    [3, [[6, 9], [m, m], [m, 9]], [[m, 9], [m, m], [9, 9]]],
  ];
  return (
    <g>
      <rect x={px(6)} y={px(6)} width={px(3)} height={px(3)} fill="#0f1e29" />
      {halves.map(([c, a, b]) => (
        <g key={`ct${c}`}>
          <path d={k(a)} fill={shade(tint(c), 0.12)} stroke="#0f1e29" stroke-width="1" />
          <path d={k(b)} fill={shade(tint(c), -0.22)} stroke="#0f1e29" stroke-width="1" />
        </g>
      ))}
      <circle cx={px(m)} cy={px(m)} r="7.5" fill="#0E1A24" stroke="#F6B93B" stroke-width="1.6" />
      <circle cx={px(m)} cy={px(m)} r="2.8" fill="#F6B93B" />
    </g>
  );
}

// ── الحجر ─────────────────────────────────────────────────────────────
function Pawn({ c, r }: { c: number; r: number }) {
  const art = store.pieces[String(c)];
  if (art) return <image href={art} x={-r * 1.3} y={-r * 1.5} width={r * 2.6} height={r * 2.6} preserveAspectRatio="xMidYMid meet" />;
  return (
    <g>
      <ellipse cy={r * 0.42} rx={r * 1.02} ry={r * 0.52} fill="rgba(0,0,0,.45)" />
      <circle r={r} fill={`url(#pawn${c})`} stroke={shade(tint(c), -0.45)} stroke-width="1.3" />
      <circle r={r * 0.62} fill="none" stroke="rgba(255,255,255,.55)" stroke-width="1.1" />
      <circle cy={-r * 0.12} r={r * 0.42} fill={`url(#knob${c})`} stroke={shade(tint(c), -0.4)} stroke-width=".9" />
      <ellipse cx={-r * 0.16} cy={-r * 0.34} rx={r * 0.16} ry={r * 0.1} fill="#fff" opacity=".85" />
    </g>
  );
}

// ── النرد ─────────────────────────────────────────────────────────────
const PIPS: Record<number, number[][]> = {
  1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [2, 0], [0, 2], [2, 2]],
  5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]], 6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
};
/** دورانُ المكعّب الذي يُري كلَّ وجهٍ أمامه. */
const FACE: Record<number, [number, number]> = { 1: [0, 0], 2: [-90, 0], 3: [0, -90], 4: [0, 90], 5: [90, 0], 6: [0, 180] };
/**
 * نردٌ واحدٌ طائرٌ يسارَ الشاشة يتدحرج في مكانه (القاعدتان ٥٦٠ و٥٦١) — **بقرار المالك**، ونقضاً لنردٍ لكلّ لاعبٍ
 * في ٥٥٨: لا ينتقل ولا يتكرّر، وحلقتُه بلون صاحب الدور. واللونُ وسيطٌ باقٍ لئلّا يتغيّر نداءُ الرمي والوقوف.
 */
type DieState = { el: HTMLElement | null; rx: number; ry: number; raf: number; since: number; face: number };
const theDie: DieState = { el: null, rx: 0, ry: 180, raf: 0, since: 0, face: 6 };
function dieOf(_c: number): DieState {
  return theDie;
}

function paintDie(d: DieState, transition: string) {
  if (!d.el) return;
  d.el.style.transition = transition;
  d.el.style.transform = `rotateX(${d.rx}deg) rotateY(${d.ry}deg)`;
}
function spinDie(c: number) {
  const d = dieOf(c);
  if (d.raf || store.reduce) return;
  d.since = performance.now();
  const tick = () => {
    d.rx += 13;
    d.ry += 17;
    paintDie(d, "none");
    d.raf = requestAnimationFrame(tick);
  };
  d.raf = requestAnimationFrame(tick);
  sfx("roll");
  rerender();
}
/** يقف المكعّبُ مستوياً على وجهه بعد دورةٍ أو دورتين — والدورانُ ثلثا ثانيةٍ على الأقلّ — ثمّ يسكن تماماً. */
function landDie(c: number, value: number) {
  const d = dieOf(c);
  const go = () => {
    cancelAnimationFrame(d.raf);
    d.raf = 0;
    d.face = value;
    const [fx, fy] = FACE[value] ?? FACE[6];
    const up = (now: number, f: number) => Math.ceil((now + 540) / 360) * 360 + f;
    d.rx = up(d.rx, fx);
    d.ry = up(d.ry, fy);
    paintDie(d, store.reduce ? "none" : "transform .95s cubic-bezier(.15,.85,.25,1.08)");
    setTimeout(() => haptic("light", "land"), store.reduce ? 0 : 520);
    // يُعاد الرسم ليسقط صنفُ «يتدحرج» — كان يبقى فيبقى المكعّبُ يقفز بلا نهاية.
    rerender();
  };
  const wait = Math.max(0, d.since + 650 - performance.now());
  if (d.raf && wait) setTimeout(go, wait);
  else go();
}

function Cube({ c, ready, onRoll }: { c: number; ready: boolean; onRoll: () => void }) {
  const d = dieOf(c);
  return (
    <button className={`cube-btn${ready ? " ready" : ""}`} disabled={!ready} aria-label={ready ? "ارمِ النرد" : `النرد ${d.face}`} onClick={onRoll}>
      <div className="cube-shadow" />
      <div
        className="cube"
        ref={(el: HTMLElement) => {
          if (!el || d.el === el) return;
          d.el = el;
          if (!d.raf) {
            const [fx, fy] = FACE[d.face] ?? FACE[6];
            d.rx = fx;
            d.ry = fy;
          }
          paintDie(d, "none");
        }}
      >
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <div key={`f${n}`} className={`dface f${n}`}>
            {PIPS[n].map(([gx, gy], k) => <i key={`p${k}`} className={n === 1 ? "red" : ""} style={{ gridColumn: `${gx + 1}`, gridRow: `${gy + 1}` }} />)}
          </div>
        ))}
      </div>
      {ready ? <span className="cube-tip">ارمِ</span> : null}
    </button>
  );
}

// ── اللاعب عند ركنه ─────────────────────────────────────────────────────
function Card({ game, p, c, ludo, on }: { game: Game; p: Player | undefined; c: number; ludo: LudoView; on: boolean }) {
  if (!p) return <div className="pcard ghost" />;
  const home = ludo.pos[c].filter((x) => x >= 56).length;
  const out = ludo.pos[c].filter((x) => x >= 0 && x < 56).length;
  const mine = p.user.id === store.me;
  return (
    <div className={`pcard${on ? " on" : ""}`} style={{ "--tint": tint(c) }}>
      <Face person={p.user} size={44} ring={tint(c)} />
      <div className="pcard-text">
        <b>{mine ? "أنت" : p.user.name}</b>
        <span>وصّل {ar(home)} من ٤{out ? ` · ${ar(out)} يمشي` : ""}</span>
      </div>
      <Bubble game={game} id={p.user.id} />
    </div>
  );
}

// ── الحركة خانةً خانة ───────────────────────────────────────────────────
let hop: { key: string; c: number; i: number; path: [number, number][]; k: number } | null = null;
let hopTimer = 0;
let seenLast = "";
let seenV = "";
let wasMine = false;
let seenTurnColor = -1;

function track(ludo: LudoView) {
  const lastKey = ludo.last ? `${ludo.last.c}-${ludo.last.i}-${ludo.last.from}-${ludo.last.to}` : "";
  if (seenV && seenV !== ludo.v) {
    if (lastKey && lastKey !== seenLast && ludo.last && !store.reduce) {
      const { c, i, from, to } = ludo.last;
      const path: [number, number][] = [];
      if (from === -1) path.push(spot(c, 0, i));
      else for (let p = from + 1; p <= to; p++) path.push(spot(c, Math.min(p, 56), i));
      // ضربةٌ: صوتُها بعد أن يصل الحجر.
      if (ludo.log.includes("ضرب")) setTimeout(() => sfx("capture"), path.length * 150 + 60);
      if (path.length > 1) {
        hop = { key: lastKey, c, i, path, k: 0 };
        clearInterval(hopTimer);
        hopTimer = window.setInterval(() => {
          if (!hop) return clearInterval(hopTimer);
          hop.k++;
          haptic("light", "hop");
          if (hop.k >= hop.path.length) {
            hop = null;
            clearInterval(hopTimer);
          }
          rerender();
        }, 150);
      }
    } else if ((!lastKey || lastKey === seenLast) && ludo.die) {
      // نسخةٌ جديدة بلا حجرٍ تحرّك — والرميةُ تمسح «آخر حركة» — فصاحبُ الدور السابق رمى: نردُه يقف على رميته.
      const c = seenTurnColor >= 0 ? seenTurnColor : ludo.colors[ludo.turn];
      if (!dieOf(c).raf) spinDie(c);
      landDie(c, ludo.die);
    }
  } else if (!seenV && ludo.die) dieOf(ludo.colors[ludo.turn]).face = ludo.die;
  seenV = ludo.v;
  seenTurnColor = ludo.colors[ludo.turn];
  // حارس: نردٌ يدور ولا طلبَ في الطريق يقف على آخر رقم — لا يدور بلا نهاية.
  if (!store.busy && theDie.raf && performance.now() - theDie.since > 2500) landDie(0, ludo.die || theDie.face);
  seenLast = lastKey;
}

const IDLE_LUDO: LudoView = {
  v: "idle",
  colors: [0, 1, 2, 3],
  pos: [0, 1, 2, 3].map(() => [-1, -1, -1, -1]),
  turn: 0,
  roll: null,
  die: 0,
  log: "",
  last: null,
  over: null,
  canRoll: false,
  moves: null,
};

export function Ludo({ game }: { game: Game }) {
  // الطاولةُ تظهر من أوّل ما تُنشر (القاعدة ٥٧٤): قبل البدء لوحٌ بأحجاره في بيوتها، والانتظارُ تحته.
  const waiting = game.status === "WAITING";
  const ludo = (game.ludo as LudoView | null | undefined) ?? (waiting ? IDLE_LUDO : null);
  if (!ludo) return <div className="game"><Lobby game={game} /><ErrorLine /></div>;
  if (!waiting) track(ludo);
  const players = [...(game.players ?? [])].sort((a, b) => a.seat - b.seat);
  const byColor = (c: number) => {
    const idx = ludo.colors.indexOf(c);
    return idx >= 0 ? players[idx] : undefined;
  };
  const moves = ludo.moves ?? null;
  const turnColor = ludo.colors[ludo.turn];
  const movable = new Set((moves ?? []).map((m) => `${turnColor}-${m.i}`));
  const move = (i: number) => {
    haptic("medium");
    void act("ludo", { action: "move", token: i, v: ludo.v }, "ludo");
  };
  // لا حركةَ آليّة (القاعدة ٥٥٧): بعد أن يقف النرد يختار صاحبُ الدور الحجرَ بيده — يُخرج حجراً أو يمشي بآخر.
  if (ludo.canRoll && !wasMine) haptic("medium");
  wasMine = ludo.canRoll;
  const roll = () => {
    haptic("medium");
    spinDie(turnColor);
    void act("ludo", { action: "roll", v: ludo.v }, "roll").then((ok) => {
      if (!ok) landDie(turnColor, dieOf(turnColor).face);
    });
  };

  const seen = new Map<string, number>();
  const nudge = new Map<string, number>();
  ludo.pos.forEach((row, c) => row.forEach((p, i) => {
    if (p === -1 || p >= 56) return;
    const k = spot(c, p, i).join(":");
    const n = seen.get(k) ?? 0;
    seen.set(k, n + 1);
    nudge.set(`${c}-${i}`, n);
  }));
  const side = 15 * C;
  const myTurn = ludo.canRoll || Boolean(moves);
  const over = ludo.over !== null && game.status === "DONE";
  const hint =
    ludo.over !== null
      ? players[ludo.over]?.user.id === store.me ? "فزت — وصّلت أحجارك الأربعة" : `فاز ${players[ludo.over]?.user.name ?? ""}`
      : ludo.canRoll ? "دورك — اضغط النرد" : moves ? `طلع ${ar(ludo.roll ?? ludo.die)} — اضغط الحجر اللي تبغى تحرّكه` : `دور ${players[ludo.turn]?.user.name ?? ""}`;
  const slot = (c: number) => waiting ? null : (
    <div className={`pslot side-${c}`}>
      <Card game={game} p={byColor(c)} c={c} ludo={ludo} on={!over && turnColor === c} />
    </div>
  );
  // نردٌ واحدٌ طائرٌ يسارَ الشاشة بلا صينيّة (القاعدة ٥٦١): يحوم في مكانه وظلُّه تحته، ويتدحرج حيث هو،
  // وحلقتُه بلون صاحب الدور. وبجانبه من عليه الدور.
  const turnName = byColor(turnColor)?.user.id === store.me ? "أنت" : byColor(turnColor)?.user.name ?? "";
  const tray = over || waiting ? null : (
    <div className="dice-fly" style={{ "--tint": tint(turnColor) }}>
      <div key="cube" className={`cube-float on hover${theDie.raf ? " rolling" : ""}`}>
        <Cube c={turnColor} ready={ludo.canRoll && !store.busy} onRoll={roll} />
      </div>
      <span className="tray-who">{turnName === "أنت" ? "دورك" : `دور ${turnName}`}</span>
    </div>
  );

  return (
    <div className="game ludo-game">
      <div className="ludo-stage">
        <div className="prow">{slot(0)}{slot(1)}</div>
        <div className="board-wrap ludo-wrap">
          <svg viewBox={`-6 -6 ${side + 12} ${side + 12}`} className="board ludo">
            <defs>
              <linearGradient id="tile" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#22394a" /><stop offset="1" stop-color="#182b39" /></linearGradient>
              <radialGradient id="hole" cx="50%" cy="38%" r="65%"><stop offset="0" stop-color="#050b10" /><stop offset="1" stop-color="#16293a" /></radialGradient>
              <linearGradient id="sheen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".28" /><stop offset=".5" stop-color="#fff" stop-opacity="0" /><stop offset="1" stop-color="#000" stop-opacity=".18" /></linearGradient>
              {[0, 1, 2, 3].map((c) => (
                <g key={`d${c}`}>
                  <radialGradient id={`pawn${c}`} cx="38%" cy="30%" r="75%">
                    <stop offset="0" stop-color={shade(tint(c), 0.6)} /><stop offset=".45" stop-color={tint(c)} /><stop offset="1" stop-color={shade(tint(c), -0.35)} />
                  </radialGradient>
                  <radialGradient id={`knob${c}`} cx="35%" cy="30%" r="80%">
                    <stop offset="0" stop-color="#fff" /><stop offset=".4" stop-color={shade(tint(c), 0.3)} /><stop offset="1" stop-color={tint(c)} />
                  </radialGradient>
                </g>
              ))}
            </defs>
            <rect x="-6" y="-6" width={side + 12} height={side + 12} rx="18" fill="#0b1620" stroke="rgba(246,185,59,.45)" stroke-width="1.5" />
            <rect x="-2" y="-2" width={side + 4} height={side + 4} rx="15" fill="#112230" stroke="rgba(255,255,255,.08)" stroke-width="1" />
            {/* لوحٌ مرفوعٌ من اللوحة (القاعدة ٥٦٠) يحلّ محلّ المرسوم — بتقسيم لودو المعروف ١٥×١٥، والأحجارُ فوقه في خاناتها */}
            {store.boardImg ? (
              <image href={store.boardImg} x="0" y="0" width={side} height={side} preserveAspectRatio="none" />
            ) : (
              <g>
                {PATH.map(([x, y], k) => {
                  const st = START.indexOf(k);
                  return <Tile key={`t${k}`} k={`t${k}`} x={x} y={y} fill={st >= 0 ? tint(st) : undefined} />;
                })}
                {LANE.map((lane, c) => lane.map(([x, y], k) => <Tile key={`l${c}${k}`} k={`l${c}${k}`} x={x} y={y} fill={tint(c)} />))}
                {LANE.map((lane, c) => lane.map(([x, y], k) => <Diamond key={`ld${c}${k}`} k={`ld${c}${k}`} x={x} y={y} fill={shade(tint(c), 0.5)} />))}
                {START.map((k, c) => <Diamond key={`sd${c}`} k={`sd${c}`} x={PATH[k][0]} y={PATH[k][1]} fill="rgba(255,255,255,.9)" />)}
                {STARS.map((k) => <Rosette key={`r${k}`} k={`r${k}`} x={PATH[k][0]} y={PATH[k][1]} />)}
                {[0, 1, 2, 3].map((c) => <Rug key={`rg${c}`} c={c} />)}
                <Center />
                {/* علامةُ آثار محفورةً في وسط اللوح (القاعدة ٥٦٩) */}
                <Engrave tone="night" size={C * 2.3} x={side / 2 - C * 1.15} y={side / 2 - C * 1.15} />
              </g>
            )}
            {ludo.colors.map((c) =>
              ludo.pos[c].map((p, i) => {
                const key = `${c}-${i}`;
                const hopping = hop && hop.c === c && hop.i === i ? hop : null;
                const [ux, uy] = hopping ? hopping.path[Math.min(hopping.k, hopping.path.length - 1)] : spot(c, p, i);
                const n = hopping ? 0 : (nudge.get(key) ?? 0) * 0.17;
                const can = movable.has(key) && !store.busy;
                const r = p >= 56 ? C * 0.24 : C * 0.36;
                const last = ludo.last?.c === c && ludo.last.i === i;
                return (
                  <g key={`pc${key}`} className={`piece${can ? " can" : ""}`} style={{ transform: `translate(${px(ux + n)}px, ${px(uy - n)}px)` }} onClick={can ? () => move(i) : undefined}>
                    {can ? <circle r={r + 7} className="ring halo" style={{ stroke: tint(c) }} /> : null}
                    <g key={`b${hopping ? hopping.k : "s"}`} className={hopping ? "hop" : can ? "bob" : last ? "landed" : ""}>
                      <Pawn c={c} r={r} />
                    </g>
                    {can ? <circle r={C * 0.75} fill="transparent" /> : null}
                  </g>
                );
              }),
            )}
          </svg>
        </div>
        <div className="prow">{slot(3)}{slot(2)}</div>
        {tray}
      </div>
      {waiting ? <Lobby game={game} /> : <Hint text={hint} strong={myTurn} />}
      {ludo.log ? <p className="sub">{ludo.log}</p> : null}
      <End game={game} />
      <ErrorLine />
    </div>
  );
}
