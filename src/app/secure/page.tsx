import Link from "next/link";
import { SecureForm } from "./form";

export const metadata = { title: "أمّن حسابك · آثار مومنتس", robots: { index: false } };

/**
 * صفحةُ «ما كنت أنا؟» من بريد الدخول الجديد (القاعدة ٥٤٠): تقول ما سيحدث، والفعلُ
 * خلف زرّ — لا يُستهلك الرمزُ بفتح الصفحة. عامّةٌ بلا جلسة: من سُرق حسابُه قد لا
 * يملك جلسةً يدخل بها.
 */
export default async function SecurePage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  return (
    <div className="screen">
      <main className="scroll-area flex flex-col justify-center gap-5 px-6 py-10">
        <h1 className="text-center text-[20px] font-bold">ما كنت أنت؟</h1>
        <p className="text-center text-[13.5px] leading-relaxed text-muted">
          إن لم تكن من دخل حسابك، اضغط الزرّ: نُخرج كلَّ الأجهزة من حسابك — جوّالاتٍ ومتصفّحات — ونرسل إلى
          بريدك رابطاً لتغيير كلمة المرور.
        </p>
        {token ? (
          <SecureForm token={token} />
        ) : (
          <p className="text-center text-[13px] text-[var(--color-live)]">الرابط ناقص</p>
        )}
        <Link href="/login" className="text-center text-[13px] font-semibold text-clay-ink">
          رجوع إلى الدخول
        </Link>
      </main>
    </div>
  );
}
