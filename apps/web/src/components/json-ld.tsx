import { SITE_URL, hasSite } from "@athar/shared";

/** وصفُ الموقع في نتائج البحث وبطاقات المشاركة — جملتان تقولان ما هو آثار. */
export const SITE_DESCRIPTION =
  "آثار مومنتس شبكة اجتماعية حميمية بدائرة محدودة: انشر لحظاتك وصورك وأغانيك وأماكنك مع دائرتك المقرّبة، بلا إعلانات. ATHAR Moments — a private social app for your close circle.";

/** رابطٌ مطلق على النطاق — البياناتُ المنظّمة لا تقبل مساراً نسبياً. */
export function absolute(path: string): string {
  return hasSite() ? new URL(path, SITE_URL).toString() : path;
}

/**
 * بياناتٌ منظّمة لمحرّكات البحث (schema.org): تعرّف قوقل بما هو الموقع — تطبيقٌ
 * ومنظّمةٌ ومقال — فتعرض اسمه وشعاره. و`<` يُهرَّب فلا يُغلق نصٌّ حرّرته اللوحةُ الوسم.
 */
export function JsonLd({ data }: { data: unknown }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}
