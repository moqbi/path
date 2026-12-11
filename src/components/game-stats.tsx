import { apiAs } from "@/lib/api-bridge";
import { ar } from "@/lib/format";

/**
 * إحصاءاتُ الألعاب في الويب (القاعدة ٥٥١): من الخادم نفسه (`apiAs` ← `/v1/games/stats`) فلا يختلف رقمٌ
 * بين الوجهين، وفي `details` يُطوى — المجموعُ في رأسه، ولعبةٌ لعبة بسجلّها وترتيبها تحته. والترتيبُ
 * بأسماء من يعرفهم القارئ يقرّره الخادم. ولا شيءَ لمن لم يلعب أو إن تعذّر.
 */

type Kind = "XO" | "CONNECT4" | "DOTS" | "LETTERS" | "JACKAROO" | "LUDO" | "BALOOT";
type Stats = {
  total: { played: number; won: number; lost: number; draw: number };
  together: { played: number; mine: number; theirs: number } | null;
  xp?: number;
  kinds: {
    kind: Kind;
    played: number;
    won: number;
    lost: number;
    draw: number;
    best: number;
    rank: number;
    of: number;
    board: { id: string; name: string; value: number }[];
  }[];
};

const NAMES: Record<Kind, string> = {
  XO: "اكس او",
  CONNECT4: "كونكت فور",
  DOTS: "النقاط والمربعات",
  LETTERS: "إنسان حيوان جماد",
  JACKAROO: "جاكارو",
  LUDO: "لودو",
  BALOOT: "بلوت",
};
const ORDINAL = ["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع", "الثامن", "التاسع", "العاشر"];
const DUEL = (kind: Kind) => kind === "XO" || kind === "CONNECT4";

export async function GameStats({ viewerId, userId, name }: { viewerId: string; userId: string; name: string }) {
  const self = viewerId === userId;
  let stats: Stats;
  try {
    stats = await apiAs<Stats>(viewerId, `/v1/games/stats/${self ? "me" : userId}`);
  } catch {
    return null;
  }
  if (!stats.total.played) return null;
  const t = stats.together;
  return (
    <details className="mt-3 rounded-2xl" style={{ background: "color-mix(in srgb, var(--color-ground-ink) 6%, transparent)" }}>
      <summary className="flex cursor-pointer list-none items-center gap-2.5 px-3.5 py-2.5">
        <span aria-hidden className="text-[18px]">🏆</span>
        <span className="grow">
          <span className="block text-[14px] font-bold text-ground-ink">{self ? "ألعابي" : `ألعاب ${name}`}</span>
          <span className="block text-[12px] text-ground-ink opacity-75">
            {stats.xp !== undefined ? `${ar(stats.xp)} نقطة خبرة · ` : ""}{ar(stats.total.played)} جولة · {ar(stats.total.won)} فوز
            {t && t.played ? ` · بينكما ${ar(t.mine)}–${ar(t.theirs)}` : ""}
          </span>
        </span>
      </summary>
      <div className="space-y-2 px-3.5 pb-3.5">
        {stats.kinds.map((k) => (
          <div key={k.kind} className="rounded-xl bg-card px-3 py-2.5">
            <div className="flex items-center gap-2">
              <span className="grow text-[13.5px] font-bold text-ink">{NAMES[k.kind]}</span>
              {k.of > 1 ? (
                <span className="rounded-full px-2.5 py-0.5 text-[12px] font-bold" style={{ background: "color-mix(in srgb, var(--color-clay) 18%, transparent)" }}>
                  {ORDINAL[k.rank - 1] ?? ar(k.rank)} بين {self ? "أصدقائك" : "أصدقائكما"}
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 text-[12px] text-ink-2">
              {ar(k.played)} {DUEL(k.kind) ? "جولة" : "لعبة"} · {ar(k.won)} فوز
              {k.lost ? ` · ${ar(k.lost)} خسارة` : ""}
              {k.draw ? ` · ${ar(k.draw)} تعادل` : ""}
              {k.kind === "LETTERS" && k.best ? ` · أعلى ${ar(k.best)} نقطة` : ""}
            </p>
            {k.of > 1 ? (
              <ol className="mt-1.5 space-y-0.5 text-[12px] text-ink-2">
                {k.board.slice(0, 5).map((b, i) => (
                  <li key={b.id} className="flex gap-2" style={{ fontWeight: b.id === userId ? 700 : 400 }}>
                    <span className="w-4">{ar(i + 1)}</span>
                    <span className="grow truncate" dir="auto">{b.id === viewerId ? "أنت" : b.name}</span>
                    <span>
                      {ar(b.value)} {k.kind === "LETTERS" ? "نقطة" : "فوز"}
                    </span>
                  </li>
                ))}
              </ol>
            ) : null}
          </div>
        ))}
      </div>
    </details>
  );
}
