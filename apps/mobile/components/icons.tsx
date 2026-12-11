import Svg, { Circle, Path, Rect } from "react-native-svg";

/**
 * الأيقونات — نفس المسارات التي في `src/components/icons.tsx` حرفاً
 * بحرف، على شبكة ٢٤ وبحدٍّ واحد. ولا إيموجي في الواجهة: الإيموجي محتوى
 * (تفاعلات) لا عنصرَ واجهة.
 */
type Props = { size?: number; color?: string };

const stroke = (size: number, color: string) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none" as const,
  stroke: color,
  strokeWidth: 1.7,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
});

export const HomeIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19v-8.5Z" />
  </Svg>
);

export const CircleIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 17.5V19" />
    <Circle cx={10} cy={7.5} r={3.2} />
    <Path d="M19 19v-1.4a3.4 3.4 0 0 0-2.4-3.2M15.4 4.9a3.2 3.2 0 0 1 0 5.4" />
  </Svg>
);

export const BellIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M18 15.6V10a6 6 0 1 0-12 0v5.6L4.4 18h15.2L18 15.6Z" />
    <Path d="M10 21h4" />
  </Svg>
);

export const StoreIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M4 9h16l-1 11H5L4 9Z" />
    <Path d="M8.5 9V6.8a3.5 3.5 0 0 1 7 0V9" />
  </Svg>
);

export const UserIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M18 19.5v-1.6a4 4 0 0 0-4-4h-4a4 4 0 0 0-4 4v1.6" />
    <Circle cx={12} cy={7.8} r={3.6} />
  </Svg>
);

export const PinIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M12 21s7-5.8 7-11a7 7 0 1 0-14 0c0 5.2 7 11 7 11Z" />
    <Circle cx={12} cy={10} r={2.4} />
  </Svg>
);

export const MessageIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M20 15.5a2.5 2.5 0 0 1-2.5 2.5H8l-4 3V6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5Z" />
  </Svg>
);

export const PlayIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
    <Path d="M8 5.4c0-.8.9-1.3 1.6-.9l8.4 5.6c.6.4.6 1.4 0 1.8l-8.4 5.6c-.7.4-1.6-.1-1.6-.9V5.4Z" />
  </Svg>
);

export const PauseIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
    <Path d="M7 5.5A1.5 1.5 0 0 1 8.5 4h1A1.5 1.5 0 0 1 11 5.5v13A1.5 1.5 0 0 1 9.5 20h-1A1.5 1.5 0 0 1 7 18.5v-13ZM13 5.5A1.5 1.5 0 0 1 14.5 4h1A1.5 1.5 0 0 1 17 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-1a1.5 1.5 0 0 1-1.5-1.5v-13Z" />
  </Svg>
);

/** صوتُ المقطع: سمّاعةٌ بموجتين، وتُشطب حين يُكتم (القاعدة ٢٧٧). */
export const SpeakerIcon = ({ size = 20, color = "currentColor", off = false }: Props & { off?: boolean }) => (
  <Svg {...stroke(size, color)}>
    <Path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
    {off ? <Path d="M16 9.5l5 5M21 9.5l-5 5" /> : <Path d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />}
  </Svg>
);

export const ShieldIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M12 3l7.5 3v5.5c0 4.4-3 8.2-7.5 9.5-4.5-1.3-7.5-5.1-7.5-9.5V6L12 3Z" />
  </Svg>
);

export const MoonIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M20 14.5A8.2 8.2 0 0 1 9.5 4 8.4 8.4 0 1 0 20 14.5Z" />
  </Svg>
);

export const SunIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Circle cx={12} cy={12} r={4.4} />
    <Path d="M12 2.6v2.2M12 19.2v2.2M2.6 12h2.2M19.2 12h2.2M5.4 5.4l1.6 1.6M17 17l1.6 1.6M18.6 5.4 17 7M7 17l-1.6 1.6" />
  </Svg>
);

export const PlaneIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M10.5 19.5 12 21l2-4.6 5.2-1.6a2 2 0 0 0 1.3-2.4l-.3-1-6 1.8-3.2-3.4 4.7-1.4a2 2 0 0 0 1.3-2.5l-.3-1L3.6 8.2a2 2 0 0 0-1.3 2.5l.3 1 3.6-1.1 2.6 4-2.4.7-1.4-1.2-1.3.4 1 3.3 1.3-.4.3-1.8 2.6-.8Z" />
  </Svg>
);

export const WithIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M15.5 19v-1.4a3.5 3.5 0 0 0-3.5-3.5H7a3.5 3.5 0 0 0-3.5 3.5V19" />
    <Circle cx={9.5} cy={7.6} r={3.2} />
    <Path d="M18 8.5v5M20.5 11h-5" />
  </Svg>
);

/** الإشارة «مع فلان» — بطاقةُ وسمٍ بثقبها، كما في الويب. */
export const TagIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M3.5 11.5 11 4h7.5V11L11 18.5l-7.5-7Z" />
    <Circle cx={15} cy={8} r={1.3} />
  </Svg>
);

/** الاستطلاع: ثلاثةُ أشرطةٍ بأطوالٍ مختلفة (القاعدة ٥٦٧). */
export const PollIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M5 6.5h9M5 12h14M5 17.5h6" />
  </Svg>
);

/** النقاط: قرصٌ بحرفٍ في وسطه — عملة المتجر. */
export const CoinIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Circle cx={12} cy={12} r={8.4} />
    <Circle cx={12} cy={12} r={4.6} />
  </Svg>
);

export const GiftIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M4 11h16v9H4z" />
    <Path d="M3 7.5h18V11H3zM12 7.5V20" />
    <Path d="M12 7.5S10.6 4 8.8 4a2.1 2.1 0 0 0 0 3.5zM12 7.5s1.4-3.5 3.2-3.5a2.1 2.1 0 0 1 0 3.5z" />
  </Svg>
);

export const BookIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M5 19.5V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v13.5M5 19.5A1.5 1.5 0 0 0 6.5 21H19M5 19.5A1.5 1.5 0 0 1 6.5 18H19" />
  </Svg>
);

export const RefreshIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M20 12a8 8 0 1 1-2.6-5.9" />
    <Path d="M20 4.4V9h-4.6" />
  </Svg>
);

export const ExitIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M14.5 4.5H6.5A1.5 1.5 0 0 0 5 6v12a1.5 1.5 0 0 0 1.5 1.5h8" />
    <Path d="M17.5 15.5 21 12l-3.5-3.5M21 12h-9" />
  </Svg>
);

export const GearIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    {/* ترسٌ بأسنانه — كانت شمساً بأشعّة فتُقرأ «سطوع» لا «إعدادات». */}
    <Path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
    <Circle cx={12} cy={12} r={3} />
  </Svg>
);

export const ShareIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M12 15.5V4M8.5 7.5 12 4l3.5 3.5" />
    <Path d="M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13" />
  </Svg>
);

/** «آثار+»: نجمةٌ ممتلئة — علامة الاشتراك أينما ظهرت. */
export const SparkIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
    <Path d="M12 2.6l2.76 5.92 6.24.78-4.6 4.33 1.2 6.37L12 16.86l-5.6 3.14 1.2-6.37-4.6-4.33 6.24-.78L12 2.6Z" />
  </Svg>
);

export const EyeIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12Z" />
    <Circle cx={12} cy={12} r={3.2} />
  </Svg>
);

export const MicIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M12 3.5a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0v-5a3 3 0 0 1 3-3Z" />
    <Path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
  </Svg>
);

export const CameraIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M3 9.5A2.5 2.5 0 0 1 5.5 7h1.8l1.2-2h6.8l1.2 2h1.8A2.5 2.5 0 0 1 21 9.5v8A2.5 2.5 0 0 1 18.5 20h-13A2.5 2.5 0 0 1 3 17.5Z" />
    <Circle cx={12} cy={13} r={3.6} />
  </Svg>
);

/** الغلاف: إطارُ صورةٍ فيه جبلٌ وشمس — خطوةُ «اختر غلافك» في بطاقة الترحيب. */
export const ImageIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h13A2.5 2.5 0 0 1 21 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5Z" />
    <Path d="m3.5 16 5-5 4 4 2.5-2.5 5.5 5" />
    <Circle cx={16} cy={9} r={1.5} />
  </Svg>
);

/** إرسالُ الرسالة: طائرةٌ ورقيّة تتّجه إلى اليسار — جهةُ ما يمضي في RTL. */
export const SendIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
    <Path d="M21.99 21 1 12l20.99-9L22 10 7 12l15 2z" />
  </Svg>
);

/** لقطةُ شاشة (القاعدة ٢٤٠): أركانُ القصّ الأربعة حول نقطة. */
export const ScreenshotIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M4 8.5V6a2 2 0 0 1 2-2h2.5M15.5 4H18a2 2 0 0 1 2 2v2.5M20 15.5V18a2 2 0 0 1-2 2h-2.5M8.5 20H6a2 2 0 0 1-2-2v-2.5" />
    <Circle cx={12} cy={12} r={2.6} />
  </Svg>
);

export const FlameIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M12 3s5 4.2 5 8.5a5 5 0 0 1-10 0C7 9 9 7 9 7s.5 2.5 2 2.5S12 3 12 3Z" />
    <Path d="M12 21a4.5 4.5 0 0 0 4.5-4.5c0-2-1.5-3.5-1.5-3.5s-.3 1.6-1.4 1.6S12 21 12 21Z" />
  </Svg>
);

export const InfoIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Circle cx={12} cy={12} r={9} />
    <Path d="M12 11v5M12 7.6v.6" />
  </Svg>
);

export const CheckIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="m5 12.5 4.5 4.5L19 7.5" strokeWidth={2} />
  </Svg>
);

export const CloseIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M6 6l12 12M18 6 6 18" strokeWidth={2} />
  </Svg>
);

export const SearchIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Circle cx={11} cy={11} r={7} />
    <Path d="M16.5 16.5 21 21" />
  </Svg>
);

export const LockIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M6.5 10.5h11a1.5 1.5 0 0 1 1.5 1.5v6.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 18.5V12a1.5 1.5 0 0 1 1.5-1.5Z" />
    <Path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
  </Svg>
);

/** القفلُ مفتوحاً: التعليقاتُ مفتوحة، والضغطُ يُقفلها. */
export const UnlockIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M6.5 10.5h11a1.5 1.5 0 0 1 1.5 1.5v6.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 18.5V12a1.5 1.5 0 0 1 1.5-1.5Z" />
    <Path d="M8.5 10.5V8a3.5 3.5 0 0 1 6.8-1.2" />
  </Svg>
);

/** الحظر: دائرةٌ يقطعها خطّ. */
export const BlockIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17Z" />
    <Path d="M6 6l12 12" />
  </Svg>
);

/** إزالةُ صديق: رأسٌ وكتفان وعلامةُ طرح. */
export const UserMinusIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M10 4a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Z" />
    <Path d="M3.5 19.5c.6-3.3 3.2-5.5 6.5-5.5s5.9 2.2 6.5 5.5" />
    <Path d="M16 8.5h5" />
  </Svg>
);

/** إضافةُ صديق: شخصٌ بعلامة جمع — أختُ «إزالة» (القاعدة ٢٨٠). */
export const UserPlusIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M10 4a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Z" />
    <Path d="M3.5 19.5c.6-3.3 3.2-5.5 6.5-5.5s5.9 2.2 6.5 5.5" />
    <Path d="M18.5 6v5M16 8.5h5" />
  </Svg>
);

/** حذفُ محادثة: سلّةٌ بغطاءٍ وخطّين — كأيقونات صفّ الصديق (القاعدة ٢٠٣). */
export const TrashIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M4 6.5h16" />
    <Path d="M9 6.5V4.5h6v2" />
    <Path d="M6.5 6.5l1 13h9l1-13" />
    <Path d="M10 10.5v5.5M14 10.5v5.5" />
  </Svg>
);

/** حذفُ المشرف: سلّةٌ ومعها درعٌ صغير — يحذف بصلاحيةٍ تُسجَّل باسمه (القاعدة ٣٩٠). */
export const ModDeleteIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M3 6.5h12" />
    <Path d="M7 6.5V4.5h4v2" />
    <Path d="M4.8 6.5l.9 12.5h6.6" />
    <Path d="M13.2 6.5l-.5 5" />
    <Path d="M8 10.5v5.5" />
    <Path d="M18 12.5l3.5 1.4v2.8c0 2.3-1.5 3.8-3.5 4.4-2-.6-3.5-2.1-3.5-4.4v-2.8z" />
    <Path d="M16.6 16.9l1 1 1.9-2" />
  </Svg>
);

/** التعديل: قلمٌ مائل (القاعدة ٣١٩). */
export const PencilIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M15.5 4.5l4 4L9 19H5v-4L15.5 4.5z" />
    <Path d="M13.5 6.5l4 4" />
  </Svg>
);

/** الجرس بشرطة: تنبيهُ قصص الصديق ونوته (القاعدة ٣١٩). */
export const BellPlusIcon = ({ size = 20, color = "currentColor", on = false }: Props & { on?: boolean }) => (
  <Svg {...stroke(size, color)}>
    <Path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15L6 16.5z" />
    <Path d="M10 20.5a2 2 0 0 0 4 0" />
    {on ? <Path d="M9.5 11.5l1.8 1.8 3.4-3.6" /> : null}
  </Svg>
);

/** البلاغ: رايةٌ على سارية. */
export const FlagIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M5.5 21V4" />
    <Path d="M5.5 4.5h11l-2 4 2 4h-11" />
  </Svg>
);

/**
 * شارةُ التوثيق — **بقرار المالك** بدل النجمة بجانب الاسم: ختمٌ مسنّن،
 * وفي وسطه دائرةٌ وعلامةُ صحٍّ بالأبيض. والنجمةُ (`SparkIcon`) تبقى رمزَ
 * آثار+ نفسه في المتجر والاشتراك (القاعدة ٧٦).
 */
export const VerifiedIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M12 2.3Q13.96-.37 15 2.77Q17.69.84 17.7 4.15Q20.86 3.14 19.85 6.3Q23.16 6.31 21.23 9Q24.37 10.04 21.7 12Q24.37 13.96 21.23 15Q23.16 17.69 19.85 17.7Q20.86 20.86 17.7 19.85Q17.69 23.16 15 21.23Q13.96 24.37 12 21.7Q10.04 24.37 9 21.23Q6.31 23.16 6.3 19.85Q3.14 20.86 4.15 17.7Q.84 17.69 2.77 15Q-.37 13.96 2.3 12Q-.37 10.04 2.77 9Q.84 6.31 4.15 6.3Q3.14 3.14 6.3 4.15Q6.31.84 9 2.77Q10.04-.37 12 2.3Z" fill={color} />
    <Circle cx="12" cy="12" r="6.6" fill="none" stroke="#fff" strokeWidth={1.2} />
    <Path d="M9.2 12.2l2 2 3.8-4.1" fill="none" stroke="#fff" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

/** اللحظةُ الخاصّة: عينٌ يقطعها خطّ — لا تُرى إلا لمن اختارهم صاحبُها. والقفلُ لقفل التعليقات. */
export const PrivateIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M3 12s3.3-6 9-6 9 6 9 6-3.3 6-9 6-9-6-9-6Z" />
    <Path d="M12 9.4a2.6 2.6 0 1 1 0 5.2 2.6 2.6 0 0 1 0-5.2Z" />
    <Path d="M4 4l16 16" />
  </Svg>
);

export const PlusIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M12 5v14M5 12h14" strokeWidth={2} />
  </Svg>
);

export const StarIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
    <Path d="M12 3.6l2.5 5.3 5.6.8-4.1 4 1 5.7-5-2.7-5 2.7 1-5.7-4.1-4 5.6-.8L12 3.6Z" />
  </Svg>
);

/** سهم الرجوع — يشير يساراً كما في الويب، ولا يُعكس مع RTL. */
export const BackIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)} strokeWidth={1.8}>
    <Path d="M15 5 8 12l7 7" />
  </Svg>
);

export const ClockIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Circle cx={12} cy={12} r={9} />
    <Path d="M12 7.5V12l3 2" />
  </Svg>
);

/** ساعةٌ بسهمٍ يدور إلى الوراء — سجلّ الإكسسوارات. */
export const HistoryIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" />
    <Path d="M3 4v4h4" />
    <Path d="M12 8v4.2l2.8 1.8" />
  </Svg>
);

/** نغمةٌ موسيقيّة — ملصقُ صوت القصّة (القاعدة ٢٣٨). */
export const MusicIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M9 18V5.5l11-2V16" />
    <Circle cx={6.5} cy={18} r={2.6} />
    <Circle cx={17.5} cy={16} r={2.6} />
  </Svg>
);

/** فقاعةُ كلامٍ فيها علامتا اقتباس — «عبارة» النوت (القاعدة ٣١٥). */
export const QuoteIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M20 11.5a7.5 7.5 0 0 1-11.2 6.5L4 19.5l1.5-4.3A7.5 7.5 0 1 1 20 11.5Z" />
    <Path d="M9.2 9.6v2.6c0 .9-.5 1.6-1.4 2M14.2 9.6v2.6c0 .9-.5 1.6-1.4 2" />
  </Svg>
);

/** «GIF» في إطارٍ مستدير — بابُ الصور المتحرّكة (القاعدة ٣١٥). */
export const GifIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Rect x={2.5} y={5} width={19} height={14} rx={3.5} />
    <Path d="M10 10.2a2.2 2.2 0 1 0 0 3.6V12H8.6M13 9.8v4.4M16.2 14.2V9.8h2.4M16.2 12h1.9" />
  </Svg>
);

/** ملصقٌ بزاويةٍ مطويّة — بابُ ملصقات القصّة. */
export const StickerIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M20 13V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h7l7-7Z" />
    <Path d="M13 20v-5a2 2 0 0 1 2-2h5" />
  </Svg>
);

/** صوتٌ مكتوم — نغمةٌ يقطعها خطّ. */
export const MuteIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
    <Path d="m16 9.5 5 5M21 9.5l-5 5" />
  </Svg>
);

/** تقويمٌ ميلاديّ — بابُ المناسبات والذكريات في رأس «أنا» (القاعدة ٢٩٢). */
export const CalendarIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M6.5 5.5h11A1.5 1.5 0 0 1 19 7v11.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 18.5V7a1.5 1.5 0 0 1 1.5-1.5Z" />
    <Path d="M5 10h14M9 3.5v3.5M15 3.5v3.5" />
    <Path d="M9 14h.01M12 14h.01M15 14h.01M9 17h.01M12 17h.01" />
  </Svg>
);

/** شبكةٌ مقطوعة — رسالةُ «ما فيه اتصال» (القاعدة ٣٢١). */
export const OfflineIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M2 8.5a15 15 0 0 1 20 0" />
    <Path d="M5.5 12a10 10 0 0 1 13 0" />
    <Path d="M9 15.5a5 5 0 0 1 6 0" />
    <Circle cx={12} cy={19} r={0.8} />
    <Path d="M3 3l18 18" />
  </Svg>
);

/** سهمٌ نازلٌ إلى صينيّة — «احفظ» القصّة في الاستديو (القاعدة ٣٢٢). */
export const DownloadIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M12 4v11" />
    <Path d="M7.5 10.5L12 15l4.5-4.5" />
    <Path d="M4.5 16.5v2a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-2" />
  </Svg>
);

/** خريطةٌ مطويّة — «خريطتي» (القاعدة ٣٦٨). */
export const MapIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M9 4.5 3.5 6.6v13l5.5-2.1 6 2.1 5.5-2.1v-13L15 6.6l-6-2.1Z" />
    <Path d="M9 4.5v13M15 6.6v13" />
  </Svg>
);

/** الخروج: بابٌ وسهمٌ يخرج منه (القاعدة ٣٨٩). */
export const LogoutIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M14 4.5H6.5v15H14" />
    <Path d="M10.5 12H20" />
    <Path d="M16.5 8.5L20 12l-3.5 3.5" />
  </Svg>
);

/**
 * تاجُ رتب المجموعة (القاعدة ٤٧٥): المالكُ مملوءٌ بلون اللمسة، والمديرُ مملوءٌ بلونٍ آخر،
 * والمشرفُ مفرَّغٌ بحدّه وحده.
 */
export const CrownIcon = ({ size = 16, color = "currentColor", hollow = false }: Props & { hollow?: boolean }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path
      d="M3.5 8.5 8 12l4-6.5 4 6.5 4.5-3.5L19 18H5L3.5 8.5Z"
      fill={hollow ? "none" : color}
      stroke={color}
      strokeWidth={1.7}
      strokeLinejoin="round"
    />
    <Path d="M5.5 20.5h13" stroke={color} strokeWidth={1.7} strokeLinecap="round" />
  </Svg>
);

/**
 * تاجُ مركز «اكتشف العالم» (القاعدة ٥١٣): ذهبيٌّ/فضّيٌّ/نحاسيّ للمراكز ١/٢/٣. حدٌّ كحليّ
 * وهالةٌ بيضاء تحته (نفسُ المسار بحدٍّ أبيضَ عريض) فيُقرأ طافياً على أيّ خلفيّة.
 */
export const RankCrown = ({ size = 40, metal, ink = "#0E1A24" }: { size?: number; metal: string; ink?: string }) => {
  const body = "M4 15 L13 24 L26 6 L39 24 L48 15 L44 35 L8 35 Z";
  return (
    <Svg width={size} height={Math.round((size * 44) / 52)} viewBox="0 0 52 44">
      <Path d={body} fill="none" stroke="#fff" strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" />
      <Rect x={8} y={33} width={36} height={6} rx={2} fill="none" stroke="#fff" strokeWidth={5} />
      <Path d={body} fill={metal} stroke={ink} strokeWidth={1.8} strokeLinejoin="round" />
      <Rect x={8} y={33} width={36} height={6} rx={2} fill={metal} stroke={ink} strokeWidth={1.8} />
      <Circle cx={26} cy={6} r={3.3} fill="#fff" stroke={ink} strokeWidth={1.1} />
      <Circle cx={4} cy={15} r={2.6} fill="#fff" stroke={ink} strokeWidth={1.1} />
      <Circle cx={48} cy={15} r={2.6} fill="#fff" stroke={ink} strokeWidth={1.1} />
    </Svg>
  );
};

/** «اكتشف العالم» (القاعدة ٥٠١): كرةٌ بخطّي طولٍ وعرض. */
export const GlobeIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Circle cx="12" cy="12" r="9" />
    <Path d="M3 12h18" />
    <Path d="M12 3c2.5 2.5 3.8 5.6 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.6-3.8-9S9.5 5.5 12 3z" />
  </Svg>
);

/** إعداداتُ الظهور: ثلاثةُ مقابض على ثلاثة أسطر. */
export const SlidersIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Path d="M4 6h16M4 12h16M4 18h16" />
    <Circle cx="9" cy="6" r="2.2" />
    <Circle cx="15" cy="12" r="2.2" />
    <Circle cx="8" cy="18" r="2.2" />
  </Svg>
);

/** الحفظُ في «اكتشف العالم» (القاعدة ٥٠٢): شريطٌ مطويّ، يُملأ إن حُفظ. */
export const BookmarkIcon = ({ size = 20, color = "currentColor", filled = false }: Props & { filled?: boolean }) => (
  <Svg {...stroke(size, color)}>
    <Path d="M6.5 4h11a1 1 0 0 1 1 1v15l-6.5-4.2L5.5 20V5a1 1 0 0 1 1-1z" fill={filled ? color : "none"} />
  </Svg>
);

/** وجهٌ مبتسم: زرُّ التفاعل مع التعليق (القاعدة ٥٢٤). */
export const SmileIcon = ({ size = 20, color = "currentColor" }: Props) => (
  <Svg {...stroke(size, color)}>
    <Circle cx={12} cy={12} r={8.6} />
    <Path d="M8.6 14.2a4.3 4.3 0 0 0 6.8 0" />
    <Circle cx={9.2} cy={10} r={0.6} fill={color} />
    <Circle cx={14.8} cy={10} r={0.6} fill={color} />
  </Svg>
);
