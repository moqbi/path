import { useEffect, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { router } from "expo-router";
import { create } from "zustand";
import { Text } from "./type";
import { MediaImage } from "./media-image";
import { Spinner } from "./spinner";
import { api } from "../lib/api";
import { openIn } from "../lib/browse";
import { colors } from "../theme/tokens";

type Card = { id: string; cardTitle: string; cardBody: string; mediaId: string | null; momentId?: string | null; link?: string | null; article?: { title: string; url: string } | null };

/**
 * زرُّ النافذة يفتح شاشةً في التطبيق (القاعدة ٤٠٨) — قائمةٌ مغلقة يكتبها الخادم، فما لا
 * يُعرف هنا لا يُرسم زرّاً، ولا متصفّح.
 */
const SCREENS: Record<string, { href: "/subscribe" | "/coins" | "/(tabs)/store"; label: string }> = {
  plus: { href: "/subscribe", label: "اشترك في آثار+" },
  coins: { href: "/coins", label: "اشحن نقاطك" },
  store: { href: "/(tabs)/store", label: "افتح المتجر" },
};

const useOpenBroadcast = create<{ id: string | null }>(() => ({ id: null }));
/** يفتح بطاقةَ تنبيه المشرف بمعرّفه — من ضغطة التنبيه في الجذر (القاعدة ٣٦٣). */
export const openBroadcast = (id: string | null) => useOpenBroadcast.setState({ id });

/**
 * بطاقةُ تنبيه المشرف (القاعدة ٣٦٣) — **بقرار المالك**، بهيئة بطاقة إعلان الصنف
 * (القاعدة ٢٦٧): الصورةُ بنسبتها، ثمّ «من آثار»، فالعبارة، فالنصّ، و«إغلاق».
 * **طبقةٌ في الجذر لا `Modal`** (القاعدة ١٧٣). والنصُّ الطويل يُمرَّر داخلها.
 */
export function BroadcastCard() {
  const id = useOpenBroadcast((state) => state.id);
  const [card, setCard] = useState<Card | null>(null);
  const [failed, setFailed] = useState(false);
  const [ratio, setRatio] = useState<number | null>(null);

  useEffect(() => {
    setCard(null);
    setFailed(false);
    setRatio(null);
    if (!id) return;
    let live = true;
    api<{ card: Card }>(`/v1/broadcasts/${id}`)
      .then((row) => live && setCard(row.card))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [id]);

  if (!id) return null;
  const close = () => openBroadcast(null);

  return (
    <View
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 60,
        elevation: 60,
        backgroundColor: "rgba(14,26,36,.55)",
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 28,
        paddingVertical: 60,
      }}
    >
      <Pressable accessibilityLabel="إغلاق" onPress={close} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} />
      <View style={{ width: "100%", maxWidth: 340, maxHeight: "100%", borderRadius: 24, backgroundColor: colors.card, overflow: "hidden" }}>
        {!card ? (
          <View style={{ height: 180, alignItems: "center", justifyContent: "center", gap: 10 }}>
            {failed ? (
              <Text style={{ color: colors.muted, fontSize: 13.5 }}>تعذّر فتح التنبيه</Text>
            ) : (
              <Spinner color={colors.clay} />
            )}
          </View>
        ) : (
          <ScrollView bounces={false} contentContainerStyle={{ flexGrow: 0 }}>
            {card.mediaId ? (
              <View style={{ aspectRatio: shape(ratio), backgroundColor: colors.paper }}>
                {/* ما زاد عن حدَّي النسبة تملؤه نسخةٌ مغبّشة (القاعدة ٢٨٥). */}
                <MediaImage size={160} mediaId={card.mediaId} blurRadius={18} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} />
                <MediaImage
                  mediaId={card.mediaId}
                  style={{ width: "100%", height: "100%" }}
                  resizeMode="contain"
                  onSize={(width, height) => setRatio(width / height)}
                />
              </View>
            ) : null}
            <View style={{ padding: 22, gap: 6 }}>
              <Text style={{ color: colors.clayInk, fontSize: 11.5, fontWeight: "700" }}>من آثار</Text>
              <Text style={{ color: colors.ink, fontSize: 19, fontWeight: "700", writingDirection: "auto" }}>{card.cardTitle}</Text>
              <Text style={{ color: colors.ink2, fontSize: 14, lineHeight: 24, writingDirection: "auto" }}>{card.cardBody}</Text>
            </View>
          </ScrollView>
        )}
        {/* «عرض التفاصيل» (القاعدة ٣٩٠): لحظةٌ اختارها المشرف — والخادمُ يرسلها لمن يراها وحده. */}
        {card?.link && SCREENS[card.link] ? (
          <Pressable
            onPress={() => {
              const screen = SCREENS[card.link!];
              close();
              router.push(screen.href as never);
            }}
            style={{ marginHorizontal: 18, marginBottom: 14, height: 46, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.clay }}
          >
            <Text style={{ color: colors.onBrand, fontSize: 14.5, fontWeight: "700" }}>{SCREENS[card.link].label}</Text>
          </Pressable>
        ) : null}
        {/* مقالُ المدونة (القاعدة ٤٩٠): يُفتح في المتصفّح المدمج (القاعدة ٦٢) — الموقعُ لا التطبيق. */}
        {card?.article ? (
          <Pressable
            onPress={() => {
              const url = card.article!.url;
              close();
              void openIn(url);
            }}
            style={{ marginHorizontal: 18, marginBottom: 14, height: 46, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.clay }}
          >
            <Text style={{ color: colors.onBrand, fontSize: 14.5, fontWeight: "700" }}>اقرأ المقال</Text>
          </Pressable>
        ) : null}
        {card?.momentId ? (
          <Pressable
            onPress={() => {
              const target = card.momentId;
              close();
              router.push(`/m/${target}`);
            }}
            style={{ marginHorizontal: 18, marginBottom: 14, height: 46, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.clay }}
          >
            <Text style={{ color: colors.onBrand, fontSize: 14.5, fontWeight: "700" }}>عرض التفاصيل</Text>
          </Pressable>
        ) : null}
        <Pressable onPress={close} style={{ height: 50, alignItems: "center", justifyContent: "center", borderTopWidth: 1, borderTopColor: colors.line }}>
          <Text style={{ color: colors.muted, fontSize: 14, fontWeight: "600" }}>إغلاق</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** نسبةُ صندوق الصورة: نسبتُها هي، بين طوليّةٍ لا تتجاوز الشاشة وعرضيّةٍ لا تصير شريطاً. */
function shape(ratio: number | null) {
  if (!ratio) return 340 / 260;
  return Math.min(2, Math.max(0.7, ratio));
}
