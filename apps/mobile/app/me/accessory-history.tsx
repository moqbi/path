import { Spinner } from "../../components/spinner";
import { useState } from "react";
import { View, ScrollView } from "react-native";
import { Text } from "../../components/type";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { ScreenHeader } from "../../components/screen-header";
import { Avatar } from "../../components/avatar";
import { api } from "../../lib/api";
import { ar, daysLabel, MONTHS } from "../../lib/format";
import { colors } from "../../theme/tokens";
import { Art, TABS, Tabs, type Owned, type TabKey } from "./accessories";

type Entry = {
  item: Owned;
  createdAt: string;
  expiresAt: string | null;
  active: boolean;
  days: number | null;
  giftedBy: { id: string; name: string; avatarMediaId: string | null } | null;
};

const date = (iso: string) => {
  const d = new Date(iso);
  return `${ar(d.getDate())} ${MONTHS[d.getMonth()]} ${ar(d.getFullYear())}`;
};

/**
 * سجلّ الإكسسوارات — **بقرار المالك**: كلُّ ما ملكته بتصنيفات الإكسسوارات نفسها،
 * الفعّالُ ثمّ المنتهي، ولكلّ صنفٍ صورتُه ومدّتُه ونهايتُه ومن أهداه.
 */
export default function AccessoryHistory() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<TabKey>(
    (TABS.find((one) => one.key === params.tab)?.key ?? "frames") as TabKey,
  );

  const history = useQuery({
    queryKey: ["store", "history"],
    queryFn: () => api<{ items: Entry[] }>("/v1/store/history"),
  });

  const current = TABS.find((one) => one.key === tab)!;
  const list = (history.data?.items ?? []).filter((row) =>
    (current.kinds as readonly string[]).includes(row.item.kind),
  );
  const active = list.filter((row) => row.active);
  const ended = list.filter((row) => !row.active);

  return (
    <SafeAreaView edges={[]} style={{ flex: 1, backgroundColor: colors.ground }}>
      <ScreenHeader title="سجل الإكسسوارات" back="/me/accessories" />

      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40, gap: 14, direction: "rtl" }}>
        <Tabs value={tab} onChange={setTab} />

        {history.isLoading ? <Spinner color={colors.clay} /> : null}
        {history.isError ? (
          <Text style={{ color: colors.groundInk, fontSize: 12.5, textAlign: "center" }}>
            تعذّر تحميل السجل — حدّث التطبيق أو حاول لاحقاً.
          </Text>
        ) : null}

        {!history.isLoading && !history.isError && list.length === 0 ? (
          <Text style={{ color: colors.groundInk, fontSize: 12.5, textAlign: "center", paddingVertical: 20 }}>
            ما في سجلك شيء هنا بعد.
          </Text>
        ) : null}

        <Section title="الفعّال" rows={active} />
        <Section title="المنتهي" rows={ended} />
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({ title, rows }: { title: string; rows: Entry[] }) {
  if (rows.length === 0) return null;
  return (
    <View style={{ gap: 10 }}>
      <Text style={{ color: colors.groundInk, fontSize: 13, fontWeight: "700", textAlign: "right" }}>
        {title} ({ar(rows.length)})
      </Text>
      {rows.map((row) => (
        <View
          key={row.item.id}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 14,
            padding: 14,
            borderRadius: 18,
            backgroundColor: colors.card,
            borderWidth: 1,
            borderColor: colors.line,
            opacity: row.active ? 1 : 0.6,
          }}
        >
          <View style={{ width: 70, alignItems: "center", justifyContent: "center" }}>
            <Art item={row.item} />
          </View>

          <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
            <Text numberOfLines={1} style={{ color: colors.ink, fontSize: 15, fontWeight: "700", textAlign: "right" }}>
              {row.item.name}
            </Text>
            <Text style={{ color: colors.muted, fontSize: 12, textAlign: "right" }}>
              {row.expiresAt
                ? `${row.active ? "ينتهي" : "انتهى"} ${date(row.expiresAt)}`
                : "متاحة للأبد"}
            </Text>
            {row.days ? (
              <Text style={{ color: colors.muted, fontSize: 12, textAlign: "right" }}>المدة: {daysLabel(row.days)}</Text>
            ) : null}
            <Text style={{ color: colors.muted, fontSize: 11.5, textAlign: "right" }}>
              {row.giftedBy ? "أُهدي إليك" : "اشتريته"} {date(row.createdAt)}
            </Text>
            {row.giftedBy ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 }}>
                <Text style={{ color: colors.goldInk, fontSize: 12, fontWeight: "600" }}>من</Text>
                <Avatar name={row.giftedBy.name} mediaId={row.giftedBy.avatarMediaId} size={20} />
                <Text numberOfLines={1} style={{ color: colors.goldInk, fontSize: 12, fontWeight: "600", flexShrink: 1, writingDirection: "auto" }}>
                  {row.giftedBy.name}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
      ))}
    </View>
  );
}
