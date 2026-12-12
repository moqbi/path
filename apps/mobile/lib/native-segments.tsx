import type { ComponentType } from "react";
import { Platform, View, type ViewStyle } from "react-native";
import { requireOptionalNativeModule } from "expo";
import { Text } from "../components/type";
import type { Segment } from "../components/glass-segments";

/**
 * شريطُ الأبواب الأصليّ من آبل (القاعدة ٥٨٢) — **بقرار المالك**: `Picker` بنمط `segmented` من SwiftUI
 * (`@expo/ui`)، وهو في iOS 26 شريطُ النظام بزجاجه وعدسته التي تكبّر ما تحتها وهي تُسحب — لا شيءَ مرسوم.
 * وترتيبُ الأبواب يتبع لغةَ التطبيق (عربيٌّ — القاعدة ١٨٨) فالأوّلُ في اليمين.
 *
 * **والوحدةُ اختياريّة** (القاعدة ١٢٤): بناءٌ قبلها يصله التحديث فيرسم الشريطَ القديم ولا يسقط —
 * فالحزمةُ تُستورد بعد ثبوت الوحدة لا قبلها. وما يُكتب تحت الباب (دائرةٌ مختارة، «مضاف») سطرٌ تحته،
 * لأنّ الشريطَ الأصليّ لا يحمل إلا عناوينه.
 */
type Props = { items: Segment[]; style?: ViewStyle };
let Native: ComponentType<Props> | null = null;

if (Platform.OS === "ios" && requireOptionalNativeModule("ExpoUI")) {
  try {
    /* eslint-disable @typescript-eslint/no-require-imports */
    const ui = require("@expo/ui/swift-ui") as typeof import("@expo/ui/swift-ui");
    const mod = require("@expo/ui/swift-ui/modifiers") as typeof import("@expo/ui/swift-ui/modifiers");
    /* eslint-enable @typescript-eslint/no-require-imports */
    Native = function Segments({ items, style }: Props) {
      const selected = items.find((one) => one.on)?.key;
      const subs = items.some((one) => one.sub);
      return (
        <View style={style}>
          <ui.Host matchContents={{ vertical: true }} style={{ alignSelf: "stretch" }}>
            <ui.Picker
              selection={selected}
              onSelectionChange={(key: string) => items.find((one) => one.key === key)?.onPress()}
              modifiers={[mod.pickerStyle("segmented"), mod.environment("colorScheme", "dark")]}
            >
              {items.map((seg) => (
                <ui.Text key={seg.key} modifiers={[mod.tag(seg.key)]}>
                  {seg.label}
                </ui.Text>
              ))}
            </ui.Picker>
          </ui.Host>
          {subs ? (
            <View style={{ flexDirection: "row", marginTop: 4 }}>
              {items.map((seg) => (
                <Text key={seg.key} numberOfLines={1} style={{ flex: 1, color: "#C98A12", fontSize: 10.5, fontWeight: "700", textAlign: "center" }}>
                  {seg.sub ?? ""}
                </Text>
              ))}
            </View>
          ) : null}
        </View>
      );
    };
  } catch {
    Native = null;
  }
}

export const NativeSegments = Native;
