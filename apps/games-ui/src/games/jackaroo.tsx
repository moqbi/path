import { Engrave } from "../engrave";
import { h } from "../dom";
import { act, haptic, rerender, store } from "../store";
import { Button, End, ErrorLine, Hint, Lobby, Stage, ar, seatedIn } from "../ui";
import { Card } from "../cards";
import type { Game, JackMove, JackView } from "../types";

/**
 * جاكارو على طاولةٍ بشكل X (القاعدة ٥٧٢) — **بقرار المالك**: أربعُ أذرعٍ إلى الزوايا، والمسارُ يدور
 * حولها؛ لكلّ ذراعٍ صفٌّ داخليّ ثمّ جانبٌ خارج ثمّ طرفٌ ثمّ جانبٌ راجع (١٦ ثقباً، ٦٤ في الدورة).
 * البدايةُ في رأس الطرف، والبيتُ على محور الذراع من منتصف طرفه، والساحةُ ماسةٌ بجانبه، وشعارُ آثار
 * محفورٌ في الوسط. **القواعدُ على الخادم**: الحركاتُ لكلّ ورقة تصل منه، والرسمُ هنا وحده.
 */
export { JACK_COLORS } from "../palette";
import { JACK_COLORS } from "../palette";
const TEAM_NAMES = ["الكهرماني والأخضر", "الأزرق والمرجاني"];
const START = [8, 24, 40, 56];
type P = [number, number];
const C = 20;
const SIDE = 17 * C;
const MID = SIDE / 2;
const K = 0.37;
// ربعُ اللون صفر (الذراعُ أسفل اليمين) بوحداتٍ حول المركز، والأذرعُ الأخرى دورانُه ٩٠° مع عقارب الساعة.
const turn = ([x, y]: P, q: number): P => {
  let p: P = [x, y];
  for (let i = 0; i < q; i++) p = [-p[1], p[0]];
  return p;
};
const px = ([x, y]: P): P => [MID + x * K, MID + y * K];
const CORNERS: P[] = [[228, 108], [395, 255], [255, 395], [108, 228]];
const RING: P[] = [];
for (let q = 0; q < 4; q++) {
  const v = [...CORNERS.map((c) => turn(c, q)), turn(CORNERS[0], q + 1)];
  for (let s = 0; s < 4; s++)
    for (let k = 0; k < 4; k++) RING.push(px([v[s][0] + ((v[s + 1][0] - v[s][0]) * k) / 4, v[s][1] + ((v[s + 1][1] - v[s][1]) * k) / 4]));
}
const LANE = [0, 1, 2, 3].map((s) => [0.86, 0.73, 0.6, 0.47].map((f) => px(turn([325 * f, 325 * f], s))));
const YARD_AT: P = [100, 350];
const YARD = [0, 1, 2, 3].map((s) => ([[0, -50], [50, 0], [-50, 0], [0, 50]] as P[]).map(([dx, dy]) => px(turn([YARD_AT[0] + dx, YARD_AT[1] + dy], s))));
const at = (p: P) => p;
const IDLE_JACK: JackView = {
  v: "idle",
  marbles: [0, 1, 2, 3].map(() => [0, 1, 2, 3].map(() => ({ at: "yard" as const, t: 0 }))),
  turn: 0,
  over: null,
  log: "",
  last: null,
  deck: 0,
  counts: [0, 0, 0, 0],
  owner: 0,
  hands: [],
  moves: null,
  burn: false,
};
const pathOf = (pts: P[]) => `M${pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}Z`;
const TRACK = pathOf(RING);
const whatOf = (card: string) => {
  const r = card.slice(0, -1);
  return r === "A" ? "أخرج · ١ · ١١" : r === "K" ? "أخرج · ١٣" : r === "J" ? "تبادل" : r === "4" ? "٤ للخلف" : r === "Q" ? "١٢" : "للأمام";
};

export function Jackaroo({ game }: { game: Game }) {
  const players = game.players ?? [];
  // الطاولةُ تظهر من أوّل ما تُنشر (القاعدة ٥٧٤): قبل البدء لوحٌ بأحجاره في ساحاتها، والانتظارُ تحته.
  const waiting = game.status === "WAITING";
  const jack = game.jack ?? (waiting ? IDLE_JACK : null);
  const lobby = <Lobby game={game} block={players.length === 3} note={players.length === 3 ? "جاكارو باثنين (كلٌّ بلونين) أو أربعة بفريقين — انتظروا رابعاً" : undefined} />;
  if (!jack) return <div className="game">{lobby}<ErrorLine /></div>;
  const ui = store.ui as { card?: number | null; marble?: { s: number; i: number } | null; choices?: { move: JackMove; index: number }[] | null };
  const seats = [...players].sort((a, b) => a.seat - b.seat);
  const colorUser = [0, 1, 2, 3].map((c) => seats[c % Math.max(seats.length, 1)]);
  const myTurn = Boolean(jack.moves);
  const hand = jack.hands.find((x) => x.color === jack.turn) ?? jack.hands[0];
  const card = ui.card ?? null;
  const legal = card !== null && jack.moves ? jack.moves[card].map((move, index) => ({ move, index })) : [];
  const marble = ui.marble ?? null;
  const glowing = new Set(
    marble
      ? legal.filter(({ move }) => move.swap && move.s === marble.s && move.i === marble.i).map(({ move }) => `${move.swap!.s}-${move.swap!.i}`)
      : legal.map(({ move }) => `${move.s}-${move.i}`),
  );
  const send = (index: number, which = card) => {
    if (which === null) return;
    haptic("medium");
    void act("jack", { card: which, move: index, v: jack.v }, "jack");
  };
  const pick = (s: number, i: number) => {
    if (!myTurn || card === null) return;
    if (marble) {
      const swap = legal.find(({ move }) => move.swap && move.s === marble.s && move.i === marble.i && move.swap.s === s && move.swap.i === i);
      if (swap) return send(swap.index);
    }
    const mine = legal.filter(({ move }) => move.s === s && move.i === i);
    if (!mine.length) return;
    const swaps = mine.filter(({ move }) => move.swap);
    const plain = mine.filter(({ move }) => !move.swap);
    if (swaps.length) {
      ui.marble = { s, i };
      ui.choices = plain.length ? plain : null;
      return rerender();
    }
    if (plain.length === 1) return send(plain[0].index);
    ui.choices = plain;
    rerender();
  };
  const myTeam = players.find((p) => p.user.id === store.me)?.team;
  const turnName = colorUser[jack.turn]?.user.name ?? "";
  const hint =
    jack.over !== null
      ? myTeam === jack.over ? "فزتم — الفريق أدخل أحجاره الثمانية البيت" : `فاز فريق ${TEAM_NAMES[jack.over]}`
      : !myTurn ? `دور ${turnName}`
        : jack.burn ? "ما عندك حركة — اختر ورقة تحرقها"
          : card === null ? (jack.owner !== jack.turn ? "أنهيت أحجارك — تلعب بأحجار شريكك. اختر ورقة" : "دورك — اختر ورقة")
            : marble ? "اختر حجر خصم تبادله" : ui.choices ? "كم خطوة؟" : "الآن اختر حجراً يلمع";
  const side = SIDE;

  return (
    <div className="game">
      <Stage
        game={game}
        pill={players.length === 4 ? "فريقان: الكهرماني والأخضر ضدّ الأزرق والمرجاني" : undefined}
        items={players.map((p) => ({
          person: p.user,
          tint: JACK_COLORS[p.seat % 4],
          on: game.status === "PLAYING" && colorUser[jack.turn]?.user.id === p.user.id,
          note: players.length === 2 ? "لونان" : p.seat % 2 ? "الأزرق والمرجاني" : "الكهرماني والأخضر",
        }))}
      />
      <div className="board-wrap">
        <svg viewBox={`0 0 ${side} ${side}`} className="board jack">
          <defs>
            {/* لوحُ جاكارو حقيقيّ (القاعدة ٥٦٠): خشبٌ بعروقٍ من ضجيجٍ مشدود، وحفرٌ محفورة بظلّها وحافّتها */}
            <linearGradient id="wood" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b9783f" /><stop offset=".5" stop-color="#9a5f2e" /><stop offset="1" stop-color="#7a4620" /></linearGradient>
            <filter id="grain" x="0" y="0" width="100%" height="100%">
              <feTurbulence type="fractalNoise" baseFrequency="0.012 0.32" numOctaves="3" seed="7" />
              <feColorMatrix values="0 0 0 0 .22  0 0 0 0 .11  0 0 0 0 .04  0 0 0 1.1 -.35" />
              <feComposite in2="SourceGraphic" operator="in" />
            </filter>
            <radialGradient id="jsand" cx="50%" cy="48%" r="72%"><stop offset="0" stop-color="#ecdcc0" /><stop offset=".7" stop-color="#dcc39f" /><stop offset="1" stop-color="#c9a77e" /></radialGradient>
            {/* نقشُ سدوٍ خفيف: معيّناتٌ متداخلة بلون اللوح نفسه أغمق قليلاً */}
            <pattern id="jsadu" width="18" height="18" patternUnits="userSpaceOnUse">
              <path d="M9 1L17 9L9 17L1 9Z" fill="none" stroke="rgba(120,72,35,.12)" stroke-width="1" />
              <path d="M9 6L12 9L9 12L6 9Z" fill="rgba(120,72,35,.08)" />
            </pattern>
            <radialGradient id="jvig" cx="50%" cy="50%" r="70%"><stop offset=".6" stop-color="#5a3315" stop-opacity="0" /><stop offset="1" stop-color="#5a3315" stop-opacity=".28" /></radialGradient>
            <radialGradient id="drill" cx="50%" cy="38%" r="60%"><stop offset="0" stop-color="#2a160a" /><stop offset=".7" stop-color="#4a2a14" /><stop offset="1" stop-color="#6b3f1d" /></radialGradient>
            <linearGradient id="rim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e1b17a" /><stop offset="1" stop-color="#6b3f1d" /></linearGradient>
            <linearGradient id="jback" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F6B93B" /><stop offset="1" stop-color="#FF7A5A" /></linearGradient>
            {JACK_COLORS.map((c, k) => (
              <radialGradient key={`g${k}`} id={`glass${k}`} cx="35%" cy="30%" r="75%">
                <stop offset="0" stop-color="#fff" stop-opacity=".95" /><stop offset=".3" stop-color={c} /><stop offset="1" stop-color={c} stop-opacity=".85" />
              </radialGradient>
            ))}
          </defs>
          {store.boardImg ? (
            <image href={store.boardImg} x="0" y="0" width={side} height={side} preserveAspectRatio="xMidYMid slice" />
          ) : (
            <g>
              {/* إطارٌ خشبيّ ولوحٌ رمليّ بنقشٍ خفيف، وفي وسطه علامةُ آثار محفورة (القاعدة ٥٧٢) */}
              <rect x="0" y="0" width={side} height={side} rx={C * 1.2} fill="url(#wood)" />
              <rect x="0" y="0" width={side} height={side} rx={C * 1.2} fill="#000" filter="url(#grain)" />
              <rect x={C * 0.5} y={C * 0.5} width={side - C} height={side - C} rx={C * 0.8} fill="url(#jsand)" stroke="url(#rim)" stroke-width="2.5" />
              <rect x={C * 0.5} y={C * 0.5} width={side - C} height={side - C} rx={C * 0.8} fill="url(#jsadu)" />
              <rect x={C * 0.5} y={C * 0.5} width={side - C} height={side - C} rx={C * 0.8} fill="url(#jvig)" />
              <path d={TRACK} fill="rgba(120,70,35,.07)" stroke="rgba(120,70,35,.16)" stroke-width={C * 1.05} stroke-linejoin="round" />
              <Engrave tone="wood" size={C * 4.6} x={MID - C * 2.3} y={MID - C * 2.3} />
            </g>
          )}
          {YARD.map((yard, s) => (
            <polygon key={`pk${s}`} points={[yard[0], yard[1], yard[3], yard[2]].map(([x, y], k) => { const d = C * 0.85; const o = [[0, -d], [d, 0], [0, d], [-d, 0]][k]; return `${x + o[0]},${y + o[1]}`; }).join(" ")} fill={JACK_COLORS[s]} fill-opacity=".28" stroke={JACK_COLORS[s]} stroke-opacity=".6" stroke-width="1.5" stroke-linejoin="round" />
          ))}
          {LANE.map((lane, s) => (
            <line key={`ch${s}`} x1={lane[0][0]} y1={lane[0][1]} x2={lane[3][0]} y2={lane[3][1]} stroke={JACK_COLORS[s]} stroke-opacity=".32" stroke-width={C * 0.95} stroke-linecap="round" />
          ))}
          {/* الرزمةُ في الفجوة اليمنى بعددها: الوسطُ للعلامة */}
          {[2, 1, 0].map((k) => <rect key={`deck${k}`} x={MID + C * 5.85 + k * 1.6} y={MID + C * 0.15 - k * 1.6} width={C * 1.8} height={C * 2.5} rx={C * 0.25} fill="url(#jback)" stroke="#FDFCF8" stroke-width="1.5" />)}
          <text x={MID + C * 6.75} y={MID + C * 1.65} text-anchor="middle" className="deck-count">{ar(jack.deck)}</text>
          {RING.map((p, idx) => {
            const [cx, cy] = at(p);
            const st = START.indexOf(idx);
            return <circle key={`r${idx}`} cx={cx} cy={cy} r={C * 0.34} fill="url(#drill)" stroke={st >= 0 ? JACK_COLORS[st] : "rgba(255,240,215,.7)"} stroke-width={st >= 0 ? 3 : 1.2} />;
          })}
          {LANE.map((lane, s) => lane.map((p, k) => { const [cx, cy] = at(p); return <circle key={`l${s}${k}`} cx={cx} cy={cy} r={C * 0.34} fill="url(#drill)" stroke={JACK_COLORS[s]} stroke-width="2" />; }))}
          {YARD.map((yard, s) => yard.map((p, k) => { const [cx, cy] = at(p); return <circle key={`y${s}${k}`} cx={cx} cy={cy} r={C * 0.36} fill="url(#drill)" stroke="rgba(255,240,215,.6)" stroke-width="1" />; }))}
          {jack.marbles.map((row, s) =>
            row.map((m, i) => {
              const p = m.at === "yard" ? YARD[s][i] : m.at === "lane" ? LANE[s][m.k ?? 0] : RING[(START[s] + m.t) % 64];
              const [cx, cy] = at(p);
              const key = `${s}-${i}`;
              const can = glowing.has(key);
              const chosen = marble?.s === s && marble.i === i;
              const last = jack.last?.s === s && jack.last.i === i;
              return (
                <g key={`m${key}`} className="piece" style={{ transform: `translate(${cx}px, ${cy}px)` }} onClick={() => pick(s, i)}>
                  {can || chosen ? <circle r={C * 0.62} className={chosen ? "ring solid" : "ring"} /> : null}
                  <circle cy={C * 0.08} r={C * 0.42} fill="rgba(0,0,0,.4)" />
                  {store.pieces[String(s)] ? (
                    <image href={store.pieces[String(s)]} x={-C * 0.55} y={-C * 0.55} width={C * 1.1} height={C * 1.1} preserveAspectRatio="xMidYMid meet" />
                  ) : (
                    <g>
                      <circle r={C * 0.42} fill={`url(#glass${s})`} stroke={last ? "#fff" : "rgba(0,0,0,.35)"} stroke-width={last ? 2 : 1} />
                      <circle cx={-C * 0.13} cy={-C * 0.14} r={C * 0.1} fill="#fff" opacity=".8" />
                    </g>
                  )}
                  <circle r={C * 0.75} fill="transparent" />
                </g>
              );
            }),
          )}
        </svg>
      </div>
      {waiting ? lobby : null}
      {waiting ? <ErrorLine /> : null}
      {waiting ? null : <Hint text={hint} strong={myTurn} />}
      {jack.log ? <p className="sub">{jack.log}</p> : null}
      {ui.choices ? (
        <div className="choices">
          {ui.choices.map(({ move, index }) => (
            <Button key={`c${index}`} tone="dark" label={move.label === "أخرج" ? "أخرج الحجر" : move.to?.at === "lane" ? `${move.label} — يدخل البيت` : move.label} onClick={() => send(index)} />
          ))}
        </div>
      ) : null}
      {jack.hands.length && jack.over === null ? (
        <div className="hand fan">
          {hand.cards.map((c, i) => {
            const playable = myTurn && (jack.burn || (jack.moves?.[i]?.length ?? 0) > 0);
            const n = hand.cards.length;
            return (
              <Card
                k={`${c}-${i}`}
                card={c}
                on={card === i}
                dim={myTurn && !playable}
                note={whatOf(c)}
                style={{ "--r": `${(i - (n - 1) / 2) * 5}deg`, "--y": `${Math.abs(i - (n - 1) / 2) * 4}px` }}
                onClick={playable && !store.busy ? () => { haptic("light", "card"); ui.marble = null; ui.choices = null; ui.card = card === i ? null : i; rerender(); } : undefined}
              />
            );
          })}
        </div>
      ) : null}
      {myTurn && jack.burn ? <Button label="احرق الورقة" tag="jack" onClick={() => send(-1, card ?? 0)} /> : null}
      {waiting ? null : <p className="sub">الرزمة {ar(jack.deck)} · أوراق كل لون {jack.counts.map((n) => ar(n)).join(" / ")}</p>}
      <End game={game} />
      {waiting ? null : <ErrorLine />}
      {seatedIn(game) ? null : null}
    </div>
  );
}
