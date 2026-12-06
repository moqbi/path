import { useEffect, useMemo, useRef, useState } from "react";
import { FaceRows } from "./faces";
import { mentionPeople, splitMentions, type MentionPerson } from "../lib/mentions";
import { View, Pressable } from "react-native";
import { RtlStrip } from "./rtl-strip";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { Text } from "./type";
import { useRouter } from "expo-router";
import { Avatar, frameBleed } from "./avatar";
import { facesFor, ReactionGlyph } from "./reactions";
import { openFaces } from "./faces";
import { FlagIcon, ModDeleteIcon, PencilIcon, TrashIcon } from "./icons";
import { openEdit } from "./edit-sheet";
import { DEV_FEATURES } from "../lib/dev-features";
import { NameTag } from "./name-tag";
import { SwipeRow } from "./swipe-row";
import { ReportSheet } from "./report-sheet";
import { StickerImage } from "./sticker-panel";
import { SelectableText } from "./selectable-text";
import { LinkPreview } from "./link-preview";
import { colors } from "../theme/tokens";
import { ar, relative } from "../lib/format";
import { keys, useAudience, type CommentReaction, type Moment } from "../lib/queries";
import { go } from "../lib/pane";

/**
 * من تفاعل: صورته وعليها وجهُه.
 *
 * الصور لا الأسماء: وجوهٌ تُقرأ بلمحة، وسطرُ أسماءٍ يُقرأ نصّاً. وتُفتح ملفاتهم بالضغط.
 * **وصفٌّ يُمرَّر لا «+٦»** (القاعدة ٤٤٩): من أراد أن يعرف من البقيّةُ يسحبه بإصبعه.
 */
export function Reactors({
  reactions: first,
  viewerId,
  momentId,
  total = 0,
  size = 32,
}: {
  reactions: Moment["reactions"];
  viewerId: string;
  /** وعددُ تفاعلاتها كلّها: ما بعد الأربعين يُجلب حين يبلغ الإصبعُ آخرَ الصفّ (القاعدة ٤٥٠). */
  momentId?: string;
  total?: number;
  size?: number;
}) {
  const router = useRouter();
  const [more, setMore] = useState(false);
  const full = useQuery({
    queryKey: momentId ? keys.moment(momentId) : ["moment", "none"],
    queryFn: () => api<{ moment: Moment }>(`/v1/moments/${momentId}`),
    enabled: more && Boolean(momentId),
  });
  const all = full.data?.moment.reactions;
  const reactions = all && all.length > first.length ? all : first;
  if (reactions.length === 0) return null;

  return (
    <RtlStrip
      onEnd={momentId && total > first.length && !more ? () => setMore(true) : undefined}
      contentContainerStyle={{ alignItems: "center", gap: 10, paddingTop: 6, paddingHorizontal: 5 }}
    >
      {reactions.map((reaction) => (
        <Pressable
          key={reaction.userId}
          accessibilityLabel={`ملف ${reaction.name}`}
          onPress={() =>
            go(router, (reaction.userId === viewerId ? "/me" : `/u/${reaction.userId}`) as never)
          }
          style={{ width: size, height: size }}
        >
          <Avatar name={reaction.name} size={size} mediaId={reaction.avatarMediaId} />
          <View
            style={{
              position: "absolute",
              top: -size * 0.14,
              insetInlineStart: -size * 0.14,
              width: size * 0.75,
              height: size * 0.75,
              borderRadius: size * 0.375,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: colors.card,
              borderWidth: 1,
              borderColor: colors.line,
            }}
          >
            <ReactionGlyph kind={reaction.kind} emoji={reaction.emoji} size={size * 0.53} />
          </View>
        </Pressable>
      ))}
    </RtlStrip>
  );
}

/**
 * وجوهُ لحظتي — لصاحبها وحده، **بقرار المالك**: صفٌّ واحد تحت البطاقة
 * يُرى بلا ضغطة ويُمرَّر أفقياً. من تفاعل بصورته كاملةً وشارةِ تفاعله، ومن
 * شاهد ولم يتفاعل باهتاً. وهو بدلُ `Reactors` لا إضافةٌ إليه: صفّان
 * يتكرّر فيهما المتفاعلون يُقرآن قائمتين.
 */
export function AuthorFaces({ momentId, count }: { momentId: string; count?: number }) {
  const router = useRouter();
  const audience = useAudience(momentId, true);
  /*
    وجوهُ صاحب اللحظة استعلامٌ وحدها لا من الخطّ (القاعدة ٤٣٠): كان التحديثُ يجلب الخطَّ
    بعدد التفاعلات الجديد ويبقى هذا الصفّ على ما حُفظ، فلا يُرى من تفاعل حتى يُغلق
    التطبيق. فتغيُّرُ العدد في الخطّ يُعيد سؤالَه.
  */
  const refetch = audience.refetch;
  const lastCount = useRef(count);
  useEffect(() => {
    if (count === lastCount.current) return;
    lastCount.current = count;
    void refetch();
  }, [count, refetch]);
  const people = audience.data?.people ?? [];
  if (people.length === 0) return null;

  return (
    <RtlStrip contentContainerStyle={{ gap: 10, paddingTop: 6, paddingHorizontal: 5 }}>
      {people.map(({ user, reaction }) => (
        <Pressable
          key={user.id}
          accessibilityLabel={reaction ? `${user.name} تفاعل` : `${user.name} شاهد`}
          onPress={() => go(router, `/u/${user.id}` as never)}
          style={{ width: 32, height: 32 }}
        >
          <View style={{ opacity: reaction ? 1 : 0.38 }}>
            <Avatar name={user.name} mediaId={user.avatarMediaId} size={32} />
          </View>
          {reaction ? (
            <View
              style={{
                position: "absolute",
                top: -5,
                insetInlineStart: -5,
                width: 24,
                height: 24,
                borderRadius: 12,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: colors.card,
                borderWidth: 1,
                borderColor: colors.line,
              }}
            >
              <ReactionGlyph kind={reaction.kind} emoji={reaction.emoji} size={17} />
            </View>
          ) : null}
        </Pressable>
      ))}
    </RtlStrip>
  );
}

/** التعليقُ وردودُه بعده (القاعدة ٥٢٤): كلُّ ردٍّ تحت جذر سلسلته، بترتيب كتابته. */
function threaded(comments: Moment["comments"]) {
  const byId = new Map(comments.map((comment) => [comment.id, comment]));
  const rootOf = (comment: Moment["comments"][number]) => {
    let at = comment;
    for (let hop = 0; hop < 20 && at.replyToId && byId.has(at.replyToId); hop++) at = byId.get(at.replyToId)!;
    return at.id;
  };
  const replies = new Map<string, Moment["comments"]>();
  const roots: Moment["comments"] = [];
  for (const comment of comments) {
    const root = comment.replyToId ? rootOf(comment) : comment.id;
    if (root === comment.id) roots.push(comment);
    else (replies.get(root) ?? replies.set(root, []).get(root)!).push(comment);
  }
  return roots.flatMap((root) => [{ comment: root, reply: false }, ...(replies.get(root.id) ?? []).map((comment) => ({ comment, reply: true }))]);
}

/** الوجهُ الافتراضيّ على زرّ تفاعل التعليق — القلب. */
const DEFAULT_FACE = "LOVE";

/**
 * زرّا التعليق (القاعدة ٥٢٤) — **برسم المالك**: زرُّ التفاعل بالوجه الافتراضيّ وحده (أو وجهِك إن
 * تفاعلت) والضغطُ المطوّل يفتح الوجوه كلّها، ثمّ أعدادُ ما وصل «٤ ❤️ ٣ 😄» والضغطُ عليها يفتح
 * نافذتَها بتبويباتها.
 */
function CommentReacts({ commentId, initial, viewerId }: { commentId: string; initial: CommentReaction[]; viewerId: string }) {
  const [reactions, setReactions] = useState(initial);
  const [picking, setPicking] = useState(false);
  useEffect(() => setReactions(initial), [initial]);
  const mine = reactions.find((one) => one.userId === viewerId);
  const react = useMutation({
    mutationFn: (input: { kind: string; emoji?: string | null }) =>
      api<{ reactions: CommentReaction[] }>(`/v1/comments/${commentId}/react`, {
        method: "POST",
        body: JSON.stringify(input.emoji ? input : { kind: input.kind }),
      }),
    onMutate: (input) => {
      // في الحال لا بعد الخادم: الضغطةُ ترى أثرها.
      setReactions((list) => {
        const rest = list.filter((one) => one.userId !== viewerId);
        const same = mine && mine.kind === input.kind && (mine.emoji ?? null) === (input.emoji ?? null);
        return same ? rest : [...rest, { kind: input.kind, emoji: input.emoji ?? null, userId: viewerId }];
      });
    },
    onSuccess: (res) => setReactions(res.reactions),
    onError: () => setReactions(initial),
  });
  const groups = useMemo(() => {
    const map = new Map<string, { kind: string; emoji: string | null; count: number }>();
    for (const one of reactions) {
      const key = one.kind === "CUSTOM" ? `CUSTOM:${one.emoji}` : one.kind;
      const row = map.get(key) ?? { kind: one.kind, emoji: one.emoji, count: 0 };
      row.count += 1;
      map.set(key, row);
    }
    return [...map.values()].sort((a, b) => b.count - a.count);
  }, [reactions]);

  return (
    <View style={{ marginTop: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={mine ? "ألغِ تفاعلك" : "تفاعل مع التعليق"}
          onPress={() => react.mutate(mine ? { kind: mine.kind, emoji: mine.emoji } : { kind: DEFAULT_FACE })}
          onLongPress={() => setPicking((open) => !open)}
          delayLongPress={300}
          hitSlop={6}
          style={{
            height: 26,
            minWidth: 34,
            paddingHorizontal: 8,
            borderRadius: 13,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: mine ? "rgba(255,122,90,.14)" : colors.chip,
          }}
        >
          <View style={{ opacity: mine ? 1 : 0.55 }}>
            <ReactionGlyph kind={mine?.kind ?? DEFAULT_FACE} emoji={mine?.emoji} size={16} />
          </View>
        </Pressable>
        {groups.length ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="من تفاعل مع التعليق"
            onPress={() => openFaces({ kind: "comment", id: commentId })}
            hitSlop={6}
            style={{ flexDirection: "row", alignItems: "center", gap: 10, height: 26, paddingHorizontal: 8, borderRadius: 13, backgroundColor: colors.chip }}
          >
            {groups.map((group) => (
              <View key={`${group.kind}:${group.emoji ?? ""}`} style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                <Text style={{ color: colors.ink2, fontSize: 11.5, fontWeight: "700" }}>{ar(group.count)}</Text>
                <ReactionGlyph kind={group.kind} emoji={group.emoji} size={15} />
              </View>
            ))}
          </Pressable>
        ) : null}
      </View>
      {picking ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
          {facesFor().map((kind) => (
            <Pressable
              key={kind}
              accessibilityLabel={kind}
              onPress={() => {
                setPicking(false);
                react.mutate({ kind });
              }}
              style={{ width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: mine?.kind === kind ? "rgba(255,122,90,.18)" : colors.chip }}
            >
              <ReactionGlyph kind={kind} size={24} />
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/**
 * التعليقات داخل الخط الزمني.
 * تُعرض ثلاثة، وما زاد يُقرأ بفتح اللحظة — فلا تبتلع لحظةٌ واحدة الشاشة.
 */
export function CommentList({
  comments,
  viewerId,
  size = 26,
  moderate = false,
  ownerId,
  people = [],
}: {
  comments: Moment["comments"];
  viewerId: string;
  /**
   * صاحبُ اللحظة يحذف تعليقاتِ أصدقائه عليها (القاعدة ٣٨٦) — من بابه هو (`/v1/comments/:id`
   * يقبله)، والسحبةُ تكشف له سلّةً لا درعاً.
   */
  ownerId?: string;
  /** من قد يُشار إليه — يُرسم «@اسمُه» رابطاً إلى ملفّه (القاعدة ٣٨٧). */
  people?: MentionPerson[];
  size?: number;
  /**
   * صلاحية الإشراف: سحبُ تعليق غيره يكشف «حذف بصلاحية».
   *
   * كاللحظة تماماً (القاعدة ١١٤): الحكمُ في مكان القراءة، والبابُ
   * `/v1/moderation/comments/:id` لا بابُ صاحب التعليق — ومعه سجلّ.
   */
  moderate?: boolean;
}) {
  const router = useRouter();
  const client = useQueryClient();
  // التعليقُ المفتوحُ للإبلاغ — شرطُ آبل (1.2): الإبلاغُ على كلّ محتوى يكتبه الناس.
  const [reporting, setReporting] = useState<string | null>(null);
  const refresh = () => {
    void client.invalidateQueries({ queryKey: ["feed"] });
    void client.invalidateQueries({ queryKey: ["moment"] });
    void client.invalidateQueries({ queryKey: ["user"] });
    void client.invalidateQueries({ queryKey: ["me", "moments"] });
  };
  /*
    بابان لا باب: صاحبُ التعليق من `/v1/comments/:id`، والمشرفُ من بابه
    خلف `requireModerator` ومعه سجلّ — ولا يُوسَّع أحدهما ليقبل الآخر.
  */
  const drop = useMutation({
    mutationFn: ({ id, mine }: { id: string; mine: boolean }) =>
      api(mine ? `/v1/comments/${id}` : `/v1/moderation/comments/${id}`, { method: "DELETE" }),
    onSettled: refresh,
  });

  const rows = useMemo(() => threaded(comments), [comments]);
  if (comments.length === 0) return null;

  return (
    <View style={{ gap: 8 }}>
      {rows.map(({ comment, reply }) => {
        const mine = comment.user.id === viewerId;
        // تعليقي، أو تعليقٌ على لحظتي: يُحذف من بابي بسلّة.
        const own = mine || ownerId === viewerId;
        const row = (
        <Pressable
          key={comment.id}
          // ضغطةٌ مطوّلة على تعليق غيرك تفتح الإبلاغ — والسحبُ يكشفه أيضاً.
          onLongPress={mine ? undefined : () => setReporting(comment.id)}
          delayLongPress={350}
          // الردُّ تحت تعليقه بمسافةٍ في البداية (القاعدة ٥٢٤).
          style={{ flexDirection: "row", alignItems: "flex-start", gap: 12, marginStart: reply ? size + 8 : 0 }}
        >
          <Pressable
            onPress={() =>
              go(router, (comment.user.id === viewerId ? "/me" : `/u/${comment.user.id}`) as never)
            }
            // الإطارُ يخرج عن مربّع الصورة، والصفُّ يقصّ ما خرج (يُسحب للحذف).
            style={{ margin: frameBleed(size, comment.user.frame ?? null) }}
          >
            <Avatar
              name={comment.user.name}
              size={size}
              mediaId={comment.user.avatarMediaId}
              frame={comment.user.frame ?? null}
              charm={comment.user.charm ?? null}
            />
          </Pressable>

          <View style={{ flex: 1, paddingTop: 1 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 2 }}>
              {/* `writingDirection: auto` مكافئُ `dir="auto"` في الويب:
                  يبقى ترتيب الصفّ عربياً ويُقرأ الاسم اللاتيني باتجاهه
                  هو (القاعدة ٥٨). و`dir` خاصّيةُ ويب لا تعرفها `Text`. */}
              <Text
                numberOfLines={1}
                style={{
                  color: colors.ink,
                  fontSize: 12,
                  fontWeight: "600",
                  flexShrink: 1,
                  writingDirection: "auto",
                }}
              >
                {comment.user.name}
              </Text>
              <NameTag isPlus={comment.user.isPlus} tag={comment.user.tag} size={9.5} userId={comment.user.id} />
              <Text style={{ color: colors.faint, fontSize: 10 }}>
                {relative(new Date(comment.createdAt))}
                {comment.editedAt ? " · عُدّل" : ""}
              </Text>
            </View>
            {comment.replyTo ? (
              // الاقتباسُ: من رُدّ عليه وأوّلُ كلامه — خطٌّ باللمسة في البداية (القاعدة ٥٢٤).
              <View style={{ flexDirection: "row", gap: 6, marginBottom: 4 }}>
                <View style={{ width: 2.5, borderRadius: 2, backgroundColor: colors.clay }} />
                <Text numberOfLines={1} style={{ flex: 1, color: colors.muted, fontSize: 11.5 }}>
                  <Text style={{ color: colors.clayInk, fontWeight: "700" }}>{comment.replyTo.user.name}: </Text>
                  {comment.replyTo.body}
                </Text>
              </View>
            ) : null}
            {comment.sticker ? (
              // الملصقُ رسمُه وحده تحت الاسم (القاعدة ٢٩١).
              <View style={{ marginTop: 2 }}>
                <StickerImage mediaId={comment.sticker.mediaId} size={88} />
              </View>
            ) : (
              // يُحدَّد ويُنسخ بقائمة النظام، ومعه معاينةُ رابطه (القاعدة ٣٦٦). الضغطُ المطوّلُ
              // على النصّ للتحديد، والبلاغُ باقٍ على الاسم والصورة وفي السحبة.
              <>
                {comment.mentionIds?.length ? (
                  // فيه إشارة (القاعدة ٣٨٧): «@الاسم» باللمسة رابطاً إلى ملفّه — نصٌّ مقطّعٌ لا حقلُ
                  // تحديد، فقائمةُ النظام لا تُفتح عليه.
                  <Text style={{ color: colors.ink2, fontSize: 12.5, lineHeight: 21 }}>
                    {splitMentions(
                      comment.body,
                      people.filter((person) => comment.mentionIds?.includes(person.id)),
                    ).map((part, index) =>
                      part.person ? (
                        <Text
                          key={index}
                          suppressHighlighting
                          onPress={() =>
                            go(router, (part.person!.id === viewerId ? "/me" : `/u/${part.person!.id}`) as never)
                          }
                          style={{ color: colors.clayInk, fontWeight: "700" }}
                        >
                          {part.text}
                        </Text>
                      ) : (
                        <Text key={index}>{part.text}</Text>
                      ),
                    )}
                  </Text>
                ) : (
                  <SelectableText text={comment.body} style={{ color: colors.ink2, fontSize: 12.5, lineHeight: 21 }} />
                )}
                <LinkPreview text={comment.body} style={{ marginTop: 6, marginBottom: 2 }} />
              </>
            )}
            {comment.reactions ? <CommentReacts commentId={comment.id} initial={comment.reactions} viewerId={viewerId} /> : null}
          </View>
        </Pressable>
        );

        /*
          الحذفُ يُكشف بالسحب من اليسار إلى اليمين — لا زرٌّ تحت كلّ تعليق:
          عشرون تعليقاً تحت كلٍّ منها سطرٌ أحمر تُقرأ لوحةَ حذفٍ لا محادثة.
          صاحبُ التعليق يحذف تعليقه وحده، والمشرفُ تعليقَ غيره. والسحبةُ ثمّ
          الضغطةُ على الزرّ المكشوف خطوتان — وهما السؤالُ قبل الحذف.
        */
        if (!own && !moderate) {
          return (
            <SwipeRow
              key={comment.id}
              surface={colors.card}
              width={72}
              confirmLabel="بلاغ عن التعليق"
              icons={{ delete: <FlagIcon size={22} color="#fff" /> }}
              onDelete={() => setReporting(comment.id)}
            >
              {row}
            </SwipeRow>
          );
        }
        return (
          <SwipeRow
            key={comment.id}
            surface={colors.card}
            width={72}
            confirmLabel={own ? "حذف التعليق" : "حذف بصلاحية الإشراف"}
            /* المشرفُ بدرعٍ لا بسلّة: يحذف بصلاحيةٍ تُسجَّل باسمه لا بملكية. */
            /* والقلمُ بجانب السلّة لكاتبه وحده (القاعدة ٣١٩) — والملصقُ لا يُعدَّل. */
            lead={
              DEV_FEATURES && mine && !comment.sticker
                ? { label: "تعديل التعليق", run: () => openEdit({ kind: "comment", id: comment.id, text: comment.body, required: true }) }
                : undefined
            }
            icons={{
              // والمشرفُ بسلّةٍ ودرع (القاعدة ٣٩٠): يحذف بصلاحيةٍ لا بملكية.
              delete: own ? <TrashIcon size={22} color="#fff" /> : <ModDeleteIcon size={22} color="#fff" />,
              lead: <PencilIcon size={22} color={colors.onBrand} />,
            }}
            onDelete={() => drop.mutateAsync({ id: comment.id, mine: own }).then(() => undefined)}
          >
            {row}
          </SwipeRow>
        );
      })}
      {reporting ? (
        <ReportSheet target="COMMENT" targetId={reporting} onClose={() => setReporting(null)} />
      ) : null}
    </View>
  );
}

/** قالبُ ما تحت الحدث: المتفاعلون ثم خطٌّ ثم التعليقات. */
export function Bubble({
  moment,
  viewerId,
  moderate = false,
}: {
  moment: Moment;
  viewerId: string;
  moderate?: boolean;
}) {
  const router = useRouter();
  const mine = moment.author.id === viewerId;
  const audience = useAudience(moment.id, mine && !moment.faces);
  const hasComments = moment.comments.length > 0;
  // لصاحبها: من شاهد يكفي ليُرسم القالب — المشاهدون صفُّه وإن لم يتفاعل أحد.
  const hasReactions = moment.faces
    ? moment.faces.length > 0
    : mine
      ? (audience.data?.people.length ?? 0) > 0
      : moment.reactions.length > 0;
  if (!hasComments && !hasReactions) return null;

  return (
    <View
      style={{
        marginTop: 8,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: colors.line,
        backgroundColor: colors.card,
        paddingHorizontal: 12,
        paddingVertical: 10,
      }}
    >
      {hasReactions ? (
        moment.faces ? (
          <FaceRows momentId={moment.id} faces={moment.faces} people={moment.people ?? moment.faces.length} size={36} />
        ) : mine ? (
          <AuthorFaces momentId={moment.id} />
        ) : (
          <Reactors reactions={moment.reactions} viewerId={viewerId} momentId={moment.id} total={moment._count.reactions} />
        )
      ) : null}
      {hasReactions && hasComments ? (
        <View style={{ height: 1, backgroundColor: colors.line, marginVertical: 10 }} />
      ) : null}
      <CommentList
        comments={moment.comments}
        viewerId={viewerId}
        moderate={moderate}
        ownerId={moment.author.id}
        people={mentionPeople(moment, null)}
      />
      {/*
        الخطُّ الزمنيّ يحمل ثلاثةَ تعليقات، وما زاد بابُه صفحةُ اللحظة —
        كان الباقي يختفي بلا أثرٍ يقول إنّ هناك غيرها.
      */}
      {moment._count.comments > moment.comments.length ? (
        <Pressable onPress={() => go(router, `/m/${moment.id}` as never)} style={{ marginTop: 8 }}>
          <Text style={{ color: colors.clayInk, fontSize: 12, fontWeight: "600" }}>
            عرض كل التعليقات ({ar(moment._count.comments)})
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
