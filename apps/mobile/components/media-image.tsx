import { useEffect, useMemo, useState } from "react";
import { Dimensions, PixelRatio, StyleSheet, type ImageStyle, type StyleProp } from "react-native";
import { Image } from "expo-image";
import { baseUrl, currentAccess, renewAccess, watchAccess } from "../lib/api";

/** مقاساتُ الخادم (`WIDTHS` في `routes/v1/media.ts`) — يُطلب أصغرُ ما يكفي. */
const WIDTHS = [96, 192, 320, 480, 720, 1080, 1440];

/**
 * عرضُ ما يُرسم بالبكسل من نمطه: رقمٌ في `width`/`height` يكفي، وإلّا عرضُ الشاشة —
 * ما لا يُعرف مقاسُه يملأ عرضَ البطاقة غالباً.
 */
function widthOf(style: StyleProp<ImageStyle>, size?: number): number {
  const flat = StyleSheet.flatten(style) ?? {};
  const w = typeof flat.width === "number" ? flat.width : 0;
  const h = typeof flat.height === "number" ? flat.height : 0;
  const dp = size ?? (Math.max(w, h) || Dimensions.get("window").width);
  const px = dp * PixelRatio.get();
  return WIDTHS.find((one) => one >= px) ?? WIDTHS[WIDTHS.length - 1];
}

/**
 * صورةٌ من الخادم.
 *
 * الملفات خلف التوكن — الدلو مغلق ولا رابط مباشر يخرج منه — فكل صورةٍ
 * تحمل ترويستها. والتوكن في الترويسة لا في العنوان: عناوين الصور تُسجّل
 * في الوسطاء والذاكرة الخبيئة، والترويسة لا تُسجَّل.
 *
 * وتوكن الوصول يعيش خمس عشرة دقيقة: صورةٌ تُطلب بعد انتهائه تُردّ
 * بـ401 و`<Image>` لا يعيد المحاولة وحده. فالخطأ يُقرأ هنا انتهاءً،
 * ويُجدَّد مرّةً واحدة، ثم يُعاد التركيب بمفتاحٍ جديد.
 *
 * **و`expo-image` لا `<Image>` من React Native**: الأخير يفكّ الصورة
 * المتحرّكة (صورُ عرض آثار+، القاعدة ٨٢) إطاراً إطاراً على خيطٍ خلفيّ
 * — فإذا أُعيد رسمُ القائمة (تحديثٌ، أو توكنٌ تجدّد فتغيّر المفتاح)
 * وهو في منتصف إطار، قرأ من صورةٍ حُرّرت فمات التطبيق بـ`SIGTRAP` في
 * `RCTAnimatedImage animatedImageFrameAtIndex`. وهو ما وقع فعلاً «بعد
 * أن يعمل التطبيق فترة». و`expo-image` يفكّها بـSDWebImage، وتلك تملك
 * الإطار حتى تفرغ منه — وخبيئتُه على القرص تُغني عن إعادة التنزيل.
 */
export function MediaImage({
  mediaId,
  style,
  resizeMode = "cover",
  position,
  onSize,
  blurRadius,
  fade = true,
  gray = false,
  size,
  full = false,
}: {
  mediaId: string | null | undefined;
  style?: StyleProp<ImageStyle>;
  /** `fill` يمدّ الصورةَ على صندوقها — إطارُ قاعة المعرض المرسوم (القاعدة ٣٥٠). */
  resizeMode?: "cover" | "contain" | "fill";
  /** موضعُ القصّ بالمئة — صورةُ اللحظة كما ضبطها صاحبُها في إطار البطاقة. */
  position?: { x: number; y: number };
  /** أبعاد الملف كما وصلت — يحتاجها من يحسب موضع الغلاف بنفسه. */
  onSize?: (width: number, height: number) => void;
  /** تغبيشٌ — لنسخةٍ تملأ ما حول الصورة الكاملة (`FilledImage`). */
  blurRadius?: number;
  /** تلاشي الظهور — يُطفأ في قاعة المعرض: لوحةٌ تُركَّب وهي تمرّ تومض بتلاشيها (القاعدة ٣٥٥). */
  fade?: boolean;
  /** نسخةٌ رماديّة من الخادم (`?gray=1` — القاعدة ٤٣٥): `filter` لا يُرسم في كلّ بناء. */
  gray?: boolean;
  /** أطولُ ضلعٍ يُعرض بالنقاط حين لا يحمله النمطُ رقماً. */
  size?: number;
  /** الأصلُ كاملاً بلا تصغير — ما يُقرَّب بإصبعين (عارضُ الصورة والقصّة). */
  full?: boolean;
}) {
  const [tries, setTries] = useState(0);
  // صورةٌ رُكّبت قبل أن تُستعاد الجلسة تُبنى مرّةً حين يصل أوّلُ توكن — لا مع كلّ تجدّد.
  const [ready, setReady] = useState(() => !!currentAccess());
  useEffect(() => (ready ? undefined : watchAccess(() => { if (currentAccess()) setReady(true); })), [ready]);
  const width = full || gray ? 0 : widthOf(style, size);

  /*
    المصدرُ كائنٌ ثابتٌ ما لم يتغيّر المعرّفُ أو المقاس: كائنٌ جديدٌ مع كل رسمٍ يُقرأ صورةً
    جديدة — وشريطُ القصّة يرسم كل ستّين مللي، فكانت الصورةُ تُطلب مع كل نبضة.
    **والتوكن يُقرأ ساعةَ يُبنى لا تابعاً له**: كان تجدّدُه كلَّ ربع ساعة يُعيد بناءَ كلّ صورةٍ
    على الشاشة معاً. الترويسةُ لا تُستعمل إلا لطلبٍ يخرج، والمخبّأُ لا يخرج؛ وما رُدّ بـ401
    يُجدَّد ويُعاد (`tries`) فيُبنى بالجديد.
  */
  const source = useMemo(() => {
    const token = currentAccess();
    if (!mediaId || !token) return null;
    const query = gray ? "?gray=1" : width ? `?w=${width}` : "";
    return {
      uri: `${baseUrl}/v1/media/${mediaId}${query}`,
      headers: { authorization: `Bearer ${token}` },
      // الخبيئة بالمعرّف والمقاس: العنوان ثابت لكنّ الترويسة تتجدّد، والصورة هي هي.
      cacheKey: gray ? `${mediaId}.gray2` : width ? `${mediaId}.w${width}` : mediaId,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaId, gray, width, tries, ready]);

  // موضعُ القصّ كائنٌ ثابتٌ ما لم تتغيّر أرقامُه: كائنٌ جديدٌ مع كلّ رسمةٍ يُعيد ضبطَ الصورة فترمش.
  const px = position?.x;
  const py = position?.y;
  const contentPosition = useMemo(
    () => (px != null && py != null ? { left: `${px}%`, top: `${py}%` } : ("center" as const)),
    [px, py],
  );

  if (!source) return null;

  return (
    <Image
      // المفتاح يحمل التوكن: تغيّرُه يُجبر إعادة الطلب بترويسةٍ جديدة.
      key={`${mediaId}:${tries}`}
      source={source}
      style={style}
      contentFit={resizeMode}
      // في الذاكرة والقرص: ما خرج من الشاشة بالتمرير يعود في الحال بلا فكٍّ ولا تلاشٍ ثانٍ.
      cachePolicy="memory-disk"
      // لا تصغيرَ على الخيط الرئيسيّ (Sentry ATHAR-MOBILE-7): الملفُّ بمقاس ما يُعرض أصلاً.
      allowDownscaling={false}
      recyclingKey={mediaId ?? undefined}
      contentPosition={contentPosition}
      transition={fade ? 120 : 0}
      blurRadius={blurRadius}
      onLoad={(event) => {
        const size = event.source;
        if (size?.width && size.height) onSize?.(size.width, size.height);
      }}
      onError={() => {
        if (tries > 0) return;
        setTries(1);
        void renewAccess();
      }}
    />
  );
}
