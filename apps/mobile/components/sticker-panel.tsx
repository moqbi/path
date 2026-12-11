import { Spinner } from "./spinner";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { Text } from "./type";
import { MediaImage } from "./media-image";
import { RtlStrip } from "./rtl-strip";
import { useSheetScroll } from "./glass-sheet";
import { LockIcon, SparkIcon, StoreIcon } from "./icons";
import { useStickers } from "../lib/stickers";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { ar } from "../lib/format";
import { colors } from "../theme/tokens";

/** صفّان بأربعة يُريان، وما زاد يُمرَّر إلى أسفل (القاعدة ٥٢١). */
const COLUMNS = 4;
const CELL = 74;
const HEAD = 28;
const GRID = CELL * 2 + 10;
const TABS = 50;

/** قفلُ المجموعة: «plus» مع آثار+ لغير مشترك، و«buy» مدفوعةٌ لم تُشترَ. */
type Lock = "plus" | "buy" | null;

type Pack = {
  id: string;
  name: string;
  price: number;
  owned: boolean;
  lock: Lock;
  stickers: { id: string; mediaId: string }[];
};

/**
 * لوحةُ الملصقات تحت حقل الكتابة (القاعدة ٢٩١).
 *
 * **مجموعةٌ واحدةٌ ظاهرة، وتبويباتُ المجموعات في أسفلها** (القاعدة ٥٢١) — **بقرار المالك**، ونقضاً
 * لتقليب الصفحات بالسحب: لكلّ مجموعةٍ قرصٌ برسم أحد ملصقاتها لا باسمها، والضغطُ ينقل إليها،
 * وملصقاتُها شبكةٌ تُمرَّر إلى أسفل. كانت القائمةُ الأفقيّة تُفتح في جذرٍ من اليمين على إزاحةٍ لا
 * شيءَ فيها (القاعدة ٤٣٣) — فتظهر الملصقاتُ في أوّل فتحٍ وتغيب في الثاني.
 * والضغطةُ على ملصقٍ ترسله في الحال.
 *
 * والقفلُ لكلّ مجموعةٍ لا للّوحة (القاعدة ٢٩٤): مجموعةٌ مع آثار+ تُرسم لغير المشترك خلف حجابٍ
 * بزرِّ اشتراك، ومدفوعةٌ خلف حجابٍ بسعرها وزرِّ شرائها. والخادمُ يردّ الإرسال (`assertSticker`)،
 * فالحجابُ دعوةٌ لا حارس.
 */
export function StickerPanel({
  tone,
  isPlus,
  onPick,
  onLeave,
}: {
  /** «dark» في نافذة التفاعل الزجاجيّة، و«light» على ورق الشاشات. */
  tone: "dark" | "light";
  isPlus: boolean;
  onPick: (stickerId: string) => void;
  /** يُنادى قبل الذهاب إلى صفحة الاشتراك — لنافذةٍ تُغلق نفسها. */
  onLeave?: () => void;
}) {
  const router = useRouter();
  const client = useQueryClient();
  const coins = useSession((state) => state.me?.coins ?? 0);
  const refreshSession = useSession((state) => state.refresh);
  const stickers = useStickers(true);
  const [width, setWidth] = useState(0);
  const [packId, setPackId] = useState<string | null>(null);
  const [buying, setBuying] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ packId: string; text: string } | null>(null);
  const onScroll = useSheetScroll("stickers");

  const buy = async (id: string) => {
    if (buying) return;
    setBuying(id);
    setProblem(null);
    try {
      await api(`/v1/stickers/packs/${id}/buy`, { method: "POST" });
      // الرصيدُ من الجلسة والملكيّةُ من القائمة — كلاهما تغيّر.
      await Promise.all([client.invalidateQueries({ queryKey: ["stickers"] }), refreshSession()]);
    } catch (error) {
      setProblem({ packId: id, text: error instanceof Error ? error.message : "تعذّر الشراء" });
    } finally {
      setBuying(null);
    }
  };

  const leave = (to: string) => {
    onLeave?.();
    router.push(to as never);
  };

  const packs = useMemo<Pack[]>(
    () =>
      (stickers.data?.packs ?? [])
        .filter((pack) => pack.stickers.length > 0)
        .map((pack) => {
          const price = pack.priceCoins ?? 0;
          const owned = pack.owned ?? false;
          return {
            id: pack.id,
            name: pack.name,
            price,
            owned,
            lock: owned ? null : price > 0 ? "buy" : isPlus ? null : "plus",
            stickers: pack.stickers,
          };
        }),
    [stickers.data, isPlus],
  );

  // المختارةُ ما ضُغط تبويبُها، وإلّا أوّلُ مجموعةٍ مفتوحة، وإلّا الأولى.
  const pack = packs.find((one) => one.id === packId) ?? packs.find((one) => !one.lock) ?? packs[0];

  // على الورق اللوحةُ على الأرضية لا في بطاقة، فحبرُها حبرُ الأرضية (القاعدة ٢٦٢).
  const ink = tone === "dark" ? "#fff" : colors.groundInk;
  const soft = tone === "dark" ? "rgba(255,255,255,.55)" : colors.groundMuted;
  const cell = tone === "dark" ? "rgba(255,255,255,.06)" : colors.paper;
  const tabBg = tone === "dark" ? "rgba(255,255,255,.08)" : colors.paper;
  const height = HEAD + GRID + (packs.length > 1 ? TABS : 0);

  return (
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ height }}>
      {stickers.isLoading ? (
        <Spinner style={{ marginTop: 40 }} color={soft} />
      ) : !pack ? (
        <Text style={{ color: soft, fontSize: 12.5, textAlign: "center", marginTop: 50 }}>ما فيه ملصقات بعد</Text>
      ) : (
        <>
          <PackHead pack={pack} ink={ink} soft={soft} />
          <View style={{ height: GRID, borderRadius: 14, overflow: "hidden" }}>
            <ScrollView
              key={pack.id}
              nestedScrollEnabled
              showsVerticalScrollIndicator={false}
              onScroll={onScroll}
              scrollEventThrottle={16}
              scrollEnabled={!pack.lock}
              contentContainerStyle={{ flexDirection: "row", flexWrap: "wrap", rowGap: 10 }}
            >
              {width > 0
                ? pack.stickers.map((sticker) => (
                    <Pressable
                      key={sticker.id}
                      accessibilityLabel="أرسل الملصق"
                      disabled={pack.lock !== null}
                      onPress={() => onPick(sticker.id)}
                      style={({ pressed }) => ({
                        width: width / COLUMNS,
                        height: CELL,
                        alignItems: "center",
                        justifyContent: "center",
                        transform: [{ scale: pressed ? 0.9 : 1 }],
                      })}
                    >
                      <View style={{ width: CELL - 6, height: CELL - 6, borderRadius: 14, backgroundColor: cell, alignItems: "center", justifyContent: "center" }}>
                        <MediaImage mediaId={sticker.mediaId} resizeMode="contain" style={{ width: CELL - 14, height: CELL - 14 }} />
                      </View>
                    </Pressable>
                  ))
                : null}
            </ScrollView>
            {pack.lock ? (
              <PackLock
                pack={pack}
                coins={coins}
                busy={buying === pack.id}
                problem={problem?.packId === pack.id ? problem.text : null}
                onBuy={() => buy(pack.id)}
                onPlus={() => leave("/subscribe")}
                onTopUp={() => leave("/coins")}
              />
            ) : null}
          </View>

          {/* تبويبٌ لكلّ مجموعة برسم أوّل ملصقٍ فيها — من اليمين (القاعدة ٤٣٣) — وفي طرفها سلّةُ المتجر
              تفتحه على شريحة الملصقات (القاعدة ٥٦٢). */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <RtlStrip style={{ height: TABS, flex: 1 }} contentContainerStyle={{ alignItems: "center", gap: 8, paddingHorizontal: 4 }}>
                {packs.map((one) => {
                  const on = one.id === pack.id;
                  return (
                    <Pressable
                      key={one.id}
                      accessibilityLabel={`مجموعة ${one.name}`}
                      accessibilityState={{ selected: on }}
                      onPress={() => setPackId(one.id)}
                      style={{
                        width: 42,
                        height: 42,
                        borderRadius: 12,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: on ? "rgba(255,122,90,.18)" : tabBg,
                        borderWidth: on ? 1.5 : 0,
                        borderColor: colors.clay,
                      }}
                    >
                      <MediaImage mediaId={one.stickers[0].mediaId} resizeMode="contain" style={{ width: 30, height: 30, opacity: one.lock ? 0.55 : 1 }} />
                      {one.lock ? (
                        <View style={{ position: "absolute", bottom: 2, left: 2, width: 14, height: 14, borderRadius: 7, backgroundColor: "rgba(10,18,26,.85)", alignItems: "center", justifyContent: "center" }}>
                          <LockIcon size={8} color="#fff" />
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </RtlStrip>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="متجر الملصقات"
              onPress={() => leave("/(tabs)/store?tab=kind:STICKER")}
              style={({ pressed }) => ({
                width: 42,
                height: 42,
                borderRadius: 12,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: colors.clay,
                opacity: pressed ? 0.8 : 1,
              })}
            >
              <StoreIcon size={20} color={colors.onBrand} />
            </Pressable>
          </View>
        </>
      )}
    </View>
  );
}

/** رأسُ المجموعة: اسمُها في الوسط، والسعرُ أو «مملوكة» في طرف. */
function PackHead({ pack, ink, soft }: { pack: Pack; ink: string; soft: string }) {
  return (
    <View style={{ height: HEAD, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 4 }}>
      <View style={{ flex: 1 }} />
      <Text numberOfLines={1} style={{ flexShrink: 1, color: ink, fontSize: 13, fontWeight: "700", textAlign: "center" }}>
        {pack.name}
      </Text>
      <View style={{ flex: 1, flexDirection: "row", justifyContent: "flex-end" }}>
        {pack.price > 0 || pack.owned ? (
          <Text style={{ color: pack.owned ? soft : colors.clay, fontSize: 11, fontWeight: "700" }}>
            {pack.owned ? "مملوكة" : `${ar(pack.price)} نقطة`}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** حجابُ المجموعة المقفولة: اشتراكٌ لما مع آثار+، وشراءٌ بسعرها لما يُشترى. */
function PackLock({
  pack: page,
  coins,
  busy,
  problem,
  onBuy,
  onPlus,
  onTopUp,
}: {
  pack: Pack;
  coins: number;
  busy: boolean;
  problem: string | null;
  onBuy: () => void;
  onPlus: () => void;
  onTopUp: () => void;
}) {
  // النقصُ يُقال قبل الضغط (القاعدة ٩٣ب): من يرى «لا يكفي» لا يضغط ليُقال له.
  const short = page.lock === "buy" && coins < page.price;
  const button = (label: string, onPress: () => void, color: string, icon?: React.ReactNode) => (
    <Pressable
      onPress={onPress}
      disabled={busy}
      style={{ flexDirection: "row", alignItems: "center", gap: 6, height: 38, paddingHorizontal: 18, borderRadius: 19, backgroundColor: color, opacity: busy ? 0.7 : 1 }}
    >
      {busy ? <Spinner size="small" color="#fff" /> : icon}
      <Text style={{ color: "#fff", fontSize: 13, fontWeight: "800" }}>{label}</Text>
    </Pressable>
  );
  return (
    <View
      style={{
        position: "absolute",
        // على الصفحة كلّها برأسها — **بقرار المالك** — واسمُ المجموعة يُكتب فيه.
        top: 0,
        bottom: 0,
        left: 0,
        right: 0,
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        paddingHorizontal: 16,
        backgroundColor: "rgba(10,18,26,.82)",
        borderRadius: 14,
      }}
    >
      <LockIcon size={24} color="#fff" />
      <Text numberOfLines={1} style={{ color: "rgba(255,255,255,.7)", fontSize: 12, fontWeight: "700" }}>
        {page.name}
      </Text>
      {page.lock === "plus" ? (
        <>
          <Text style={{ color: "#fff", fontSize: 13.5, fontWeight: "700" }}>مع اشتراك آثار+</Text>
          {button("اشترك في آثار+", onPlus, colors.gold, <SparkIcon size={15} color="#fff" />)}
        </>
      ) : (
        <>
          <Text style={{ color: "#fff", fontSize: 13.5, fontWeight: "700", textAlign: "center" }}>
            {short ? `تحتاج ${ar(page.price)} نقطة — رصيدك ${ar(coins)}` : "تشتريها مرّة وتبقى لك"}
          </Text>
          {short
            ? button("اشحن نقاطك", onTopUp, colors.gold)
            : button(`اشترِها بـ${ar(page.price)} نقطة`, onBuy, colors.clay)}
          {problem ? <Text style={{ color: "#FFB4A2", fontSize: 12 }}>{problem}</Text> : null}
        </>
      )}
    </View>
  );
}

/** الملصقُ في تعليقٍ أو رسالة: رسمُه وحده بلا فقاعة. */
export function StickerImage({ mediaId, size = 112 }: { mediaId: string; size?: number }) {
  return <MediaImage mediaId={mediaId} resizeMode="contain" style={{ width: size, height: size }} />;
}
