import { createContext, useContext, useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BlurView } from "expo-blur";
import { Text } from "./type";
import { ScreenHeader } from "./screen-header";
import { ReportSheet } from "./report-sheet";
import { BackIcon, BellIcon, FlagIcon, MessageIcon, MuteIcon } from "./icons";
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
      <View style={{ flex: 1 }}>
        <Pressable accessibilityLabel="أغلق" onPress={close} style={{ height: insets.top + 36 }} />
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
          {/* الرأسُ بلا قصّ وفوق ما تحته: قائمةُ «…» تتدلّى منه فوق البطاقة. */}
          <View style={{ zIndex: 20, elevation: 20 }}>
            <View style={{ alignItems: "center", paddingTop: 8 }}>
              <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: "rgba(255,255,255,.35)" }} />
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 8, gap: 10 }}>
              <Pressable
                accessibilityLabel="رجوع"
                onPress={close}
                hitSlop={8}
                style={{ width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,.12)" }}
              >
                <BackIcon size={20} color="#fff" />
              </Pressable>
              <Text style={{ flex: 1, color: "#fff", fontSize: 17, fontWeight: "800", textAlign: "center" }}>لحظة</Text>
              {menu ?? <View style={{ width: 38 }} />}
            </View>
          </View>
          {children}
        </View>
      </View>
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
  const [open, setOpen] = useState(false);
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
