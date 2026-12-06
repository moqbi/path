import { Spinner } from "../../components/spinner";
import { MentionPicker } from "../../components/mention-picker";
import { insertMention, mentionIds, replyTarget, mentionPeople, mentionQuery, type MentionPerson } from "../../lib/mentions";
import { useEffect, useRef, useState } from "react";
import { useReplyDraft } from "../../lib/reply";
import type { TextInputInstance } from "react-native";
import { scrolled } from "../../lib/scrolled";
import { markSeen } from "../../lib/seen";
import { View, ScrollView, Pressable } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeyboardInset } from "../../lib/keyboard";
import { Text, TextInput } from "../../components/type";
import { MomentCard } from "../../components/moment-card";
import { MomentFrame, MomentMenu } from "../../components/moment-frame";
import { useComment, useMoment } from "../../lib/queries";
import { useSession } from "../../lib/session";
import { colors } from "../../theme/tokens";
import { LockIcon, SendIcon, StickerIcon } from "../../components/icons";
import { StickerPanel } from "../../components/sticker-panel";
import { DEV_FEATURES } from "../../lib/dev-features";
import { useRouteId, useEdgePad, usePaneRoute } from "../../lib/pane";

/**
 * صفحة اللحظة: بطاقةٌ واحدة ثمّ حقلُ التعليق.
 *
 * والبطاقةُ هي بطاقةُ الخطّ الزمنيّ نفسها — فيها زرُّ التفاعل ووجوهُ
 * من تفاعل وتعليقاتُهم. وكانت الصفحة ترسم تحتها صفَّ وجوهٍ ثانياً
 * وقائمةَ تعليقاتٍ ثانية، فيُقرأ التعليق مرّتين: واحدٌ داخل القالب
 * وواحدٌ سائبٌ تحته، ومعهما إيموجي بلا موضع. ولوحةُ التفاعل بابٌ
 * واحد (القاعدة ٨)، فصفُّ الوجوه العاري نقضُها.
 */
export default function MomentPage() {
  const me = useSession((state) => state.me);
  const listPad = useEdgePad(0);
  const id = useRouteId();
  // في النافذة الزجاجيّة (القاعدة ٥٢٥) شريطُ التعليق شفّافٌ على الزجاج؛ وفي لوحة الشاشة العريضة على الأرضية.
  const glass = usePaneRoute() === null;
  const moment = useMoment(id);
  const comment = useComment(id);
  const [body, setBody] = useState("");
  const [stickers, setStickers] = useState(false);
  // الإشارةُ بـ@ (القاعدة ٣٨٧).
  const [picked, setPicked] = useState<MentionPerson[]>([]);
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardInset();

  useEffect(() => markSeen([id]), [id]);

  // «رد» تحت تعليق (القاعدة ٥٢٤): «@فلان » في الحقل والتركيزُ عليه — ويُرسَل تحت تعليقه.
  const input = useRef<TextInputInstance>(null);
  const draft = useReplyDraft((s) => s.draft);
  useEffect(() => {
    if (!draft || draft.momentId !== id) return;
    useReplyDraft.setState({ draft: null });
    const person = draft.person;
    setBody(`@${person.name} `);
    setPicked([person]);
    setStickers(false);
    setTimeout(() => input.current?.focus(), 350);
  }, [draft, id]);

  if (moment.isLoading) {
    return (
      <MomentFrame>
        <Spinner style={{ marginTop: 50 }} color={colors.clay} />
      </MomentFrame>
    );
  }

  const data = moment.data?.moment;
  const people = data && me ? mentionPeople(data, me.id) : [];
  const query = people.length ? mentionQuery(body) : null;
  function sendComment() {
    const text = body.trim();
    if (!text) return;
    const mentions = mentionIds(text, picked);
    const replyTo = replyTarget(text, picked);
    comment.mutate(mentions.length || replyTo ? { body: text, mentions, replyTo } : text);
    setBody("");
    setPicked([]);
  }
  if (!data) {
    return (
      <MomentFrame>
        <Text style={{ color: colors.muted, fontSize: 13.5, textAlign: "center", marginTop: 50 }}>
          اللحظة غير موجودة.
        </Text>
      </MomentFrame>
    );
  }

  return (
    <MomentFrame menu={me ? <MomentMenu momentId={data.id} author={data.author} mine={data.author.id === me.id} /> : null}>

      {/*
        حقلُ التعليق **خارج** التمرير ومثبّتٌ في أسفل الشاشة، ويصعد مع
        الكيبورد بارتفاعه (`useKeyboardInset`). كان داخل التمرير تحت البطاقة
        مباشرةً، فيجلس في منتصف الشاشة كأنّ كيبورداً مفتوحاً تحته.
      */}
      <View style={{ flex: 1, paddingBottom: keyboard }}>
      <ScrollView
        onScrollBeginDrag={scrolled}
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ ...listPad.pad, paddingTop: 12, paddingBottom: 24 }}
      >
        {/*
          حشوة الخطّ الزمني نفسها: البطاقة مرسومةٌ على ورقٍ بعمود صورٍ
          وخيط، وبلا حشوةٍ جانبية تلتصق بالحافتين ويمشي العمود خارج
          الخيط — كما كان في ملف الصديق.
        */}
        <View style={{ paddingHorizontal: 20 }}>
          <MomentCard
            moment={data}
            viewerId={me?.id ?? ""}
            isPlus={me?.isPlus ?? false}
            moderate={me?.canModerate ?? false}
            here
          />
        </View>
      </ScrollView>

        {/* قفلُ التعليقات يُغلق الحقلَ في وجه غير صاحبها ويقول ذلك. */}
        {data.commentsLocked && data.author.id !== me?.id ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              paddingTop: 12,
              paddingBottom: Math.max(insets.bottom, 12),
              borderTopWidth: 1,
              // على الأرضية لا على ورق الحقول: في ثيمٍ داكن الأرضية كان شريطاً فاتحاً يذوب فيه حبرُها (القاعدة ٢٦٢).
              backgroundColor: glass ? "transparent" : colors.groundSolid,
              borderTopColor: glass ? "rgba(255,255,255,.14)" : colors.line,
            }}
          >
            <LockIcon size={14} color={glass ? "rgba(255,255,255,.7)" : colors.groundMuted} />
            <Text style={{ color: glass ? "rgba(255,255,255,.7)" : colors.groundMuted, fontSize: 12.5, fontWeight: "600" }}>أقفل صاحبُ اللحظة التعليقات</Text>
          </View>
        ) : (
        <View
          style={{
            gap: 10,
            paddingLeft: 14 + listPad.edge.left,
            paddingRight: 14 + listPad.edge.right,
            paddingTop: 10,
            // والكيبورد مفتوحٌ لا حاجة لهامش الشريط السفليّ: الكيبورد يغطّيه.
            paddingBottom: keyboard ? 10 : Math.max(insets.bottom, 12),
            borderTopWidth: 1,
            // شريطُ التعليق ولوحةُ ملصقاته على الأرضية، فيُقرأ اسمُ المجموعة بحبرها (القاعدة ٢٦٢).
            backgroundColor: glass ? "transparent" : colors.groundSolid,
            borderTopColor: glass ? "rgba(255,255,255,.14)" : colors.line,
          }}
        >
          {query !== null ? (
            <View style={{ marginBottom: 8 }}>
              <MentionPicker
                tone={glass ? "dark" : "light"}
                people={people}
                query={query}
                onPick={(person) => {
                  setBody((text) => insertMention(text, person));
                  setPicked((list) => (list.some((one) => one.id === person.id) ? list : [...list, person]));
                }}
              />
            </View>
          ) : null}
          {DEV_FEATURES ? (
            /*
              شريطٌ واحد كسطر المحادثة (القاعدة ٢٩٥): الحقلُ والملصقاتُ في طرفه والإرسالُ قرصٌ
              صغير داخله — لا ثلاثُ قطعٍ متجاورة.
            */
            <View
              style={{
                flexDirection: "row",
                alignItems: "flex-end",
                minHeight: 44,
                borderRadius: 22,
                borderWidth: 1,
                borderColor: stickers ? colors.clay : colors.line,
                backgroundColor: colors.card,
                paddingRight: 14,
                paddingLeft: 4,
                paddingVertical: 4,
              }}
            >
              <TextInput
                ref={input}
                value={body}
                onChangeText={setBody}
                onFocus={() => setStickers(false)}
                placeholder="اكتب تعليقاً"
                placeholderTextColor={colors.faint}
                maxLength={500}
                multiline
                style={{ flex: 1, minWidth: 0, maxHeight: 110, paddingVertical: 8, fontSize: 13.5, textAlign: "right", color: colors.ink }}
              />
              <Pressable
                accessibilityLabel="الملصقات"
                accessibilityState={{ expanded: stickers }}
                onPress={() => setStickers((v) => !v)}
                hitSlop={4}
                style={{ width: 34, height: 34, alignItems: "center", justifyContent: "center" }}
              >
                <StickerIcon size={19} color={stickers ? colors.clay : colors.muted} />
              </Pressable>
              <Pressable
                accessibilityLabel="أرسل"
                disabled={!body.trim() || comment.isPending}
                onPress={() => {
                  sendComment();
                }}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 17,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: colors.clay,
                  opacity: body.trim() ? 1 : 0.45,
                }}
              >
                {comment.isPending ? (
                  <Spinner size="small" color={colors.onBrand} />
                ) : (
                  <SendIcon size={16} color={colors.onBrand} />
                )}
              </Pressable>
            </View>
          ) : (
          <View style={{ flexDirection: "row", gap: 8 }}>
          <TextInput
            value={body}
            onChangeText={setBody}
            placeholder="اكتب تعليقاً"
            placeholderTextColor={colors.faint}
            style={{
              flex: 1,
              minWidth: 0,
              height: 46,
              borderRadius: 12,
              paddingHorizontal: 14,
              fontSize: 13.5,
              textAlign: "right",
              color: colors.ink,
              backgroundColor: colors.card,
              borderWidth: 1,
              borderColor: colors.line,
            }}
          />
          {DEV_FEATURES ? (
            <Pressable
              accessibilityLabel="الملصقات"
              accessibilityState={{ expanded: stickers }}
              onPress={() => setStickers((v) => !v)}
              style={{
                width: 46,
                height: 46,
                borderRadius: 12,
                alignItems: "center",
                justifyContent: "center",
                borderWidth: 1,
                borderColor: stickers ? colors.clay : colors.line,
                backgroundColor: colors.card,
              }}
            >
              <StickerIcon size={21} color={colors.ink2} />
            </Pressable>
          ) : null}
          <Pressable
            disabled={!body.trim() || comment.isPending}
            onPress={() => {
              sendComment();
            }}
            style={{
              height: 46,
              paddingHorizontal: 16,
              borderRadius: 12,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: colors.clay,
              opacity: body.trim() ? 1 : 0.5,
            }}
          >
            <Text style={{ color: colors.onBrand, fontSize: 13, fontWeight: "700" }}>أرسل</Text>
          </Pressable>
          </View>
          )}
          {DEV_FEATURES && stickers ? (
            <StickerPanel
              tone={glass ? "dark" : "light"}
              isPlus={me?.isPlus ?? false}
              onPick={(stickerId) => {
                setStickers(false);
                comment.mutate({ stickerId });
              }}
            />
          ) : null}
        </View>
        )}
      </View>
    </MomentFrame>
  );
}
