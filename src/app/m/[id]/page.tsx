import { notFound, redirect } from "next/navigation";
import { withFaces } from "@/lib/faces";
import { QuestionExtras } from "@/components/moment-card";
import { FaceRows } from "@/components/faces";
import { mentionPeople } from "@/lib/mentions";
import { WithNames } from "@/components/with-names";
import { currentUser } from "@/lib/auth";
import { canReachMoment } from "@/lib/visibility";
import { momentById } from "@/lib/feed";
import { CommentBar } from "./comment-bar";
import { Avatar, NameTag, ScreenHeader } from "@/components/ui";
import { SeenTracker } from "@/components/interactive";
import { Reactions } from "@/components/reactions";
import { AuthorSummary } from "@/components/author-panel";
import { LockIcon, PrivateIcon } from "@/components/icons";
import { CommentList } from "@/components/comments";
import { canTryStickers } from "@/lib/stickers";
import { EVENTS, EventLine } from "@/components/moment-card";
import { Photo } from "@/components/photo";
import { PinIcon } from "@/components/icons";
import { PlaceLink } from "@/components/place-link";
import { mapsUrl } from "@/lib/maps";
import { ar, timeOfDay } from "@/lib/format";
import { MomentVideo } from "@/components/moment-video";

export default async function MomentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ reply?: string }>;
}) {
  const { id } = await params;
  const { reply } = await searchParams;

  const user = await currentUser();
  if (!user) redirect("/login");

  const moment = await momentById(id, user.id);
  if (!moment) notFound();

  // شرطُ الرؤية نفسه (القاعدة ٢٣) لا الصداقةُ وحدها — كانت لحظةٌ خاصّة تُفتح
  // برابطها لكلّ صديق — ومعه بابُ المشرف (القاعدة ٣٦٩).
  if (!(await canReachMoment(user.id, moment.id))) notFound();

  const mine = moment.reactions.find((r) => r.userId === user.id) ?? null;
  const [faced] = await withFaces([moment], user.id);
  // «رد» من الخطّ الزمنيّ (القاعدة ٥٢٤): الحقلُ يُفتح مكتوباً فيه «@فلان ».
  const replyTarget = reply ? (moment.comments.find((comment) => comment.id === reply) ?? null) : null;
  const withNames = moment.tags.map((t) => t.user.name);

  return (
    <div className="screen">
      <SeenTracker momentId={moment.id} />

      {/*
        الرأس واحدٌ لكل لحظة — بعلامته ورجوعه. قبلها كانت اللحظة المصوّرة
        تُخفيه وتضع سهماً عائماً فوق الصورة، فتختلف الشاشة عن بقية التطبيق.
      */}
      <ScreenHeader title="لحظة" back="/" mark />

      <main className="scroll-area px-5 pt-4">
        {/*
          قالبٌ واحد: المنشور، ثم خط، ثم التفاعلات، ثم خط، ثم التعليقات.
          قبله كانت الصفحة سطوراً سائبة فوق قالب تعليقاتٍ وحده، فتُقرأ
          التعليقات كأنها الموضوع واللحظة هامشٌ فوقها.
        */}
        <article className="mb-4 overflow-hidden rounded-2xl border border-line bg-card">
          <div className="p-4">
            <div className="mb-3 flex items-center gap-2.5">
              <Avatar
                name={moment.author.name}
                size={36}
                frame={moment.author.frame}
                charm={moment.author.charm}
                mediaId={moment.author.avatarMediaId}
              />
              <div className="min-w-0 grow">
                <p dir="auto" className="flex items-center gap-1.5 truncate text-[14px] font-semibold">
                  {moment.author.name}
                  <NameTag isPlus={moment.author.isPlus} tag={moment.author.tag} size={10} userId={moment.author.id} />
                </p>
                <p className="text-[11px] text-faint">
                  {timeOfDay(moment.createdAt)}
                  {moment.placeCity ? ` · ${moment.placeCity}` : null}
                  {moment.audience === "PICKED" || moment.audience === "GROUP" ? (
                    <span className="ms-1.5 inline-flex items-center gap-0.5 font-bold" style={{ color: "var(--color-clay-ink)" }}>
                      · <PrivateIcon size={11} /> خاصة
                    </span>
                  ) : null}
                </p>
              </div>
            </div>

            {/* الحدث سطرُه كما في الخط الزمني — بأيقونته وصورة أغنيته. */}
            {EVENTS.has(moment.kind) ? (
              <EventLine moment={moment} withNames={withNames} viewerId={user.id} />
            ) : (
              <>
                {moment.videoId ? (
                  <div className="mb-3">
                    <MomentVideo videoId={moment.videoId} posterId={moment.mediaId} />
                  </div>
                ) : moment.mediaId ? (
                  <div className="mb-3">
                    <Photo mediaId={moment.mediaId} rounded x={moment.photoX ?? 50} y={moment.photoY ?? 50} more={moment.photos?.map((photo) => photo.mediaId)} morePos={moment.photos?.map((photo) => ({ x: photo.x ?? 50, y: photo.y ?? 50 }))} />
                  </div>
                ) : moment.imageSpec ? (
                  <div
                    className="mb-3 rounded-2xl"
                    style={{ height: 220, background: moment.imageSpec }}
                  />
                ) : null}

                {moment.text ? (
                  <p dir="auto" className="text-[14.5px] leading-loose text-ink">
                    {moment.text}
                  </p>
                ) : null}

                {moment.placeName ? (
                  <p dir="auto" className="mt-2 text-[12.5px]">
                    {/* يفتح الخرائط (القاعدة ٢١١). */}
                    <PlaceLink
                      url={mapsUrl(moment)}
                      visitors={{ momentId: moment.id, place: moment.placeName }}
                      className="flex items-center gap-1.5 font-semibold text-clay-ink hover:underline"
                    >
                      <PinIcon size={13} />
                      {moment.placeName}
                    </PlaceLink>
                  </p>
                ) : null}

                {withNames.length > 0 ? (
                  <p className="mt-2 text-[12.5px] text-muted"><WithNames people={moment.tags.map((t) => t.user)} viewerId={user.id} /></p>
                ) : null}
              </>
            )}
          </div>

          <div className="h-px bg-line" />

          <div className="px-4 py-3.5">
            {moment.author.id === user.id ? (
              <div className="mb-3">
                <AuthorSummary momentId={moment.id} locked={moment.commentsLocked} />
              </div>
            ) : faced.faces.length > 0 ? (
              /* وجوهُ اللحظة في صفّين و«+N» (القاعدة ٥٢٦). */
              <div className="mb-3">
                <FaceRows momentId={moment.id} faces={faced.faces} people={faced.people} />
              </div>
            ) : null}
            <Reactions
              momentId={moment.id}
              momentKind={moment.kind}
              mine={mine}
              count={moment.reactions.length}
              isPlus={user.isPlus}
              author={moment.author.id === user.id}
              moderate={user.canModerate && moment.author.id !== user.id}
            />
          </div>

          <div className="h-px bg-line" />

          <section className="px-4 py-3.5">
            <p className="mb-3 text-[12px] font-semibold text-muted">
              التعليقات {moment.comments.length > 0 ? ar(moment.comments.length) : ""}
            </p>
            {moment.kind === "QUESTION" ? <div className="mb-3 flex flex-col gap-1.5"><QuestionExtras moment={faced as never} /></div> : null}
            {moment.comments.length === 0 ? (
              (faced as { answerLocked?: boolean }).answerLocked ? null : (
              <p className="py-2 text-center text-[12.5px] text-muted">
                {moment.kind === "QUESTION" ? "ما أجاب أحد بعد. اكتب أوّل إجابة." : "ما علّق أحد بعد. اكتب أول سطر."}
              </p>
              )
            ) : (
              <CommentList
                comments={moment.comments}
                viewerId={user.id}
                size={30}
                momentAuthorId={moment.author.id}
                people={mentionPeople(moment, null)}
                moderate={user.canModerate}
                trial={canTryStickers(user)}
                isPlus={user.isPlus}
                momentId={moment.id}
                best={moment.kind === "QUESTION" && moment.author.id === user.id ? { momentId: moment.id, id: moment.bestAnswer?.id ?? null } : undefined}
              />
            )}
          </section>
        </article>
      </main>

      {moment.commentsLocked && moment.author.id !== user.id ? (
        <p className="flex items-center justify-center gap-1.5 px-5 pb-8 pt-3 text-[12.5px] font-semibold text-muted">
          <LockIcon size={14} />
          أقفل صاحبُ اللحظة التعليقات
        </p>
      ) : (
      <CommentBar
        momentId={moment.id}
        isPlus={user.isPlus}
        reply={
          replyTarget && replyTarget.user.id !== user.id
            ? { momentId: moment.id, commentId: replyTarget.id, person: { id: replyTarget.user.id, name: replyTarget.user.name } }
            : null
        }
      />
      )}
    </div>
  );
}
