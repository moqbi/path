import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { ScreenHeader } from "@/components/ui";
import { ar, timeOfDay } from "@/lib/format";
import { openConversationRecord } from "@/app/actions";
import { DISCLOSURE_MINUTES, DISCLOSURE_PURPOSES } from "@/lib/disclosure";

export const metadata: Metadata = { title: "محادثة خاصة · لوحة التحكم" };

const KIND_LABEL: Record<string, string> = { VOICE: "رسالة صوتية", PHOTO: "صورة" };

const when = (date: Date) => `${date.toLocaleDateString("ar-SA-u-ca-gregory")} · ${timeOfDay(date)}`;

/**
 * المحادثةُ الخاصّة للكشف النظاميّ (القاعدة ٥٠٠): للمالك وحده، ولا تُقرأ إلا بإذنٍ هو صفٌّ
 * في سجلّ الإشراف كتبه هو لهذه المحادثة في نصف الساعة الأخيرة. بلاه نموذجُ السبب والمرجع.
 * والمرفقاتُ تُذكر ولا تُعرض: بابُ الملفّات يفحص طرفَي المحادثة (القاعدة ٢٣ب) ولا يُوسَّع.
 */
export default async function DisclosedConversation({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; cid: string }>;
  searchParams: Promise<{ grant?: string }>;
}) {
  const { id, cid } = await params;
  const { grant } = await searchParams;

  const viewer = await currentUser();
  if (!viewer) redirect("/login");
  if (viewer.panelPending) redirect("/login/verify");
  if (viewer.role !== "ADMIN") notFound();

  const conversation = await prisma.conversation.findFirst({
    where: { id: cid, OR: [{ aId: id }, { bId: id }] },
    select: {
      id: true,
      a: { select: { id: true, name: true, memberNo: true } },
      b: { select: { id: true, name: true, memberNo: true } },
    },
  });
  if (!conversation) notFound();

  const since = new Date(Date.now() - DISCLOSURE_MINUTES * 60_000);
  const permit = grant
    ? await prisma.moderationLog.findFirst({
        where: { id: grant, adminId: viewer.id, action: "DM_DISCLOSED", targetId: cid, createdAt: { gte: since } },
        select: { snippet: true, createdAt: true },
      })
    : null;

  const names = new Map([
    [conversation.a.id, conversation.a],
    [conversation.b.id, conversation.b],
  ]);
  const title = `${conversation.a.name} ↔ ${conversation.b.name}`;

  return (
    <div className="screen">
      <ScreenHeader title="محادثة خاصة" back={`/admin/u/${id}`} />
      <main className="scroll-area admin-narrow px-5 pb-10 pt-4">
        <div className="mb-3 rounded-2xl border border-line bg-card px-4 py-3 text-[12.5px]">
          <p className="font-bold"><bdi>{title}</bdi></p>
          <p className="mt-1 text-muted">
            {[conversation.a, conversation.b].map((who, index) => (
              <span key={who.id}>
                {index ? " · " : ""}
                <Link href={`/admin/u/${who.id}`} className="text-clay-ink"><bdi>{who.name}</bdi> · {ar(who.memberNo)}</Link>
              </span>
            ))}
          </p>
        </div>

        {!permit ? (
          <form action={openConversationRecord.bind(null, id, cid)} className="rounded-2xl border border-line bg-card px-4 py-4">
            <p className="mb-3 text-[12.5px] leading-relaxed text-muted">
              قراءةُ المحادثات الخاصة للكشف النظاميّ وحده: طلبٌ قضائيّ، أو من جهةٍ حكوميّة مختصّة، أو لحماية حياة شخصٍ
              أو سلامته. اختر السبب واكتب مرجع الطلب — يُكتب في سجلّ الإشراف باسمك قبل أن يُعرض شيء، ويبقى الإذنُ
              {" "}{ar(DISCLOSURE_MINUTES)} دقيقة.
            </p>
            <label className="mb-1 block text-[12px] font-semibold">السبب</label>
            <select name="purpose" required defaultValue="" className="mb-3 w-full rounded-xl border border-line bg-paper px-3 py-2 text-[13px]">
              <option value="" disabled>اختر…</option>
              {DISCLOSURE_PURPOSES.map((purpose) => (
                <option key={purpose} value={purpose}>{purpose}</option>
              ))}
            </select>
            <label className="mb-1 block text-[12px] font-semibold">مرجع الطلب</label>
            <input
              name="reference"
              required
              minLength={3}
              maxLength={200}
              placeholder="رقم الطلب أو الخطاب والجهة"
              className="mb-4 w-full rounded-xl border border-line bg-paper px-3 py-2 text-[13px]"
            />
            <button type="submit" className="w-full rounded-xl bg-ink py-2.5 text-[13px] font-bold text-paper">
              سجّل السبب واعرض المحادثة
            </button>
          </form>
        ) : (
          <Messages conversationId={cid} names={names} permit={permit} />
        )}
      </main>
    </div>
  );
}

async function Messages({
  conversationId,
  names,
  permit,
}: {
  conversationId: string;
  names: Map<string, { name: string; memberNo: number }>;
  permit: { snippet: string | null; createdAt: Date };
}) {
  const messages = await prisma.message.findMany({
    where: { conversationId },
    orderBy: { createdAt: "asc" },
    take: 2000,
    select: {
      id: true,
      senderId: true,
      body: true,
      kind: true,
      seconds: true,
      mediaId: true,
      stickerId: true,
      createdAt: true,
      editedAt: true,
      readAt: true,
    },
  });

  return (
    <>
      <p className="mb-3 rounded-xl border border-line bg-card px-3 py-2 text-[11.5px] text-muted">
        مسجَّل: <bdi>{permit.snippet}</bdi> · {when(permit.createdAt)} · {ar(messages.length)} رسالة. المحادثاتُ تُكنس بعد
        ثلاثين يوماً، فما قبلها لا يُستعاد.
      </p>
      {messages.length === 0 ? <p className="text-[12px] text-muted">لا رسائل.</p> : null}
      <ol className="space-y-2">
        {messages.map((message) => {
          const sender = names.get(message.senderId);
          const attachment = message.stickerId
            ? "ملصق"
            : message.mediaId
              ? `${KIND_LABEL[message.kind] ?? "مرفق"}${message.seconds ? ` · ${ar(message.seconds)} ث` : ""}`
              : null;
          return (
            <li key={message.id} className="rounded-xl border border-line bg-card px-3 py-2 text-[12.5px]">
              <div className="mb-1 flex items-center justify-between gap-2 text-[11px] text-muted">
                <span className="font-semibold text-ink"><bdi>{sender?.name ?? "—"}</bdi></span>
                <span>
                  {when(message.createdAt)}
                  {message.editedAt ? " · عُدّلت" : ""}
                  {message.readAt ? " · قُرئت" : ""}
                </span>
              </div>
              {attachment ? <p className="text-[11.5px] text-faint">[{attachment}]</p> : null}
              {!message.stickerId && message.body ? (
                <p dir="auto" className="whitespace-pre-wrap break-words">{message.body}</p>
              ) : null}
            </li>
          );
        })}
      </ol>
    </>
  );
}
