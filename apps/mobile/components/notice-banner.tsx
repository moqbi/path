import { useEffect } from "react";
import { Pressable, View } from "react-native";
import { create } from "zustand";
import { Text } from "./type";
import { CloseIcon } from "./icons";
import { useNotices } from "../lib/notices";
import { getItem, setItem } from "../lib/store";

/**
 * شريطُ التنبيه تحت رأس التبويب (القاعدة ٥٣٢): نصُّه ولوناه من اللوحة، ويبقى حتى يُطفأ هناك
 * — **أو يُغلقه صاحبُ الجهاز بـ×** (القاعدة ٥٤٦، بقرار المالك). والإغلاقُ لهذه الرسالة بعينها:
 * يُحفظ بصمةُ نصّها، فرسالةٌ جديدةٌ من اللوحة تظهر من جديد.
 */
const KEY = "athr.banner.closed";

/** بصمةٌ قصيرة للنصّ — مفتاحُ المخزن الآمن لا يحمل العربيّة، والقيمةُ تحملها لكنّ البصمةَ أقصر. */
function mark(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return String(h >>> 0);
}

const useClosed = create<{ closed: string | null; read: boolean }>(() => ({ closed: null, read: false }));

export function NoticeBanner() {
  const banner = useNotices().data?.banner;
  const { closed, read } = useClosed();
  useEffect(() => {
    if (read) return;
    void getItem(KEY)
      .catch(() => null)
      .then((value) => useClosed.setState({ closed: value ?? null, read: true }));
  }, [read]);
  if (!banner || !read) return null;
  const id = mark(banner.text);
  if (closed === id) return null;
  return (
    <View style={{ backgroundColor: banner.bg, paddingStart: 16, paddingEnd: 6, paddingVertical: 6, flexDirection: "row", alignItems: "center", gap: 4 }}>
      <Text style={{ flex: 1, color: banner.fg, fontSize: 13, fontWeight: "700", textAlign: "center", lineHeight: 20, paddingVertical: 3 }}>
        {banner.text}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="إخفاء التنبيه"
        hitSlop={8}
        onPress={() => {
          useClosed.setState({ closed: id });
          void setItem(KEY, id).catch(() => undefined);
        }}
        style={{ width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" }}
      >
        <CloseIcon size={16} color={banner.fg} />
      </Pressable>
    </View>
  );
}
