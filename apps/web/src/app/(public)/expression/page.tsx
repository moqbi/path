import Link from "next/link";
import type { Metadata } from "next";
import { DocSection, PageBody, PageHero } from "@/components/page-shell";

export const metadata: Metadata = {
  alternates: { canonical: "/expression" },
  title: "سياسة حرية التعبير · آثار مومنتس ATHAR Moments",
  description: "اختلافك حقك، واحترام الآخرين مسؤوليتك.",
};

/**
 * سياسة حرية التعبير — جزءٌ من شروط الاستخدام (القاعدة ٥٢٨): متى نتدخّل
 * ومتى لا. والشروط تحيل إليها في «ما لا يُنشر».
 */
export default function ExpressionPage() {
  return (
    <>
      <PageHero eyebrow="جزء من شروط الاستخدام" title="سياسة حرية التعبير">
        <p className="mt-4 rounded-2xl px-4 py-2.5 text-[15px] font-bold" style={{ background: "rgba(255,255,255,0.06)", color: "#f3efe6" }}>
          باختصار: اختلافك حقك، واحترام الآخرين مسؤوليتك.
        </p>
      </PageHero>
      <PageBody narrow>
        <DocSection id="expression-1" index={1} title="الاختلاف طبيعي">
          <p>
            في آثار مومنتس نؤمن أن الاختلاف جزء طبيعي من العلاقات والتواصل بين الناس.
          </p>
          <p>
            من حقك أن تعبّر عن رأيك، وتختلف مع غيرك، وتناقش وتردّ عليهم بحرية، حتى لو كان
            النقاش حادًا.
          </p>
          <p>
            آثار مومنتس ليس طرفًا في الخلافات الشخصية بين المستخدمين، ولن نتدخل لمجرد وجود
            اختلاف أو مشكلة بين شخصين.
          </p>
        </DocSection>

        <DocSection id="expression-2" index={2} title="متى نتدخل">
          <p>لكن حرية التعبير لا تعني حرية الإساءة. نتدخل عند وجود:</p>
          <ul>
            <li>سبّ أو شتم أو ألفاظ مسيئة موجهة لشخص؛</li>
            <li>قذف أو اتهامات كاذبة؛</li>
            <li>تهديد؛</li>
            <li>تحرّش؛</li>
            <li>انتهاك لخصوصية الآخرين؛</li>
            <li>
              أي سلوك آخر يخالف الأنظمة أو قواعد{" "}
              <Link href="/terms" className="font-semibold text-clay-ink">
                شروط الاستخدام
              </Link>{" "}
              (ومنها{" "}
              <Link href="/terms#terms-politics" className="font-semibold text-clay-ink">
                قاعدة المحتوى السياسي
              </Link>
              ).
            </li>
          </ul>
        </DocSection>

        <DocSection id="expression-3" index={3} title="كيف نتعامل مع ذلك">
          <p>
            تقدر تبلّغ عن أشخاص ومحتوى وتحظر أشخاصًا من داخل التطبيق. نراجع البلاغات وقد نحذف
            محتوى أو نوقف حسابات أو نحظرها عند مخالفة القواعد. وإذا تقيّد حسابك تقدر تقدّم
            اعتراضًا من صفحة{" "}
            <Link href="/contact" className="font-semibold text-clay-ink">
              تواصل معنا
            </Link>
            .
          </p>
        </DocSection>
      </PageBody>
    </>
  );
}
