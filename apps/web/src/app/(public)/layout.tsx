import Link from "next/link";
import { AthrMark, AthrWordmark } from "@/components/brand";
import { FollowRow } from "@/components/social";
import { SiteHead } from "@/components/site-head";
import { headers } from "next/headers";
import { WEB_BASE } from "@athar/shared";
import { siteText, socialLinks, storeUrl } from "@/lib/site";

const COLUMNS = [
  {
    title: "المنتج",
    links: [
      { href: "/#download", label: "حمّل التطبيق" },
      { href: "/about", label: "عن آثار" },
      { href: "/blog", label: "المدونة" },
      { href: "/careers", label: "الوظائف" },
    ],
  },
  {
    title: "القانوني",
    links: [
      { href: "/privacy", label: "سياسة الخصوصية · Privacy Policy" },
      { href: "/terms", label: "شروط الاستخدام · Terms of Service" },
      { href: "/expression", label: "سياسة حرية التعبير" },
      { href: "/delete-account", label: "حذف الحساب" },
    ],
  },
  {
    title: "التواصل",
    links: [
      { href: "/contact", label: "اتصل بنا" },
    ],
  },
];

/**
 * إطار الصفحات العامة: رأسٌ بالعلامة وفعلٍ واحد، ثم الصفحة، ثم ذيلٌ
 * بأعمدته.
 *
 * والفعل واحد في الرأس («حمّل التطبيق») لا ثلاثة تتنافس — وما عداه
 * يُبحث عنه في الذيل. والقانونيّ والتواصلُ وحذفُ الحساب في كل صفحة
 * لأنّ المتجرين يطلبان الوصول إليها من أيّ مكان لا من الرئيسة وحدها.
 */
/*
  لا تُخبَّأ صفحاتُ الموقع العامّ: نصوصُها وصورُها تُحرَّر من `/admin?s=site`
  **بلا نشر نسخة** (القاعدة ١١٠)، ورسمُها مرّةً وقت البناء يجمّدها على ما
  كانت عليه ساعتئذٍ — فيُحرّر المشرفُ سطراً ولا يتغيّر شيء حتى يُبنى
  المشروع من جديد. وهي صفحاتٌ خفيفةٌ باستعلامٍ أو اثنين ملفوفَين بـ`cache`.
*/
export const dynamic = "force-dynamic";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const [text, follow, agent] = await Promise.all([
    siteText(),
    socialLinks(),
    headers().then((all) => all.get("user-agent") ?? ""),
  ]);
  /*
    «حمّل التطبيق» يفتح متجرَ جهاز القارئ حين يُضبط رابطُه في اللوحة،
    وإلّا نزل إلى قسم التحميل في الهبوط كما كان — لا زرٌّ إلى صفحةٍ ميّتة.
  */
  const ios = storeUrl(text["store.ios"]);
  const android = storeUrl(text["store.android"]);
  const huawei = storeUrl(text["store.huawei"]);
  // جوّالُ هواوي بلا خدمات قوقل فمتجرُه AppGallery (القاعدة ٤٤٠).
  const isHuawei = /huawei|honor|harmonyos|hmscore/i.test(agent);
  const download = ((isHuawei ? huawei : null) ?? (/android/i.test(agent) ? android ?? ios : ios ?? android)) ?? "/#download";

  return (
    <div className="site">
      {/*
        الرأسُ الزجاجيّ بأقسام الموقع كلّها (`SiteHead` — القاعدة ٤٢٠): الاسمُ كاملاً حيث
        يتّسع ومختصراً حيث لا يتّسع — على شاشةٍ ٣٢٠ كانت «ATHAR Moments» تُقصّ من أوّلها.
      */}
      <SiteHead
        brand={
          <Link href="/" className="flex items-center gap-2.5" aria-label="آثار مومنتس">
            <AthrMark size={32} />
            {/* تحت ٣٨٠ العلامةُ وحدها: «دخول» و«حمّل» ورابطا الخصوصية والشروط لا تترك للاسم مكاناً. */}
            <span className="flex min-w-0 flex-col leading-none max-[379px]:hidden">
              <span className="hidden sm:block">
                <AthrWordmark size={15} />
              </span>
              <span className="latin text-[14px] font-bold sm:hidden">ATHAR</span>
              <span
                className="mt-1 whitespace-nowrap text-[10px] opacity-75"
                style={{ letterSpacing: "0.2em" }}
              >
                آثار<span className="hidden sm:inline"> مومنتس</span>
              </span>
            </span>
          </Link>
        }
        action={
          <div className="flex shrink-0 items-center gap-1.5">
          {/*
            «دخول» إلى تطبيق الويب (القاعدة ٤٥٦) — `<a>` لا `Link`: التطبيقُ تحت
            `/app` مشروعٌ آخر (القاعدة ١٢٢)، والموجّهُ هنا لا يعرف صفحاته.
          */}
          <a
            href={`${WEB_BASE}/login`}
            className="site-login flex h-9 shrink-0 items-center whitespace-nowrap rounded-full px-3 text-[12.5px] font-bold max-[379px]:px-2.5 sm:px-4"
            style={{ border: "1.5px solid currentColor" }}
          >
            دخول
          </a>
          <Link
            href={download}
            className="flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[12.5px] font-bold sm:px-4"
            style={{ background: "var(--color-clay)", color: "var(--color-on-brand)" }}
          >
            {/* على شاشةٍ ٣٢٠ يتّسع الرأسُ لـ«حمّل» وحدها بجانب رابطَي الخصوصية والشروط. */}
            حمّل<span className="hidden sm:inline"> التطبيق</span>
            <svg className="max-[379px]:hidden" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M19 12H5M11 6l-6 6 6 6" />
            </svg>
          </Link>
          </div>
        }
      />

      <main className="grow">{children}</main>

      <footer className="site-foot">
        <div className="l-wide py-12">
          <div className="flex flex-wrap justify-between gap-10">
            <div className="flex items-start gap-3">
              <AthrMark size={40} />
              <div className="flex flex-col leading-none">
                <AthrWordmark size={17} />
                <span className="mt-1.5 text-[11px] opacity-75" style={{ letterSpacing: "0.2em" }}>
                  آثار مومنتس
                </span>
                <span className="mt-3 text-[11.5px]" style={{ color: "var(--color-chrome-muted)" }}>
                  {text["foot.tagline"]}
                </span>
              </div>
            </div>

            {/*
              «تابعنا» بجانب أعمدة الروابط لا تحتها: الأيقونات تُلمح
              بالعين ولا تُقرأ سطراً سطراً، فمكانها حيث تُرى لا حيث
              ينتهي النصّ. وروابطُها صفوفٌ في القاعدة تُدار من اللوحة.
            */}
            <nav className="flex flex-wrap gap-x-14 gap-y-8">
              <FollowRow title={text["foot.follow"]} links={follow} />
              {COLUMNS.map((column) => (
                <div key={column.title} className="flex flex-col gap-2.5">
                  <h2 className="text-[12px] font-bold" style={{ color: "var(--color-gold-bright)" }}>
                    {column.title}
                  </h2>
                  {column.links.map((link) => (
                    <Link
                      key={link.href}
                      href={link.href}
                      className="text-[12.5px]"
                      style={{ color: "#cdd6dd" }}
                    >
                      {link.label}
                    </Link>
                  ))}
                </div>
              ))}
            </nav>
          </div>

          <hr className="my-8" style={{ borderColor: "var(--color-chrome-line)" }} />

          <p className="text-[11.5px]" style={{ color: "var(--color-chrome-muted)" }}>
            {text["foot.rights"]}
          </p>
        </div>
      </footer>
    </div>
  );
}
