/**
 * نافذةُ قوائم اللحظات (الخطّ الزمنيّ و«أنا» وملفّ الصديق).
 *
 * الافتراضيُّ يُبقي إحدى وعشرين شاشةً مركّبة، وبطاقةُ اللحظة شجرةٌ عميقة من العروض —
 * وReact Native يمشي على كلّ عرضٍ تحت القائمة بعد كلّ تركيب (`updateClippedSubviews`)،
 * فكان كلُّ صفٍّ جديد يُعلّق الخيطَ الرئيسيّ ثوانيَ ويسخن الجهاز (Sentry ATHAR-MOBILE-V/S/E).
 * سبعُ شاشاتٍ تكفي لتمريرٍ سريع بلا فراغ، والصورُ تعود من ذاكرة expo-image في الحال.
 */
export const LIST_WINDOW = {
  windowSize: 7,
  initialNumToRender: 4,
  maxToRenderPerBatch: 3,
  updateCellsBatchingPeriod: 60,
} as const;
