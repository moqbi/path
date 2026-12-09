import Link from "next/link";
import { mentionPeople, splitMentions, type MentionPerson } from "@/lib/mentions";
import { Avatar, NameTag } from "@/components/ui";
import { relative } from "@/lib/format";
import { BASE } from "@/lib/base";
import { CommentSwipe } from "@/components/comment-swipe";
import { LinkPreview } from "@/components/link-preview";
import { CommentReacts } from "@/components/faces";
import { ReplyButton } from "@/components/reply";
import { BestStar } from "@/components/best-star";

/**
 * التعليقات: كلّ تعليق في فقاعته — صورة صاحبه، ثم اسمه ووقته، ثم نصّه.
 *
 * قبلها كان الاسم يلتصق بالنص فلا يُعرف أين ينتهي تعليقٌ ويبدأ آخر:
 * الآن سطرٌ للاسم ووقته وسطرٌ لكلامه. بلا أرضيةٍ تحته — الطبقة الملوّنة
 * كانت تُظلم القراءة، والترتيب وحده يكفي. والصورة رابطٌ إلى ملف صاحبها.
 */
export type CommentShape = {
  id: string;
  body: string;
  createdAt: Date;
  /** ملصقٌ بدل النصّ (القاعدة ٢٩١). */
  sticker?: { mediaId: string } | null;
  /** عدّله كاتبُه (القاعدة ٣١٩). */
  editedAt?: Date | null;
  /** من أُشير إليه بـ@ (القاعدة ٣٨٧). */
  mentionIds?: string[];
  /** ما ردّ عليه (القاعدة ٥٢٤) — يجلس تحته. */
  replyToId?: string | null;
  /** تفاعلُ التعليق (القاعدة ٥٢٤). */
  reactions?: { kind: string; emoji: string | null; userId: string }[];
  user: {
    id: string;
    name: string;
    avatarMediaId?: string | null;
    frame?: { spec: string; mediaId: string | null; frameHole: number | null } | null;
    charm?: { spec: string; mediaId: string | null } | null;
    isPlus?: boolean;
    tag?: { name: string; bg: string; fg: string } | null;
  };
};

export function CommentList({
  comments,
  viewerId,
  size = 26,
  momentAuthorId,
  moderate = false,
  trial = false,
  people,
  isPlus = false,
  momentId,
  best,
}: {
  /** أفضلُ إجابة (القاعدة ٥٣٧): لصاحب السؤال نجمةٌ بجانب كلّ إجابةٍ من غيره. */
  best?: { momentId: string; id: string | null };
  /** لزرّ «رد» — بلاه لا ردّ. */
  momentId?: string;
  /** الإيموجي الحرّ على التعليق لآثار+ (القاعدة ٥٢٤). */
  isPlus?: boolean;
  /** من قد يُشار إليه — «@اسمُه» رابطٌ إلى ملفّه (القاعدة ٣٨٧). وبلاه معلّقو القائمة. */
  people?: MentionPerson[];
  /** تعديلُ التعليق بالسحب (القاعدة ٣١٩) — للمشرفين يجرّبونه أوّلاً (`canTryStickers`). */
  trial?: boolean;
  comments: CommentShape[];
  viewerId: string;
  size?: number;
  /** صاحبُ اللحظة يحذف ما كُتب عليها كما يحذف صاحبُ التعليق. */
  momentAuthorId?: string;
  /** صلاحية الإشراف: يحذف تعليقَ غيره بالسحب، ويُسجَّل باسمه. */
  moderate?: boolean;
}) {
  if (comments.length === 0) return null;
  const named = people ?? mentionPeople({ author: comments[0].user, comments }, null);

  return (
    <ul className="flex list-none flex-col gap-2">
      {threaded(comments).map(({ comment, reply }) => {
        const href = comment.user.id === viewerId ? "/me" : `/u/${comment.user.id}`;

        return (
          <li key={comment.id} className={reply ? "ms-8" : undefined}>
           <CommentSwipe
            commentId={comment.id}
            mine={comment.user.id === viewerId || momentAuthorId === viewerId}
            moderate={moderate}
            editText={trial && comment.user.id === viewerId && !comment.sticker ? comment.body : null}
           >
           <div className="flex items-start gap-2 py-0.5">
            <Link href={href} aria-label={`ملف ${comment.user.name}`} className="shrink-0">
              <Avatar
                name={comment.user.name}
                size={size}
                mediaId={comment.user.avatarMediaId ?? null}
                frame={comment.user.frame}
                charm={comment.user.charm}
              />
            </Link>

            <div className="min-w-0 grow pt-0.5">
              <div className="mb-0.5 flex items-center gap-1.5">
                {/* `dir=auto` لأن بعض الأسماء لاتينية: يبقى ترتيب الصفّ عربياً
                    ويُقرأ الاسم باتجاهه هو. */}
                <Link href={href} dir="auto" className="truncate text-[12px] font-semibold">
                  {comment.user.name}
                </Link>
                <NameTag isPlus={comment.user.isPlus} tag={comment.user.tag} size={9.5} />
                <span className="shrink-0 text-[10px] text-faint">
                  {relative(comment.createdAt)}
                  {comment.editedAt ? " · عُدّل" : ""}
                </span>
                {best && comment.user.id !== viewerId ? (
                  <BestStar momentId={best.momentId} commentId={comment.id} on={best.id === comment.id} />
                ) : null}
              </div>
              {comment.sticker ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`${BASE}/api/media/${comment.sticker.mediaId}`} alt="ملصق" width={88} height={88} className="mt-0.5 object-contain" />
              ) : (
                <>
                  <p dir="auto" className="select-text break-words text-[12.5px] leading-relaxed text-ink-2">
                    {comment.mentionIds?.length
                      ? splitMentions(
                          comment.body,
                          named.filter((person) => comment.mentionIds?.includes(person.id)),
                        ).map((part, index) =>
                          part.person ? (
                            <Link
                              key={index}
                              href={part.person.id === viewerId ? "/me" : `/u/${part.person.id}`}
                              className="font-bold text-clay-ink"
                            >
                              {part.text}
                            </Link>
                          ) : (
                            <span key={index}>{part.text}</span>
                          ),
                        )
                      : comment.body}
                  </p>
                  <LinkPreview text={comment.body} className="mt-1.5" />
                </>
              )}
              <CommentReacts
                commentId={comment.id}
                initial={comment.reactions ?? []}
                viewerId={viewerId}
                isPlus={isPlus}
                extra={
                  momentId && comment.user.id !== viewerId ? (
                    <ReplyButton momentId={momentId} commentId={comment.id} person={{ id: comment.user.id, name: comment.user.name }} />
                  ) : null
                }
              />
            </div>
           </div>
           </CommentSwipe>
          </li>
        );
      })}
    </ul>
  );
}

/** التعليقُ وردودُه بعده (القاعدة ٥٢٤) — نسخةُ الجوّال: كلُّ ردٍّ تحت جذر سلسلته بترتيب كتابته. */
function threaded(comments: CommentShape[]) {
  const byId = new Map(comments.map((comment) => [comment.id, comment]));
  const rootOf = (comment: CommentShape) => {
    let at = comment;
    for (let hop = 0; hop < 20 && at.replyToId && byId.has(at.replyToId); hop++) at = byId.get(at.replyToId)!;
    return at.id;
  };
  const replies = new Map<string, CommentShape[]>();
  const roots: CommentShape[] = [];
  for (const comment of comments) {
    const root = comment.replyToId ? rootOf(comment) : comment.id;
    if (root === comment.id) roots.push(comment);
    else (replies.get(root) ?? replies.set(root, []).get(root)!).push(comment);
  }
  return roots.flatMap((root) => [{ comment: root, reply: false }, ...(replies.get(root.id) ?? []).map((comment) => ({ comment, reply: true }))]);
}
