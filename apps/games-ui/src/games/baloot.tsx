import { Engrave } from "../engrave";
import { h } from "../dom";
import { act, haptic, store } from "../store";
import { Bubble, Button, End, ErrorLine, Face, Hint, Lobby, ar } from "../ui";
import { Card, CardBack, SUIT_SIGN } from "../cards";
import type { BalootView, Game, Player } from "../types";

/**
 * البلوت على جوخٍ أخضر (القاعدة ٥٥٣): أنت تحت، وخويك فوق، والخصمان على الجانبين. المشترى في
 * الوسط وقت الشراء، والأوراقُ تطير إلى الوسط وتُجمع إلى من أكلها. ودفترُ «لنا ولهم» في الأعلى.
 * **القواعدُ على الخادم**: الأوراقُ المسموحة وما يُقال في الشراء تصل منه.
 */
const SUIT_NAME: Record<string, string> = { S: "سبيت", H: "هاص", D: "ديمن", C: "شريا" };
const BID: Record<string, string> = { pass: "بس", hokm: "حكم", sun: "صن" };
const SPOT = ["bottom", "right", "top", "left"];

export function Baloot({ game }: { game: Game }) {
  const players = [...(game.players ?? [])].sort((a, b) => a.seat - b.seat);
  const b = game.baloot as BalootView | null | undefined;
  if (game.status === "WAITING" || !b)
    // الطاولةُ تظهر من أوّل ما تُنشر (القاعدة ٥٧٤): الجوخُ بإطاره وعلامتِه، والانتظارُ تحته.
    return (
      <div className="game baloot">
        <div className="wood-rim">
          <div className={`felt-table${store.boardImg ? " has-img" : ""}`} style={store.boardImg ? { "--board-img": `url("${store.boardImg}")` } : undefined}>
            {store.boardImg ? null : <Engrave tone="felt" size={140} className="engrave-center" />}
          </div>
        </div>
        <Lobby game={game} need={4} note={players.length < 4 ? `البلوت بأربعة — ${ar(players.length)} من ٤ جالسين` : undefined} />
        <ErrorLine />
      </div>
    );

  const me = b.seat ?? 0;
  const rel = (seat: number) => (seat - me + 4) % 4;
  const ours = me % 2;
  const bidding = b.phase !== "play";
  const turnSeat = bidding ? b.bidTurn : b.turn;
  const myTurn = b.seat !== null && turnSeat === b.seat && b.over === null && game.status === "PLAYING";
  const name = (seat: number | null) => (seat === null ? "" : players[seat]?.user.name ?? "");
  const legal = new Set(b.legal ?? []);
  const play = (i: number) => {
    if (!legal.has(i) || store.busy) return;
    haptic("light", "card");
    const card = b.hand[i];
    void act("baloot", { action: "play", card: i, v: b.v }, "baloot", (g) => ({
      ...g,
      baloot: g.baloot ? { ...g.baloot, hand: g.baloot.hand.filter((_, k) => k !== i), trick: [...g.baloot.trick, { seat: me, card }], legal: null } : g.baloot,
    }));
  };
  const bid = (o: { bid: string; suit?: string }) => {
    haptic("medium");
    void act("baloot", { action: "bid", bid: o.bid, suit: o.suit, v: b.v }, `bid-${o.bid}${o.suit ?? ""}`);
  };

  const modeLabel = b.mode === "sun" ? "صن" : b.mode === "hokm" ? `حكم ${SUIT_SIGN[b.trump!]} ${SUIT_NAME[b.trump!]}` : null;
  const hint =
    b.over !== null
      ? b.over === ours ? "فزتم بالصكّة" : "فاز الفريق الثاني"
      : bidding
        ? myTurn ? (b.hokmBy !== null ? `${name(b.hokmBy)} قال حكم — صن أو بس؟` : b.phase === "bid1" ? "دورك في الشراء" : "الدور الثاني — صن أو حكم بنوع ثاني") : `${name(b.bidTurn)} يتكلّم…`
        : myTurn ? (b.trick.length ? "دورك — العب ورقة من الأوراق المضيئة" : "دورك — ابدأ اللمّة") : `دور ${name(b.turn)}`;
  const showLast = !bidding && !b.trick.length && b.lastTrick && b.lastWinner !== null;

  return (
    <div className="game baloot">
      <div className="pad">
        <div className="pad-col"><small>لنا</small><b>{ar(b.score[ours])}</b></div>
        <div className="pad-mid">
          {modeLabel ? <span className={`mode${b.mode === "sun" ? " sun" : ""}`}>{modeLabel}</span> : <span className="mode wait">الشراء</span>}
          <small>{b.buyer !== null ? `اشتراها ${name(b.buyer)}` : `الصكّة ${ar(152)}`}</small>
        </div>
        <div className="pad-col"><small>لهم</small><b>{ar(b.score[1 - ours])}</b></div>
      </div>

      {/* طاولةُ بلوتٍ حقيقيّة (القاعدة ٥٦٠): إطارُ خشبٍ بعروقه حول جوخٍ أخضر بنسيجه، وضوءٌ من فوق */}
      <div className="wood-rim">
      <div className={`felt-table${store.boardImg ? " has-img" : ""}`} style={store.boardImg ? { "--board-img": `url("${store.boardImg}")` } : undefined}>
        {/* علامةُ آثار محفورةً في الجوخ تحت الأوراق (القاعدة ٥٦٩) */}
        {store.boardImg ? null : <Engrave tone="felt" size={140} className="engrave-center" />}
        {players.map((p) => (
          <Seat key={`s${p.seat}`} game={game} p={p} b={b} spot={SPOT[rel(p.seat)]} on={turnSeat === p.seat && b.over === null} mine={p.seat === b.seat} />
        ))}
        <div className="center">
          {bidding && b.face ? (
            <div className="face-card">
              <Card card={b.face} />
              <small>المشترى</small>
            </div>
          ) : null}
          {!bidding
            ? b.trick.map((t) => (
                <div key={`t${t.card}`} className={`trick-card at-${SPOT[rel(t.seat)]} fly-${SPOT[rel(t.seat)]}`}>
                  <Card card={t.card} />
                </div>
              ))
            : null}
          {showLast
            ? b.lastTrick!.map((t) => (
                <div key={`lt${b.lastTrick!.map((x) => x.card).join("")}${t.card}`} className={`trick-card at-${SPOT[rel(t.seat)]} gather to-${SPOT[rel(b.lastWinner!)]}`}>
                  <Card card={t.card} />
                </div>
              ))
            : null}
          {!bidding ? <div className="tricks">لمّات: لنا {ar(b.tricks[ours])} · لهم {ar(b.tricks[1 - ours])}</div> : null}
        </div>
      </div>
      </div>

      <Hint text={hint} strong={myTurn} />
      {b.log ? <p className="sub">{b.log}</p> : null}

      {myTurn && b.options ? (
        <div className="bids">
          {b.options.map((o) => (
            <Button
              key={`o${o.bid}${o.suit ?? ""}`}
              tone={o.bid === "sun" ? "gold" : o.bid === "pass" ? "ghost" : "dark"}
              tag={`bid-${o.bid}${o.suit ?? ""}`}
              label={o.bid === "hokm" ? `حكم ${SUIT_SIGN[o.suit!]} ${SUIT_NAME[o.suit!]}` : BID[o.bid]}
              onClick={() => bid(o)}
            />
          ))}
        </div>
      ) : null}

      {b.seat !== null && b.hand.length ? (
        <div className={`hand fan baloot-hand${myTurn && !bidding ? " live" : ""}`}>
          {b.hand.map((c, i) => {
            const n = b.hand.length;
            return (
              <Card
                k={c}
                card={c}
                dim={myTurn && !bidding && !legal.has(i)}
                on={myTurn && !bidding && legal.has(i)}
                style={{ "--r": `${(i - (n - 1) / 2) * 6}deg`, "--y": `${Math.abs(i - (n - 1) / 2) * 5}px` }}
                onClick={myTurn && !bidding && legal.has(i) ? () => play(i) : undefined}
              />
            );
          })}
        </div>
      ) : null}

      {b.rounds.length ? (
        <details className="rounds">
          <summary>الجولات ({ar(b.rounds.length)})</summary>
          {b.rounds.slice().reverse().map((r, k) => (
            <p key={`r${k}`}>
              {r.mode === "sun" ? "صن" : "حكم"} · {name(r.buyer)} · لنا {ar(r.points[ours])} — لهم {ar(r.points[1 - ours])}
              {r.note ? ` · ${r.note}` : ""}
            </p>
          ))}
        </details>
      ) : null}
      <End game={game} />
      <ErrorLine />
    </div>
  );
}

function Seat({ game, p, b, spot, on, mine }: { game: Game; p: Player; b: BalootView; spot: string; on: boolean; mine: boolean }) {
  const said = b.phase !== "play" ? b.bids[p.seat] : null;
  const projects = b.projects.filter((x) => x.seat === p.seat);
  const count = b.counts[p.seat] ?? 0;
  return (
    <div className={`seat seat-${spot}${on ? " on" : ""}`}>
      <div className="seat-face">
        <Face person={p.user} size={mine ? 34 : 40} ring={on ? "#F6B93B" : p.seat % 2 === (b.seat ?? 0) % 2 ? "#6DBF73" : "rgba(255,255,255,.35)"} />
        {b.dealer === p.seat ? <span className="dealer">موزّع</span> : null}
      </div>
      <span className="seat-name">{mine ? "أنت" : p.user.name}</span>
      {!mine && count ? (
        <div className="backs">{Array.from({ length: Math.min(count, 8) }, (_, k) => <CardBack k={`b${k}`} small />)}</div>
      ) : null}
      {said ? <span className={`bubble ${said}`}>{BID[said] ?? said}</span> : null}
      <Bubble game={game} id={p.user.id} side="side" />
      {projects.length ? <span className="projects">{projects.map((x) => x.name).join(" · ")}</span> : null}
    </div>
  );
}
