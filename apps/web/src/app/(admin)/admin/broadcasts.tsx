import { prisma } from "@/lib/db";
import { ar } from "@/lib/format";
import { mediaUrl } from "@/lib/media";
import { BroadcastComposer } from "./broadcast-composer";
import { BroadcastDelete } from "./broadcast-delete";
import { BannerSettings, RateSettings } from "./notice-settings";

/**
 * قسمُ التنبيهات في اللوحة (القاعدة ٣٦٣): تنبيهٌ لكلّ مستخدم، ومن ضغطه رأى
 * بطاقةً بصورةٍ وعبارةٍ ونصّ. وتحته آخرُ ما أُرسل وكم جهازاً وصل إليه.
 */
export async function BroadcastsSection() {
  const recent = await prisma.broadcast.findMany({
    orderBy: { createdAt: "desc" },
    take: 20,
    select: { id: true, title: true, body: true, cardTitle: true, mediaId: true, momentId: true, createdAt: true, pushedAt: true, sentCount: true },
  });
  // مقالاتُ المدونة المنشورة لزرّ «اقرأ المقال» (القاعدة ٤٩٠).
  const articles = await prisma.blogPost.findMany({
    where: { published: true },
    orderBy: { publishedAt: "desc" },
    take: 100,
    select: { id: true, title: true },
  });

  const texts = await prisma.siteText.findMany({
    where: { OR: [{ key: { startsWith: "banner." } }, { key: { startsWith: "rate." } }] },
  });
  const t = (key: string) => texts.find((row) => row.key === key)?.value ?? "";
  const rateImage = await prisma.siteImage.findUnique({ where: { key: "rate" }, select: { mediaId: true } });

  return (
    <>
      <BannerSettings initial={{ on: t("banner.on") === "1", text: t("banner.text"), bg: t("banner.bg") || "#F6B93B", fg: t("banner.fg") || "#0E1A24" }} />
      <RateSettings
        initial={{ on: t("rate.on") === "1", title: t("rate.title"), text: t("rate.text"), button: t("rate.button"), imageUrl: rateImage ? mediaUrl(rateImage.mediaId) ?? null : null }}
      />
      <h2 className="mb-1 text-[15px] font-bold">التنبيهات</h2>
      <p className="mb-3 text-[11.5px] leading-relaxed text-muted">
        تنبيهٌ يصل إلى جوّال كلّ مستخدم: عنوانٌ ونصٌّ تحته. ومن ضغطه تُفتح له نافذةٌ بصورةٍ
        وعبارةٍ ونصّ. يُرسل خلال دقيقة، والوضعُ الهادئ لكلّ مستخدمٍ يسري عليه — لا يصل لمن هو فيه.
        ولا تراجع بعد الإرسال.
      </p>

      <BroadcastComposer articles={articles} />

      <h3 className="mb-2 mt-6 text-[13.5px] font-bold">ما أُرسل</h3>
      {recent.length === 0 ? (
        <p className="rounded-2xl border border-line bg-card p-5 text-center text-[12.5px] text-muted">لم يُرسل شيءٌ بعد.</p>
      ) : (
        <div className="flex flex-col gap-2.5">
          {recent.map((row) => (
            <div key={row.id} className="flex items-center gap-3 rounded-2xl border border-line bg-card p-3">
              {row.mediaId ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={mediaUrl(row.mediaId) ?? ""} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" />
              ) : null}
              <div className="min-w-0 grow">
                <p className="truncate text-[13.5px] font-bold">{row.title}</p>
                <p className="truncate text-[12px] text-muted">{row.body}</p>
                {row.momentId ? <p className="text-[11px] font-semibold text-clay-ink">معه «عرض التفاصيل»</p> : null}
              </div>
              <span className="shrink-0 text-[11.5px] text-muted">
                {row.pushedAt
                  ? `${ar(row.sentCount ?? 0)} جهاز · ${row.pushedAt.toLocaleDateString("ar-SA-u-ca-gregory", { day: "numeric", month: "short" })}`
                  : "بانتظار الإرسال"}
              </span>
              <BroadcastDelete id={row.id} />
            </div>
          ))}
        </div>
      )}
    </>
  );
}
