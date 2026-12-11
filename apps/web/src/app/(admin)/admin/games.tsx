import { prisma } from "@/lib/db";
import { saveGameColors, saveGameSetting, setGameWord } from "@/app/actions";
import { ar } from "@/lib/format";
import { Saver } from "./saver";
import { GAME_SLOTS } from "@athar/shared";
import { GameAssets } from "./game-assets";

const FIELD =
  "rounded-xl border border-line bg-card px-4 text-[13.5px] text-ink outline-none focus:border-clay";
const DEFAULT_COLORS = ["#F6B93B", "#FF7A5A", "#4FB6E8", "#5CCB8A"];
const SOLID = { background: "var(--color-clay)", color: "var(--color-on-brand)" } as const;

const GAMES = [
  { kind: "XO" as const, name: "اكس او", about: "لاعبان · بالدور — أوّل من ينضمّ من دائرة الناشر يلعب معه" },
  { kind: "CONNECT4" as const, name: "كونكت فور", about: "لاعبان · بالدور — القطعةُ تسقط في العمود، وأربعةٌ في صفٍّ تفوز" },
  { kind: "DOTS" as const, name: "النقاط والمربعات", about: "٢–٤ لاعبين · بالدور — من يُغلق مربّعاً يأخذه ويلعب ثانية، وأيُّ جالسٍ يبدأ" },
  { kind: "LETTERS" as const, name: "إنسان حيوان جماد", about: "٢–٤ لاعبين · حرفٌ للجولة ودقيقةٌ لكلّ لاعبٍ من ساعة يكشفه — عشر للفريدة وخمس للمكرّرة، وحكَمٌ يردّ ما ليس من خانته" },
  { kind: "JACKAROO" as const, name: "جاكارو", about: "٢ أو ٤ لاعبين · فريقان بأربعة ألوان · أوراقٌ وأحجار — الأوراقُ لصاحبها وحده" },
  { kind: "LUDO" as const, name: "لودو", about: "٢ إلى ٤ لاعبين · النردُ على الخادم · الإخراجُ بأيّ رقم والضربُ يُرجع الحجر" },
  { kind: "BALOOT" as const, name: "بلوت", about: "٤ لاعبين في فريقين · صن وحكم والمشاريع · الجولة ١٥٢ · بلا دبل" },
];

const ACCESS = [
  { value: "OFF", label: "مطفأة", hint: "لا أحد — ومن يضغط «ألعاب» يرى «راح تتاح قريباً»" },
  { value: "STAFF", label: "المشرفون", hint: "المالك وممنوحو اللوحة كلّها" },
  { value: "TESTERS", label: "المشرفون ومختبرون", hint: "ومعهم أرقام العضوية المكتوبة أدناه" },
  { value: "ALL", label: "الجميع", hint: "كلّ مستخدم" },
] as const;

/**
 * قسمُ الألعاب (القاعدتان ٥٤١ و٥٤٣): لكلّ لعبةٍ من يلعبها — للاختبار قبل أن تُتاح للجميع.
 * ومن لا تُتاح له يرى نافذة «قريباً»، والخادمُ يرفض إنشاءه وانضمامه.
 */
export async function GamesSection() {
  const [rows, counts, assets] = await Promise.all([
    prisma.gameSetting.findMany(),
    prisma.game.groupBy({ by: ["kind", "status"], _count: { _all: true } }),
    prisma.gameAsset.findMany({ select: { kind: true, slot: true, mediaId: true } }),
  ]);
  return (
    <>
      <h2 className="mb-1 text-[15px] font-bold">الألعاب</h2>
      <p className="mb-3 text-[11.5px] leading-relaxed text-muted">
        تُنشر من «ألعاب» في قوس النشر لحظةً لدائرة صاحبها، وأوّلُ من ينضمّ يلعب معه بالدور. والتغييرُ يسري على
        التطبيق خلال نصف دقيقة.
      </p>
      <div className="flex flex-col gap-3">
        {GAMES.map((game) => {
          const row = rows.find((one) => one.kind === game.kind);
          const of = (status: string) =>
            counts.find((one) => one.kind === game.kind && one.status === status)?._count._all ?? 0;
          return (
            <div key={game.kind} className="rounded-2xl border border-line bg-card p-4">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="text-[14.5px] font-bold">{game.name}</span>
                <span className="text-[11.5px] text-muted">
                  تنتظر {ar(of("WAITING"))} · تُلعب {ar(of("PLAYING"))} · انتهت {ar(of("DONE"))}
                </span>
              </div>
              <p className="mb-3 text-[11.5px] text-muted">{game.about}</p>
              <Saver action={saveGameSetting.bind(null, game.kind)} className="flex flex-col gap-2.5">
                <div className="grid gap-2 sm:grid-cols-2">
                  {ACCESS.map((option) => (
                    <label key={option.value} className="flex cursor-pointer items-start gap-2 rounded-xl border border-line p-3">
                      <input type="radio" name="access" value={option.value} defaultChecked={(row?.access ?? "OFF") === option.value} className="mt-1" />
                      <span>
                        <span className="block text-[13px] font-bold">{option.label}</span>
                        <span className="block text-[11.5px] text-muted">{option.hint}</span>
                      </span>
                    </label>
                  ))}
                </div>
                <label className="text-[11.5px] text-muted">
                  أرقام عضوية المختبرين — يفصلها فراغ أو فاصلة
                  <input
                    name="testers"
                    defaultValue={(row?.testers ?? []).join(" ")}
                    placeholder="12 40 77"
                    className={`mt-1 block w-full ${FIELD}`}
                    style={{ height: 42 }}
                  />
                </label>
                <button type="submit" className="h-11 rounded-xl px-4 text-[13px] font-bold" style={SOLID}>
                  احفظ
                </button>
              </Saver>
              {/* تصميمُ اللعبة (القاعدة ٥٥٩): صورٌ تتبدّل في الطاولة بلا نشر نسخة */}
              <details className="admin-fold mt-3 rounded-xl border border-line p-3">
                <summary className="cursor-pointer text-[13px] font-bold">
                  التصميم — الخلفيّة واللوح والأحجار والورق والموسيقى والألوان ({ar(assets.filter((one) => one.kind === game.kind).length)} من {ar(GAME_SLOTS[game.kind].length)} مرفوعة)
                </summary>
                <p className="my-2 text-[11.5px] leading-relaxed text-muted">
                  فارغةً تُرسم الطاولة بـ«ليل آثار». والتغييرُ يصل الطاولات المفتوحة من جديد خلال دقيقة.
                </p>
                <GameAssets
                  kind={game.kind}
                  slots={GAME_SLOTS[game.kind]}
                  current={Object.fromEntries(assets.filter((one) => one.kind === game.kind).map((one) => [one.slot, one.mediaId]))}
                />
                {/* ألوانُ اللاعبين ولونُ اللمسة (القاعدة ٥٦٠) */}
                <Saver action={saveGameColors.bind(null, game.kind)} className="mt-3 flex flex-col gap-2 rounded-xl border border-line p-3">
                  <span className="text-[13px] font-bold">الألوان</span>
                  <span className="text-[11px] text-muted">ألوانُ اللاعبين بترتيبهم، ولونُ اللمسة للأزرار والحلقات. «الأصل» يُرجع ألوان «ليل آثار».</span>
                  <div className="flex flex-wrap items-center gap-3">
                    {["الأول", "الثاني", "الثالث", "الرابع"].map((label, i) => (
                      <label key={label} className="flex flex-col items-center gap-1 text-[11px] text-muted">
                        <input type="color" name={`c${i}`} defaultValue={row?.colors?.[i] ?? DEFAULT_COLORS[i]} className="h-9 w-12 cursor-pointer rounded" />
                        {label}
                      </label>
                    ))}
                    <label className="flex flex-col items-center gap-1 text-[11px] text-muted">
                      <input type="color" name="accent" defaultValue={row?.accent ?? "#F6B93B"} className="h-9 w-12 cursor-pointer rounded" />
                      اللمسة
                    </label>
                  </div>
                  <div className="flex gap-2">
                    <button type="submit" className="h-10 rounded-xl px-4 text-[13px] font-bold" style={SOLID}>احفظ الألوان</button>
                    <button type="submit" name="reset" value="1" className="h-10 rounded-xl border border-line px-4 text-[13px]">الأصل</button>
                  </div>
                </Saver>
              </details>
            </div>
          );
        })}
      </div>
      <GameWords />
    </>
  );
}

/**
 * قاموسُ «إنسان حيوان جماد» (القاعدة ٥٤٩): أحدثُ ما حكم به Gemini — يصحَّح بضغطة، فيصير حكمُ
 * المشرف ولا يُكتب فوقه. والأكثرُ تكراراً أوّلاً: كلمةٌ تُكتب كثيراً خطؤها يمسّ لاعبين أكثر.
 */
async function GameWords() {
  const [words, total, fromAdmin] = await Promise.all([
    prisma.gameWord.findMany({ where: { source: "GEMINI" }, orderBy: [{ hits: "desc" }, { updatedAt: "desc" }], take: 60 }),
    prisma.gameWord.count(),
    prisma.gameWord.count({ where: { source: "ADMIN" } }),
  ]);
  const chip = (on: boolean) =>
    `rounded-full px-3 py-1 text-[12px] font-bold ${on ? "" : "border border-line text-muted"}`;
  return (
    <section className="mt-6">
      <h3 className="mb-1 text-[14px] font-bold">قاموس «إنسان حيوان جماد»</h3>
      <p className="mb-3 text-[11.5px] leading-relaxed text-muted">
        {ar(total)} كلمة محفوظة، منها {ar(fromAdmin)} صحّحها مشرف. ما يعرفه القاموس يُحكم به بلا سؤال، والجديد وحده يُسأل
        عنه Gemini ويُحفظ. صحّح ما أخطأ فيه — حكمُك لا يُكتب فوقه.
      </p>
      {words.length === 0 ? (
        <p className="text-[12.5px] text-muted">ما فيه كلمات من Gemini بعد.</p>
      ) : (
        <div className="flex flex-col gap-1.5">
          {words.map((row) => (
            <div key={row.id} className="flex items-center gap-2 rounded-xl border border-line bg-card px-3 py-2">
              <span dir="auto" className="min-w-0 flex-1 truncate text-[13.5px] font-bold">{row.word}</span>
              <span className="text-[11.5px] text-muted">{row.category} · {ar(row.hits)}×</span>
              <form action={setGameWord.bind(null, row.id, "valid")}>
                <button type="submit" className={chip(row.valid)} style={row.valid ? { background: "var(--color-ok, #2E7D46)", color: "#fff" } : undefined}>
                  صح
                </button>
              </form>
              <form action={setGameWord.bind(null, row.id, "invalid")}>
                <button type="submit" className={chip(!row.valid)} style={!row.valid ? { background: "var(--color-live)", color: "#fff" } : undefined}>
                  خطأ
                </button>
              </form>
              <form action={setGameWord.bind(null, row.id, "forget")}>
                <button type="submit" aria-label="احذف من القاموس" className="px-1 text-[12px] text-muted">×</button>
              </form>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
