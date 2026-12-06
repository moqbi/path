import { View } from "react-native";
import { colors } from "../theme/tokens";

/**
 * حلقةٌ حول صورةٍ فيها قصّةٌ أو نوتٌ لم تُشاهَد (القاعدة ٣١٩).
 *
 * **ساكنةٌ بلا نبض** — **بقرار المالك**، ونقضاً للهالات في ٣٢٠ و٣٢٩: كانت كلُّ حلقةٍ تدخل
 * الشاشة تُعيد إطلاق النبض، فالتمريرُ في الخطّ الزمنيّ يُبقيه دائراً بلا توقّف، ومع كلّ حلقةٍ
 * ثلاثةُ عروضٍ متحرّكة — فسخن الجوّالُ وعلّق الخيطُ الرئيسيّ (Sentry). واللونُ وحده يقول
 * «فيها ما لم تره». والاسمُ باقٍ لمن يستورده.
 * `size` قطرُ الصورة، والحلقةُ خلفها فلا تحجب الإطار ولا التشارم.
 */
export function PulseRing({ size, color = colors.clay }: { size: number; color?: string }) {
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        width: size + 6,
        height: size + 6,
        left: -3,
        top: -3,
        borderRadius: (size + 6) / 2,
        borderWidth: 2.5,
        borderColor: color,
      }}
    />
  );
}
