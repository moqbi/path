import { prisma } from "@/lib/db";
import { createBadge, deleteBadge, grantBadge, revokeBadge, updateBadge } from "@/app/actions";
import { ar } from "@/lib/format";
import { Saver } from "./saver";
import { BadgeImage } from "./badge-image";

const FIELD =
  "rounded-xl border border-line bg-card px-4 text-[13.5px] text-ink outline-none focus:border-clay";
const SOLID = { background: "var(--color-clay)", color: "var(--color-on-brand)" } as const;

/** معاينةُ نافذة الشارة كما يراها من يضغطها في التطبيق: الصورةُ والاسمُ والوصفُ والسطرُ الملوّن. */
function Preview({ name, description, note, color, mediaId }: { name: string; description: string; note: string; color: string; mediaId: string | null }) {
  return (
    <div className="flex w-[200px] shrink-0 flex-col items-center gap-2 rounded-2xl p-4 text-center" style={{ background: "#0E1418", color: "#fff" }}>
      <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-full" style={{ background: mediaId ? "transparent" : color }}>
        {mediaId ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/media/${mediaId}`} alt="" className="h-full w-full object-contain" />
        ) : null}
      </div>
      <div className="text-[15px] font-extrabold">{name}</div>
      {description ? <div className="text-[11.5px] leading-relaxed" style={{ color: "rgba(255,255,255,.7)" }}>{description}</div> : null}
      {note ? (
        <div className="rounded-full px-3 py-1 text-[11px] font-bold" style={{ background: `${color}26`, color }}>
          {note}
        </div>
      ) : null}
    </div>
  );
}

/**
 * الشارات (القاعدة ٥٢٣): صورةٌ واسمٌ ووصفٌ ولونٌ وسطرٌ بلونها، تُمنح برقم العضوية وتُسحب من هنا أو من
 * صفحة الحساب. وللحساب أكثرُ من شارة تظهر متجاورةً بجانب اسمه، والضغطُ على إحداها يفتح نافذتَها.
 */
export async function BadgesSection() {
  const badges = await prisma.badge.findMany({
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    include: {
      holders: {
        orderBy: { grantedAt: "desc" },
        take: 100,
        select: { user: { select: { id: true, name: true, memberNo: true } } },
      },
      _count: { select: { holders: true } },
    },
  });

  return (
    <>
      <h2 className="mb-1 mt-2 text-[15px] font-bold">الشارات</h2>
      <p className="mb-3 text-[11.5px] leading-relaxed text-muted">
        الشارةُ صورةٌ صغيرة بجانب الاسم، والضغطُ عليها يفتح نافذةً فيها الصورةُ والاسمُ والوصفُ وسطرٌ بلونها. للحساب أكثرُ
        من شارة. الصورةُ PNG بخلفيّةٍ شفّافة.
      </p>

      <details className="mb-5 rounded-2xl border border-line bg-card p-4">
        <summary className="cursor-pointer text-[13.5px] font-bold">شارة جديدة</summary>
        <Saver action={createBadge} className="mt-3 flex flex-col gap-2">
          <div className="grid grid-cols-[1fr_88px] gap-2">
            <label className="text-[11.5px] text-muted">
              الاسم
              <input name="name" required maxLength={24} placeholder="مؤسس" className={`mt-1 block w-full ${FIELD}`} style={{ height: 42 }} />
            </label>
            <label className="text-[11.5px] text-muted">
              اللون
              <input name="color" type="color" defaultValue="#F6B93B" className="mt-1 block w-full rounded-xl border border-line" style={{ height: 42 }} />
            </label>
          </div>
          <label className="text-[11.5px] text-muted">
            الوصف
            <textarea name="description" maxLength={200} rows={2} placeholder="من أوائل الناس اللي انضمّوا وكانوا جزء من بدايته" className={`mt-1 block w-full py-2 ${FIELD}`} />
          </label>
          <label className="text-[11.5px] text-muted">
            السطرُ الملوّن تحت الوصف
            <input name="note" maxLength={60} placeholder="شارة خاصة يعطيها فريق آثار" className={`mt-1 block w-full ${FIELD}`} style={{ height: 42 }} />
          </label>
          <button type="submit" className="h-11 rounded-xl px-4 text-[13px] font-bold" style={SOLID}>
            أضف الشارة
          </button>
        </Saver>
      </details>

      <div className="flex flex-col gap-2">
        {badges.length === 0 ? (
          <p className="rounded-2xl border border-line bg-card px-4 py-5 text-center text-[12.5px] text-muted">لا شارات بعد.</p>
        ) : null}
        {badges.map((badge) => (
          <details key={badge.id} className="admin-fold rounded-2xl border border-line bg-card p-4">
            <summary className="flex cursor-pointer items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-[13.5px] font-bold">
                {badge.mediaId ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/media/${badge.mediaId}`} alt="" className="h-6 w-6 object-contain" />
                ) : (
                  <span className="block h-6 w-6 rounded-full" style={{ background: badge.color }} />
                )}
                {badge.name}
              </span>
              <span className="text-[11.5px] text-muted">{ar(badge._count.holders)} حساب</span>
            </summary>

            <div className="mt-3 flex flex-wrap items-start gap-3">
              <Preview name={badge.name} description={badge.description} note={badge.note} color={badge.color} mediaId={badge.mediaId} />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <BadgeImage id={badge.id} hasImage={Boolean(badge.mediaId)} />
                <Saver action={grantBadge.bind(null, badge.id)} className="flex flex-col gap-2">
                  <label className="text-[11.5px] text-muted">
                    امنحها برقم العضوية — رقمٌ أو أكثر بفاصلة
                    <input name="members" placeholder="١٢، ٤٠، ٣٣" className={`mt-1 block w-full ${FIELD}`} style={{ height: 42 }} />
                  </label>
                  <button type="submit" className="h-10 rounded-xl text-[12.5px] font-bold" style={SOLID}>
                    امنح
                  </button>
                </Saver>
              </div>
            </div>

            {badge.holders.length ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {badge.holders.map(({ user }) => (
                  <form key={user.id} action={revokeBadge.bind(null, badge.id, user.id)}>
                    <button
                      type="submit"
                      title="اسحب الشارة"
                      className="flex items-center gap-1.5 rounded-full border border-line px-3 py-1 text-[12px]"
                    >
                      <span className="text-muted">#{ar(user.memberNo)}</span>
                      {user.name}
                      <span style={{ color: "var(--color-live)" }}>×</span>
                    </button>
                  </form>
                ))}
              </div>
            ) : null}

            <Saver action={updateBadge.bind(null, badge.id)} className="mt-4 flex flex-col gap-2 border-t border-line pt-3">
              <div className="grid grid-cols-[1fr_72px_64px] gap-2">
                <label className="text-[11.5px] text-muted">
                  الاسم
                  <input name="name" required maxLength={24} defaultValue={badge.name} className={`mt-1 block w-full ${FIELD}`} style={{ height: 40 }} />
                </label>
                <label className="text-[11.5px] text-muted">
                  اللون
                  <input name="color" type="color" defaultValue={badge.color} className="mt-1 block w-full rounded-xl border border-line" style={{ height: 40 }} />
                </label>
                <label className="text-[11.5px] text-muted">
                  الترتيب
                  <input name="sortOrder" inputMode="numeric" defaultValue={badge.sortOrder} className={`mt-1 block w-full text-center ${FIELD}`} style={{ height: 40 }} />
                </label>
              </div>
              <label className="text-[11.5px] text-muted">
                الوصف
                <textarea name="description" maxLength={200} rows={2} defaultValue={badge.description} className={`mt-1 block w-full py-2 ${FIELD}`} />
              </label>
              <label className="text-[11.5px] text-muted">
                السطرُ الملوّن
                <input name="note" maxLength={60} defaultValue={badge.note} className={`mt-1 block w-full ${FIELD}`} style={{ height: 40 }} />
              </label>
              <button type="submit" className="h-10 rounded-xl border border-line text-[12.5px] font-semibold">
                احفظ الشارة
              </button>
            </Saver>
            <Saver action={deleteBadge.bind(null, badge.id)} className="mt-2">
              <button type="submit" className="text-[12px] font-semibold" style={{ color: "var(--color-live)" }}>
                احذف الشارة واسحبها من الجميع
              </button>
            </Saver>
          </details>
        ))}
      </div>
    </>
  );
}
