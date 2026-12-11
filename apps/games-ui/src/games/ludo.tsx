import { h } from "../dom";
import { act, haptic, rerender, store } from "../store";
import { Bubble, End, ErrorLine, Face, Hint, Lobby, SEAT_COLORS, ar } from "../ui";
import type { Game, LudoView, Player } from "../types";

/**
 * لودو (القاعدة ٥٥٦): طاولةٌ من بلاطِ طينٍ على رملٍ، والأحواشُ سجّادٌ بإطاره وأهدابه وفي وسطه
 * حفرٌ للأحجار، والبيوتُ بلاطٌ ملوّنٌ بمعيّنٍ، والوسطُ نجمةٌ بأربع بتلات. بطاقةُ كلّ لاعبٍ عند ركنه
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
    <rect x={px(x) + 1.2} y={px(y) + 1.2} width={C - 2.4} height={C - 2.4} rx="3.5" fill={fill ?? "url(#clay)"} stroke="#9b6235" stroke-width=".8" />
    <path d={`M${px(x) + 3} ${px(y) + 3.2}h${C - 6}`} stroke="rgba(255,240,215,.45)" stroke-width="1.2" stroke-linecap="round" />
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
        return <ellipse key={`p${n}`} cx={cx + Math.cos(a) * 4.6} cy={cy + Math.sin(a) * 4.6} rx="3.2" ry="1.7" transform={`rotate(${(n * 45)} ${cx + Math.cos(a) * 4.6} ${cy + Math.sin(a) * 4.6})`} fill="#7a4a24" opacity=".55" />;
      })}
      <circle cx={cx} cy={cy} r="2.4" fill="#f2c46a" />
    </g>
  );
}

function Rug({ c }: { c: number }) {
  const [bx, by] = YARD[c];
  const x = px(bx) + 4, y = px(by) + 4, w = px(6) - 8;
  const base = tint(c), dark = shade(base, -0.35), light = shade(base, 0.45);
  const fringe = Array.from({ length: 18 }, (_, n) => x + 6 + n * ((w - 12) / 17));
  return (
    <g key={`rug${c}`}>
      {fringe.map((fx) => <line key={`ft${fx}`} x1={fx} y1={y - 3} x2={fx} y2={y + 2} stroke={light} stroke-width="1.2" />)}
      {fringe.map((fx) => <line key={`fb${fx}`} x1={fx} y1={y + w - 2} x2={fx} y2={y + w + 3} stroke={light} stroke-width="1.2" />)}
      <rect x={x} y={y} width={w} height={w} rx="4" fill={base} />
      <rect x={x + 4} y={y + 4} width={w - 8} height={w - 8} rx="3" fill={`url(#weave${c})`} />
      <rect x={x + 4} y={y + 4} width={w - 8} height={w - 8} rx="3" fill="none" stroke={dark} stroke-width="1.6" />
      <rect x={x + 11} y={y + 11} width={w - 22} height={w - 22} rx="3" fill={base} stroke={light} stroke-width="1.4" />
      <rect x={x + 14} y={y + 14} width={w - 28} height={w - 28} rx="2" fill="none" stroke={dark} stroke-width=".9" stroke-dasharray="3 2.5" />
      {/* لوحُ الطين في الوسط وحفرُه الأربع */}
      <rect x={px(bx + 1.2)} y={px(by + 1.2)} width={px(3.6)} height={px(3.6)} rx="9" fill="url(#clay)" stroke="#9b6235" stroke-width="1.2" />
      <rect x={px(bx + 1.2)} y={px(by + 1.2)} width={px(3.6)} height={px(3.6)} rx="9" fill="none" stroke="rgba(255,240,215,.35)" stroke-width="1" transform={`translate(0 -1)`} />
      {[0, 1, 2, 3].map((i) => {
        const [hx, hy] = spot(c, -1, i);
        return <circle key={`h${i}`} cx={px(hx)} cy={px(hy)} r={C * 0.62} fill="url(#hole)" />;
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
      <rect x={px(6)} y={px(6)} width={px(3)} height={px(3)} fill="#c88b58" />
      {halves.map(([c, a, b]) => (
        <g key={`ct${c}`}>
          <path d={k(a)} fill={shade(tint(c), 0.12)} stroke="#6b3f1d" stroke-width=".8" />
          <path d={k(b)} fill={shade(tint(c), -0.22)} stroke="#6b3f1d" stroke-width=".8" />
        </g>
      ))}
      <circle cx={px(m)} cy={px(m)} r="7" fill="#f6d27a" stroke="#6b3f1d" stroke-width="1.2" />
      <circle cx={px(m)} cy={px(m)} r="3" fill="#b9821c" />
    </g>
  );
}

// ── الحجر ─────────────────────────────────────────────────────────────
function Pawn({ c, r }: { c: number; r: number }) {
  const art = store.pieces[String(c)];
  if (art) return <image href={art} x={-r * 1.3} y={-r * 1.5} width={r * 2.6} height={r * 2.6} preserveAspectRatio="xMidYMid meet" />;
  return (
    <g>
      <ellipse cy={r * 0.42} rx={r * 1.02} ry={r * 0.52} fill="rgba(60,30,10,.35)" />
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
/** لكلّ لونٍ نردُه في ركنه — لا مكعّبٌ واحدٌ ينتقل بين الأركان. */
type DieState = { el: HTMLElement | null; rx: number; ry: number; raf: number; since: number; face: number };
const dice: Record<number, DieState> = {};
function dieOf(c: number): DieState {
  return (dice[c] ??= { el: null, rx: 0, ry: 180, raf: 0, since: 0, face: 6 });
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
      if (path.length > 1) {
        hop = { key: lastKey, c, i, path, k: 0 };
        clearInterval(hopTimer);
        hopTimer = window.setInterval(() => {
          if (!hop) return clearInterval(hopTimer);
          hop.k++;
          haptic("light");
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
  if (!store.busy) for (const c of ludo.colors) {
    const d = dieOf(c);
    if (d.raf && performance.now() - d.since > 2500) landDie(c, ludo.die || d.face);
  }
  seenLast = lastKey;
}

export function Ludo({ game }: { game: Game }) {
  const ludo = game.ludo as LudoView | null | undefined;
  if (game.status === "WAITING" || !ludo) return <div className="game"><Lobby game={game} /><ErrorLine /></div>;
  track(ludo);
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
  const slot = (c: number) => (
    <div className={`pslot side-${c}`}>
      <Card game={game} p={byColor(c)} c={c} ludo={ludo} on={!over && turnColor === c} />
    </div>
  );
  // نردٌ لكلّ لاعبٍ بجانب بطاقته: نردُ صاحب الدور يضيء، والبقيّةُ تُري آخرَ رميةٍ لهم.
  const cube = (c: number) =>
    over || !ludo.colors.includes(c) ? <div key={`cube${c}`} className="cube-float none" /> : (
      <div key={`cube${c}`} className={`cube-float${dieOf(c).raf ? " rolling" : ""}${c === turnColor ? " on" : " idle"}`}>
        <Cube c={c} ready={c === turnColor && ludo.canRoll && !store.busy} onRoll={roll} />
      </div>
    );

  return (
    <div className="game ludo-game">
      <div className="ludo-stage">
        <div className="prow">{slot(0)}{cube(0)}{cube(1)}{slot(1)}</div>
        <div className="board-wrap ludo-wrap">
          <svg viewBox={`-6 -6 ${side + 12} ${side + 12}`} className="board ludo">
            <defs>
              <linearGradient id="clay" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e6b585" /><stop offset="1" stop-color="#cf9461" /></linearGradient>
              <radialGradient id="hole" cx="50%" cy="38%" r="65%"><stop offset="0" stop-color="#7a4523" /><stop offset=".75" stop-color="#9a5e33" /><stop offset="1" stop-color="#b9784a" /></radialGradient>
              {[0, 1, 2, 3].map((c) => (
                <g key={`d${c}`}>
                  <pattern id={`weave${c}`} width="10" height="10" patternUnits="userSpaceOnUse">
                    <rect width="10" height="10" fill={shade(tint(c), -0.1)} />
                    <path d="M5 1L9 5L5 9L1 5Z" fill={shade(tint(c), 0.38)} />
                    <circle cx="5" cy="5" r="1.1" fill={shade(tint(c), -0.4)} />
                  </pattern>
                  <radialGradient id={`pawn${c}`} cx="38%" cy="30%" r="75%">
                    <stop offset="0" stop-color={shade(tint(c), 0.6)} /><stop offset=".45" stop-color={tint(c)} /><stop offset="1" stop-color={shade(tint(c), -0.35)} />
                  </radialGradient>
                  <radialGradient id={`knob${c}`} cx="35%" cy="30%" r="80%">
                    <stop offset="0" stop-color="#fff" /><stop offset=".4" stop-color={shade(tint(c), 0.3)} /><stop offset="1" stop-color={tint(c)} />
                  </radialGradient>
                </g>
              ))}
            </defs>
            <rect x="-6" y="-6" width={side + 12} height={side + 12} rx="16" fill="#b97a47" />
            <rect x="-2" y="-2" width={side + 4} height={side + 4} rx="13" fill="#c88b58" stroke="#8a5530" stroke-width="1.5" />
            {PATH.map(([x, y], k) => {
              const st = START.indexOf(k);
              return <Tile key={`t${k}`} k={`t${k}`} x={x} y={y} fill={st >= 0 ? tint(st) : undefined} />;
            })}
            {LANE.map((lane, c) => lane.map(([x, y], k) => <Tile key={`l${c}${k}`} k={`l${c}${k}`} x={x} y={y} fill={tint(c)} />))}
            {LANE.map((lane, c) => lane.map(([x, y], k) => <Diamond key={`ld${c}${k}`} k={`ld${c}${k}`} x={x} y={y} fill={shade(tint(c), 0.5)} />))}
            {START.map((k, c) => <Diamond key={`sd${c}`} k={`sd${c}`} x={PATH[k][0]} y={PATH[k][1]} fill="rgba(255,255,255,.85)" />)}
            {STARS.map((k) => <Rosette key={`r${k}`} k={`r${k}`} x={PATH[k][0]} y={PATH[k][1]} />)}
            {[0, 1, 2, 3].map((c) => <Rug key={`rg${c}`} c={c} />)}
            <Center />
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
        <div className="prow">{slot(3)}{cube(3)}{cube(2)}{slot(2)}</div>
      </div>
      <Hint text={hint} strong={myTurn} />
      {ludo.log ? <p className="sub">{ludo.log}</p> : null}
      <End game={game} />
      <ErrorLine />
    </div>
  );
}
