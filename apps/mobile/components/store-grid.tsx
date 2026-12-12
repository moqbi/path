import { useEffect, useState } from "react";
import { ORIENTATIONS } from "../lib/stage";
import { View, Pressable, Modal } from "react-native";
import { useGrid } from "../lib/pane";
import { RtlStrip } from "./rtl-strip";
import { Text } from "./type";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { MediaImage } from "./media-image";
import { Avatar, firstColor } from "./avatar";
import { CheckIcon, LockIcon } from "./icons";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { keys, type StoreItem } from "../lib/queries";
import { ar, coinText, daysLabel, leftUntil } from "../lib/format";
import { colors } from "../theme/tokens";
import { Sheet } from "./sheet";
import { useRouter } from "expo-router";
import { bookSkinOf } from "@athar/shared";
import { SkinCoverPage } from "./book-cover";

/** اسمُ النوع كما يُقرأ في بطاقته — كنسخة الويب. */
const KIND_LABEL: Record<string, string> = {
  FRAME: "إطار",
  THEME: "ثيم",
  CHARM: "تشارم",
  BACKGROUND: "ثيم",
  BUNDLE: "حزمة",
  GALLERY: "معرض",
  BOOK: "تصميم كتاب",
};

/** غلافُ الكتاب بمقاسٍ ما — بطاقةُ المتجر ومعاينتُه (القاعدة ٤٠٥). */
function BookThumb({ item, height }: { item: StoreItem; height: number }) {
  const width = Math.round(height * 0.7);
  return (
    <View style={{ width, height, borderRadius: Math.max(3, height * 0.05), overflow: "hidden" }}>
      <SkinCoverPage
        cover={{ id: item.id, name: item.name, skin: bookSkinOf(item.bookSkin), mediaId: item.mediaId }}
        year={new Date().getFullYear()}
        scale={width / 310}
      />
    </View>
  );
}

/** ما اشتُري من أغلفة الكتاب يُختار في تجهيز كتاب السنة الجارية. */
const studioHref = () => `/me/book-studio?year=${new Date().getFullYear()}`;

/**
 * معاينة الصنف تتبع نوعه.
 *
 * الإطار حلقةٌ حول وجه، والثيم مساحةُ لون، والتشارم قطعةٌ صغيرة —
 * وعرضُها كلِّها مربّعاً واحداً كان يجعل الإطار يُقرأ قرصاً والتشارم
 * لطخة.
 */
export function Preview({ item }: { item: StoreItem }) {
  const paint = firstColor(item.spec, colors.chip);
  if (item.kind === "BOOK") return <BookThumb item={item} height={62} />;

  /*
    الحزمة تُعرض بما فيها: رسومٌ متداخلة وعددُ ما بقي — فما يُشترى يُرى
    قبل شرائه (القاعدة ٦ تمنع الصناديق العشوائية).
  */
  if (item.kind === "BUNDLE" && item.promoMediaId) {
    return (
      // عرضٌ صريح: البطاقةُ تتوسّط ما فيها (`alignItems: center`)، فصندوقٌ بلا عرضٍ ينكمش إلى صفر وتختفي الصورة.
      <View style={{ width: "100%", height: 62, borderRadius: 12, overflow: "hidden", backgroundColor: colors.chip }}>
        <FilledImage mediaId={item.promoMediaId} />
      </View>
    );
  }
  if (item.kind === "BUNDLE") {
    const inside = (item.holds ?? []).map((row) => row.item);
    const shown = inside.slice(0, 3);
    return (
      <View style={{ height: 62, flexDirection: "row", alignItems: "center", justifyContent: "center" }}>
        {shown.length === 0 ? (
          <View style={{ width: 54, height: 54, borderRadius: 12, backgroundColor: colors.chip }} />
        ) : (
          shown.map((one, index) => (
            <View
              key={one.id}
              style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                overflow: "hidden",
                marginLeft: index === 0 ? 0 : -14,
                borderWidth: 2,
                borderColor: colors.card,
                backgroundColor: firstColor(one.spec, colors.chip),
              }}
            >
              {one.mediaId ? (
                <MediaImage
                  mediaId={one.mediaId}
                  resizeMode={one.kind === "CHARM" ? "contain" : "cover"}
                  style={{ width: 40, height: 40 }}
                />
              ) : null}
            </View>
          ))
        )}
        {inside.length > shown.length ? (
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              marginLeft: -14,
              borderWidth: 2,
              borderColor: colors.card,
              backgroundColor: colors.chip,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ color: colors.ink2, fontSize: 11, fontWeight: "700" }}>
              +{ar(inside.length - shown.length)}
            </Text>
          </View>
        ) : null}
      </View>
    );
  }

  if (item.kind === "FRAME") {
    /*
      الإطار المصوَّر برسمه على شفافيّته — **بقرار المالك**: كان تحته قرصٌ
      رماديّ في فراغه يُقرأ جزءاً من الإطار.
    */
    if (item.mediaId) {
      return (
        <View style={{ width: 62, height: 62 }}>
          <MediaImage
            mediaId={item.mediaId}
            resizeMode="contain"
            style={{ width: 62, height: 62 }}
          />
        </View>
      );
    }

    return (
      <View style={{ width: 62, height: 62, borderRadius: 31, backgroundColor: paint, padding: 3 }}>
        <View style={{ flex: 1, borderRadius: 28, backgroundColor: colors.card }} />
      </View>
    );
  }

  if (item.kind === "CHARM") {
    return (
      <View style={{ width: 52, height: 52, marginVertical: 5, alignItems: "center", justifyContent: "center" }}>
        {item.mediaId ? (
          <MediaImage mediaId={item.mediaId} resizeMode="contain" style={{ width: 52, height: 52 }} />
        ) : (
          <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: paint }} />
        )}
      </View>
    );
  }

  /*
    والثيمُ بصورة إعلانه إن رُفعت — **بقرار المالك**: ثيمٌ بلا صورة خلفيّة كان يُرى
    مساحةَ لونٍ لا تقول شيئاً. ثمّ صورتُه، ثمّ لونُه.
  */
  const picture = item.promoMediaId ?? item.mediaId;
  return (
    <View style={{ width: "100%", height: 62, borderRadius: 12, backgroundColor: paint, overflow: "hidden" }}>
      {picture ? <FilledImage mediaId={picture} /> : null}
    </View>
  );
}

/**
 * الصورةُ كاملةً في صندوقها وحولها نسخةٌ مغبّشةٌ منها تملأ الفراغ (القاعدة ٢٨٥):
 * `cover` وحده يقصّ أطرافها، و`contain` وحده يترك شريطين فارغين على جانبيها.
 */
export function FilledImage({ mediaId, height = 62 }: { mediaId: string; height?: number | `${number}%` }) {
  return (
    <View style={{ width: "100%", height }}>
      <MediaImage size={160} mediaId={mediaId} blurRadius={18} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, opacity: 0.85 }} />
      <MediaImage mediaId={mediaId} resizeMode="contain" style={{ width: "100%", height: "100%" }} />
    </View>
  );
}

/** حدُّ الصفّ الأفقيّ، وما زاد يُرى بـ«عرض الكل» (القاعدة ٢٦٦). */
export const STRIP_MAX = 5;

/** حاويةُ البطاقات: شبكةٌ تلتفّ، أو صفٌّ يُمرَّر أفقياً بعرض الشاشة. */
function Shelf({ strip, children }: { strip: boolean; children: React.ReactNode }) {
  if (!strip) {
    return <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, marginBottom: 24 }}>{children}</View>;
  }
  return (
    // الصفُّ يخرج إلى حافّتي الشاشة لا حشوة القائمة، وأعلاه فسحةٌ لشارة «محدودة».
    <RtlStrip
      style={{ marginHorizontal: -20, marginBottom: 24 }}
      contentContainerStyle={{ gap: 12, paddingHorizontal: 20, paddingTop: 8 }}
    >
      {children}
    </RtlStrip>
  );
}

/**
 * شبكة الأصناف.
 *
 * ما تملكه يُلبَس من هنا كما يُلبَس من ملفك، والملبوس يُقال «ملبوس» لا
 * يُخفى. والمنعُ يُشرَح: «رصيدك لا يكفي» أو «باقي ٥ أيام» — لا زرٌّ
 * ميّتٌ بلا سبب.
 */
export function StoreGrid({
  items,
  owned,
  isPlus,
  discount,
  coins,
  daysHere,
  equipped,
  expires = {},
  row = false,
  focus,
  onFocused,
}: {
  /** صنفٌ تُفتح بطاقتُه في الحال — من بطاقة الإعلان (القاعدة ٢٦٧). */
  focus?: string;
  onFocused?: () => void;
  /**
   * صفٌّ واحدٌ يُمرَّر أفقياً بخمسةٍ على الأكثر (القاعدة ٢٦٦) — لأقسام المميز
   * والمجموعات؛ و«عرض الكل» في رأس القسم يعيدها شبكة.
   */
  row?: boolean;
  items: StoreItem[];
  owned: string[];
  /** متى ينتهي ما اشتُري بمدّة — بمعرّف الصنف. */
  expires?: Record<string, string>;
  isPlus: boolean;
  /** خصمُ صاحب الحساب من الخادم (القاعدة ٥٨٣): ٢٠٪ لآثار+ و١٠٪ للايت — وخادمٌ قديم لا يرسله فيُحسب من `isPlus`. */
  discount?: number;
  coins: number;
  daysHere: number;
  equipped: { frame: string | null; theme: string | null; charm: string | null; hall?: string | null };
}) {
  const client = useQueryClient();
  // بطاقةُ الصفّ بعرض بطاقة الشبكة تقريباً، ويظهر طرفُ الرابعة فيُعرف أنّه يُمرَّر.
  // مقاسُ البطاقة من عرض ما يُرسم فيه لا من ثلث الشاشة (القاعدة ٤٦٤).
  const { cell, strip: stripTile } = useGrid();
  const [error, setError] = useState<string | null>(null);
  /* البطاقة المفتوحة: الضغطة تعرض لا تشتري. */
  const [open, setOpen] = useState<StoreItem | null>(null);
  useEffect(() => {
    if (!focus) return;
    const hit = items.find((item) => item.id === focus);
    if (!hit) return;
    setPlanId(hit.plans?.[0]?.id ?? null);
    setOpen(hit);
    onFocused?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus, items.length]);
  /* نتيجةُ الشراء تُقال نافذةً: «تمّ الشراء» أو «رصيدك لا يكفي». */
  const [said, setSaid] = useState<{ ok?: string; error?: string } | null>(null);
  const [showing, setShowing] = useState(false);
  const viewer = useSession((state) => state.me);
  /*
    المدّةُ المختارة — **بقرار المالك**: للصنف مُدَدٌ بأسعار («يوم بـ٢٥،
    خمسة أيام بـ٥٠، شهر بـ١٥٠») تُختار من قائمةٍ منسدلة في بطاقته، ويظهر
    سعرُها. وما انتهت مدّتُه يختفي من صاحبه ويُشترى ثانيةً.
  */
  const [planId, setPlanId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);

  const refresh = () => {
    /*
       وصاحبُ الجلسة نفسه يُعاد سؤاله: الصورةُ والإطار والتشارم في كل
       شاشةٍ تُرسم من `useSession` لا من ذاكرة الاستعلامات، فكان «ألبسه»
       يُحفظ على الخادم ولا يتغيّر شيءٌ على الشاشة حتى تُفتح «إكسسواراتي»
       — وهي التي كانت تسأل.
    */
    void useSession.getState().refresh();
    void client.invalidateQueries({ queryKey: keys.store });
    void client.invalidateQueries({ queryKey: keys.me });
    void client.invalidateQueries({ queryKey: ["me"] });
    void client.invalidateQueries({ queryKey: ["feed"] });
  };

  const router = useRouter();
  const buy = useMutation({
    mutationFn: ({ id, plan }: { id: string; plan?: string }) =>
      api<{ ok: string }>(`/v1/store/${id}/buy`, {
        method: "POST",
        body: JSON.stringify(plan ? { plan } : {}),
      }),
    onSuccess: (row) => {
      refresh();
      setSaid({ ok: row.ok });
    },
    onError: (problem: Error) => setSaid({ error: problem.message }),
  });
  const wear = useMutation({
    mutationFn: (id: string) => api(`/v1/store/${id}/equip`, { method: "POST" }),
    onSuccess: refresh,
    onError: (problem: Error) => setError(problem.message),
  });
  const strip = useMutation({
    mutationFn: (kind: string) =>
      api("/v1/store/unequip", { method: "POST", body: JSON.stringify({ kind }) }),
    onSuccess: refresh,
    onError: (problem: Error) => setError(problem.message),
  });

  const ownedSet = new Set(owned);
  const off = discount ?? (isPlus ? 0.2 : 0);
  const price = (item: StoreItem) => Math.round(item.priceCoins * (1 - off));

  const wornId = (item: StoreItem) =>
    item.kind === "FRAME"
      ? equipped.frame
      : item.kind === "CHARM"
        ? equipped.charm
        : item.kind === "GALLERY"
          ? (equipped.hall ?? null)
          : equipped.theme;

  const pending = buy.isPending || wear.isPending || strip.isPending;

  if (items.length === 0) {
    return (
      <View style={{ marginBottom: 24, borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, paddingVertical: 32, paddingHorizontal: 16 }}>
        <Text style={{ color: colors.muted, fontSize: 12.5, textAlign: "center" }}>
          ما فيه أصناف هنا بعد.
        </Text>
      </View>
    );
  }

  const chosen = open;
  const plans = chosen?.plans ?? [];
  const plan = plans.find((one) => one.id === planId) ?? plans[0] ?? null;
  const cost = (item: StoreItem) =>
    plan && chosen && item.id === chosen.id ? price({ ...item, priceCoins: plan.priceCoins }) : price(item);

  return (
    <>
      {/* بطاقةُ الصنف: عرضٌ وشراء — الضغطة تفتح لا تشتري. */}
      {chosen ? (
        <Sheet onClose={() => { setShowing(false); setOpen(null); }} title={KIND_LABEL[chosen.kind] ?? "صنف"}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 16, paddingVertical: 8 }}>
            <View style={{ width: 80, height: 80, alignItems: "center", justifyContent: "center" }}>
              <Preview item={chosen} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: colors.ink, fontSize: 16, fontWeight: "700", writingDirection: "auto" }}>
                {chosen.name}
              </Text>
              <Text style={{ color: colors.muted, fontSize: 12.5, marginTop: 2 }}>
                {KIND_LABEL[chosen.kind] ?? "صنف"}
                {chosen.plusOnly ? " · لمشتركي آثار+" : ""}
                {chosen.kind === "BUNDLE" ? ` · ${ar(chosen.holds?.length ?? 0)} أصناف` : ""}
              </Text>
              <Text style={{ color: colors.clayInk, fontSize: 14, fontWeight: "600", marginTop: 4 }}>
                {chosen.earnedAfterDays !== null
                  ? `يُكتسب بعد ${ar(chosen.earnedAfterDays)} يوم`
                  : plan
                    ? `${coinText(cost(chosen))} · ${daysLabel(plan.days)}`
                    : coinText(price(chosen))}
              </Text>
              {expires[chosen.id] ? (
                <Text style={{ color: colors.muted, fontSize: 11.5, marginTop: 2 }}>{leftUntil(expires[chosen.id])}</Text>
              ) : null}
            </View>
          </View>

          {/*
            ما في الحزمة كاملاً — **بقرار المالك**: البطاقةُ ترسم ثلاثةً وتعدّ الباقي، فيُقرأ
            هنا كلُّه برسمه واسمه ونوعه قبل الشراء (القاعدة ٦).
          */}
          {chosen.kind === "BUNDLE" && (chosen.holds?.length ?? 0) > 0 ? (
            <View style={{ marginTop: 6 }}>
              <Text style={{ color: colors.muted, fontSize: 12, fontWeight: "600", marginBottom: 8 }}>
                ما في الحزمة ({ar(chosen.holds!.length)})
              </Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                {chosen.holds!.map(({ item: one }) => (
                  <View key={one.id} style={{ width: 72, alignItems: "center" }}>
                    <View
                      style={{
                        width: 60,
                        height: 60,
                        borderRadius: 14,
                        overflow: "hidden",
                        backgroundColor: firstColor(one.spec, colors.chip),
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {one.mediaId ? (
                        <MediaImage
                          mediaId={one.mediaId}
                          resizeMode={one.kind === "CHARM" || one.kind === "FRAME" ? "contain" : "cover"}
                          style={{ width: one.kind === "CHARM" ? 48 : 60, height: one.kind === "CHARM" ? 48 : 60 }}
                        />
                      ) : null}
                    </View>
                    <Text numberOfLines={1} style={{ color: colors.ink, fontSize: 11.5, marginTop: 4, writingDirection: "auto" }}>
                      {one.name}
                    </Text>
                    <Text style={{ color: colors.muted, fontSize: 10.5 }}>{KIND_LABEL[one.kind] ?? "صنف"}</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {/* القائمةُ المنسدلة للمُدد: المختارةُ ظاهرة، والضغطُ يفتح البقيّة. */}
          {plans.length > 0 && chosen.earnedAfterDays === null ? (
            <View style={{ marginTop: 8 }}>
              <Pressable
                onPress={() => setPicking((was) => !was)}
                style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", height: 44, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card }}
              >
                <Text style={{ color: colors.ink, fontSize: 13.5, fontWeight: "600" }}>
                  المدّة: {plan ? daysLabel(plan.days) : ""}
                </Text>
                <Text style={{ color: colors.muted, fontSize: 13 }}>{picking ? "▴" : "▾"}</Text>
              </Pressable>
              {picking ? (
                <View style={{ marginTop: 4, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, overflow: "hidden" }}>
                  {plans.map((one) => {
                    const on = plan?.id === one.id;
                    return (
                      <Pressable
                        key={one.id}
                        onPress={() => {
                          setPlanId(one.id);
                          setPicking(false);
                        }}
                        style={{ flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 14, paddingVertical: 11, backgroundColor: on ? colors.claySoft : "transparent" }}
                      >
                        <Text style={{ color: colors.ink, fontSize: 13.5, fontWeight: on ? "700" : "500" }}>{daysLabel(one.days)}</Text>
                        <Text style={{ color: colors.clayInk, fontSize: 13, fontWeight: "600" }}>
                          {coinText(price({ ...chosen, priceCoins: one.priceCoins }))}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </View>
          ) : null}

          <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
            <Pressable
              onPress={() => setShowing(true)}
              style={{ height: 48, paddingHorizontal: 18, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" }}
            >
              <Text style={{ color: colors.ink2, fontSize: 13.5, fontWeight: "600" }}>عرض</Text>
            </Pressable>

            {ownedSet.has(chosen.id) ? (
              chosen.kind === "BOOK" ? (
                <Pressable
                  onPress={() => {
                    setOpen(null);
                    router.push(studioHref() as never);
                  }}
                  style={{ flex: 1, height: 48, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.clay }}
                >
                  <Text style={{ color: colors.onBrand, fontSize: 14, fontWeight: "700" }}>اختره لكتابك</Text>
                </Pressable>
              ) : chosen.kind === "BUNDLE" ? (
                <View style={{ flex: 1, height: 48, borderRadius: 12, backgroundColor: colors.chip, alignItems: "center", justifyContent: "center" }}>
                  <Text style={{ color: colors.ink2, fontSize: 13, fontWeight: "600" }}>
                    صارت لك — ما فيها في إكسسواراتك
                  </Text>
                </View>
              ) : (
                <Pressable
                  disabled={pending}
                  onPress={() => {
                    if (wornId(chosen) === chosen.id) {
                      strip.mutate(
                        chosen.kind === "FRAME"
                          ? "FRAME"
                          : chosen.kind === "CHARM"
                            ? "CHARM"
                            : chosen.kind === "GALLERY"
                              ? "GALLERY"
                              : "BACKGROUND",
                      );
                    } else {
                      wear.mutate(chosen.id);
                    }
                    setOpen(null);
                  }}
                  style={{ flex: 1, height: 48, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: wornId(chosen) === chosen.id ? colors.chip : colors.clay }}
                >
                  <Text
                    style={{
                      color: wornId(chosen) === chosen.id ? colors.ink2 : colors.onBrand,
                      fontSize: 14,
                      fontWeight: "700",
                    }}
                  >
                    {wornId(chosen) === chosen.id ? "انزعه" : "ألبسه"}
                  </Text>
                </Pressable>
              )
            ) : (chosen.plusOnly && !isPlus) ||
              (chosen.earnedAfterDays !== null && daysHere < chosen.earnedAfterDays) ? (
              <View style={{ flex: 1, height: 48, borderRadius: 12, backgroundColor: colors.chip, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ color: colors.muted, fontSize: 13, fontWeight: "600" }}>
                  {chosen.plusOnly && !isPlus
                    ? "هذا الصنف لمشتركي آثار+"
                    : `باقي ${ar((chosen.earnedAfterDays ?? 0) - daysHere)} يوم`}
                </Text>
              </View>
            ) : chosen.earnedAfterDays !== null ? (
              <View style={{ flex: 1, height: 48, borderRadius: 12, backgroundColor: colors.chip, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ color: colors.ink2, fontSize: 13, fontWeight: "600" }}>
                  صار لك — البسه من إكسسواراتك
                </Text>
              </View>
            ) : (
              <Pressable
                disabled={pending}
                onPress={() => buy.mutate({ id: chosen.id, plan: plan?.id })}
                style={{ flex: 1, height: 48, borderRadius: 12, backgroundColor: colors.clay, alignItems: "center", justifyContent: "center", opacity: pending ? 0.6 : 1 }}
              >
                <Text style={{ color: colors.onBrand, fontSize: 14, fontWeight: "700" }}>
                  {pending ? "نشتري…" : `اشترِ بـ${coinText(cost(chosen))}`}
                </Text>
              </Pressable>
            )}
          </View>

          {/* ما اشتُري بمدّةٍ يُمدَّد من هنا: المدّةُ الجديدة تُضاف إلى ما بقي. */}
          {ownedSet.has(chosen.id) && plan && expires[chosen.id] ? (
            <Pressable
              disabled={pending}
              onPress={() => buy.mutate({ id: chosen.id, plan: plan.id })}
              style={{ height: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.clay, alignItems: "center", justifyContent: "center", marginTop: 8, opacity: pending ? 0.6 : 1 }}
            >
              <Text style={{ color: colors.clayInk, fontSize: 13.5, fontWeight: "700" }}>
                مدّد {daysLabel(plan.days)} بـ{coinText(cost(chosen))}
              </Text>
            </Pressable>
          ) : null}

          {/* والرصيد يُقال قبل الضغط لا بعده. */}
          {!ownedSet.has(chosen.id) &&
          chosen.earnedAfterDays === null &&
          !(chosen.plusOnly && !isPlus) &&
          coins < cost(chosen) ? (
            <Text style={{ color: colors.muted, fontSize: 11.5, textAlign: "center", marginTop: 8 }}>
              رصيدك {coinText(coins)} — ينقصك {coinText(cost(chosen) - coins)}
            </Text>
          ) : null}

          {/*
            نافذتا «عرض» والنتيجة **داخل** البطاقة لا بجانبها: آبل
            تعرض نافذةً واحدةً فوق الشاشة، فنافذةٌ أختٌ لنافذةٍ مفتوحة
            تُقدَّم خلفها فلا تُرى — وهذا سببُ أنّ «عرض» لم يكن يفعل شيئاً.
          */}
          {/* «عرض»: الرسم كاملاً. */}
          {showing && chosen ? (
            <Modal supportedOrientations={ORIENTATIONS} transparent animationType="fade" onRequestClose={() => setShowing(false)}>
              <Pressable
                onPress={() => setShowing(false)}
                style={{ flex: 1, backgroundColor: "rgba(14,26,36,.88)", alignItems: "center", justifyContent: "center", padding: 32 }}
              >
                {chosen.kind === "FRAME" || chosen.kind === "CHARM" ? (
                  /*
                    الإطارُ والتشارم على صورتك أنت قبل الشراء (القاعدة ٥٣٣) — **بقرار المالك**: الرسمُ
                    وحده لا يقول كيف سيبدو، والمعاينةُ هي هيئتُه في كلّ مكانٍ تظهر فيه صورتُك.
                  */
                  <View style={{ alignItems: "center", gap: 14 }}>
                    <Avatar
                      name={viewer?.name ?? ""}
                      mediaId={viewer?.avatarMediaId ?? null}
                      size={200}
                      frame={(chosen.kind === "FRAME" ? chosen : viewer?.frame ?? null) as never}
                      charm={(chosen.kind === "CHARM" ? chosen : viewer?.charm ?? null) as never}
                    />
                    <Text style={{ color: "#fff", fontSize: 15, fontWeight: "700", marginTop: 18 }}>{chosen.name}</Text>
                    <Text style={{ color: "rgba(255,255,255,.7)", fontSize: 12.5 }}>هكذا يظهر على صورتك</Text>
                  </View>
                ) : chosen.kind === "BOOK" ? (
                  <BookThumb item={chosen} height={380} />
                ) : chosen.mediaId || chosen.promoMediaId ? (
                  <MediaImage
                    mediaId={(chosen.mediaId ?? chosen.promoMediaId)!}
                    resizeMode="contain"
                    style={{ width: 280, height: 280 }}
                  />
                ) : (
                  <View style={{ width: 240, height: 240, borderRadius: 24, backgroundColor: firstColor(chosen.spec, colors.chip) }} />
                )}
              </Pressable>
            </Modal>
          ) : null}

          {/* والنتيجة نافذةٌ تُقرأ، لا سطرٌ في طرف الشاشة. */}
          {said ? (
            <Modal supportedOrientations={ORIENTATIONS} transparent animationType="fade" onRequestClose={() => setSaid(null)}>
              <View style={{ flex: 1, backgroundColor: "rgba(14,26,36,.5)", alignItems: "center", justifyContent: "center", paddingHorizontal: 32 }}>
                <View style={{ width: "100%", maxWidth: 300, borderRadius: 24, backgroundColor: colors.card, padding: 24 }}>
                  <Text
                    style={{
                      color: said.ok ? colors.clayInk : colors.live,
                      fontSize: 15,
                      fontWeight: "700",
                      textAlign: "center",
                    }}
                  >
                    {said.ok ? "تمّ الشراء" : said.error}
                  </Text>
                  <Text style={{ color: colors.muted, fontSize: 12.5, lineHeight: 21, textAlign: "center", marginTop: 6 }}>
                    {said.ok
                      ? chosen.kind === "BOOK"
                        ? "صار لك — تختاره لكتابك من «صمم كتابك» في تجهيز الكتاب."
                        : chosen.kind === "BUNDLE"
                        ? "ما فيها صار لك — تلبسه من إكسسواراتك في «أنا»."
                        : "صار لك — تلبسه الآن أو من إكسسواراتك في «أنا»."
                      : "اشحن نقاطك من زرّ الرصيد في أعلى المتجر ثم أعِد المحاولة."}
                  </Text>
                  {/* ما اشتُري يُلبَس من مكانه: لا رحلةَ إلى «أنا» ليلبس ما رآه للتوّ. */}
                  {said.ok && chosen.kind !== "BUNDLE" ? (
                    <Pressable
                      disabled={wear.isPending}
                      onPress={() => {
                        if (chosen.kind === "BOOK") router.push(studioHref() as never);
                        else wear.mutate(chosen.id);
                        setSaid(null);
                        setOpen(null);
                      }}
                      style={{ height: 46, borderRadius: 12, backgroundColor: colors.clay, alignItems: "center", justifyContent: "center", marginTop: 16 }}
                    >
                      <Text style={{ color: colors.onBrand, fontSize: 13.5, fontWeight: "700" }}>
                        {chosen.kind === "BOOK" ? "اختره الآن" : "ألبسه الآن"}
                      </Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    onPress={() => {
                      setSaid(null);
                      setOpen(null);
                    }}
                    style={{
                      height: 46,
                      borderRadius: 12,
                      alignItems: "center",
                      justifyContent: "center",
                      marginTop: said.ok && chosen.kind !== "BUNDLE" ? 8 : 16,
                      backgroundColor: said.ok && chosen.kind !== "BUNDLE" ? colors.chip : colors.clay,
                    }}
                  >
                    <Text
                      style={{
                        color: said.ok && chosen.kind !== "BUNDLE" ? colors.ink2 : colors.onBrand,
                        fontSize: 13.5,
                        fontWeight: "700",
                      }}
                    >
                      {said.ok && chosen.kind !== "BUNDLE" ? "لاحقاً" : "تمام"}
                    </Text>
                  </Pressable>
                </View>
              </View>
            </Modal>
          ) : null}
        </Sheet>
      ) : null}


      {error ? (
        <View style={{ marginBottom: 12, borderRadius: 12, backgroundColor: colors.claySoft, paddingHorizontal: 16, paddingVertical: 12 }}>
          <Text accessibilityRole="alert" style={{ color: colors.clayInk, fontSize: 12.5, fontWeight: "600" }}>
            {error}
          </Text>
        </View>
      ) : null}

      <Shelf strip={row}>
        {(row ? items.slice(0, STRIP_MAX) : items).map((item) => {
          const have = ownedSet.has(item.id);
          const worn = have && wornId(item) === item.id;
          const locked =
            (item.plusOnly && !isPlus) ||
            (item.earnedAfterDays !== null && daysHere < item.earnedAfterDays);

          return (
            <Pressable
              key={item.id}
              disabled={pending}
              onPress={() => {
                setError(null);
                // كلُّ بطاقةٍ تبدأ بأقصر مُددها مختارةً، والقائمةُ مطويّة.
                setPlanId(item.plans?.[0]?.id ?? null);
                setPicking(false);
                setOpen(item);
              }}
              style={{
                width: row ? stripTile : cell,
                alignItems: "center",
                gap: 10,
                paddingTop: 14,
                paddingBottom: 12,
                paddingHorizontal: 8,
                borderRadius: 16,
                backgroundColor: colors.card,
                borderWidth: worn ? 1.5 : 1,
                borderColor: worn ? colors.clay : colors.line,
                opacity: pending ? 0.6 : 1,
              }}
            >
              {item.earnedAfterDays !== null ? (
                <View style={{ position: "absolute", top: -8, alignSelf: "center", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2, backgroundColor: colors.gold }}>
                  <Text style={{ color: colors.card, fontSize: 9.5, fontWeight: "600" }}>يُكتسب</Text>
                </View>
              ) : item.limited ? (
                <View style={{ position: "absolute", top: -8, alignSelf: "center", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2, backgroundColor: colors.live }}>
                  <Text style={{ color: "#fff", fontSize: 9.5, fontWeight: "600" }}>محدودة</Text>
                </View>
              ) : null}

              <Preview item={item} />

              <Text style={{ color: colors.ink, fontSize: 11.5, fontWeight: "500" }} numberOfLines={1}>
                {item.name}
              </Text>

              {item.kind === "BUNDLE" && have ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <CheckIcon size={12} color={colors.clay} />
                  <Text style={{ color: colors.clayInk, fontSize: 10.5, fontWeight: "600" }}>
                    صارت لك
                  </Text>
                </View>
              ) : item.kind === "BUNDLE" ? (
                <>
                  <Text style={{ color: colors.faint, fontSize: 10 }}>
                    {ar(item.holds?.length ?? 0)} أصناف
                  </Text>
                  <Text style={{ color: colors.clayInk, fontSize: 11, fontWeight: "600" }}>
                    {coinText(price(item))}
                  </Text>
                </>
              ) : worn ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <CheckIcon size={12} color={colors.clay} />
                  <Text style={{ color: colors.clayInk, fontSize: 10.5, fontWeight: "600" }}>ملبوس</Text>
                </View>
              ) : have ? (
                <Text style={{ color: colors.clayInk, fontSize: 10.5, fontWeight: "600" }}>{item.kind === "BOOK" ? "عندك" : "ألبسه"}</Text>
              ) : locked ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <LockIcon size={11} color={colors.faint} />
                  <Text style={{ color: colors.faint, fontSize: 10.5 }}>
                    {item.earnedAfterDays !== null ? `${ar(item.earnedAfterDays)} يوم` : "آثار+"}
                  </Text>
                </View>
              ) : (
                <Text style={{ color: colors.clayInk, fontSize: 11, fontWeight: "600" }}>
                  {/* بمُدد: أرخصُها «من …» — والمدّةُ تُختار في البطاقة. */}
                  {item.plans?.length
                    ? `من ${coinText(price({ ...item, priceCoins: Math.min(...item.plans.map((one) => one.priceCoins)) }))}`
                    : coinText(price(item))}
                </Text>
              )}
            </Pressable>
          );
        })}
      </Shelf>
    </>
  );
}
