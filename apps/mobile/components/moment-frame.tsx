import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { Animated, PanResponder, Pressable, View, useWindowDimensions } from "react-native";
import { useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BlurView } from "expo-blur";
import { Text } from "./type";
import { BackChevron, ScreenHeader } from "./screen-header";
import { ReportSheet } from "./report-sheet";
import { BellIcon, FlagIcon, MessageIcon, MuteIcon } from "./icons";
import { showToast } from "./accounts-sheet";
import { api } from "../lib/api";
import { chatRefused } from "../lib/dm-closed";
import { go, usePaneRoute } from "../lib/pane";
import { colors } from "../theme/tokens";
import { SheetHost } from "../lib/sheet-host";
import { FacesSheet } from "./faces";
import { CommentReactSheet } from "./comment-react-sheet";
import { ReactSheet } from "./react-sheet";
import { BadgeSheet } from "./badge-sheet";
import { PhotoViewer } from "./photo-viewer";
import { VideoViewer } from "./video-viewer";
import { EditSheet } from "./edit-sheet";
import { PlaceVisitors } from "./place-visitors";

/** داخل النافذة الزجاجيّة (لا لوحة الشاشة العريضة): ما يُرسم تحتها يكون شفّافاً بحبرٍ فاتح. */
const GlassContext = createContext(false);
export const useMomentGlass = () => useContext(GlassContext);

/** قائمةُ «…» مفتوحةٌ أم لا — في النافذة كلِّها، فلمسةٌ في أيّ موضعٍ منها تطويها (القاعدة ٥٣٣). */
const MenuContext = createContext<{ open: boolean; setOpen: (v: boolean | ((v: boolean) => boolean)) => void } | null>(null);

/**
 * اللحظةُ نافذةٌ زجاجيّة لا صفحة (القاعدة ٥٢٥) — **برسم المالك**: تصعد فوق ما فُتحت منه
 * فيبقى الخطُّ الزمنيّ ظاهراً فوقها، والضغطُ عليه يُغلقها. في رأسها الرجوعُ يميناً والعنوانُ
 * و«…» يساراً. وفي لوحة الشاشة العريضة (القاعدة ٤٦٤) رأسُ الشاشة المعتاد بلا نافذة.
 */
export function MomentFrame({ children, menu }: { children: ReactNode; menu?: ReactNode }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const inPane = usePaneRoute() !== null;
  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const [menuOpen, setMenuOpen] = useState(false);
  const menuState = useMemo(() => ({ open: menuOpen, setOpen: setMenuOpen }), [menuOpen]);
  const { height } = useWindowDimensions();
  const drop = useRef(new Animated.Value(0)).current;
  const closing = useRef(false);
  /*
    السحبُ إلى أسفل من الرأس يُنزل النافذةَ مع الإصبع، وما تجاوز ١٢٠ أو أُفلت بسرعةٍ يُكمل
    نزولَه ويُغلقها، وإلّا عادت بارتداد (كالقاعدة ٢٤٧). والحركةُ على الخيط الأصليّ.
  */
  const grip = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_, g) => drop.setValue(Math.max(0, g.dy)),
        onPanResponderRelease: (_, g) => {
          if (g.dy > 120 || g.vy > 1) {
            if (closing.current) return;
            closing.current = true;
            Animated.timing(drop, { toValue: height, duration: 200, useNativeDriver: true }).start(() => close());
          } else {
            Animated.spring(drop, { toValue: 0, useNativeDriver: true, bounciness: 6 }).start();
          }
        },
        onPanResponderTerminate: () => Animated.spring(drop, { toValue: 0, useNativeDriver: true }).start(),
      }),
    [height], // eslint-disable-line react-hooks/exhaustive-deps
  );

  if (inPane) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.ground }}>
        <ScreenHeader title="لحظة" back="/" right={menu ?? undefined} />
        {children}
      </View>
    );
  }

  return (
    <GlassContext.Provider value>
      <MenuContext.Provider value={menuState}>
      <Animated.View style={{ flex: 1, transform: [{ translateY: drop }] }}>
        <Pressable accessibilityLabel="أغلق" onPress={close} style={{ height: insets.top + 36 }} {...grip.panHandlers} />
        <View style={{ flex: 1, borderTopLeftRadius: 26, borderTopRightRadius: 26, overflow: "hidden" }}>
          {/* الزجاجُ تحت النافذة كلِّها لا تحت رأسها وحده — زجاجُ الشريط السفليّ نفسه (القاعدة ٢٢٨). */}
          <BlurView intensity={80} tint="systemUltraThinMaterialDark" style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0 }} />
          <View style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, backgroundColor: "rgba(14,26,36,.55)" }} />
          <View
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              height: 1,
              backgroundColor: "rgba(255,255,255,.22)",
            }}
          />
          {/*
            الرأسُ بلا قصّ وفوق ما تحته: قائمةُ «…» تتدلّى منه فوق البطاقة. ويُسحب إلى أسفل
            فتنزل النافذةُ مع الإصبع وتُغلق (القاعدة ٥٣٣). والرجوعُ في اليمين والقائمةُ في اليسار
            بموضعٍ مطلق — لا يتبعان اتجاه صفٍّ قد لا يصله اتجاهُ الجذر في نافذةٍ شفّافة.
          */}
          <View style={{ zIndex: 20, elevation: 20 }} {...grip.panHandlers}>
            <View style={{ alignItems: "center", paddingTop: 8 }}>
              <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: "rgba(255,255,255,.35)" }} />
            </View>
            <View style={{ height: 54, justifyContent: "center" }}>
              <Text style={{ color: "#fff", fontSize: 17, fontWeight: "800", textAlign: "center" }}>لحظة</Text>
              <Pressable
                accessibilityLabel="رجوع"
                onPress={close}
                hitSlop={8}
                style={{ position: "absolute", right: 14, top: 8, width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,.12)" }}
              >
                <BackChevron color="#fff" />
              </Pressable>
              {menu ? <View style={{ position: "absolute", left: 14, top: 8 }}>{menu}</View> : null}
            </View>
          </View>
          {children}
          {/* لمسةٌ في أيّ موضعٍ من النافذة والقائمةُ مفتوحة تطويها ولا تصل إلى ما تحتها. */}
          {menuOpen ? (
            <Pressable
              accessibilityLabel="أغلق القائمة"
              onPress={() => setMenuOpen(false)}
              style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, zIndex: 15, elevation: 15 }}
            />
          ) : null}
        </View>
      </Animated.View>
      </MenuContext.Provider>
      {/*
        النوافذُ داخل نافذة اللحظة لا في الجذر (القاعدة ١٢٦): من الجذر لا تُعرض فوقها، ويبقى
        حاجبُها فيعلق التطبيق — هكذا كان «+N» لا يفتح شيئاً ثمّ لا يستجيب شيء.
      */}
      <SheetHost>
        <PhotoViewer />
        <VideoViewer />
        <PlaceVisitors />
        <ReactSheet />
        <EditSheet />
        <BadgeSheet />
        <FacesSheet />
        <CommentReactSheet />
      </SheetHost>
    </GlassContext.Provider>
  );
}

/**
 * «…» اللحظة (القاعدة ٥٢٥): رسالةٌ إلى صاحبها، وبلاغٌ عنها، وكتمُ تنبيهاتها وحدها — لا تنبيهاتِ
 * صاحبها كلِّها. وصاحبُها يرى الكتمَ وحده: لا يراسل نفسه ولا يُبلغ عن لحظته.
 */
export function MomentMenu({
  momentId,
  author,
  mine,
}: {
  momentId: string;
  author: { id: string; name: string; avatarMediaId?: string | null };
  mine: boolean;
}) {
  const router = useRouter();
  const client = useQueryClient();
  const shared = useContext(MenuContext);
  const [ownOpen, setOwnOpen] = useState(false);
  const open = shared ? shared.open : ownOpen;
  const setOpen = shared ? shared.setOpen : setOwnOpen;
  const [report, setReport] = useState(false);
  const flags = useQuery({
    queryKey: ["moment-flags", momentId],
    queryFn: () => api<{ saved: boolean; muted: boolean }>(`/v1/moments/${momentId}/flags`),
    enabled: open,
  });
  const muted = flags.data?.muted ?? false;

  const mute = useMutation({
    mutationFn: (on: boolean) =>
      api(`/v1/moments/${momentId}/mute`, { method: "PUT", body: JSON.stringify({ on }) }),
    onSuccess: (_, on) => {
      client.setQueryData(["moment-flags", momentId], (old: { saved: boolean; muted: boolean } | undefined) => ({
        saved: old?.saved ?? false,
        muted: on,
      }));
      showToast({ name: "", avatarMediaId: null, lead: on ? "لن تصلك تنبيهات هذه اللحظة" : "رجعت تنبيهات هذه اللحظة", place: "top" });
    },
  });
  const talk = useMutation({
    mutationFn: () => api<{ id: string }>(`/v1/dm/with/${author.id}`, { method: "POST" }),
    onSuccess: (row) => go(router, `/dm/${row.id}` as never),
    onError: (problem) => chatRefused(problem, author.avatarMediaId ?? null),
  });

  const row = (label: string, icon: ReactNode, onPress: () => void, danger = false) => (
    <Pressable
      key={label}
      onPress={() => {
        setOpen(false);
        onPress();
      }}
      style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 12 }}
    >
      {icon}
      <Text style={{ color: danger ? colors.live : colors.ink, fontSize: 14.5, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );

  return (
    <View>
      <Pressable
        accessibilityLabel="المزيد"
        onPress={() => setOpen((v) => !v)}
        hitSlop={8}
        style={{ width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,.12)" }}
      >
        <View style={{ flexDirection: "row", gap: 3 }}>
          {[0, 1, 2].map((dot) => (
            <View key={dot} style={{ width: 4.5, height: 4.5, borderRadius: 3, backgroundColor: "#fff" }} />
          ))}
        </View>
      </Pressable>
      {open ? (
        <View
          style={{
            position: "absolute",
            top: 44,
            left: 0,
            minWidth: 230,
            borderRadius: 16,
            backgroundColor: colors.card,
            borderWidth: 1,
            borderColor: colors.line,
            shadowColor: "#000",
            shadowOpacity: 0.18,
            shadowRadius: 14,
            shadowOffset: { width: 0, height: 6 },
            elevation: 8,
            zIndex: 50,
          }}
        >
          {mine ? null : row(`أرسل رسالة إلى ${author.name}`, <MessageIcon size={19} color={colors.ink2} />, () => talk.mutate())}
          {row(
            muted ? "شغّل تنبيهات هذه اللحظة" : "اكتم تنبيهات هذه اللحظة",
            muted ? <BellIcon size={19} color={colors.ink2} /> : <MuteIcon size={19} color={colors.ink2} />,
            () => mute.mutate(!muted),
          )}
          {mine ? null : row("إبلاغ عن اللحظة", <FlagIcon size={19} color={colors.live} />, () => setReport(true), true)}
        </View>
      ) : null}
      {report ? <ReportSheet target="MOMENT" targetId={momentId} onClose={() => setReport(false)} /> : null}
    </View>
  );
}
