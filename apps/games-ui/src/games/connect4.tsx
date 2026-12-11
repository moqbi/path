import { h } from "../dom";
import { act, haptic, store } from "../store";
import { Button, End, ErrorLine, Hint, SEAT_COLORS, Stage, seatedIn } from "../ui";
import type { Game } from "../types";

/** كونكت فور: إطارٌ أزرقُ عميق بثقوبٍ محفورة، والقرصُ يسقط من أعلى العمود ويرتدّ. */
const COLS = 7;
const ROWS = 6;


export function Connect4({ game }: { game: Game }) {
  const me = store.me;
  const myTurn = game.status === "PLAYING" && game.turnId === me;
  const seated = seatedIn(game);
  const name = (id: string | null) => (id === game.host.id ? game.host.name : (game.guest?.name ?? ""));
  const drop = (col: number) => {
    if (!myTurn || store.busy) return;
    let at = -1;
    for (let r = ROWS - 1; r >= 0; r--)
      if (game.board[r * COLS + col] === ".") {
        at = r * COLS + col;
        break;
      }
    if (at < 0) return;
    haptic("medium");
    const mark = me === game.host.id ? "X" : "O";
    const other = me === game.host.id ? (game.guest?.id ?? null) : game.host.id;
    void act("move", { cell: col }, `col-${col}`, (g) => ({ ...g, board: g.board.slice(0, at) + mark + g.board.slice(at + 1), turnId: other, winLine: [at] }));
  };
  const winning = game.status === "DONE" && game.winnerId ? game.winLine : [];
  const last = game.status === "PLAYING" ? game.winLine[0] : game.winLine.length === 1 ? game.winLine[0] : undefined;
  const hint =
    game.status === "WAITING"
      ? game.host.id === me ? "بانتظار أوّل من ينضمّ من دائرتك" : "المقعد الثاني فاضي — انضم والعب"
      : game.status === "PLAYING"
        ? myTurn ? "دورك — اختر عموداً" : seated ? `دور ${name(game.turnId)}` : `${game.host.name} ضدّ ${game.guest?.name ?? ""}`
        : game.winnerId ? (game.winnerId === me ? "أربعة في صف — فزت" : `فاز ${name(game.winnerId)}`) : "امتلأت اللوحة — تعادل";
  const S = 48;
  return (
    <div className="game">
      <Stage
        game={game}
        items={[
          { person: game.host, on: game.status === "PLAYING" && game.turnId === game.host.id, badge: game.hostWins, mark: <span className="mk disc a" /> },
          { person: game.guest, on: game.status === "PLAYING" && game.turnId === game.guest?.id, badge: game.guest ? game.guestWins : null, mark: <span className="mk disc b" /> },
        ]}
      />
      <div className="c4-wrap">
        <svg viewBox={`0 0 ${COLS * S + 16} ${ROWS * S + 16}`} className="c4-svg">
          <defs>
            <linearGradient id="c4f" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="#23465e" />
              <stop offset="1" stop-color="#132a3a" />
            </linearGradient>
            <radialGradient id="discX" cx="38%" cy="32%" r="70%">
              <stop offset="0" stop-color="#fff" stop-opacity=".85" /><stop offset=".45" stop-color={SEAT_COLORS[0]} /><stop offset="1" stop-color={SEAT_COLORS[0]} stop-opacity=".8" />
            </radialGradient>
            <radialGradient id="discO" cx="38%" cy="32%" r="70%">
              <stop offset="0" stop-color="#fff" stop-opacity=".85" /><stop offset=".45" stop-color={SEAT_COLORS[1]} /><stop offset="1" stop-color={SEAT_COLORS[1]} stop-opacity=".8" />
            </radialGradient>
            <mask id="holes">
              <rect x="0" y="0" width={COLS * S + 16} height={ROWS * S + 16} fill="white" />
              {Array.from({ length: COLS * ROWS }, (_, k) => (
                <circle key={`h${k}`} cx={8 + (k % COLS) * S + S / 2} cy={8 + Math.floor(k / COLS) * S + S / 2} r={S * 0.38} fill="black" />
              ))}
            </mask>
          </defs>
          {/* الأقراص خلف الإطار: تسقط من فوق وتُرى في الثقوب */}
          {game.board.split("").map((m, k) => {
            if (m === ".") return null;
            const col = k % COLS;
            const row = Math.floor(k / COLS);
            return (
              <g key={`d${k}`} className="c4-disc" style={{ "--fall": `${-(row + 1) * S - 20}px` }}>
                {store.pieces[m === "X" ? "0" : "1"] ? (
                  <image href={store.pieces[m === "X" ? "0" : "1"]} x={8 + col * S + S * 0.1} y={8 + row * S + S * 0.1} width={S * 0.8} height={S * 0.8} preserveAspectRatio="xMidYMid meet" />
                ) : (
                  <circle cx={8 + col * S + S / 2} cy={8 + row * S + S / 2} r={S * 0.4} fill={`url(#disc${m})`} />
                )}
                {winning.includes(k) ? <circle cx={8 + col * S + S / 2} cy={8 + row * S + S / 2} r={S * 0.16} fill="#fff" className="pulse" /> : null}
                {last === k ? <circle cx={8 + col * S + S / 2} cy={8 + row * S + S / 2} r={S * 0.1} fill="rgba(255,255,255,.8)" /> : null}
              </g>
            );
          })}
          {store.boardImg ? (
            <image href={store.boardImg} x="0" y="0" width={COLS * S + 16} height={ROWS * S + 16} preserveAspectRatio="xMidYMid slice" mask="url(#holes)" />
          ) : (
            <rect x="0" y="0" width={COLS * S + 16} height={ROWS * S + 16} rx="18" fill="url(#c4f)" mask="url(#holes)" />
          )}
          {Array.from({ length: COLS * ROWS }, (_, k) => (
            <circle key={`r${k}`} cx={8 + (k % COLS) * S + S / 2} cy={8 + Math.floor(k / COLS) * S + S / 2} r={S * 0.38} fill="none" stroke="rgba(0,0,0,.35)" stroke-width="2" />
          ))}
          {Array.from({ length: COLS }, (_, col) => (
            <rect key={`c${col}`} x={8 + col * S} y="0" width={S} height={ROWS * S + 16} className={`c4-col${myTurn && game.board[col] === "." ? " live" : ""}`} onClick={() => drop(col)} />
          ))}
        </svg>
      </div>
      <Hint text={hint} strong={myTurn} />
      {game.status === "WAITING" && game.host.id !== me && game.canPlay !== false ? <Button label="انضم والعب" tag="join" onClick={() => void act("join")} /> : null}
      <End game={game} />
      <ErrorLine />
    </div>
  );
}
