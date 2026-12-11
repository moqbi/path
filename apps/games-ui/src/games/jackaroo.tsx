import { Engrave } from "../engrave";
import { h } from "../dom";
import { act, haptic, rerender, store } from "../store";
import { Button, End, ErrorLine, Hint, Lobby, Stage, ar, seatedIn } from "../ui";
import { Card } from "../cards";
import type { Game, JackMove } from "../types";

/**
 * جاكارو على طاولةٍ حقيقيّة: إطارٌ خشبيّ وجوخٌ أخضر وثقوبٌ محفورة وكراتٌ زجاجيّة تنزلق بين
 * الثقوب، والأوراقُ مروحةٌ في اليد. **القواعدُ على الخادم**: الحركاتُ لكلّ ورقة تصل منه.
 */
export { JACK_COLORS } from "../palette";
import { JACK_COLORS } from "../palette";
const TEAM_NAMES = ["الكهرماني والأخضر", "الأزرق والمرجاني"];
const START = [8, 24, 40, 56];
const RING: [number, number][] = [];
for (let x = 0; x <= 16; x++) RING.push([x, 16]);
for (let y = 15; y >= 0; y--) RING.push([16, y]);
for (let x = 15; x >= 0; x--) RING.push([x, 0]);
for (let y = 1; y <= 15; y++) RING.push([0, y]);
const rot = ([x, y]: [number, number], k: number): [number, number] => {
  let p: [number, number] = [x, y];
  for (let i = 0; i < k; i++) p = [p[1], 16 - p[0]];
  return p;
};
const LANE = [0, 1, 2, 3].map((s) => ([[8, 15], [8, 14], [8, 13], [8, 12]] as [number, number][]).map((p) => rot(p, s)));
const YARD = [0, 1, 2, 3].map((s) => ([[10.6, 13], [11.8, 13], [10.6, 14.2], [11.8, 14.2]] as [number, number][]).map((p) => rot(p, s)));
const C = 20;
const at = ([x, y]: [number, number]) => [x * C + C / 2, y * C + C / 2];
const whatOf = (card: string) => {
  const r = card.slice(0, -1);
  return r === "A" ? "أخرج · ١ · ١١" : r === "K" ? "أخرج · ١٣" : r === "J" ? "تبادل" : r === "4" ? "٤ للخلف" : r === "Q" ? "١٢" : "للأمام";
};

export function Jackaroo({ game }: { game: Game }) {
  const players = game.players ?? [];
  const jack = game.jack;
  if (game.status === "WAITING" || !jack)
    return <div className="game"><Lobby game={game} block={players.length === 3} note={players.length === 3 ? "جاكارو باثنين (كلٌّ بلونين) أو أربعة بفريقين — انتظروا رابعاً" : undefined} /><ErrorLine /></div>;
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
  const side = 17 * C;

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
            <radialGradient id="jfelt" cx="50%" cy="45%" r="70%"><stop offset="0" stop-color="#c98d55" /><stop offset="1" stop-color="#a4683a" /></radialGradient>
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
              <rect x="0" y="0" width={side} height={side} rx={C * 1.2} fill="url(#wood)" />
              <rect x="0" y="0" width={side} height={side} rx={C * 1.2} fill="#000" filter="url(#grain)" />
              <rect x={C * 0.32} y={C * 0.32} width={side - C * 0.64} height={side - C * 0.64} rx={C * 0.95} fill="url(#jfelt)" stroke="url(#rim)" stroke-width="2.5" />
              <rect x={C * 0.32} y={C * 0.32} width={side - C * 0.64} height={side - C * 0.64} rx={C * 0.95} fill="#000" filter="url(#grain)" opacity=".7" />
              {/* علامةُ آثار محفورةً في الخشب تحت الرزمة (القاعدة ٥٦٩) */}
              <Engrave tone="wood" size={C * 5.2} x={side / 2 - C * 2.6} y={side / 2 - C * 2.9} />
            </g>
          )}
          {LANE.map((lane, s) => {
            const xs = lane.map((p) => at(p)[0]);
            const ys = lane.map((p) => at(p)[1]);
            return <rect key={`ch${s}`} x={Math.min(...xs) - C * 0.45} y={Math.min(...ys) - C * 0.45} width={Math.max(...xs) - Math.min(...xs) + C * 0.9} height={Math.max(...ys) - Math.min(...ys) + C * 0.9} rx={C * 0.45} fill={JACK_COLORS[s]} opacity=".5" stroke="rgba(60,30,10,.45)" stroke-width="1.5" />;
          })}
          {YARD.map((yard, s) => {
            const xs = yard.map((p) => at(p)[0]);
            const ys = yard.map((p) => at(p)[1]);
            return <rect key={`pk${s}`} x={Math.min(...xs) - C * 0.7} y={Math.min(...ys) - C * 0.7} width={Math.max(...xs) - Math.min(...xs) + C * 1.4} height={Math.max(...ys) - Math.min(...ys) + C * 1.4} rx={C * 0.7} fill={JACK_COLORS[s]} fill-opacity=".35" stroke="rgba(60,30,10,.5)" stroke-width="2" />;
          })}
          {[2, 1, 0].map((k) => <rect key={`deck${k}`} x={side / 2 - C * 1.1 + k * C * 0.12} y={side / 2 - C * 1.9 - k * C * 0.12} width={C * 2.2} height={C * 3} rx={C * 0.3} fill="url(#jback)" stroke="#FDFCF8" stroke-width="1.5" />)}
          <text x={side / 2} y={side / 2 + C * 1.9} text-anchor="middle" className="felt-title">جاكارو · الرزمة {ar(jack.deck)}</text>
          {RING.map((p, idx) => {
            const [cx, cy] = at(p);
            const st = START.indexOf(idx);
            return <circle key={`r${idx}`} cx={cx} cy={cy} r={C * 0.34} fill="url(#drill)" stroke={st >= 0 ? JACK_COLORS[st] : "rgba(255,225,180,.45)"} stroke-width={st >= 0 ? 2.5 : 1.2} />;
          })}
          {LANE.map((lane, s) => lane.map((p, k) => { const [cx, cy] = at(p); return <circle key={`l${s}${k}`} cx={cx} cy={cy} r={C * 0.34} fill="url(#drill)" stroke={JACK_COLORS[s]} stroke-width="2" />; }))}
          {YARD.map((yard, s) => yard.map((p, k) => { const [cx, cy] = at(p); return <circle key={`y${s}${k}`} cx={cx} cy={cy} r={C * 0.36} fill="url(#drill)" stroke="rgba(255,225,180,.35)" stroke-width="1" />; }))}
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
      <Hint text={hint} strong={myTurn} />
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
      <p className="sub">الرزمة {ar(jack.deck)} · أوراق كل لون {jack.counts.map((n) => ar(n)).join(" / ")}</p>
      <End game={game} />
      <ErrorLine />
      {seatedIn(game) ? null : null}
    </div>
  );
}
