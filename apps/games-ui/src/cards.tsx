import { store } from "./store";
import { h } from "./dom";

/** ورقةُ لعبٍ حقيقيّة: الرتبةُ والنوعُ في الركنين، والنوعُ كبيرٌ في الوسط، والوجوهُ بحرفها. */
export const SUIT_SIGN: Record<string, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };
export const rankOf = (card: string) => card.slice(0, -1);
export const suitOf = (card: string) => card.slice(-1);
const red = (card: string) => suitOf(card) === "H" || suitOf(card) === "D";

export function Card({
  card,
  on,
  dim,
  small,
  style,
  onClick,
  note,
  k,
}: {
  card: string;
  on?: boolean;
  dim?: boolean;
  small?: boolean;
  style?: Record<string, string>;
  onClick?: () => void;
  note?: string;
  k?: string;
}) {
  const sign = SUIT_SIGN[suitOf(card)] ?? "";
  const rank = rankOf(card);
  const face = rank === "J" || rank === "Q" || rank === "K";
  return (
    <div key={k} className={`card${red(card) ? " red" : ""}${on ? " on" : ""}${dim ? " dim" : ""}${small ? " small" : ""}${onClick ? " tap" : ""}`} style={style} onClick={onClick}>
      <span className="corner tl"><b>{rank}</b><i>{sign}</i></span>
      <span className={`pip${face ? " court" : ""}`}>{face ? rank : sign}</span>
      <span className="corner br"><b>{rank}</b><i>{sign}</i></span>
      {note ? <span className="note">{note}</span> : null}
    </div>
  );
}

export const CardBack = ({ style, small, k }: { style?: Record<string, string>; small?: boolean; k?: string }) => (
  <div
    key={k}
    className={`card back${small ? " small" : ""}${store.cardBack ? " has-img" : ""}`}
    style={store.cardBack ? { ...(style ?? {}), "--back-img": `url("${store.cardBack}")` } : style}
  >
    <span className="back-mark" />
  </div>
);
