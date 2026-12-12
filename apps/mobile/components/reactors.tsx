import { useEffect, useMemo, useRef, useState } from "react";
import { openCommentReact } from "./comment-react-sheet";
import { startReply } from "../lib/reply";
import { isShowing } from "../lib/pane";
import { FaceRows } from "./faces";
import { mentionPeople, splitMentions, type MentionPerson } from "../lib/mentions";
import { View, Pressable } from "react-native";
import { RtlStrip } from "./rtl-strip";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { Text } from "./type";
import { useRouter } from "expo-router";
import { Avatar, frameBleed } from "./avatar";
import { ReactionGlyph } from "./reactions";
import { openFaces } from "./faces";
import { CircleIcon, FlagIcon, ModDeleteIcon, PencilIcon, SmileIcon, TrashIcon } from "./icons";
import { useSession } from "../lib/session";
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


/**
 * زرّا التعليق (القاعدة ٥٢٤) — **برسم المالك**: زرُّ التفاعل بالوجه الافتراضيّ وحده (أو وجهِك إن
 * تفاعلت) والضغطُ المطوّل يفتح الوجوه كلّها، ثمّ أعدادُ ما وصل «٤ ❤️ ٣ 😄» والضغطُ عليها يفتح
 * نافذتَها بتبويباتها.
 */
function CommentReacts({
  commentId,
  initial,
  viewerId,
  onReply,
  onReport,
}: {
  commentId: string;
  initial: CommentReaction[];
  viewerId: string;
  onReply?: () => void;
  onReport?: () => void;
}) {
  // الإيموجي الحرّ لآثار+ ولايت (القاعدة ٥٨٣).
  const isPlus = useSession((s) => Boolean(s.me?.isPlus || s.me?.isLite));
  const [reactions, setReactions] = useState(initial);
  /*
    ما يأتي من القائمة لا يكتب فوق ضغطةٍ لم يردّ عليها الخادمُ بعد: كان جلبُ الخطّ في
    منتصف الطلب يُعيد التفاعلَ القديم فيُرى التفاعلُ «يتأخّر حتى يُحفظ».
  */
  const inFlight = useRef(0);
  useEffect(() => {
    if (inFlight.current === 0) setReactions(initial);
  }, [initial]);
  const mine = reactions.find((one) => one.userId === viewerId);
  const react = useMutation({
    mutationFn: (input: { kind: string; emoji?: string | null }) =>
      api<{ reactions: CommentReaction[] }>(`/v1/comments/${commentId}/react`, {
        method: "POST",
        body: JSON.stringify(input.emoji ? input : { kind: input.kind }),
      }),
    onMutate: (input) => {
      inFlight.current += 1;
      // في الحال لا بعد الخادم: الضغطةُ ترى أثرها.
      setReactions((list) => {
        const rest = list.filter((one) => one.userId !== viewerId);
        const same = mine && mine.kind === input.kind && (mine.emoji ?? null) === (input.emoji ?? null);
        return same ? rest : [...rest, { kind: input.kind, emoji: input.emoji ?? null, userId: viewerId }];
      });
    },
    // آخرُ ردٍّ وحده يُكتب: ضغطتان متتاليتان لا يكتب أولاهما فوق الثانية.
    onSuccess: (res) => {
      inFlight.current -= 1;
      if (inFlight.current === 0) setReactions(res.reactions);
    },
    onError: () => {
      inFlight.current -= 1;
      if (inFlight.current === 0) setReactions(initial);
    },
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

  const pill = { flexDirection: "row" as const, alignItems: "center" as const, gap: 6, height: 30, paddingHorizontal: 11, borderRadius: 15 };
  const action = { color: colors.muted, fontSize: 11, fontWeight: "600" as const };

  return (
    <View style={{ marginTop: 8, gap: 8 }}>
      {/*
        بعد أوّل تفاعل (القاعدة ٥٢٤) — **برسم المالك**: قرصٌ لكلّ وجهٍ بعدده، وضغطُه يتفاعل به
        أو ينزعه إن كان تفاعلَك؛ ثمّ قرصُ الناس بعددهم يفتح النافذةَ بتبويباتها.
      */}
      {groups.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {groups.map((group) => {
            const on = mine?.kind === group.kind && (mine.emoji ?? null) === (group.emoji ?? null);
            return (
              <Pressable
                key={`${group.kind}:${group.emoji ?? ""}`}
                accessibilityLabel={`${ar(group.count)} تفاعل`}
                onPress={() => {
                  if (group.kind === "CUSTOM" && !isPlus && !on) return openFaces({ kind: "comment", id: commentId });
                  react.mutate({ kind: group.kind, emoji: group.emoji });
                }}
                style={{ ...pill, backgroundColor: on ? "rgba(255,122,90,.18)" : colors.chip, borderWidth: on ? 1 : 0, borderColor: colors.clay }}
              >
                <ReactionGlyph kind={group.kind} emoji={group.emoji} size={18} />
                <Text style={{ color: colors.ink2, fontSize: 13, fontWeight: "700" }}>{ar(group.count)}</Text>
              </Pressable>
            );
          })}
          <Pressable
            accessibilityLabel="من تفاعل مع التعليق"
            onPress={() => openFaces({ kind: "comment", id: commentId })}
            style={{ ...pill, backgroundColor: colors.chip }}
          >
            <CircleIcon size={17} color={colors.ink2} />
            <Text style={{ color: colors.ink2, fontSize: 13, fontWeight: "700" }}>{ar(reactions.length)}</Text>
          </Pressable>
        </View>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        {/*
          بعد تفاعلك يغيب الوجهُ المبتسم — **بقرار المالك**: تفاعلُك قرصٌ فوقه، وضغطُه ينزعه فيعود.
        */}
        {mine ? null : (
          <Pressable
            accessibilityLabel="تفاعل مع التعليق"
            hitSlop={8}
            onPress={() =>
              openCommentReact({
                mine: null,
                isPlus,
                onPick: (pick) => react.mutate(pick),
              })
            }
          >
            <SmileIcon size={20} color={colors.muted} />
          </Pressable>
        )}
        {onReply ? (
          <Pressable accessibilityLabel="رد" hitSlop={8} onPress={onReply}>
            <Text style={action}>رد</Text>
          </Pressable>
        ) : null}
        {onReport ? (
          <Pressable accessibilityLabel="إبلاغ" hitSlop={8} onPress={onReport}>
            <Text style={action}>إبلاغ</Text>
          </Pressable>
        ) : null}
      </View>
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
  momentId,
  replyHere = false,
  best,
}: {
  comments: Moment["comments"];
  /** أفضلُ إجابة (القاعدة ٥٣٧): لصاحب السؤال نجمةٌ بجانب كلّ إجابةٍ من غيره، والمختارةُ ممتلئة. */
  best?: { id: string | null; onPick: (commentId: string | null) => void };
  /** لحظةُ هذه التعليقات — بها يُفتح «رد» (القاعدة ٥٢٤). */
  momentId?: string;
  /** حقلُ التعليق في الشاشة نفسها (صفحةُ اللحظة): «رد» يكتب فيه ولا يفتح شيئاً. */
  replyHere?: boolean;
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
              <NameTag isPlus={comment.user.isPlus} isLite={comment.user.isLite} tag={comment.user.tag} size={9.5} />
              <Text style={{ color: colors.faint, fontSize: 10 }}>
                {relative(new Date(comment.createdAt))}
                {comment.editedAt ? " · عُدّل" : ""}
              </Text>
              {best && !mine ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={best.id === comment.id ? "ألغِ أفضل إجابة" : "اختر أفضل إجابة"}
                  hitSlop={10}
                  onPress={() => best.onPick(best.id === comment.id ? null : comment.id)}
                  style={{ marginStart: "auto", paddingHorizontal: 2 }}
                >
                  <Text style={{ fontSize: 16, color: best.id === comment.id ? colors.gold : colors.faint }}>★</Text>
                </Pressable>
              ) : null}
            </View>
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
            {comment.reactions ? (
              <CommentReacts
                commentId={comment.id}
                initial={comment.reactions}
                viewerId={viewerId}
                onReply={
                  momentId && !mine
                    ? () => {
                        startReply(momentId, {
                          id: comment.user.id,
                          name: comment.user.name,
                          avatarMediaId: comment.user.avatarMediaId ?? null,
                          commentId: comment.id,
                        });
                        // في صفحة اللحظة نفسها لا تُفتح فوقها ولا تهتزّ — سطرُ الحدث كان يمرّ بلا `replyHere`.
                        if (!replyHere && !isShowing(`/m/${momentId}`)) go(router, `/m/${momentId}` as never);
                      }
                    : undefined
                }
                onReport={mine ? undefined : () => setReporting(comment.id)}
              />
            ) : null}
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
  limit,
}: {
  moment: Moment;
  viewerId: string;
  moderate?: boolean;
  /** كم تعليقاً يُرسم — في الخطّ واحد (القاعدة ٥٢٥)، وفي صفحة اللحظة كلُّها. */
  limit?: number;
}) {
  const router = useRouter();
  const mine = moment.author.id === viewerId;
  const shownComments = limit ? moment.comments.slice(0, limit) : moment.comments;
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
          <FaceRows momentId={moment.id} faces={moment.faces} people={moment.people ?? moment.faces.length} size={30} />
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
        comments={shownComments}
        viewerId={viewerId}
        moderate={moderate}
        ownerId={moment.author.id}
        people={mentionPeople(moment, null)}
        momentId={moment.id}
      />
      {/*
        الخطُّ الزمنيّ يحمل تعليقاً واحداً، وما زاد بابُه صفحةُ اللحظة —
        كان الباقي يختفي بلا أثرٍ يقول إنّ هناك غيرها.
      */}
      {moment._count.comments > shownComments.length ? (
        <Pressable onPress={() => go(router, `/m/${moment.id}` as never)} style={{ marginTop: 8 }}>
          <Text style={{ color: colors.clayInk, fontSize: 12, fontWeight: "600" }}>
            عرض كل التعليقات ({ar(moment._count.comments)})
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
