import { FlatList, Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Text } from "../../components/type";
import { Spinner } from "../../components/spinner";
import { ScreenHeader } from "../../components/screen-header";
import { MomentCard } from "../../components/moment-card";
import { Avatar } from "../../components/avatar";
import { RtlStrip } from "../../components/rtl-strip";
import { api } from "../../lib/api";
import { ar } from "../../lib/format";
import { type Moment } from "../../lib/queries";
import { useSession } from "../../lib/session";
import { colors } from "../../theme/tokens";

type TagPage = {
  tag: string;
  count: number;
  people: { id: string; name: string; avatarMediaId: string | null; count: number }[];
  moments: Moment[];
};

/**
 * صفحةُ الوسم (القاعدة ٥٦٦) — **بقرار المالك**: من استعمل الوسمَ وجوهاً يُضغط كلٌّ منها إلى
 * ملفّه، ثمّ لحظاتُه ببطاقات الخطّ الزمنيّ. كلُّه ممّا يراه القارئ وحده — الخادمُ يقيسه بشرط
 * الرؤية (القاعدة ٢٣)، فالوسمُ ليس باباً إلى غريب (القاعدة ٢).
 */
export default function Tag() {
  const { tag: raw } = useLocalSearchParams<{ tag: string }>();
  const tag = decodeURIComponent(String(raw ?? ""));
  const router = useRouter();
  const { me } = useSession();
  const page = useQuery({
    queryKey: ["tag", tag],
    queryFn: () => api<TagPage>(`/v1/search/tag/${encodeURIComponent(tag)}`),
    enabled: tag.length > 0,
  });

  const head = (
    <View style={{ gap: 12, paddingBottom: 10 }}>
      <View style={{ alignItems: "flex-start", gap: 4 }}>
        <Text style={{ color: colors.groundInk, fontSize: 24, fontWeight: "800", writingDirection: "auto" }}>
          <Text style={{ color: colors.clay }}>#</Text>
          {tag}
        </Text>
        {page.data ? (
          <Text style={{ color: colors.groundInk, fontSize: 12.5 }}>
            {`${ar(page.data.count)} لحظة · ${ar(page.data.people.length)} من دائرتك`}
          </Text>
        ) : null}
      </View>
      {page.data?.people.length ? (
        <RtlStrip contentContainerStyle={{ gap: 12 }}>
          {page.data.people.map((person) => (
            <Pressable key={person.id} onPress={() => router.push(`/u/${person.id}` as never)} style={{ alignItems: "center", width: 64, gap: 4 }}>
              <Avatar name={person.name} mediaId={person.avatarMediaId} size={52} />
              <Text numberOfLines={1} style={{ color: colors.groundInk, fontSize: 11.5, fontWeight: "600", writingDirection: "auto" }}>
                {person.name.split(" ")[0]}
              </Text>
              <Text style={{ color: colors.groundInk, fontSize: 10.5, opacity: 0.7 }}>{ar(person.count)}</Text>
            </Pressable>
          ))}
        </RtlStrip>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView edges={[]} style={{ flex: 1, backgroundColor: colors.ground }}>
      <ScreenHeader title="وسم" back="/" />
      {page.isLoading || !me ? (
        <Spinner style={{ marginTop: 50 }} color={colors.clay} />
      ) : (
        <FlatList
          data={page.data?.moments ?? []}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={head}
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 14, paddingBottom: 40, gap: 4 }}
          renderItem={({ item }) => <MomentCard moment={item} viewerId={me.id} isPlus={me.isPlus} />}
          ListEmptyComponent={
            <View style={{ paddingTop: 30, alignItems: "center" }}>
              <Text style={{ color: colors.groundInk, fontSize: 13 }}>ما فيه لحظات بهالوسم في دائرتك.</Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}
