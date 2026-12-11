import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { Text } from "./type";
import { Avatar } from "./avatar";
import { MediaImage } from "./media-image";
import { go } from "../lib/pane";
import { colors } from "../theme/tokens";

/**
 * لحظةٌ شاركها صديقٌ في المحادثة (القاعدة ٥٤٦): صاحبُها، وصورتُها أو سطرُها، والضغطُ يفتحها.
 * والمعاينةُ يبنيها الخادمُ لكلّ قارئٍ بشروطه — لحظةٌ لم يعد يراها تُقال «غير متاحة».
 */
export type SharedPreview =
  | {
      id: string;
      kind: string;
      text: string | null;
      mediaId: string | null;
      musicTitle: string | null;
      placeName: string | null;
      author: { id: string; name: string; avatarMediaId: string | null };
      hidden?: undefined;
    }
  | { id: string; hidden: true };

/** نصُّ الرسالة حين لا كلمةَ مع اللحظة — النسخُ القديمة تقرؤه وحده، وهنا لا يُكرَّر. */
export const SHARE_DEFAULT = "شاركك لحظة";

export function SharedMoment({ moment, onLongPress }: { moment: SharedPreview; onLongPress?: () => void }) {
  const router = useRouter();
  if (moment.hidden) {
    return (
      <View style={{ width: 240, borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, padding: 14 }}>
        <Text style={{ color: colors.muted, fontSize: 13, textAlign: "center" }}>اللحظة غير متاحة</Text>
      </View>
    );
  }
  const line = moment.text ?? (moment.musicTitle ? `يسمع «${moment.musicTitle}»` : moment.placeName ? `في ${moment.placeName}` : null);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`لحظة ${moment.author.name}`}
      onPress={() => go(router, `/m/${moment.id}` as never)}
      onLongPress={onLongPress}
      style={({ pressed }) => ({
        width: 240,
        borderRadius: 16,
        overflow: "hidden",
        borderWidth: 1,
        borderColor: colors.line,
        backgroundColor: colors.card,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, padding: 10 }}>
        <Avatar name={moment.author.name} mediaId={moment.author.avatarMediaId} size={26} />
        <Text numberOfLines={1} style={{ flex: 1, color: colors.ink, fontSize: 13, fontWeight: "700" }}>
          {moment.author.name}
        </Text>
      </View>
      {moment.mediaId ? <MediaImage mediaId={moment.mediaId} size={240} style={{ width: 240, height: 240 }} /> : null}
      {line ? (
        <Text numberOfLines={3} style={{ color: colors.ink2, fontSize: 13.5, lineHeight: 22, paddingHorizontal: 12, paddingVertical: 10 }}>
          {line}
        </Text>
      ) : null}
    </Pressable>
  );
}
