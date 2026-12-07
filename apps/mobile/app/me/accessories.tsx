import { Spinner } from "../../components/spinner";
import { useEffect, useMemo, useState } from "react";
import { View, Pressable, ScrollView } from "react-native";
import { Text } from "../../components/type";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ScreenHeader } from "../../components/screen-header";
import { MediaImage } from "../../components/media-image";
import { FilledImage } from "../../components/store-grid";
import { Avatar, firstColor } from "../../components/avatar";
import { CheckIcon, HistoryIcon, StoreIcon } from "../../components/icons";
import { api } from "../../lib/api";
import { leftUntil } from "../../lib/format";
import { useGrid } from "../../lib/pane";
import { keys, useStore } from "../../lib/queries";
import { useSession } from "../../lib/session";
import { colors } from "../../theme/tokens";

export type Kind = "FRAME" | "BACKGROUND" | "THEME" | "CHARM" | "GALLERY" | "BOOK";

export type Owned = {
  id: string;
  name: string;
  spec: string;
  kind: Kind;
  mediaId: string | null;
  /** صورةُ الإعلان: الثيمُ يُرى بها كما في المتجر (القاعدة ٢٨٤). */
  promoMediaId?: string | null;
  /** اتّساعُ فراغ الإطار الأوسط: الوجه يجلس فيه لا في مربّع الرسم. */
  frameHole?: number | null;
  fit?: string | null;
};

type Row = {
  item: Owned;
  expiresAt: string | null;
  giftedBy: { id: string; name: string } | null;
};

/**
 * التصنيفاتُ الخمس في الإكسسوارات وسجلّها — **بقرار المالك**: المعرضُ وحده والكتابُ
 * وحده، والثيمُ القديم («الخلفية») مع الثيمات. وكلٌّ معه شريحتُه في المتجر.
 */
export const TABS = [
  { key: "frames", name: "الإطارات", kinds: ["FRAME"], store: "kind:FRAME", empty: "ما عندك إطارات بعد." },
  { key: "charms", name: "التشارمز", kinds: ["CHARM"], store: "kind:CHARM", empty: "ما عندك تشارمز بعد." },
  { key: "themes", name: "الثيمات", kinds: ["THEME", "BACKGROUND"], store: "kind:THEME", empty: "ما عندك ثيمات بعد." },
  { key: "halls", name: "المعرض", kinds: ["GALLERY"], store: "kind:GALLERY", empty: "ما عندك أثواب للمعرض بعد." },
  { key: "books", name: "الكتاب", kinds: ["BOOK"], store: "kind:BOOK", empty: "ما عندك تصاميم للكتاب بعد." },
] as const;
export type TabKey = (typeof TABS)[number]["key"];

/**
 * الإكسسوارات: ما تملكه يُلبَس من ملفك، لا من المتجر (القاعدة ٤١).
 *
 * **معاينةٌ مباشرة** — بقرار المالك: الضغطةُ تختار فتُرى على صورتك قبل أن
 * تُلبَس، والفعلُ زرٌّ تحت المعاينة. وفوقها سجلُّ ما ملكته، وتحتها بابُ المتجر.
 */
export default function Accessories() {
  const me = useSession((state) => state.me);
  const refresh = useSession((state) => state.refresh);
  const client = useQueryClient();
  const router = useRouter();
  const [tab, setTab] = useState<TabKey>("frames");
  const [picked, setPicked] = useState<string | null>(null);

  const mine = useQuery({
    queryKey: ["store", "mine"],
    queryFn: () => api<{ items: Row[] }>("/v1/store/mine"),
  });

  const after = async () => {
    await refresh();
    await client.invalidateQueries({ queryKey: keys.store });
    await client.invalidateQueries({ queryKey: keys.me });
  };

  const wear = useMutation({
    mutationFn: (id: string) => api(`/v1/store/${id}/equip`, { method: "POST" }),
    onSuccess: after,
  });
  const strip = useMutation({
    mutationFn: (kind: "FRAME" | "BACKGROUND" | "CHARM" | "GALLERY") =>
      api("/v1/store/unequip", { method: "POST", body: JSON.stringify({ kind }) }),
    onSuccess: after,
  });

  // ثوبُ القاعة الملبوس من المتجر نفسه (القاعدة ٣٤٨): الجلسةُ لا تحمله، فلا تُثقَل لأجل شاشةٍ واحدة.
  const hall = useStore().data?.equipped.hall ?? null;
  const rows = mine.data?.items ?? [];
  const current = TABS.find((one) => one.key === tab)!;
  const list = rows.filter((row) => (current.kinds as readonly string[]).includes(row.item.kind));

  const wornOf = (kind: Kind): string | null =>
    kind === "FRAME"
      ? me?.frame?.id ?? null
      : kind === "CHARM"
        ? me?.charm?.id ?? null
        : kind === "GALLERY"
          ? hall
          : kind === "BOOK"
            ? null
            : me?.background?.id ?? null;

  // المختارُ في التبويب: ما ضُغط، وإلّا الملبوس، وإلّا أوّلُها.
  const chosen = useMemo(() => {
    const byPick = list.find((row) => row.item.id === picked);
    if (byPick) return byPick;
    return list.find((row) => wornOf(row.item.kind) === row.item.id) ?? list[0] ?? null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, picked, me, hall]);

  useEffect(() => setPicked(null), [tab]);

  const on = chosen ? wornOf(chosen.item.kind) === chosen.item.id : false;
  const busy = wear.isPending || strip.isPending;

  const act = () => {
    if (!chosen) return;
    const item = chosen.item;
    if (item.kind === "BOOK") {
      router.push(`/me/book-studio?year=${new Date().getFullYear()}` as never);
      return;
    }
    if (on) {
      strip.mutate(item.kind === "FRAME" ? "FRAME" : item.kind === "CHARM" ? "CHARM" : item.kind === "GALLERY" ? "GALLERY" : "BACKGROUND");
      return;
    }
    wear.mutate(item.id);
  };

  // المعاينة: الإطارُ والتشارم على صورتك — المختارُ مكانَ ما تلبسه من نوعه.
  const previewFrame = tab === "frames" ? chosen?.item ?? null : me?.frame ?? null;
  const previewCharm = tab === "charms" ? chosen?.item ?? null : me?.charm ?? null;

  return (
    <SafeAreaView edges={[]} style={{ flex: 1, backgroundColor: colors.ground }}>
      <ScreenHeader
        title="إكسسواراتي"
        back="/me"
        right={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="سجل الإكسسوارات"
            hitSlop={8}
            onPress={() => router.push(`/me/accessory-history?tab=${tab}` as never)}
            style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: colors.chrome2 }}
          >
            <HistoryIcon size={20} color={colors.chromeInk} />
          </Pressable>
        }
      />

      <ScrollView contentContainerStyle={{ paddingBottom: 40, direction: "rtl" }}>
        {/* المعاينة المباشرة */}
        <View style={{ alignItems: "center", paddingTop: 26, paddingBottom: 18, paddingHorizontal: 20, gap: 12 }}>
          {tab === "frames" || tab === "charms" ? (
            <View style={{ height: 176, justifyContent: "center" }}>
              <Avatar
                name={me?.name ?? ""}
                mediaId={me?.avatarMediaId ?? null}
                size={150}
                frame={previewFrame}
                charm={previewCharm}
              />
            </View>
          ) : chosen ? (
            <View style={{ width: "100%", maxWidth: 320 }}>
              <Art item={chosen.item} big />
            </View>
          ) : (
            <View style={{ height: 176 }} />
          )}

          {chosen ? (
            <View style={{ alignItems: "center", gap: 3 }}>
              <Text style={{ color: colors.groundInk, fontSize: 15, fontWeight: "700" }}>{chosen.item.name}</Text>
              <Text style={{ color: colors.groundInk, fontSize: 11.5, opacity: 0.75 }}>
                {[chosen.giftedBy ? `هدية من ${chosen.giftedBy.name}` : null, chosen.expiresAt ? leftUntil(chosen.expiresAt) : "متاح للأبد"]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
            </View>
          ) : null}

          {chosen ? (
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={act}
              style={{
                minWidth: 170,
                height: 44,
                borderRadius: 22,
                paddingHorizontal: 22,
                flexDirection: "row",
                gap: 6,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: on ? colors.card : colors.clay,
                borderWidth: on ? 1 : 0,
                borderColor: colors.line,
                opacity: busy ? 0.6 : 1,
              }}
            >
              {busy ? (
                <Spinner size="small" color={on ? colors.clay : colors.onBrand} />
              ) : (
                <>
                  {on ? <CheckIcon size={14} color={colors.clay} /> : null}
                  <Text style={{ color: on ? colors.ink : colors.onBrand, fontSize: 13.5, fontWeight: "700" }}>
                    {chosen.item.kind === "BOOK" ? "اختره في تجهيز الكتاب" : on ? "ملبوس — انزعه" : "ألبسه"}
                  </Text>
                </>
              )}
            </Pressable>
          ) : null}
        </View>

        <View style={{ paddingHorizontal: 20, gap: 12 }}>
          <Tabs value={tab} onChange={setTab} />

          <Pressable
            accessibilityRole="button"
            onPress={() => router.push(`/(tabs)/store?tab=${encodeURIComponent(current.store)}` as never)}
            style={{
              height: 48,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: colors.line,
              backgroundColor: colors.card,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
          >
            <StoreIcon size={18} color={colors.clayInk} />
            <Text style={{ color: colors.clayInk, fontSize: 13.5, fontWeight: "700" }}>زيارة المتجر</Text>
          </Pressable>

          {mine.isLoading ? <Spinner color={colors.clay} /> : null}

          {!mine.isLoading && list.length === 0 ? (
            <View style={{ paddingVertical: 22, alignItems: "center" }}>
              <Text style={{ color: colors.groundInk, fontSize: 12.5 }}>{current.empty}</Text>
            </View>
          ) : (
            <Grid rows={list} chosen={chosen?.item.id ?? null} wornOf={wornOf} onPick={setPicked} />
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

/** التبويباتُ الأربع — شريحةٌ مختارةٌ بلون اللمسة في قرصٍ واحد. */
export function Tabs({ value, onChange }: { value: TabKey; onChange: (key: TabKey) => void }) {
  return (
    <View
      style={{
        flexDirection: "row",
        padding: 4,
        borderRadius: 18,
        backgroundColor: colors.card,
        borderWidth: 1,
        borderColor: colors.line,
        gap: 4,
      }}
    >
      {TABS.map((one) => {
        const active = one.key === value;
        return (
          <Pressable
            key={one.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(one.key)}
            style={{
              flex: 1,
              minHeight: 38,
              borderRadius: 14,
              alignItems: "center",
              justifyContent: "center",
              paddingHorizontal: 4,
              backgroundColor: active ? colors.clay : "transparent",
            }}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={{ color: active ? colors.onBrand : colors.muted, fontSize: 12.5, fontWeight: active ? "700" : "500" }}
            >
              {one.name}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Grid({
  rows,
  chosen,
  wornOf,
  onPick,
}: {
  rows: Row[];
  chosen: string | null;
  wornOf: (kind: Kind) => string | null;
  onPick: (id: string) => void;
}) {
  // بالبكسل من عرض اللوحة (القاعدة ٤٦٤): ثلاثٌ على الآيفون وما يتّسع على الشاشة العريضة.
  // كانت نسبةً مئويّةً والفجوةُ بكسلاتٌ فوقها، فتفيض الثالثةُ إلى سطرٍ وحدها.
  const { cell: width } = useGrid(12);

  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, direction: "rtl" }}>
      {rows.map((row) => {
        const item = row.item;
        const picked = chosen === item.id;
        const on = wornOf(item.kind) === item.id;

        return (
          <Pressable
            key={item.id}
            onPress={() => onPick(item.id)}
            style={{
              width,
              alignItems: "center",
              gap: 7,
              borderRadius: 16,
              borderWidth: picked ? 1.5 : 1,
              borderColor: picked ? colors.clay : colors.line,
              backgroundColor: colors.card,
              paddingHorizontal: 8,
              paddingTop: 14,
              paddingBottom: 11,
            }}
          >
            <Art item={item} />
            <Text numberOfLines={1} style={{ color: colors.ink, fontSize: 11.5, fontWeight: "500" }}>
              {item.name}
            </Text>
            {on ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                <CheckIcon size={11} color={colors.clay} />
                <Text style={{ color: colors.clay, fontSize: 10, fontWeight: "700" }}>ملبوس</Text>
              </View>
            ) : row.giftedBy ? (
              <Text numberOfLines={1} style={{ color: colors.goldInk, fontSize: 10 }}>
                هدية من {row.giftedBy.name}
              </Text>
            ) : row.expiresAt ? (
              <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 10 }}>
                {leftUntil(row.expiresAt)}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** معاينة الصنف تتبع نوعه: الإطار حلقة، والتشارم قطعةٌ حرّة، والثيم والمعرض والكتاب مساحة. */
export function Art({ item, big = false }: { item: Owned; big?: boolean }) {
  const paint = firstColor(item.spec, colors.chip);
  const side = big ? 120 : 58;

  if (item.kind === "FRAME") {
    // الإطار المصوَّر برسمه على شفافيّته بلا قرصٍ رماديّ في فراغه — **بقرار المالك**، كالمتجر.
    if (item.mediaId) {
      return (
        <View style={{ width: side, height: side }}>
          <MediaImage mediaId={item.mediaId} resizeMode="contain" style={{ width: side, height: side }} />
        </View>
      );
    }
    return (
      <View style={{ width: side, height: side, borderRadius: side / 2, padding: 3, backgroundColor: paint }}>
        <View style={{ flex: 1, borderRadius: side / 2, backgroundColor: colors.card }} />
      </View>
    );
  }

  if (item.kind === "CHARM") {
    const charm = big ? 100 : 50;
    return (
      <View style={{ width: charm, height: charm, marginVertical: 4, alignItems: "center", justifyContent: "center" }}>
        {item.mediaId ? (
          <MediaImage mediaId={item.mediaId} resizeMode="contain" style={{ width: charm, height: charm }} />
        ) : (
          <View style={{ width: charm, height: charm, borderRadius: charm / 2, backgroundColor: paint }} />
        )}
      </View>
    );
  }

  // والثيمُ والمعرضُ والكتابُ كبطاقتها في المتجر: صورةُ الإعلان، ثمّ الصورة، ثمّ اللون.
  const picture = item.promoMediaId ?? item.mediaId;
  const height = big ? 176 : 58;
  return (
    <View style={{ width: "100%", height, borderRadius: big ? 20 : 12, overflow: "hidden", backgroundColor: paint }}>
      {picture ? <FilledImage mediaId={picture} height={height} /> : null}
    </View>
  );
}
