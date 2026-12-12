import { Spinner } from "../components/spinner";
import { useEffect, useRef, useState } from "react";
import { View, ScrollView, Pressable, Platform } from "react-native";
import { Text } from "../components/type";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ScreenHeader } from "../components/screen-header";
import { Sheet } from "../components/sheet";
import { SparkIcon } from "../components/icons";
import { LITE_INK, LITE_PERKS, LITE_SOFT, PERKS, PLUS_ONLY } from "../components/plus-perks";
import { GlassSegments } from "../components/glass-segments";
import { LockIcon } from "../components/icons";
import { SITE_URL, hasSite } from "@athar/shared";
import { api } from "../lib/api";
import { openIn } from "../lib/browse";
import { huawei } from "../lib/huawei";
import { billingReady, buy, openManage, plans, restore, testStore, type Plan } from "../lib/billing";
import { useSession } from "../lib/session";
import { colors } from "../theme/tokens";


/**
 * آثار+.
 *
 * الوضع الفاتح كبقية التطبيق: صفحةٌ داكنة وحدها تُقرأ شاشةً غريبة عن
 * التطبيق الذي جاءت منه.
 */
/**
 * الشراء يمرّ بالمتجر، والتفعيل يأتي من الخادم.
 *
 * فبعد أن يقول المتجر «تمّ» ننتظر حدث RevenueCat يصل إلى خادمنا —
 * ثوانٍ في العادة. ولذلك نسأل عن الحساب بضع مرّاتٍ متباعدة بدل أن
 * نُصدّق الجهاز ونفتح المزايا بأنفسنا.
 */
/** رابطُ صفحةٍ قانونية في متصفّحٍ داخل التطبيق (القاعدة ٦٢). */
function Legal({ title, path }: { title: string; path: string }) {
  return (
    <Pressable
      onPress={() => {
        if (hasSite()) void openIn(`${SITE_URL}${path}`);
      }}
      hitSlop={8}
    >
      <Text style={{ color: colors.clayInk, fontSize: 12, fontWeight: "600", textDecorationLine: "underline" }}>
        {title}
      </Text>
    </Pressable>
  );
}

async function waitForPlus(ask: () => Promise<void>, isPlus: () => boolean) {
  for (const wait of [0, 1500, 3000, 5000]) {
    if (wait) await new Promise((done) => setTimeout(done, wait));
    await ask();
    if (isPlus()) return true;
  }
  return false;
}

export default function Subscribe() {
  const { me, refresh } = useSession();
  const router = useRouter();
  const client = useQueryClient();

  const [offers, setOffers] = useState<Plan[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // الباقةُ التي ضُغطت: تُضاء وحدها وعليها دوّارة، فيُعرف أنّ الضغطة وصلت.
  const [chosen, setChosen] = useState<string | null>(null);
  // نافذةُ النتيجة (القاعدة ٩٣ب): «تمّ» تُقرأ ولا تُستنتج من رجوعٍ صامت.
  const [welcome, setWelcome] = useState<null | { live: boolean }>(null);
  // والفشلُ نافذةٌ كذلك: سطرٌ صغير أسفل الشاشة لا يُرى، فيُقرأ «لا شيء حدث».
  const [failure, setFailure] = useState<string | null>(null);

  /*
    «آثار لايت» (القاعدة ٥٨٣): شريطٌ بباقتين أعلى الصفحة — ما دامت الباقةُ ظاهرةً لهذا الحساب (مفتوحةٌ
    من اللوحة أو هو من فريقها) وليست نسخةَ هواوي (منتجاتُها هناك تُطلب بالبريد).
  */
  const params = useLocalSearchParams<{ plan?: string; tier?: string }>();
  const liteShown = Boolean(me?.liteOpen) && !huawei();
  const [tierPick, setTierPick] = useState<"plus" | "lite">(params.tier === "lite" ? "lite" : "plus");
  const tier = liteShown ? tierPick : "plus";
  const lite = tier === "lite";
  const tierName = lite ? "آثار لايت" : "آثار+";
  const tierOffers = (offers ?? []).filter((one) => one.tier === tier);

  // باقاتُ المتجر بأسعاره — تُقرأ مرّةً عند فتح الشاشة.
  useEffect(() => {
    if (!billingReady()) return;
    plans()
      .then(setOffers)
      .catch(() => setNote("تعذّر جلب الباقات من المتجر"));
  }, []);

  const done = async () => {
    await refresh();
    void client.invalidateQueries({ queryKey: ["store"] });
    void client.invalidateQueries({ queryKey: ["me"] });
  };

  const act = useMutation({
    mutationFn: async (planId: string) => {
      const result = await buy(planId);
      if (result.cancelled) return;
      /*
        دفعٌ لم يُلغَ دفعٌ تمّ: `active` يقول هل ربط RevenueCat الاستحقاقَ
        بالمنتج، لا هل خُصم المال — ونقصُ ذلك الربط كان يُقرأ «لم يكتمل»
        والمبلغ قد خرج. والخادمُ هو من يقول «فعّال».
      */
      const want = (offers ?? []).find((one) => one.id === planId)?.tier ?? "plus";
      const live = await waitForPlus(done, () =>
        Boolean(want === "lite" ? useSession.getState().me?.isLite : useSession.getState().me?.isPlus),
      );
      setWelcome({ live });
    },
    onError: (problem) => setFailure(problem instanceof Error ? problem.message : "تعذّر الشراء"),
    onSettled: () => setChosen(null),
  });

  /*
    من بطاقة الاشتراك في المتجر: الباقةُ المضغوطة هناك تُشترى هنا ساعةَ تُقرأ أسعارُ المتجر —
    ضغطةٌ واحدة إلى نافذة آبل، ونصُّ التجديد والشروطُ على هذه الشاشة خلفها (3.1.2).
  */
  const wanted = params.plan;
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !wanted || !offers || me?.isPlus) return;
    if (lite && me?.isLite) return;
    const offer = offers.find((one) => one.tier === tier && one.yearly === (wanted === "yearly"));
    if (!offer) return;
    started.current = true;
    setChosen(offer.id);
    act.mutate(offer.id);
  }, [offers, wanted]);

  const recover = useMutation({
    mutationFn: async () => {
      const active = await restore();
      await done();
      setNote(active ? "استُعيد اشتراكك" : "لا مشترياتٍ لهذا الحساب");
    },
    onError: (problem) => setFailure(problem instanceof Error ? problem.message : "تعذّرت الاستعادة"),
  });

  /* تفعيلٌ بلا دفع — للتجربة وحدها، ومغلقٌ على الخادم ما لم يُفتح هناك. */
  const fake = useMutation({
    mutationFn: (plan: "MONTHLY" | "YEARLY") =>
      api("/v1/plus", { method: "POST", body: JSON.stringify({ plan }) }),
    onSuccess: async () => {
      await done();
      router.back();
    },
    onError: (problem) => setNote(problem instanceof Error ? problem.message : "تعذّر التفعيل"),
  });

  return (
    <SafeAreaView edges={[]} style={{ flex: 1, backgroundColor: colors.ground }}>
      <ScreenHeader title={tierName} back="/" />

      <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 16, paddingBottom: 30 }}>
        {liteShown ? (
          <GlassSegments
            style={{ marginBottom: 18 }}
            items={[
              { key: "lite", label: "آثار لايت", on: lite, onPress: () => setTierPick("lite") },
              { key: "plus", label: "آثار+", on: !lite, onPress: () => setTierPick("plus") },
            ]}
          />
        ) : null}

        <View style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: lite ? LITE_SOFT : colors.goldSoft, marginBottom: 16 }}>
          <SparkIcon size={14} color={lite ? LITE_INK : colors.gold} />
          <Text face="latin" style={{ color: lite ? colors.groundInk : colors.goldInk, fontSize: 12, fontWeight: "700" }}>{lite ? "ATHAR LITE" : "ATHAR+"}</Text>
        </View>

        {lite ? (
          <>
            <Text style={{ color: colors.groundInk, fontSize: 30, fontWeight: "700", lineHeight: 42, marginBottom: 10 }}>
              عبّر عن نفسك أكثر{"\n"}
              <Text style={{ color: colors.clayInk }}>بسعر أخف</Text>
            </Text>
            <Text style={{ color: colors.groundMuted, fontSize: 13, lineHeight: 26, marginBottom: 22 }}>
              الإيموجي والتخفي والوسم — وترقّي لآثار+ متى ما بغيت.
            </Text>
          </>
        ) : (
          <>
            <Text style={{ color: colors.groundInk, fontSize: 30, fontWeight: "700", lineHeight: 42, marginBottom: 10 }}>
              أصدقاؤك يبقون ٣٥٠{"\n"}
              <Text style={{ color: colors.clayInk }}>وكل شي غيرها يكبر</Text>
            </Text>
            <Text style={{ color: colors.groundMuted, fontSize: 13, lineHeight: 26, marginBottom: 22 }}>
              لا نبيع أصدقاء إضافيين. نبيع ذاكرة أطول وتعبيراً أوسع.
            </Text>
          </>
        )}

        {(lite ? LITE_PERKS : PERKS).map((perk) => (
          <View key={perk.title} style={{ flexDirection: "row", gap: 14, marginBottom: 18 }}>
            <View style={{ width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: lite ? colors.card : colors.goldSoft }}>
              {perk.icon}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.groundInk, fontSize: 14, fontWeight: "600", marginBottom: 2 }}>
                {perk.title}
              </Text>
              <Text style={{ color: colors.groundMuted, fontSize: 12, lineHeight: 21 }}>{perk.body}</Text>
            </View>
          </View>
        ))}

        {/* ما يزيد في آثار+ — مقفلاً تحت مزايا لايت فيُعرف ما تفتحه الترقية. */}
        {lite ? (
          <Pressable
            onPress={() => setTierPick("plus")}
            style={{ borderRadius: 16, borderWidth: 1, borderColor: colors.groundLine, padding: 14, marginBottom: 18, gap: 8 }}
          >
            <Text style={{ color: colors.groundInk, fontSize: 13.5, fontWeight: "700" }}>وفي آثار+ أيضاً</Text>
            {PLUS_ONLY.map((line) => (
              <View key={line} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <LockIcon size={13} color={colors.groundMuted} />
                <Text style={{ flex: 1, color: colors.groundMuted, fontSize: 12.5 }}>{line}</Text>
              </View>
            ))}
            <Text style={{ color: colors.clayInk, fontSize: 12.5, fontWeight: "700", marginTop: 2 }}>شوف آثار+ ←</Text>
          </Pressable>
        ) : null}

        {me?.isPlus || (lite && me?.isLite) ? (
          <View style={{ paddingTop: 16, gap: 10 }}>
            <Text style={{ color: colors.groundMuted, fontSize: 13 }}>
              {me?.isPlus ? (lite ? "أنت مشترك في آثار+ — فيه كل مزايا لايت وأكثر." : "أنت مشترك في آثار+ حالياً.") : "أنت مشترك في آثار لايت حالياً."}
            </Text>
            {/* الإلغاء يجري في المتجر — لا آبل ولا جوجل تسمح به من داخل التطبيق. */}
            <Pressable
              onPress={() => void openManage()}
              style={{ height: 50, borderRadius: 12, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.groundLine }}
            >
              <Text style={{ color: colors.groundMuted, fontSize: 14, fontWeight: "600" }}>
                إدارة الاشتراك في المتجر
              </Text>
            </Pressable>
          </View>
        ) : tierOffers.length > 0 ? (
          <View style={{ gap: 12, paddingTop: 8 }}>
            {/* مشتركُ لايت يرقّي: آبل تحسبها في مجموعة الاشتراك نفسها (القاعدة ٥٨٣). */}
            {!lite && me?.isLite ? (
              <Text style={{ color: colors.groundMuted, fontSize: 12.5, lineHeight: 22 }}>
                أنت في آثار لايت — الترقية فورية، وآبل ترد لك ما بقي منه.
              </Text>
            ) : null}
            <View style={{ flexDirection: "row", gap: 10 }}>
              {tierOffers.map((offer) => {
                const picked = chosen === offer.id;
                return (
                <Pressable
                  key={offer.id}
                  onPress={() => {
                    setNote(null);
                    setChosen(offer.id);
                    act.mutate(offer.id);
                  }}
                  disabled={act.isPending}
                  style={({ pressed }) => ({
                    flex: 1,
                    borderRadius: 16,
                    borderWidth: picked ? 2 : offer.yearly ? 1.5 : 1,
                    borderColor: picked ? colors.clay : offer.yearly ? (lite ? LITE_INK : colors.gold) : colors.line,
                    backgroundColor: picked || offer.yearly ? (lite ? LITE_SOFT : colors.goldSoft) : colors.card,
                    paddingVertical: 16,
                    paddingHorizontal: 12,
                    alignItems: "center",
                    opacity: chosen && !picked ? 0.45 : 1,
                    transform: [{ scale: pressed || picked ? 0.97 : 1 }],
                  })}
                >
                  {/*
                    اسمُ الاشتراك ومدّتُه وسعرُه معاً على البطاقة — شرطُ آبل
                    (3.1.2): «سنوي» وحدها لا تقول ما يُشترى ولا كم يدوم.
                  */}
                  <Text style={{ color: offer.yearly ? (lite ? LITE_INK : colors.goldInk) : colors.muted, fontSize: 11.5, marginBottom: 6 }}>
                    {offer.yearly ? `${tierName} سنوي · سنة` : `${tierName} شهري · شهر`}
                  </Text>
                  {/* السعر كما يقوله المتجر: بعملة المشتري وبضريبة بلده. */}
                  {/* `writingDirection` بدل `dir`: النصّ سعرٌ قد يبدأ برمز عملة لاتيني. */}
                  <Text style={{ color: colors.ink, fontSize: 22, fontWeight: "700", writingDirection: "auto" }}>
                    {offer.price}
                  </Text>
                  <Text style={{ color: colors.muted, fontSize: 11, marginTop: 4 }}>
                    {offer.yearly ? "كل سنة" : "كل شهر"}
                  </Text>
                  {offer.perMonth ? (
                    <Text style={{ color: colors.faint, fontSize: 10.5, marginTop: 2, writingDirection: "auto" }}>
                      {`يعادل ${offer.perMonth} شهرياً`}
                    </Text>
                  ) : null}
                  {picked ? <Spinner color={colors.clay} style={{ marginTop: 8 }} /> : null}
                </Pressable>
                );
              })}
            </View>

            {/* المتجر التجريبي يُقال صراحةً: شراءٌ وهميّ لا يُحسب. */}
            {testStore() ? (
              <Text style={{ color: colors.clayInk, fontSize: 11, textAlign: "center" }}>
                متجرٌ تجريبيّ — الشراء هنا وهميّ ولا يُخصم منه شيء
              </Text>
            ) : null}

            <Pressable
              onPress={() => recover.mutate()}
              disabled={recover.isPending}
              style={{ height: 44, alignItems: "center", justifyContent: "center" }}
            >
              {recover.isPending ? (
                <Spinner color={colors.muted} />
              ) : (
                <Text style={{ color: colors.clayInk, fontSize: 12.5, fontWeight: "600" }}>
                  استعادة المشتريات
                </Text>
              )}
            </Pressable>
          </View>
        ) : billingReady() ? (
          <View style={{ paddingTop: 16, alignItems: "center" }}>
            {offers === null ? (
              <Spinner color={colors.gold} />
            ) : (
              <Text style={{ color: colors.groundMuted, fontSize: 12.5, textAlign: "center" }}>
                {`باقة ${tierName} غير متاحة في المتجر الآن`}
              </Text>
            )}
          </View>
        ) : lite ? null : (
          /*
            بلا مفاتيح المتجر (معاينة الويب، أو نسخةٌ لم تُربط بعد):
            لا نرسم أسعاراً كاذبة — وزرّ التجربة يبقى، والخادم يردّه ما
            لم يُفتح هناك صراحةً.
          */
          <View style={{ paddingTop: 12, gap: 10 }}>
            <Text style={{ color: colors.groundMuted, fontSize: 12.5, lineHeight: 24 }}>
              {Platform.OS === "ios" ? "الاشتراك يتمّ من داخل التطبيق على الآيفون عبر App Store." : "الاشتراك غير متاح في نسخة أندرويد بعد — من الآيفون عبر App Store."}
            </Text>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Pressable
                onPress={() => fake.mutate("MONTHLY")}
                disabled={fake.isPending}
                style={{ flex: 1, borderRadius: 16, borderWidth: 1, borderColor: colors.groundLine, paddingVertical: 14, alignItems: "center" }}
              >
                <Text style={{ color: colors.groundMuted, fontSize: 12.5, fontWeight: "600" }}>تجربة: شهري</Text>
              </Pressable>
              <Pressable
                onPress={() => fake.mutate("YEARLY")}
                disabled={fake.isPending}
                style={{ flex: 1, borderRadius: 16, borderWidth: 1, borderColor: colors.groundLine, paddingVertical: 14, alignItems: "center" }}
              >
                <Text style={{ color: colors.groundMuted, fontSize: 12.5, fontWeight: "600" }}>تجربة: سنوي</Text>
              </Pressable>
            </View>
          </View>
        )}

        {note ? (
          <Text style={{ color: colors.clayInk, fontSize: 12, lineHeight: 24, textAlign: "center", paddingTop: 14 }}>
            {note}
          </Text>
        ) : null}

        {/*
          نصُّ التجديد وبابا الشروط والخصوصية على شاشة الشراء نفسها — شرطُ
          آبل (3.1.2)، وبغيابهما رُدّت النسخة: سطرٌ مختصر لا يقول متى يُخصم
          ولا كيف يُلغى، وروابطُ في الإعدادات لا يراها من يشتري.
        */}
        <Text style={{ color: colors.groundMuted, fontSize: 11, lineHeight: 21, textAlign: "center", paddingTop: 20 }}>
          {`اشتراك ${tierName} يتجدّد تلقائياً بالسعر نفسه في نهاية كل مدّة (شهر أو سنة) ما لم يُلغَ قبل انتهائها بـ٢٤ ساعة على الأقل. يُخصم المبلغ من حساب ${
            Platform.OS === "ios" ? "Apple ID" : huawei() ? "HUAWEI ID" : "Google Play"
          } عند تأكيد الشراء، ويمكنك إدارة الاشتراك وإلغاؤه من إعدادات حسابك في ${
            Platform.OS === "ios" ? "App Store" : huawei() ? "AppGallery" : "Google Play"
          }.`}
        </Text>
        <View style={{ flexDirection: "row", justifyContent: "center", gap: 18, paddingTop: 12 }}>
          <Legal title="شروط الاستخدام" path="/terms" />
          <Legal title="سياسة الخصوصية" path="/privacy" />
        </View>

      </ScrollView>

      {welcome ? (
        <Sheet
          title={welcome.live ? `أهلاً بك في ${tierName}` : "تمّ الشراء"}
          onClose={() => {
            setWelcome(null);
            if (welcome.live) router.back();
          }}
        >
          <View style={{ alignItems: "center", gap: 12, paddingVertical: 8 }}>
            <View style={{ width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center", backgroundColor: colors.goldSoft }}>
              <SparkIcon size={26} color={colors.gold} />
            </View>
            <Text style={{ color: colors.ink, fontSize: 14, lineHeight: 24, textAlign: "center" }}>
              {welcome.live
                ? lite
                  ? "اشتراكك في آثار لايت فعّال الآن. هذا ما صار لك:"
                  : "اشتراكك فعّال الآن، و١٠٠٠ نقطة في رصيدك كل شهر. هذا ما صار لك:"
                : "وصل الدفع، والتفعيل يصل خلال دقيقة. ارجع إلى اللحظات واسحب للتحديث إن تأخّر."}
            </Text>
            {/* المزايا من القائمة نفسها التي في الصفحة فلا تختلفان (القاعدة ٥٣٣). */}
            {welcome.live ? (
              <View style={{ alignSelf: "stretch", gap: 8 }}>
                {(lite ? LITE_PERKS : PERKS).map((perk) => (
                  <View key={perk.title} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                    <View style={{ width: 30, alignItems: "center" }}>{perk.icon}</View>
                    <Text style={{ flex: 1, color: colors.ink, fontSize: 13.5, fontWeight: "600" }}>{perk.title}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            <Pressable
              onPress={() => {
                setWelcome(null);
                router.back();
              }}
              style={{ alignSelf: "stretch", height: 48, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.clay }}
            >
              <Text style={{ color: colors.onBrand, fontSize: 14.5, fontWeight: "700" }}>تمام</Text>
            </Pressable>
          </View>
        </Sheet>
      ) : null}

      {failure ? (
        <Sheet title="لم يكتمل الشراء" onClose={() => setFailure(null)}>
          <View style={{ alignItems: "center", gap: 12, paddingVertical: 8 }}>
            <Text style={{ color: colors.ink, fontSize: 14, lineHeight: 24, textAlign: "center" }}>{failure}</Text>
            <Pressable
              onPress={() => setFailure(null)}
              style={{ alignSelf: "stretch", height: 48, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.clay }}
            >
              <Text style={{ color: colors.onBrand, fontSize: 14.5, fontWeight: "700" }}>حسناً</Text>
            </Pressable>
          </View>
        </Sheet>
      ) : null}
    </SafeAreaView>
  );
}
