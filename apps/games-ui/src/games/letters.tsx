import { h } from "../dom";
import { act, rerender, store } from "../store";
import { Button, Chip, End, ErrorLine, Hint, Lobby, SEAT_COLORS, ar } from "../ui";
import type { Game } from "../types";

/** إنسان حيوان جماد: ورقةٌ مسطّرة، والحرفُ بطاقةٌ تنقلب، والوقتُ حلقةٌ تنقص. */
let timer: number | null = null;
let ends = 0;

export function Letters({ game }: { game: Game }) {
  const players = game.players ?? [];
  if (game.status === "WAITING") return <div className="game"><Lobby game={game} /><ErrorLine /></div>;
  const me = players.find((p) => p.user.id === store.me);
  const cats = game.categories ?? ["إنسان", "حيوان", "نبات", "جماد", "بلاد"];
  const ui = store.ui;
  ui.words ??= cats.map(() => "");

  const writing = game.status === "PLAYING" && me && game.letter && !me.submitted;
  if (writing && game.myLeft !== null && game.myLeft !== undefined) {
    const target = Date.now() + game.myLeft * 1000;
    if (!ends || Math.abs(target - ends) > 2500) ends = target;
    if (timer === null)
      timer = window.setInterval(() => {
        const left = Math.max(0, Math.round((ends - Date.now()) / 1000));
        if (left === 0 && !ui.sent) {
          ui.sent = true;
          void act("answers", { words: ui.words }, "answers");
        }
        rerender();
      }, 250);
  } else if (timer !== null) {
    clearInterval(timer);
    timer = null;
    ends = 0;
  }
  const left = Math.max(0, Math.round((ends - Date.now()) / 1000));
  const total = game.seconds ?? 60;

  return (
    <div className="game">
      <div className="seats">
        {players.map((p) => (
          <Chip
            key={`p${p.seat}`}
            person={p.user}
            tint={SEAT_COLORS[p.seat]}
            score={p.score}
            on={game.status === "PLAYING" && p.started && !p.submitted}
            mark={game.status === "PLAYING" ? <span className="chip-mark">{p.submitted ? "سلّم ✓" : p.started ? "يكتب…" : "لم يبدأ"}</span> : undefined}
          />
        ))}
      </div>
      {game.status === "PLAYING" ? (
        !me ? (
          <Hint text={`الجولة ${ar(game.round)} جارية — النتيجة تظهر هنا بعدها`} />
        ) : !game.letter ? (
          <div className="reveal">
            <div className="letter-card back"><span>؟</span></div>
            <Hint strong text="الحرف مخفيّ — عندك دقيقة من ساعة تكشفه" />
            <Button label="اكشف الحرف وابدأ" tag="reveal" onClick={() => void act("reveal")} />
          </div>
        ) : me.submitted ? (
          <div className="reveal">
            <div className="letter-card"><span>{game.letter}</span></div>
            <Hint text="سلّمت إجاباتك — النتيجة لما يسلّم الكل أو ينتهي وقتهم" />
          </div>
        ) : (
          <div className="sheet">
            <div className="sheet-top">
              <div className="letter-card"><span>{game.letter}</span></div>
              <div className="clock">
                <svg viewBox="0 0 64 64">
                  <circle cx="32" cy="32" r="28" className="clock-bg" />
                  <circle cx="32" cy="32" r="28" className={`clock-run${left <= 10 ? " urgent" : ""}`} style={{ strokeDashoffset: `${176 * (1 - left / total)}` }} />
                </svg>
                <b className={left <= 10 ? "urgent" : ""}>{ar(left)}</b>
              </div>
              <p className="sub">كل كلمة تبدأ بحرف «{game.letter}»</p>
            </div>
            {cats.map((name, i) => (
              <label key={`c${i}`} className="line">
                <span>{name}</span>
                <input
                  value={ui.words[i]}
                  maxlength="30"
                  placeholder={`${name} بحرف ${game.letter}`}
                  onInput={(e: Event) => (ui.words[i] = (e.target as HTMLInputElement).value)}
                />
              </label>
            ))}
            <Button
              label="سلّم إجاباتي"
              tag="answers"
              onClick={() => {
                ui.sent = true;
                void act("answers", { words: ui.words }, "answers");
              }}
            />
          </div>
        )
      ) : (
        <Results game={game} cats={cats} />
      )}
      <End game={game} />
      <ErrorLine />
    </div>
  );
}

function Results({ game, cats }: { game: Game; cats: string[] }) {
  const players = [...(game.players ?? [])].sort((a, b) => b.score - a.score);
  return (
    <div className="results">
      {game.letter ? <div className="letter-card small"><span>{game.letter}</span></div> : null}
      {players.map((p) => (
        <div key={`r${p.seat}`} className="result-row">
          <div className="result-head">
            <Chip person={p.user} tint={SEAT_COLORS[p.seat]} score={p.score} />
          </div>
          <div className="result-words">
            {cats.map((c, i) => {
              const w = p.words?.[i] ?? "";
              const pts = p.points?.[i] ?? 0;
              const bad = p.valid?.[i] === false;
              return (
                <span key={`w${i}`} className={`word${bad ? " bad" : pts ? " good" : ""}`}>
                  <small>{c}</small>
                  {w || "—"}
                  <i>{bad ? "مو صحيحة" : `+${ar(pts)}`}</i>
                </span>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
