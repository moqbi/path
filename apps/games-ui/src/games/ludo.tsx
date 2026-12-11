import { h } from "../dom";
import { act, haptic, store } from "../store";
import { Chip, End, ErrorLine, Hint, Lobby, SEAT_COLORS } from "../ui";
import type { Game, LudoView } from "../types";

/**
 * لودو: لوحةٌ كلاسيكيّة بخمس عشرة خانة في الضلع، والحجرُ ينزلق إلى خانته، والنردُ مكعّبٌ يدور.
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
const HOME_AT: [number, number][] = [[6.6, 7.5], [7.5, 6.6], [8.4, 7.5], [7.5, 8.4]];
const tint = (c: number) => SEAT_COLORS[c];
const C = 24;
const px = (u: number) => u * C;

function spot(color: number, p: number, i: number): [number, number] {
  if (p === -1) {
    const [bx, by] = YARD[color];
    return [bx + (i % 2 ? 3.9 : 2.1), by + (i < 2 ? 2.1 : 3.9)];
  }
  if (p >= 56) {
    const [hx, hy] = HOME_AT[color];
    const off = [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]][i];
    return [hx + off[0], hy + off[1]];
  }
  const [x, y] = p >= 51 ? LANE[color][p - 51] : PATH[(START[color] + p) % 52];
  return [x + 0.5, y + 0.5];
}
const star = (x: number, y: number, r: number) =>
  "M" + Array.from({ length: 10 }, (_, k) => {
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    const rr = k % 2 ? r * 0.45 : r;
    return `${x + rr * Math.cos(a)},${y + rr * Math.sin(a)}`;
  }).join(" ") + "Z";
const PIPS: Record<number, [number, number][]> = {
  1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [2, 0], [0, 2], [2, 2]],
  5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]], 6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
};

let autoFor = "";
let autoTimer: number | null = null;
let wasMine = false;

export function Ludo({ game }: { game: Game }) {
  const ludo = game.ludo as LudoView | null | undefined;
  if (game.status === "WAITING" || !ludo) return <div className="game"><Lobby game={game} /><ErrorLine /></div>;
  const players = [...(game.players ?? [])].sort((a, b) => a.seat - b.seat);
  const moves = ludo.moves ?? null;
  const myColor = ludo.colors[ludo.turn];
  const movable = new Set((moves ?? []).map((m) => `${myColor}-${m.i}`));
  const move = (i: number) => {
    haptic("medium");
    void act("ludo", { action: "move", token: i, v: ludo.v }, "ludo");
  };
  // يتحرّك وحده حين لا يختلف الاختيار: حجرٌ واحد، أو كلُّ ما يتحرّك في الحوش.
  if (moves?.length && autoFor !== ludo.v) {
    const all = new Set(moves.map((m) => ludo.pos[myColor][m.i]));
    if (moves.length === 1 || (all.size === 1 && all.has(-1))) {
      autoFor = ludo.v;
      if (autoTimer) clearTimeout(autoTimer);
      const v = ludo.v;
      autoTimer = window.setTimeout(() => {
        if (store.game?.ludo?.v === v) move(moves[0].i);
      }, 700);
    }
  }
  if (ludo.canRoll && !wasMine) haptic("medium");
  wasMine = ludo.canRoll;

  // أحجارٌ على خانةٍ واحدة تتزحزح قليلاً فتُرى كلُّها.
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
  const rolling = store.busy === "roll";
  const myTurn = ludo.canRoll || Boolean(moves);
  const hint =
    ludo.over !== null
      ? players[ludo.over]?.user.id === store.me ? "فزت — وصّلت أحجارك الأربعة" : `فاز ${players[ludo.over]?.user.name ?? ""}`
      : ludo.canRoll ? "دورك — اضغط النرد" : moves ? "اختر حجراً عليه دائرة" : `دور ${players[ludo.turn]?.user.name ?? ""}`;

  return (
    <div className="game">
      <div className="seats">
        {players.map((p, idx) => {
          const c = ludo.colors[idx];
          return <Chip key={`p${p.seat}`} person={p.user} tint={tint(c)} score={ludo.pos[c].filter((x) => x >= 56).length} on={game.status === "PLAYING" && ludo.turn === idx} />;
        })}
      </div>
      <div className="board-wrap">
        <svg viewBox={`0 0 ${side} ${side}`} className="board ludo">
          <defs>
            {[0, 1, 2, 3].map((c) => (
              <radialGradient key={`t${c}`} id={`tok${c}`} cx="38%" cy="32%" r="70%">
                <stop offset="0" stop-color="#fff" stop-opacity=".8" /><stop offset=".35" stop-color={tint(c)} /><stop offset="1" stop-color={tint(c)} />
              </radialGradient>
            ))}
          </defs>
          <rect x="0" y="0" width={side} height={side} rx={C * 0.7} fill="#FFFDF6" />
          {YARD.map(([bx, by], c) => (
            <g key={`y${c}`}>
              <rect x={px(bx)} y={px(by)} width={px(6)} height={px(6)} fill={tint(c)} />
              <rect x={px(bx + 1)} y={px(by + 1)} width={px(4)} height={px(4)} rx={C * 0.6} fill="#FFFDF6" />
              {[0, 1, 2, 3].map((i) => { const [x, y] = spot(c, -1, i); return <circle key={`h${i}`} cx={px(x)} cy={px(y)} r={C * 0.55} fill={tint(c)} opacity=".22" />; })}
            </g>
          ))}
          {PATH.map(([x, y], k) => {
            const st = START.indexOf(k);
            return <rect key={`p${k}`} x={px(x)} y={px(y)} width={C} height={C} fill={st >= 0 ? tint(st) : "#FFFDF6"} stroke="#D9D2C2" stroke-width="1" />;
          })}
          {STARS.map((k) => { const [x, y] = PATH[k]; return <path key={`s${k}`} d={star(px(x + 0.5), px(y + 0.5), C * 0.32)} fill="#BFB6A3" />; })}
          {START.map((k) => { const [x, y] = PATH[k]; return <path key={`st${k}`} d={star(px(x + 0.5), px(y + 0.5), C * 0.3)} fill="rgba(255,255,255,.85)" />; })}
          {LANE.map((lane, c) => lane.map(([x, y], k) => <rect key={`l${c}${k}`} x={px(x)} y={px(y)} width={C} height={C} fill={tint(c)} stroke="#D9D2C2" stroke-width="1" />))}
          <path d={`M${px(6)} ${px(6)} L${px(7.5)} ${px(7.5)} L${px(6)} ${px(9)} Z`} fill={tint(0)} />
          <path d={`M${px(6)} ${px(6)} L${px(9)} ${px(6)} L${px(7.5)} ${px(7.5)} Z`} fill={tint(1)} />
          <path d={`M${px(9)} ${px(6)} L${px(9)} ${px(9)} L${px(7.5)} ${px(7.5)} Z`} fill={tint(2)} />
          <path d={`M${px(6)} ${px(9)} L${px(7.5)} ${px(7.5)} L${px(9)} ${px(9)} Z`} fill={tint(3)} />
          <rect x="0" y="0" width={side} height={side} rx={C * 0.7} fill="none" stroke="#1B2733" stroke-width="2" />
          {ludo.colors.map((c) =>
            ludo.pos[c].map((p, i) => {
              const [ux, uy] = spot(c, p, i);
              const n = (nudge.get(`${c}-${i}`) ?? 0) * 0.16;
              const key = `${c}-${i}`;
              const can = movable.has(key);
              const last = ludo.last?.c === c && ludo.last.i === i;
              const r = p >= 56 ? C * 0.22 : C * 0.36;
              return (
                <g key={`t${key}`} className="piece" style={{ transform: `translate(${px(ux + n)}px, ${px(uy - n)}px)` }} onClick={can && !store.busy ? () => move(i) : undefined}>
                  {can ? <circle r={r + C * 0.2} className="ring dark" /> : null}
                  <circle cy={C * 0.06} r={r} fill="rgba(0,0,0,.22)" />
                  <circle r={r} fill={`url(#tok${c})`} stroke={last ? "#1B2733" : "#fff"} stroke-width={last ? 2.2 : 1.6} />
                  <circle r={r * 0.42} fill="rgba(255,255,255,.35)" />
                  {can ? <circle r={Math.max(r + C * 0.35, C * 0.6)} fill="transparent" /> : null}
                </g>
              );
            }),
          )}
        </svg>
      </div>
      <div className="dice-row">
        <button
          className={`die${ludo.canRoll && !store.busy ? " ready" : ""}${rolling && !store.reduce ? " rolling" : ""}`}
          style={{ "--tint": tint(myColor) }}
          disabled={!ludo.canRoll || store.busy !== null}
          onClick={() => { haptic("light"); void act("ludo", { action: "roll", v: ludo.v }, "roll"); }}
        >
          {ludo.die && !rolling ? (
            <span key={`d${ludo.v}`} className="pips pop">
              {(PIPS[ludo.die] ?? []).map(([gx, gy], k) => <i key={`p${k}`} className={ludo.die === 1 ? "red" : ""} style={{ gridColumn: `${gx + 1}`, gridRow: `${gy + 1}` }} />)}
            </span>
          ) : (
            <b>{rolling ? "…" : "ارمِ"}</b>
          )}
        </button>
        <div className="dice-text">
          <Hint text={hint} strong={myTurn} />
          {ludo.log ? <p className="sub">{ludo.log}</p> : null}
        </div>
      </div>
      <End game={game} />
      <ErrorLine />
    </div>
  );
}
