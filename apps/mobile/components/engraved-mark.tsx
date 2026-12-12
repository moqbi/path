import { View } from "react-native";
import { BlendColor, Canvas, Group, Image as SkImage, Shadow, useImage } from "@shopify/react-native-skia";
import { colors } from "../theme/tokens";

/**
 * علامةُ آثار محفورةً في أرضيّة الشاشة (القاعدة ٥٨٠) — **بقرار المالك**، بحفر طاولات الألعاب نفسه
 * (`apps/games-ui/src/engrave.tsx`): لا ملصقةً فوق الأرض بل غائرةً فيها. شكلُها من شفافيّتها وحدها:
 * قاعٌ أغمقُ من الأرض، وظلٌّ داخليّ على حافّتها العليا كأنّ الضوءَ من فوق لا يصل داخلها، وحافّةٌ مضيئة
 * تحت حافّتها السفلى حيث ترتفع الأرضُ ثانيةً. والدرجاتُ من لون الأرض: الفاتحةُ تحتاج قاعاً أخفّ وحافّةً
 * أنصع، والداكنةُ درجاتِ «ليل آثار» في الألعاب. والمقاساتُ بوحدات لوحة الحفر (١٠٠) مضروبةً في المقاس.
 */
function light(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return true;
  const n = parseInt(m[1], 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.55;
}

export function EngravedMark({ size = 120 }: { size?: number }) {
  const mark = useImage(require("../assets/athr-mark.png"));
  const tone = light(colors.groundSolid) ? { body: 0.13, rim: 0.34, lip: 0.75 } : { body: 0.32, rim: 0.5, lip: 0.12 };
  const u = size / 100;
  const pad = 6 * u;
  const box = { x: pad, y: pad, width: size - pad * 2, height: size - pad * 2 };
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size + 3 * u }}>
      {mark ? (
        <Canvas style={{ width: size, height: size + 3 * u }}>
          {/* الحافّةُ المضيئة: نسخةٌ بيضاء أنزلُ قليلاً، يُمحى منها ما تحت العلامة فلا يبقى إلا خيطُها تحت الحافّة. */}
          <Group layer>
            <SkImage image={mark} {...box} y={box.y + 1.4 * u} fit="contain" opacity={tone.lip}>
              <BlendColor color="#FFFFFF" mode="srcIn" />
            </SkImage>
            <SkImage image={mark} {...box} fit="contain" blendMode="dstOut" />
          </Group>
          {/* القاعُ وظلُّه الداخليّ على الحافّة العليا. */}
          <SkImage image={mark} {...box} fit="contain" opacity={tone.body}>
            <BlendColor color="#000000" mode="srcIn" />
            <Shadow dx={0} dy={2.4 * u} blur={1.4 * u} color={`rgba(0,0,0,${tone.rim})`} inner />
          </SkImage>
        </Canvas>
      ) : null}
    </View>
  );
}
