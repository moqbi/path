import { BookIcon, PencilIcon, CameraIcon, CircleIcon, MicIcon, PrivateIcon, StickerIcon, StoreIcon, WithIcon, GlobeIcon } from "./icons";
import { TagPill } from "./name-tag";
import { Text } from "./type";
import { LITE_TAG, SUPPORTER_TAG } from "@athar/shared";
import { colors } from "../theme/tokens";
import { DEV_FEATURES } from "../lib/dev-features";

/** مزايا آثار+ — قائمةٌ واحدة تقرؤها صفحةُ الاشتراك وبطاقتُه في المتجر، فلا تختلفان. */
export const PERKS = [
  /*
    ما يُرى بجانب الاسم أوّلاً: وسمُ «داعم» — والرسمُ هو الشيءُ نفسه كما يظهر في الخطّ الزمنيّ
    لا أيقونةٌ عنه. **ولا شارةَ توثيق** — **بقرار المالك** (القاعدة ٥٢٣): الشاراتُ تُمنح من اللوحة.
  */
  {
    title: "وسم «داعم»",
    body: "يظهر بجانب اسمك ما دام اشتراكك قائماً",
    icon: <TagPill tag={SUPPORTER_TAG} size={10} />,
  },
  {
    // جودةُ اللحظة ونسبتُها (القاعدة ٤٧٤) — بقرار المالك.
    title: "صور وفيديو بجودة عالية",
    body: "صور لحظاتك بدقة ١٦٠٠ بدل ١٠٨٠ · فيديو ١٠٨٠ بدل ٧٢٠ وبتفاصيل أوضح",
    icon: <CameraIcon size={18} color={colors.gold} />,
  },
  {
    title: "تفاعل بأي إيموجي",
    body: "الخمسة الأساسية تبقى للجميع · لك كل كيبوردك",
    icon: <Text style={{ fontSize: 17 }}>😊</Text>,
  },
  // الملصقاتُ في نسخة التطوير وحدها حتى تُبنى (القاعدة ٢٩١): لا تُوعَد بما لا يُرى.
  ...(DEV_FEATURES
    ? [
        {
          title: "الملصقات",
          body: "في التعليقات والمحادثات · مجموعاتٌ تتجدّد من آثار",
          icon: <StickerIcon size={18} color={colors.gold} />,
        },
      ]
    : []),
  {
    title: "أرشيف بلا نهاية",
    body: "المجاني يحفظ ٦ أشهر · أنت تحفظ كل شي وتصدّره",
    icon: <BookIcon size={18} color={colors.gold} />,
  },
  {
    // تجهيزُ الكتاب (القاعدة ٣٧٨) — بقرار المالك.
    title: "كتاب سنتك كما تريده",
    body: "ثلاثة أغلفة، وعنوان وإهداء بكلماتك، والأقسام بترتيبك قبل PDF",
    icon: <PencilIcon size={18} color={colors.gold} />,
  },
  {
    // **بقرار المالك**: الأثرُ المشترك من مزايا الاشتراك.
    title: "آثارنا",
    body: "كلُّ لحظةٍ جمعتك بصديقٍ بالإشارة «مع» — في خطٍّ واحد لكما",
    icon: <WithIcon size={18} color={colors.gold} />,
  },
  {
    title: "دوائر منفصلة",
    body: "أنشئ تصنيفات — العائلة، الشلة، الشغل — وانشر لكل وحدة بخصوصيتها",
    // النجمةُ صارت للتوثيق، فللدوائر رسمُها.
    icon: <CircleIcon size={18} color={colors.gold} />,
  },
  {
    // وضعُ التخفّي (القاعدة ٢٥١).
    title: "وضع التخفي",
    body: "ما يظهر لأحد إنك متصل ولا آخر ظهور لك · من الخصوصية",
    icon: <PrivateIcon size={18} color={colors.gold} />,
  },
  {
    // «اكتشف العالم» (القاعدة ٥٠٢).
    title: "اكتشف العالم بلا حدود",
    body: "بطاقتك بإطار ذهبي وفرص ظهور أكبر · تصفية بالاهتمامات · حفظ الحسابات · رسالة تعريف مع الطلب · طلبات يومية أكثر",
    icon: <GlobeIcon size={18} color={colors.gold} />,
  },
  {
    title: "رسالة صوتية دقيقتان",
    body: "٢٠ ثانية للجميع · لك ١٢٠ ثانية في كل محادثة",
    icon: <MicIcon size={18} color={colors.gold} />,
  },
  {
    title: "صورة عرض متحركة",
    body: "GIF أو WebP متحركة · من ١٢٠×١٢٠ إلى ٣٢٠×٣٢٠ · حتى ٣ ميغابايت",
    icon: <CameraIcon size={18} color={colors.gold} />,
  },
  {
    title: "١٠٠٠ نقطة شهرياً في المتجر",
    body: "وخصم ٢٠٪ على كل شي · إطارات حصرية",
    icon: <StoreIcon size={18} color={colors.gold} />,
  },
];

/** فضّيُّ «آثار لايت» (القاعدة ٥٨٣) — ثابتٌ لا يتبع الثيم كوسمه، فلا يُخلط بكهرمانيّ آثار+. */
export const LITE_INK = "#5E6E7E";
export const LITE_SOFT = "rgba(94,110,126,0.16)";

/**
 * مزايا «آثار لايت» (القاعدة ٥٨٣) — **بقرار المالك**: التعبيرُ بسعرٍ أخفّ. والصورةُ المتحرّكة لآثار+ وحده.
 * قائمةٌ واحدة تقرؤها صفحةُ الاشتراك وبطاقةُ المتجر.
 */
export const LITE_PERKS = [
  {
    title: "وسم «لايت» بجانب اسمك",
    body: "فضّي — يظهر ما دام اشتراكك قائماً",
    icon: <TagPill tag={LITE_TAG} size={10} />,
  },
  {
    title: "تفاعل بأي إيموجي",
    body: "الخمسة الأساسية تبقى للجميع · لك كل كيبوردك",
    icon: <Text style={{ fontSize: 17 }}>😊</Text>,
  },
  {
    title: "وضع التخفي",
    body: "ما يظهر لأحد إنك متصل ولا آخر ظهور لك · من الخصوصية",
    icon: <PrivateIcon size={18} color={LITE_INK} />,
  },
  {
    title: "رسالة صوتية دقيقة",
    body: "٢٠ ثانية للجميع · لك ٦٠ ثانية",
    icon: <MicIcon size={18} color={LITE_INK} />,
  },
  {
    title: "أرشيف سنة كاملة",
    body: "المجاني يحفظ ٦ أشهر · أنت تحفظ سنة",
    icon: <BookIcon size={18} color={LITE_INK} />,
  },
  {
    title: "خصم ١٠٪ في المتجر",
    body: "على الإطارات والتشارمز والثيمات",
    icon: <StoreIcon size={18} color={LITE_INK} />,
  },
];

/** ما يبقى لآثار+ وحده — يُرى في صفحة لايت مقفلاً فيُعرف ما يزيد بالترقية. */
export const PLUS_ONLY = [
  "١٠٠٠ نقطة شهرياً وخصم ٢٠٪",
  "صورة عرض متحركة",
  "صور وفيديو بجودة عالية",
  "دوائر منفصلة",
  "آثارنا",
  "كتاب سنتك كما تريده",
  "اكتشف العالم بلا حدود",
];
