import { Pressable, View } from "react-native";
import { openIn } from "../lib/browse";
import { Text } from "./type";
import { AvatarMenu, type WornItem } from "./avatar-menu";
import { NoteBubble } from "./note-bubble";
import { openNote } from "../lib/status-notes";
import { frameBleed, type Charm, type Frame } from "./avatar";
import { NameTag } from "./name-tag";
import { BackIcon } from "./icons";
import { PulseRing } from "./pulse-ring";
import { MarqueeName } from "./marquee-name";
import { colors } from "../theme/tokens";
import { ar, membership } from "../lib/format";

/** مقاسُ الصورة في رأس الملفّ — «أنا» وملفُّ الصديق سواء. */
export const PROFILE_AVATAR = 104;

/**
 * هويّةُ الملفّ تحت الغلاف (القاعدة ٢٣٣) — **بقرار المالك**، ونسخةٌ واحدة
 * لـ«أنا» وملفّ الصديق: الصورةُ في طرف البداية تعبر حافّةَ الغلاف، والاسمُ
 * ووسمُه بجانبها في الوسط، ثمّ النبذةُ وسطرُ العضويّة بعرض الشاشة.
 * كان الملفّان يرسمان الصورةَ في الوسط بمقاسين (١٠٤ و٧٨) فيُقرآن صفحتين من
 * تطبيقين.
 */
export function ProfileHead({
  name,
  userId,
  isPlus,
  tag,
  handle,
  bio,
  memberNo,
  city,
  since,
  mediaId,
  frame,
  charm,
  frameItem,
  charmItem,
  note,
  onAccounts,
  actions,
  marquee,
  story,
}: {
  /** أقراصُ الأفعال في طرف سطر الاسم — ملفُّ الصديق (القاعدة ٣٢٠). */
  actions?: React.ReactNode;
  /** الاسمُ الطويل ينزلق في مكانه بدل أن يُقصّ (القاعدة ٣٢٢). */
  marquee?: boolean;
  /**
   * قصّتُه على صورته (القاعدة ٣٢٠): الضغطُ يفتحها بدل قائمة الصورة، ودوائرُ تنبض حولها
   * ما دام فيها ما لم يُشاهَد (`fresh`)، وحلقةٌ ساكنة بعدها.
   */
  story?: { fresh: boolean; open: () => void } | null;
  /** سهمٌ على يمين الاسم يفتح نافذةَ الحسابات (القاعدة ٣١٦) — في «أنا» وحدها. */
  onAccounts?: () => void;
  /** النوتُ فوق الصورة (القاعدة ٢٦٩) — ضغطُها يفتحها ويُسمع أغنيتها. */
  note?: { id: string; text: string | null; trackTitle: string | null; trackArtist: string | null; gifId?: string | null; gifW?: number | null; gifH?: number | null } | null;
  name: string;
  /** صاحبُ الملف — لشاراته بجانب اسمه (القاعدة ٥٢٣). */
  userId?: string;
  isPlus: boolean;
  tag?: { name: string; bg: string; fg: string } | null;
  handle?: string | null;
  bio?: string | null;
  memberNo: number;
  city?: string | null;
  /** تاريخُ الانضمام — يُقرأ «لك معانا …» (القاعدة ٧٥). */
  since: string;
  mediaId: string | null;
  frame?: Frame;
  charm?: Charm;
  frameItem: WornItem;
  charmItem: WornItem;
}) {
  const size = PROFILE_AVATAR;
  /*
    سطرُ العضويّة **بقرار المالك**: «عضوية رقم │ المعرّف │ المدينة │ لك معانا»،
    والمعرّفُ فيه لا تحت الاسم. والمعرّفُ لاتينيٌّ داخل سطرٍ عربيّ، فيُعزَل
    (`\u2068…\u2069`) وإلّا جرّ الفاصلَ بعده إلى جهته فاختلّ الترتيب.
  */
  const meta = [
    `عضوية رقم ${ar(memberNo)}`,
    handle ? `\u2068@${handle}\u2069` : null,
    city || null,
    `لك معانا ${membership(since)}`,
  ]
    .filter(Boolean)
    .join("  │  ");
  return (
    <View style={{ paddingHorizontal: 20 }}>
      {/*
        الصورةُ في طرف البداية تعبر حافّةَ الغلاف، والاسمُ بجانبها **تحت** الحافّة
        لا عليها، وكلُّ ما يُقرأ بعده — النبذةُ وسطرُ العضويّة — على الطرف نفسه:
        كان الاسمُ يتوسّط ما بقي من السطر والنبذةُ تتوسّط الشاشة، فيُقرأ كلٌّ في
        جهة، ويلتصق الاسمُ بالغلاف حين يكون تحته معرّف.
      */}
      <View style={{ flexDirection: "row", alignItems: "flex-start", marginTop: -size / 2 }}>
        <View>
          {/* الحلقتان تحت الصورة لا فوقها: التشارمُ يعلو الحلقةَ ولا تحجبه (القاعدة ٥٩). */}
          {story?.fresh ? <PulseRing size={size} /> : null}
          {story && !story.fresh ? (
            <View pointerEvents="none" style={{ position: "absolute", left: -4, top: -4, width: size + 8, height: size + 8, borderRadius: size, borderWidth: 2, borderColor: colors.groundInk, opacity: 0.35 }} />
          ) : null}
          <AvatarMenu
            name={name}
            size={size}
            mediaId={mediaId}
            frame={frame}
            charm={charm}
            frameItem={frameItem}
            charmItem={charmItem}
          />
          {story ? (
            <Pressable
              accessibilityLabel={`قصة ${name}`}
              onPress={story.open}
              style={{ position: "absolute", left: 0, top: 0, width: size, height: size, borderRadius: size / 2, zIndex: 2 }}
            />
          ) : null}
          {note ? (
            <Pressable
              accessibilityLabel="النوت"
              onPress={() => openNote(note.id)}
              style={{ position: "absolute", bottom: size - 6, left: -30, right: -30, alignItems: "center", zIndex: 3 }}
            >
              <NoteBubble text={note.text} trackTitle={note.trackTitle} trackArtist={note.trackArtist} gif={note.gifId ? { id: note.gifId, w: note.gifW, h: note.gifH } : null} />
            </Pressable>
          ) : null}
        </View>
        {/* التشارم تتدلّى من ركن الصورة نحو الاسم (القاعدة ٥٩): مسافةٌ تتّسع لها. */}
        <View style={{ flex: 1, minWidth: 0, alignItems: "flex-start", paddingRight: 34, paddingLeft: actions ? 8 : 0, marginTop: size / 2 + 10 }}>
          <Pressable
            disabled={!onAccounts}
            onPress={onAccounts}
            accessibilityLabel={onAccounts ? "الحسابات" : undefined}
            hitSlop={8}
            style={{ flexDirection: "row", alignItems: "center", gap: 8, maxWidth: "100%" }}
          >
            {onAccounts ? (
              <View style={{ transform: [{ rotate: "-90deg" }] }}>
                <BackIcon size={16} color={colors.groundInk} />
              </View>
            ) : null}
            {actions || marquee ? (
              // أقراصٌ في طرف السطر: الاسمُ الطويل ينزلق في مكانه لا يُقصّ (القاعدة ٣٢٢).
              <MarqueeName name={name} style={{ color: colors.groundInk, fontSize: 20, fontWeight: "700", writingDirection: "auto" }} />
            ) : (
            <Text
              numberOfLines={1}
              style={{ color: colors.groundInk, fontSize: 20, fontWeight: "700", flexShrink: 1, writingDirection: "auto" }}
            >
              {name}
            </Text>
            )}
            <NameTag isPlus={isPlus} tag={tag} size={12} userId={userId} />
          </Pressable>
        </View>
        {actions ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: size / 2 + 6 }}>{actions}</View>
        ) : null}
      </View>

      {/* ما يخرج من الإطار تحت الصورة لا يلتصق بما بعده. */}
      <View style={{ alignItems: "flex-start", marginTop: 12 + frameBleed(size, frame) }}>
        {bio ? (
          <Text style={{ color: colors.groundInk, fontSize: 13.5, textAlign: "right", lineHeight: 22, writingDirection: "auto" }}>
            {/* الرابطُ في النبذة يُضغط ويُفتح في المتصفّح المدمج (القاعدتان ٦٢ و٥٣٣). */}
            {splitUrls(bio).map((part, index) =>
              part.url ? (
                <Text
                  key={index}
                  suppressHighlighting
                  onPress={() => void openIn(part.url as string)}
                  style={{ color: colors.clayInk, textDecorationLine: "underline", writingDirection: "ltr" }}
                >
                  {part.text}
                </Text>
              ) : (
                <Text key={index}>{part.text}</Text>
              ),
            )}
          </Text>
        ) : null}
        <Text style={{ color: colors.groundInk, fontSize: 11.5, marginTop: bio ? 6 : 0, textAlign: "right" }}>{meta}</Text>
      </View>
    </View>
  );
}

/** يقسم النصَّ إلى قطعٍ، والروابطُ (http/https أو www.) قطعٌ تُضغط. */
export function splitUrls(text: string): { text: string; url: string | null }[] {
  const parts: { text: string; url: string | null }[] = [];
  const pattern = /(https?:\/\/[^\s]+|www\.[^\s]+)/gi;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const at = match.index ?? 0;
    // علامةُ ترقيمٍ في آخر الرابط ليست منه.
    const raw = match[0].replace(/[).,،!؟?]+$/, "");
    if (at > last) parts.push({ text: text.slice(last, at), url: null });
    parts.push({ text: raw, url: raw.startsWith("www.") ? `https://${raw}` : raw });
    last = at + raw.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), url: null });
  return parts;
}
