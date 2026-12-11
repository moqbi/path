import { Engrave } from "../engrave";
import { h } from "../dom";
import { act, haptic, store } from "../store";
import { Button, End, ErrorLine, Hint, SEAT_COLORS, Stage, ar, seatedIn } from "../ui";
import type { Game } from "../types";

/** اكس او: لوحةٌ زجاجيّةٌ داكنة، والعلامةُ تُخطّ بالقلم، وخطُّ الفوز يمرّ عليها. */
const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6],
];

export function XO({ game }: { game: Game }) {
  const X = SEAT_COLORS[0];
  const O = SEAT_COLORS[1];
  const me = store.me;
  const myTurn = game.status === "PLAYING" && game.turnId === me;
  const seated = seatedIn(game);
  const name = (id: string | null) => (id === game.host.id ? game.host.name : (game.guest?.name ?? ""));
  const play = (cell: number) => {
    if (!myTurn || game.board[cell] !== "." || store.busy) return;
    haptic("light");
    const mark = me === game.host.id ? "X" : "O";
    const other = me === game.host.id ? (game.guest?.id ?? null) : game.host.id;
    void act("move", { cell }, `cell-${cell}`, (g) => ({ ...g, board: g.board.slice(0, cell) + mark + g.board.slice(cell + 1), turnId: other }));
  };
  const win = game.status === "DONE" && game.winnerId ? LINES.find((l) => l.every((c) => game.winLine.includes(c))) : undefined;
  const at = (c: number) => [50 + (c % 3) * 100, 50 + Math.floor(c / 3) * 100];
  const hint =
    game.status === "WAITING"
      ? game.host.id === me ? "بانتظار أوّل من ينضمّ من دائرتك" : "المقعد الثاني فاضي — انضم والعب"
      : game.status === "PLAYING"
        ? myTurn ? "دورك — اختر خانة" : seated ? `دور ${name(game.turnId)}` : `${game.host.name} ضدّ ${game.guest?.name ?? ""}`
        : game.winnerId ? (game.winnerId === me ? "فزت بالجولة" : `فاز ${name(game.winnerId)}`) : "تعادل";

  return (
    <div className="game">
      <Stage
        game={game}
        items={[
          { person: game.host, on: game.status === "PLAYING" && game.turnId === game.host.id, badge: game.hostWins, mark: <span className="mk x">✕</span> },
          { person: game.guest, on: game.status === "PLAYING" && game.turnId === game.guest?.id, badge: game.guest ? game.guestWins : null, mark: <span className="mk o">◯</span> },
        ]}
      />
      <div className={`xo-board${store.boardImg ? " has-img" : ""}`} style={store.boardImg ? { "--board-img": `url("${store.boardImg}")` } : undefined}>
        <svg viewBox="0 0 300 300" className="xo-svg">
          <defs>
            <filter id="glowX" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="4" result="b" />
              <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
          </defs>
          {/* علامةُ آثار محفورةً تحت الخطوط (القاعدة ٥٦٩) */}
          {store.boardImg ? null : <Engrave tone="night" size={150} x={75} y={75} />}
          {[100, 200].map((p) => <line key={`v${p}`} x1={p} y1="14" x2={p} y2="286" className="xo-grid" />)}
          {[100, 200].map((p) => <line key={`h${p}`} x1="14" y1={p} x2="286" y2={p} className="xo-grid" />)}
          {game.board.split("").map((m, c) => {
            const [x, y] = at(c);
            // صورتا القطعتين من لوحة التحكّم (القاعدة ٥٥٩): الأولى لـX والثانية لـO.
            const art = m === "X" ? store.pieces["0"] : m === "O" ? store.pieces["1"] : "";
            if (art) return <image key={`m${c}`} href={art} x={x - 34} y={y - 34} width="68" height="68" className="pop" preserveAspectRatio="xMidYMid meet" />;
            if (m === "X")
              return (
                <g key={`m${c}`} filter="url(#glowX)">
                  <path d={`M${x - 26} ${y - 26} L${x + 26} ${y + 26}`} className="draw" stroke={X} />
                  <path d={`M${x + 26} ${y - 26} L${x - 26} ${y + 26}`} className="draw late" stroke={X} />
                </g>
              );
            if (m === "O") return <circle key={`m${c}`} cx={x} cy={y} r="28" className="draw ring" stroke={O} filter="url(#glowX)" />;
            return <rect key={`m${c}`} x={x - 48} y={y - 48} width="96" height="96" rx="14" className={`xo-cell${myTurn ? " live" : ""}`} onClick={() => play(c)} />;
          })}
          {win ? (
            <line
              key="win"
              x1={at(win[0])[0]} y1={at(win[0])[1]} x2={at(win[2])[0]} y2={at(win[2])[1]}
              className="draw winline"
              stroke={game.winnerId === game.host.id ? X : O}
            />
          ) : null}
        </svg>
      </div>
      <Hint text={hint} strong={myTurn} />
      {game.draws > 0 || game.round > 1 ? <p className="sub">الجولة {ar(game.round)} · تعادل {ar(game.draws)}</p> : null}
      {game.status === "WAITING" && game.host.id !== me && game.canPlay !== false ? <Button label="انضم والعب" tag="join" onClick={() => void act("join")} /> : null}
      <End game={game} />
      <ErrorLine />
    </div>
  );
}
