import { useContext, useMemo } from "react";
import { Platform } from "react-native";
import { Tabs } from "expo-router";
import { NativeTabs } from "expo-router/unstable-native-tabs";

import { GlassBar, NATIVE_TABS, useAppBadge } from "../../components/glass-bar";
import { ar } from "../../lib/format";
import { colors } from "../../theme/tokens";
import { useSession } from "../../lib/session";
import { useTabAvatar } from "../../lib/tab-avatar";
import { EdgeContext, SideContext, useEdges } from "../../lib/pane";
import { useVerticalBar, useWatchVerticalBar } from "../../lib/vertical-bar";

// الإصدارُ الجديد يجعلها أبناءَ `Trigger` لا تصديراتٍ مستقلّة (القاعدة ٣٩٨).
const { Icon, Label, Badge } = NativeTabs.Trigger;

/**
 * التبويباتُ الخمسة: اللحظات، الأصدقاء، المحادثات، المتجر، أنا.
 *
 * **على آبل شريطُ النظام نفسه** (`NativeTabs` ← `UITabBarController`) — **بقرار
 * المالك** (القاعدة ٢٦١): عدسةُ الزجاج التي تكبّر ما تحتها وتلوّنه لا يرسمها
 * تطبيقٌ بنفسه، يرسمها شريطُ آبل لمن يستعمله — كالهاتف وواتساب. وكلُّ تقليدٍ لها
 * في جافاسكربت خرج مغبّشاً أو طبقتين. والثمنُ ما يفرضه النظام: خمسةُ تبويباتٍ
 * لا ستّة (الإشعاراتُ صارت أيقونةً في رأس اللحظات)، ولا ضغطةَ مطوّلة (العدساتُ
 * أزرارٌ فوق اللحظات)، وما لا تبويبَ له يُفتح فوق الشريط لا تحته (ملفُّ الصديق
 * والإشعارات في المكدّس الجذر).
 *
 * وأندرويد والويب على الشريط الزجاجيّ المرسوم (`GlassBar`) كما كان، بالتبويبات
 * الخمسة نفسها.
 */
export default function TabsLayout() {
  const { unread } = useAppBadge();
  // «أنا» صورةُ صاحبها كما كانت في الشريط الزجاجيّ (القاعدة ٢٢٨).
  const avatar = useTabAvatar(useSession((state) => state.me?.avatarMediaId));

  /*
    وعلى الآيباد الشريطُ الزجاجيّ في الأسفل لا شريطُ آبل: آيباد ١٨ فما بعده يرفع شريطَ
    `UITabBarController` إلى أعلى الشاشة ولا خيارَ يُنزله — والتطبيقُ تُلمس تبويباتُه بالإبهام.
  */
  /*
    **وعلى iPhone Duo مطويّاً الشريطُ في جانب الشاشة** (القاعدة ٤٩٤): النظامُ ينقله بنفسه، وما
    نرسمه نحن — القوائمُ والرؤوسُ وزرُّ النشر — يبتعد عنه بالحافّة نفسها (`EdgeContext`)،
    والعرضُ يُحسب بدونه (`SideContext`).
  */
  useWatchVerticalBar();
  const side = useVerticalBar();
  // الشريطُ فوق حافّة الجذر لا مكانها (القاعدة ٥١٤).
  const root = useEdges();
  const rootSide = useContext(SideContext);
  /*
    وعمودُ iPhone Duo تحشوه كلُّ شاشةِ تبويبٍ بنفسها (`useDuoPad` — القاعدة ٥١٤)، فما قاسته الوحدةُ
    من الشريط في ذلك العمود لا يُضاف إليه: كان سيُحسب مرّتين.
  */
  const own = rootSide > 0 ? { left: 0, right: 0, vertical: side.vertical } : side;
  const edges = useMemo(
    () => ({ left: root.left + own.left, right: root.right + own.right }),
    [root.left, root.right, own.left, own.right],
  );

  if (NATIVE_TABS) {
    return (
      <SideContext.Provider value={rootSide + own.left + own.right}>
        <EdgeContext.Provider value={edges}>
      <NativeTabs
        backBehavior="history"
        tintColor={colors.clay}
        badgeBackgroundColor={colors.live}
        // قبل iOS 26 زجاجٌ داكن بالمادّة؛ ومن ٢٦ يتبع المظهرَ الداكن (`_layout.tsx`).
        blurEffect="systemChromeMaterialDark"
      >
        <NativeTabs.Trigger name="index" disableScrollToTop>
          <Icon sf={{ default: "house", selected: "house.fill" }} />
          <Label>اللحظات</Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="circle" disableScrollToTop>
          <Icon sf={{ default: "person.2", selected: "person.2.fill" }} />
          <Label>الأصدقاء</Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="messages" disableScrollToTop>
          <Icon sf={{ default: "bubble.left", selected: "bubble.left.fill" }} />
          <Label>المحادثات</Label>
          {unread > 0 ? <Badge>{unread > 99 ? "+٩٩" : ar(unread)}</Badge> : <Badge hidden />}
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="store" disableScrollToTop>
          <Icon sf={{ default: "bag", selected: "bag.fill" }} />
          <Label>المتجر</Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="me" disableScrollToTop>
          {avatar ? (
            <Icon src={avatar} renderingMode="original" />
          ) : (
            <Icon sf={{ default: "person.crop.circle", selected: "person.crop.circle.fill" }} />
          )}
          <Label>أنا</Label>
        </NativeTabs.Trigger>
      </NativeTabs>
        </EdgeContext.Provider>
      </SideContext.Provider>
    );
  }

  return (
    <Tabs
      // الرجوعُ بتاريخ التنقّل لا إلى أوّل تبويب.
      backBehavior="history"
      // الشريطُ زجاجٌ عائمٌ يُرسم بنفسه (القاعدة ٢٢٨)، والمحتوى يمرّ تحته.
      tabBar={(props) => <GlassBar {...props} />}
      screenOptions={{
        headerShown: false,
        // الشاشةُ على أرضيّتها — شفّافةً حين يلبس صاحبُها ثيماً بصورة.
        sceneStyle: { backgroundColor: colors.ground },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "اللحظات" }} />
      <Tabs.Screen name="circle" options={{ title: "الأصدقاء" }} />
      <Tabs.Screen name="messages" options={{ title: "المحادثات" }} />
      <Tabs.Screen name="store" options={{ title: "المتجر" }} />
      <Tabs.Screen name="me" options={{ title: "أنا" }} />
    </Tabs>
  );
}
