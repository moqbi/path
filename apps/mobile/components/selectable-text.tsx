import { TagSpans } from "./tag-text";
import { useEffect, useRef, useState } from "react";
import { Platform, type TextStyle, type StyleProp } from "react-native";
import { Text, TextInput } from "./type";
import { DEV_FEATURES } from "../lib/dev-features";
import { onScrolled } from "../lib/scrolled";

/**
 * نصٌّ يُحدَّد ويُنسخ بقائمة آبل كاملةً (القاعدة ٣٦٦): نسخ، وتحديد الكل،
 * وترجمة، وبحث، ومشاركة — بالضغط المطوّل، ومعه مقبضا التحديد.
 *
 * **`selectable` على `Text` لا يكفي في آبل**: في المعمارية الجديدة
 * (`RCTParagraphComponentView`) يفتح قائمةً فيها «نسخ» وحدها للنصّ كلّه، بلا
 * مقابض ولا ترجمة. فالنصُّ هنا حقلٌ لا يُكتب فيه (`editable={false}`) — وهو
 * `UITextView` يملك قائمةَ النظام كلَّها — بلا وحدةٍ أصليّة، فيصل بتحديث.
 * وأندرويد على `Text selectable`: قائمتُه هناك قائمةُ النظام كاملة.
 *
 * **والنقرةُ تبقى نقرة** (`onTap`): الحقلُ يأخذ اللمسة من الغلاف تحته، فتُقاس
 * النقرةُ بنفسها — نزولٌ ورفعٌ في أقلّ من ربع ثانية — والضغطُ المطوّل للتحديد.
 * في نسخة التطوير وحدها (القاعدة ٢٩١)، والإنتاجُ على `Text` كما كان.
 *
 * **وسحبةٌ تبدأ من النصّ ليست نقرة** (القاعدة ٣٧٢): القائمةُ تأخذ اللمسةَ من الحقل
 * حين تبدأ تمريرها فيصله `onPressOut` في أقلّ من ربع ثانية — فكانت كلُّ سحبةٍ سريعة
 * تبدأ من وسط اللحظة تفتحها. فالنقرةُ تُردّ إن تحرّك الإصبعُ أكثرَ من ثمانية، أو بدأ
 * تمريرٌ بعد النزول (`onScrolled`)، والقرارُ بعد إطارين يصل فيهما نداءُ التمرير.
 *
 * **والحقلُ لا يُبنى إلا حين يُطلب التحديد**: `UITextView` لكلّ لحظةٍ وتعليق كان يُنشأ مع كلّ
 * صفٍّ يدخل الشاشة، وبناؤه ثقيل (TextKit 2) — فعلّق الخيطَ الرئيسيّ ثوانيَ (Sentry
 * ATHAR-MOBILE-17/1X). فالنصُّ `Text` عاديّ، والضغطُ المطوّل يُبدله حقلاً محدَّداً كلُّه بمقبضيه
 * وتظهر قائمةُ آبل بلمسةٍ عليه، والتمريرُ يُعيده نصّاً.
 */
export function SelectableText({
  text,
  style,
  onTap,
}: {
  text: string;
  style?: StyleProp<TextStyle>;
  onTap?: () => void;
}) {
  const downAt = useRef(0);
  const downXY = useRef({ x: 0, y: 0 });
  const scrolledSince = useRef(false);
  const [picking, setPicking] = useState(false);
  /*
    التحديدُ الأوّل كلُّه ثمّ يتبع المقبضين (القاعدة ٥٣٧): كان `selection` ثابتاً على النصّ كلّه،
    فكلُّ سحبةِ مقبضٍ ترتدّ إلى الطرفين — فلا يُحدَّد جزءٌ إلا بعناء. الآن يُكتب ما يختاره الإصبع.
  */
  const [sel, setSel] = useState({ start: 0, end: text.length });
  useEffect(() => {
    if (picking) setSel({ start: 0, end: text.length });
  }, [picking, text.length]);
  // الحقلُ يعود نصّاً مع أوّل تمرير — والمستمعُ للمحدَّد وحده لا لكلّ نصٍّ على الشاشة.
  useEffect(() => (picking ? onScrolled(() => setPicking(false)) : undefined), [picking]);

  if (!DEV_FEATURES) {
    return (
      <Text style={style}>
        <TagSpans text={text} />
      </Text>
    );
  }

  if (Platform.OS === "ios" && !picking) {
    return (
      <Text style={style} onPress={onTap} onLongPress={() => setPicking(true)} suppressHighlighting>
        <TagSpans text={text} />
      </Text>
    );
  }

  if (Platform.OS !== "ios") {
    return (
      <Text selectable style={style} onPress={onTap} suppressHighlighting>
        <TagSpans text={text} />
      </Text>
    );
  }

  return (
    <TextInput
      value={text}
      editable={false}
      selection={sel}
      onSelectionChange={(event) => setSel(event.nativeEvent.selection)}
      onBlur={() => setPicking(false)}
      multiline
      scrollEnabled={false}
      // حقلٌ للقراءة: لا لوحةَ مفاتيح ولا تصحيحَ ولا روابطُ تفتح سفاري (القاعدة ٦٢).
      dataDetectorTypes="none"
      onPressIn={(event) => {
        downAt.current = Date.now();
        downXY.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY };
        scrolledSince.current = false;
      }}
      onPressOut={(event) => {
        if (!onTap || Date.now() - downAt.current >= 250) return;
        const moved = Math.hypot(
          event.nativeEvent.pageX - downXY.current.x,
          event.nativeEvent.pageY - downXY.current.y,
        );
        if (moved > 8) return;
        setTimeout(() => {
          if (!scrolledSince.current) onTap();
        }, 40);
      }}
      style={[style, { paddingTop: 0, paddingBottom: 0, paddingHorizontal: 0, backgroundColor: "transparent" }]}
    />
  );
}
