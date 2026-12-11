import { Engrave } from "../engrave";
import { h } from "../dom";
import { act, haptic, store } from "../store";
import { End, ErrorLine, Hint, Lobby, SEAT_COLORS, Stage, seatedIn } from "../ui";
import type { Game } from "../types";

/** النقاط والمربعات: ورقةُ دفترٍ بنقاطٍ محفورة، والضلعُ يُخطّ بلون صاحبه، والمربّعُ يمتلئ بحرفه. */
const N = 4;
const H = (N + 1) * N;

export function Dots({ game }: { game: Game }) {
  const players = game.players ?? [];
  if (game.status === "WAITING") return <div className="game"><Lobby game={game} /><ErrorLine /></div>;
  const me = store.me;
  const myTurn = game.status === "PLAYING" && game.turnId === me;
  const mySeat = players.find((p) => p.user.id === me)?.seat ?? 0;
  const counts = game.boxCounts ?? [];
  const S = 70;
  const O = 20;
  const draw = (edge: number) => {
    if (!myTurn || store.busy || game.board[edge] !== ".") return;
    haptic("light");
    void act("move", { cell: edge }, `e-${edge}`, (g) => ({ ...g, board: g.board.slice(0, edge) + String(mySeat) + g.board.slice(edge + 1) }));
  };
  const turnName = players.find((p) => p.user.id === game.turnId)?.user.name ?? "";
  const top = Math.max(0, ...counts);
  const hint =
    game.status === "PLAYING"
      ? myTurn ? "دورك — اختر ضلعاً، ومن يقفل مربعاً يلعب ثانية" : seatedIn(game) ? `دور ${turnName}` : "الجولة جارية"
      : `انتهت — ${players.filter((p) => (counts[p.seat] ?? 0) === top).map((p) => p.user.name).join(" و")} بأكثر المربعات`;
  return (
    <div className="game">
      <Stage game={game} pill="من يُغلق المربّع يأخذه" items={players.map((p) => ({ person: p.user, tint: SEAT_COLORS[p.seat], badge: counts[p.seat] ?? 0, on: game.status === "PLAYING" && game.turnId === p.user.id }))} />
      <div className={`paper${store.boardImg ? " has-img" : ""}`} style={store.boardImg ? { "--board-img": `url("${store.boardImg}")` } : undefined}>
        <svg viewBox={`0 0 ${N * S + O * 2} ${N * S + O * 2}`} className="dots-svg">
          {/* علامةُ آثار محفورةً في الورق تحت المربّعات (القاعدة ٥٦٩) */}
          {store.boardImg ? null : <Engrave tone="night" size={(N * S + O * 2) * 0.46} x={(N * S + O * 2) * 0.27} y={(N * S + O * 2) * 0.27} />}
          {(game.boxes ?? "").split("").map((owner, b) => {
            if (owner === ".") return null;
            const r = Math.floor(b / N);
            const c = b % N;
            const p = players.find((one) => String(one.seat) === owner);
            const tint = SEAT_COLORS[Number(owner)];
            return (
              <g key={`b${b}`} className="pop">
                <rect x={O + c * S + 6} y={O + r * S + 6} width={S - 12} height={S - 12} rx="8" fill={tint} opacity=".22" />
                <text x={O + c * S + S / 2} y={O + r * S + S / 2 + 9} text-anchor="middle" className="box-letter" fill={tint}>
                  {[...(p?.user.name.trim() ?? "")][0] ?? ""}
                </text>
              </g>
            );
          })}
          {Array.from({ length: H * 2 }, (_, e) => {
            const hor = e < H;
            const r = hor ? Math.floor(e / N) : Math.floor((e - H) / (N + 1));
            const c = hor ? e % N : (e - H) % (N + 1);
            const x1 = O + c * S, y1 = O + r * S;
            const x2 = hor ? x1 + S : x1, y2 = hor ? y1 : y1 + S;
            const owner = game.board[e];
            const drawn = owner !== ".";
            return (
              <g key={`e${e}`}>
                <line x1={x1} y1={y1} x2={x2} y2={y2} className={drawn ? "edge drawn draw" : `edge${myTurn ? " live" : ""}`} stroke={drawn ? SEAT_COLORS[Number(owner)] : undefined} stroke-width={drawn ? (e === game.winLine[0] ? 9 : 7) : 3} />
                {!drawn ? <line x1={x1} y1={y1} x2={x2} y2={y2} className="edge-hit" onClick={() => draw(e)} /> : null}
              </g>
            );
          })}
          {Array.from({ length: (N + 1) * (N + 1) }, (_, k) => (
            <circle key={`d${k}`} cx={O + (k % (N + 1)) * S} cy={O + Math.floor(k / (N + 1)) * S} r="6" className="dot" />
          ))}
        </svg>
      </div>
      <Hint text={hint} strong={myTurn} />
      <End game={game} />
      <ErrorLine />
    </div>
  );
}
