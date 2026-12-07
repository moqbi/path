import type { Metadata, Viewport } from "next";
import "./globals.css";
import { TAGLINE_AR, TAGLINE_EN } from "@/components/brand";
import { SITE_URL, hasSite } from "@athar/shared";
import { SITE_DESCRIPTION } from "@/components/json-ld";

export const metadata: Metadata = {
  /*
    النطاق من البيئة لا من الكود: منه يكمّل Next كل رابطٍ نسبيّ في
    بطاقات المشاركة والروابط المرجعيّة (`canonical`).
  */
  metadataBase: hasSite() ? new URL(SITE_URL) : undefined,
  title: { default: "آثار مومنتس · ATHAR Moments — لحظاتك، مع ناسك", template: "%s" },
  description: SITE_DESCRIPTION,
  applicationName: "آثار مومنتس · ATHAR Moments",
  keywords: [
    "آثار مومنتس", "آثار", "ATHAR Moments", "ATHAR", "تطبيق آثار", "تواصل اجتماعي",
    "شبكة اجتماعية خاصة", "مشاركة اللحظات", "تطبيق سعودي", "أصدقاء مقربين", "private social network",
  ],
  icons: { icon: "/icon.png", apple: "/apple-icon.png" },
  /*
    الموقعُ العامّ يُفهرس (القاعدة ٥٣٠): الهبوطُ والمدونةُ والوثائق. وما ليس للبحث يقول
    ذلك بنفسه — اللوحةُ والتذاكرُ وصفحةُ المشاركة `/u` (القاعدة ٨٧ب) وفريقُ التجربة.
  */
  robots: { index: true, follow: true, "max-image-preview": "large" },
  openGraph: {
    type: "website",
    siteName: "آثار مومنتس · ATHAR Moments",
    locale: "ar_SA",
    title: "آثار مومنتس · ATHAR Moments",
    description: `${TAGLINE_AR} ${TAGLINE_EN}`,
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "آثار مومنتس · ATHAR Moments" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "آثار مومنتس · ATHAR Moments",
    description: `${TAGLINE_AR} ${TAGLINE_EN}`,
    images: ["/og.png"],
  },
  /* رمزُ التحقّق من Google Search Console من البيئة — فارغٌ = لا وسم. */
  verification: process.env.GOOGLE_SITE_VERIFICATION
    ? { google: process.env.GOOGLE_SITE_VERIFICATION }
    : undefined,
};

export const viewport: Viewport = {
  themeColor: "#f7f5ef",
  width: "device-width",
  initialScale: 1,
};

/**
 * تخطيط الويب الموحّد: المستند وخطوطه وحدها.
 *
 * والهيكل يُختار تحته: اللوحة في `(admin)` تلبس هيكل الهاتف، والصفحات
 * العامة في `(public)` تأخذ عرض الصفحة كاملاً. ولا ثيمَ مشترٍ هنا —
 * الثيم ثوبٌ يلبسه صاحبه ليرى لحظاته به، وهذا موقعٌ يُقرأ كما هو في كل
 * حساب.
 */
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@300;400;500;600;700&family=Tajawal:wght@500;700;800&family=Montserrat:wght@500;600;700&display=swap"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
