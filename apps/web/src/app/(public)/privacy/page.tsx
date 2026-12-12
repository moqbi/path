import Link from "next/link";
import type { Metadata } from "next";
import { DocIndex, DocSection, EnglishSummary, PageBody, PageHero } from "@/components/page-shell";

export const metadata: Metadata = {
  title: "سياسة الخصوصية · Privacy Policy · آثار مومنتس ATHAR Moments",
  description: "ما يجمعه آثار مومنتس من بيانات، ولماذا، ومن يراها، وكيف تحذفها. ATHAR Moments privacy policy.",
  alternates: { canonical: "/privacy" },
};

/**
 * سياسة الخصوصية — شرط المتجرين، ومطلبُ نظام حماية البيانات الشخصية
 * السعودي: تُقال البيانات المجموعة وأساسُ جمعها ومدّةُ بقائها وحقوقُ
 * صاحبها بلغةٍ تُقرأ، لا بفقرةٍ قانونيةٍ منسوخة.
 *
 * وما فيها يصف ما يفعله الكود فعلاً: كل سطرٍ هنا له مقابلٌ في المخطّط أو
 * في إجراءٍ مكتوب. فإن تغيّر الكود يُغيَّر هذا الملف معه.
 */
export default function PrivacyPage() {
  return (
    <>
      <PageHero eyebrow="القانوني" title="سياسة الخصوصية" lead="ما نجمعه، ولماذا، ومن يراه، وكم يبقى — وحقوقك فيه. بلغةٍ تُقرأ لا بفقرةٍ قانونيةٍ منسوخة.">
        <p lang="en" dir="ltr" className="mt-3 text-[13px]" style={{ color: "#cfd8df", fontFamily: "var(--font-latin)" }}>
          ATHAR Moments — Privacy Policy · <a href="#english" className="underline">English summary</a>
        </p>
      </PageHero>
      <PageBody narrow>
        <p className="doc-card text-[14px] leading-[1.9] text-ink-2">
          تنطبق هذه السياسة على تطبيق <strong>«آثار مومنتس» (ATHAR Moments)</strong> على
          iPhone وAndroid، وعلى الموقع atharmts.com وتطبيق الويب فيه.
        </p>

        <EnglishSummary title="ATHAR Moments — Privacy Policy (English summary)" updated="December 2026">
          <p>
            This Privacy Policy applies to the <strong>ATHAR Moments</strong> app (&ldquo;ATHAR&rdquo;,
            &ldquo;we&rdquo;) for iPhone and Android, and to the website atharmts.com. ATHAR Moments is a
            private social network for a small circle of friends (up to 350). The Arabic text below is the
            authoritative version.
          </p>
          <ul>
            <li>
              <strong>What we collect:</strong> your name, email and password (stored hashed with scrypt),
              member number, and optional city, bio and gender; the moments, comments, reactions, stories,
              messages, photos, audio and video you post (moment photos and videos up to 20 seconds are trimmed
              and compressed on our server, capture metadata is stripped, and the full original is not kept); your location when you post a place (converted to a place name and city on
              our server) and, if you have granted location permission, the point where you posted each moment,
              kept for your private "My Map" and never shown to anyone else (to show a city or landmark photo
              on that map, our server — not your device — asks Wikipedia/Wikidata using only the city or
              country name, with nothing that identifies you); your friends list; last-seen time; and your
              IP address and a random app-generated device ID used only to fight fake accounts; and a
              90-day sign-in history (time, sign-in method, and your device model and system, e.g.
              "iPhone 15 Pro - iOS 26.1") shown only to you under "Devices and sign-in history", so you can
              see who signed in and sign a device out — a sign-in from a new device sends you an alert and
              an email. Who
              viewed a moment is shown under it to everyone who can see that moment; the moments you save
              to Favorites and the moments you mute are visible to you alone.
            </li>
            <li>
              <strong>Sign in with Apple, Google, Snapchat or TikTok:</strong> if you choose one of these,
              we receive only your account identifier and display name (and email, when the provider shares
              it). We do not post to, read from, or access anything else in your account with that provider.
            </li>
            <li>
              <strong>Why:</strong> only to run the app — deliver your moments to your circle, show your
              profile, deliver messages, and moderate reported content. No ads, no selling or sharing of data
              with advertisers.
            </li>
            <li>
              <strong>Who sees your posts:</strong> only your circle, or the friends/groups you choose for each
              moment. There is no public discovery: someone can find you only by typing your exact handle or full
              name (never by email), and still needs you to accept their request.
            </li>
            <li>
              <strong>Storage and retention:</strong> data in a PostgreSQL database and files in private
              S3-compatible storage served only through our permission checks. Stories are deleted after one
              day, private chats after 30 days, IP/device records after 90 days; moments stay until you delete
              them or your account.
            </li>
            <li>
              <strong>Crash reports and usage analytics:</strong> the app sends crash and error reports to
              Sentry (where it failed, device model and OS, app version) and which screens are opened to
              PostHog, to fix what breaks and learn what is used. Both are linked to your account ID only —
              never your name, email, the text of your moments or messages, photos or location — with no
              screen recording. Never sold or used for advertising; both services host data in the United States.
            </li>
            <li>
              <strong>Game answers:</strong> in the word game, we first check the words you submit against our own
              word list. Only words it doesn&apos;t know yet are sent — alone, with no name or account — to Google&apos;s
              Gemini to judge whether each fits its category, and the verdict (the word and its category only) is kept
              in our list.
            </li>
            <li>
              <strong>Your rights:</strong> delete your account at any time in the app or at{" "}
              <Link href="/delete-account" className="underline">atharmts.com/delete-account</Link> (immediate
              and permanent), or deactivate it from Settings for 60 days — hidden from everyone, signed out of every device,
              removed from Discover the World, and fully restored when you sign in again within the 60 days (with an
              email reminder a week before the end if your account has an email); if you don&apos;t sign in, it is
              deleted permanently; edit your profile in the app; request a copy of
              your data via{" "}
              <Link href="/contact" className="underline">atharmts.com/contact</Link>.
            </li>
            <li>
              <strong>Date of birth and Discover the World:</strong> we ask for your date of birth at sign-up to
              confirm eligibility (13+ for ATHAR, 18+ for Discover the World). It is never shown to anyone; your age is
              computed on our servers. If you choose to appear in Discover the World (a separate, optional consent we
              record with its text, version and time; if you delete your account this record is kept for one year under your
              member number only, then erased), eligible adult accounts can see your profile photo, cover,
              name and bio only — your profile stays closed. You can withdraw at any time in Privacy settings. Where
              available we may use your device&rsquo;s age-range service (such as Apple&rsquo;s Declared Age Range),
              which returns an age range, not a birth date, used only for eligibility and never sold or shared.
            </li>
            <li>
              <strong>Disclosure:</strong> we may disclose personal data — including private message history
              while it is still stored (chats are deleted after 30 days) — only to judicial authorities under a
              valid order, to competent government authorities when required by law, or to prevent imminent harm
              to someone&rsquo;s life or safety. Only what the request requires is disclosed. Private chats are
              accessed for this purpose only by the app owner, after recording the reason and the request
              reference in a log kept under their name.
            </li>
            <li>
              <strong>Children:</strong> ATHAR Moments is not for children under 13.
            </li>
            <li>
              <strong>Contact:</strong> support@atharmts.com.
            </li>
          </ul>
        </EnglishSummary>

        <DocIndex
          updated="ديسمبر ٢٠٢٦"
          sections={[
            { id: "privacy-1", title: "ما نجمعه" },
            { id: "privacy-2", title: "لماذا نجمعه" },
            { id: "privacy-3", title: "من يرى ما تنشره" },
            { id: "privacy-4", title: "أين تُحفظ" },
            { id: "privacy-5", title: "كم تبقى" },
            { id: "privacy-6", title: "حقوقك" },
            { id: "privacy-7", title: "الأطفال" },
            { id: "privacy-world", title: "اكتشف العالم وعمرك" },
            { id: "privacy-disclosure", title: "متى نكشف بياناتك" },
            { id: "privacy-8", title: "تغيير هذه السياسة" },
          ]}
        />

        <DocSection id="privacy-1" index={1} title="ما نجمعه">
          <ul>
            <li>
              <strong>حسابك</strong>: الاسم والبريد وكلمة المرور (مخزّنة مجزّأةً
              بـscrypt — لا نراها ولا نستطيع استرجاعها)، ورقم عضويتك، ومدينتك
              ونبذتك إن كتبتهما. وجنسُك إن اخترته — اختياريٌّ في «تعديل الملف»، لا
              يظهر لأحد، ولا يُستعمل إلا ليخاطبك كتابُ سنتك بصيغتك.
            </li>
            <li>
              <strong>ما تنشره</strong>: لحظاتك وتعليقاتك وتفاعلاتك وقصصك
              ورسائلك الخاصة، وصورك وأصواتك ومقاطعك.
            </li>
            <li>
              <strong>صور اللحظة ومقطعها</strong>: صورُ اللحظة (حتى خمس) تُقصّ وتُصغَّر
              على خادمنا وتُنزَع منها بياناتُ الالتقاط — ومنها إحداثيّاتُ المكان — قبل
              أن تُحفظ. وإن نشرت مقطع فيديو (حتى ٢٠ ثانية) يُقصّ على خادمنا إلى ما
              اخترته ويُضغط، ويُحذف الأصلُ الكامل فلا يبقى إلا ما نشرته، ويُؤخذ منه إطارٌ
              واحد يكون صورةَ غلافه في الخطّ وكتاب السنة والمعرض. ويراهما من يرى
              اللحظة وحده، ويُحذفان معها.
            </li>
            <li>
              <strong>الدخول بآبل أو قوقل أو سناب شات أو تيك توك</strong>: إن اخترت
              أحدها يصلنا معرّفُ حسابك عنده واسمُك الظاهر (وبريدُك إن أعطاه المزوّد)
              — لا ننشر باسمك هناك، ولا نقرأ شيئاً آخر من حسابك عنده.
            </li>
            <li>
              <strong>موقعك</strong> حين تنشر لحظة مكان وتأذن بذلك: إحداثياتُك
              تُحوَّل على خادمنا إلى اسم مكانٍ ومدينة، ويُحفظ الاسم. وإن أطفأت
              «إظهار موقعي» حُفظت المدينة وحدها.
            </li>
            <li>
              <strong>موضعُ كلّ لحظةٍ لخريطتك</strong>: إن كنت منحت التطبيقَ إذنَ
              الموقع حفظنا مع كلّ لحظةٍ تنشرها النقطةَ التي نشرتها منها، لتُرسم في
              «خريطتي» — خريطتك أنت وحدك. لا يراها أحدٌ غيرك، ولا يُطلب الإذنُ من
              أجلها، وتُحذف مع اللحظة.
            </li>
            <li>
              <strong>صور «خريطتي»</strong>: لعرض صورة المدينة أو معلم الدولة يسأل
              خادمُنا — لا جهازك — ويكيبيديا وويكي بيانات باسم المدينة أو الدولة
              وحده، بلا أيّ شيءٍ يعرّف بك. ولا يخرج موضعُك ولا لحظاتُك إليهما.
            </li>
            <li>
              <strong>«من حولك»</strong>: حين تفتحها يُقارَن موقعُك بمن فتحها قريباً
              منك على كيلومترٍ واحد، أو يلتقط جوّالُك بالبلوتوث رمزاً مؤقّتاً من جوّالٍ
              قريب لا يحمل حسابَه، ولا يُرسَل موقعُك لأحد — يظهر اسمُك وصورتُك
              وحدهما. ويُفعَّل تنبيهُها مع أوّل فتحٍ لها وتُطفئه متى شئت من التنبيهات؛
              وما دام مفعّلاً نحفظ آخرَ موقعٍ عرفناه لك ثلاثَ ساعات في ذاكرة الخادم
              لا في قاعدة البيانات، لننبّهك إذا فتحها أحدٌ قريبٌ منك — ولا يُحفظ لمن
              أطفأه. وإن فعّلت <strong>«يلقاني أهل مدينتي»</strong> في الخصوصية (مطفأٌ
              افتراضاً) ظهر اسمُك وصورتُك في «من حولك» لمن في مدينتك وفعّله هو أيضاً —
              المدينةُ تُعرف من موقع جهازك، ولا يُرسَل موضعُك ولا مسافتُك لأحد.
            </li>
            <li>
              <strong>دائرتك</strong>: من أضفتَ ومن أضافك، وتصنيفاتُك لهم —
              وتصنيفك لشخصٍ لا يراه هو ولا غيره.
            </li>
            <li>
              <strong>ما ترسله إلينا</strong>: رسائل «تواصل معنا» وطلبات الوظائف
              ومرفقاتها من صورٍ أو PDF — لا يقرؤها إلا فريق الدعم، وتبقى حتى
              تُعالَج الرسالة أو تطلب حذفها.
            </li>
            <li>
              <strong>آخر ظهور</strong>: وقتٌ يُختم مرّةً كل دقيقة لتُعرف «متصل
              الآن» من «آخر ظهور».
            </li>
            <li>
              <strong>عنوان الشبكة ومعرّف الجهاز</strong>: عنوان IP الذي تدخل منه،
              ومعرّفٌ عشوائيّ يولّده التطبيق لجهازك (لا رقمَ جهازك ولا معرّفه
              الإعلانيّ) — لحماية الدائرة من الحسابات الوهمية ومن يعود بحسابٍ
              جديد بعد إيقافه. لا يراه إلا المشرفون، ولا يُستعمل لغير ذلك.
            </li>
            <li>
              <strong>سجلّ الدخول والخروج</strong>: وقتُ كلّ دخولٍ وخروج، وطريقُه (البريد أو
              قوقل أو آبل…)، وطرازُ جهازك ونظامُه («iPhone 15 Pro - iOS 26.1») — تسعين يوماً ثمّ
              يُمحى. يراه صاحبُ الحساب وحده في «الأجهزة وسجل الدخول» ليعرف من دخل حسابه ويُخرج
              جهازاً لا يعرفه، والدخولُ من جهازٍ جديد يصله عنه تنبيهٌ وبريد.
            </li>
          </ul>
          <p>
            ولا نجمع دفتر هاتفك، ولا نتتبّعك عبر تطبيقاتٍ أخرى، ولا نشتري عنك
            بياناتٍ من أحد.
          </p>
        </DocSection>

        <DocSection id="privacy-2" index={2} title="لماذا نجمعه">
          <p>
            لتشغيل التطبيق نفسه ولا شيء غيره: لتصل لحظتك إلى دائرتك، ولتُعرض
            صورتك، ولتصل رسالتك إلى صاحبها، ولنمنع المحتوى المخالف ونعالج
            البلاغات. ولا إعلانات في آثار، ولا بيعَ بياناتٍ لأحد، ولا مشاركتها مع
            وسيطٍ إعلاني.
          </p>
        </DocSection>

        <DocSection id="privacy-3" index={3} title="من يرى ما تنشره">
          <p>
            دائرتك وحدها — أو التصنيف أو الأشخاص الذين تختارهم للحظة بعينها.
            ولا استكشافَ عاماً في آثار: لا صفحةَ تعرض لحظاتك لغرباء، ولا قائمةَ
            تُتصفَّح، ولا بحثَ ببريدك. يجدك من يكتب معرّفك أو اسمك الكامل كما هو
            تماماً، ثمّ يرسل طلباً لا يصير صديقاً إلا إن قبلته — ولا يرى لحظاتك قبل ذلك. ورابطُ ملفك يُشارَك برقم عضويتك، فما يصل
            الناسَ هو ما أعطيتَهم إيّاه.
          </p>
        </DocSection>

        <DocSection id="privacy-4" index={4} title="أين تُحفظ">
          <ul>
            <li>
              النصوص والعلاقات في قاعدة PostgreSQL نديرها بأنفسنا — لا خدمةَ
              تحبسنا فيها، ونقلُها إلى خادمٍ داخل المملكة نسخةٌ واستعادة لا
              مشروع ترحيل.
            </li>
            <li>
              الملفات (الصور والأصوات والفيديو) في تخزينٍ سحابيّ متوافق مع S3،
              ودلوُه مغلقٌ لا يُقرأ برابطٍ مباشر: كلُّ ملفٍّ يمرّ بخادمنا الذي
              يفحص صلاحيتك أولاً.
            </li>
            <li>
              <strong>تقارير الأعطال وإحصاءات الاستعمال</strong>: يرسل التطبيقُ إلى Sentry تقريرَ كلّ
              عطلٍ أو خطأ (أين وقع، ونوعُ الجهاز ونظامُه، ونسخةُ التطبيق)، وإلى PostHog أيَّ الشاشات
              تُفتح ومتى يُفتح التطبيق — لنُصلح ما يتعطّل ونعرف ما يُستعمل. ويُربطان بمعرّف حسابك
              وحده: <strong>لا اسمَك ولا بريدَك ولا نصَّ لحظاتك ورسائلك ولا صورَك ولا موقعَك</strong>،
              ولا تسجيلَ للشاشة. ولا نبيعها ولا نستعملها للإعلان، وخوادمُ الخدمتين في الولايات المتحدة.
            </li>
            <li>
              <strong>إجابات الألعاب</strong>: في «إنسان حيوان جماد» تُقارن كلماتُك حين تسلّمها بقاموسنا
              أوّلاً، وما لا يعرفه وحده يُرسل — كلماتٍ بلا اسمٍ ولا حساب — إلى Gemini من Google ليحكم هل
              كلُّ كلمةٍ من خانتها، ويُحفظ الحكمُ (الكلمةُ وخانتُها وحدهما) في قاموسنا.
            </li>
          </ul>
          <p>
            وقد تكون الخوادم خارج المملكة اليوم. نتعامل مع بياناتك تحت نظام
            حماية البيانات الشخصية السعودي، ونعمل على إبقائها داخل المملكة حين
            يتاح ذلك — والبنية مبنيّةٌ لتحتمل النقل بلا إعادة كتابة.
          </p>
        </DocSection>

        <DocSection id="privacy-5" index={5} title="كم تبقى">
          <ul>
            <li>القصص: يوم واحد، ثم تُحذف هي وملفّها.</li>
            <li>
              صوت القصة: إن أضفت صوتاً من مقطع فيديو في ألبومك، يُستخرج الصوت على
              خادمنا ويُحذف الفيديو نفسه في اللحظة ذاتها — لا نحتفظ بالصورة. ويُحفظ
              من الصوت الجزءُ الذي اخترته وحده، ويُحذف مع القصة بعد يوم. وما رُفع
              ولم يُنشر يُحذف خلال ست ساعات.
            </li>
            <li>
              لقطة شاشة القصة: إن صوّر أحدٌ شاشته وهو يشاهد قصتك، يُسجَّل ذلك
              ويُخبَر صاحب القصة وحده، ويُحذف السجلّ مع القصة.
            </li>
            <li>المحادثات الخاصة: ثلاثون يوماً، ثم تُحذف من القاعدة — لا تُخفى.</li>
            <li>اللحظات والتعليقات: حتى تحذفها أنت أو تحذف حسابك.</li>
            <li>
              من شاهد اللحظة: من فتح لحظةً يظهر وجهُه تحتها لكلّ من يرى تلك اللحظة — من تفاعل
              بوجه تفاعله، ومن علّق بفقاعة التعليق، ومن شاهد بلا شيء. ولا يظهر لمن لا يرى اللحظة.
            </li>
            <li>
              المفضلة وكتمُ لحظة: ما حفظته من لحظات، وما كتمتَ تنبيهاته، يُحفظ لك وحدك ولا يراه أحد —
              ولا صاحبُ اللحظة. ويرى الجميعُ عددَ من حفظ اللحظة، بلا أسماء.
            </li>
            <li>
              إيقاف الحساب: تستطيع إيقاف حسابك من الإعدادات ستين يوماً بعد تأكيده بكلمة مرورك (أو ببريدك
              أو اسمك إن لم تكن لك كلمة). خلالها يختفي حسابك عن الجميع — لا يظهر في دائرة أحد ولا تُرى
              لحظاتك ولا ملفّك — وتخرج من كل أجهزتك، ويُطفأ ظهورك في «اكتشف العالم» ويُسجَّل ذلك سحباً
              لموافقتك. وتبقى بياناتك كما هي، ويرجع كل شيء بدخولك من جديد خلال المدّة (وظهورك في «اكتشف
              العالم» تشغّله بيدك). ويصلك بريدٌ قبل نهايتها بأسبوع إن كان لحسابك بريد. وإن لم ترجع خلالها
              يُحذف حسابك نهائياً بكل ما فيه كحذف الحساب، ولا يُستعاد.
            </li>
            <li>
              البلاغات: يبقى صفُّ البلاغ سجلّاً بعد حذف المحتوى المُبلَّغ عنه،
              حتى يُرى تكرارُ المخالفة.
            </li>
            <li>
              البلاغ على رسالةٍ خاصة: تُنسخ معه الرسالةُ وما قبلها وما بعدها (حتى
              عشرٍ من كلّ جهة) من المحادثة نفسها، ليحكم المشرف على ما قيل فعلاً.
              ولا يطّلع المشرفون على المحادثات الخاصة إلا بهذا الطريق، أو للكشف
              النظاميّ المذكور في «متى نكشف بياناتك».
            </li>
            <li>عنوان الشبكة ومعرّف الجهاز: تسعون يوماً من آخر استعمال، ثم تُحذف.</li>
          </ul>
        </DocSection>

        <DocSection id="privacy-6" index={6} title="حقوقك">
          <ul>
            <li>
              <strong>الحذف</strong>: احذف حسابك من داخل التطبيق (تبويب «أنا» ←
              الخصوصية)، أو{" "}
              <Link href="/delete-account" className="font-semibold text-clay-ink">
                من هذه الصفحة
              </Link>
              . الحذف حقيقيّ وفوريّ: يذهب حسابك ولحظاتك ورسائلك وملفاتك، ولا
              يُستعاد.
            </li>
            <li>
              <strong>التصحيح</strong>: عدّل اسمك ونبذتك وصورتك وبريدك من داخل
              التطبيق متى شئت.
            </li>
            <li>
              <strong>السؤال</strong>: اسألنا عن بياناتك أو اطلب نسخةً منها عبر{" "}
              <Link href="/contact" className="font-semibold text-clay-ink">
                صفحة التواصل
              </Link>
              .
            </li>
          </ul>
        </DocSection>

        <DocSection id="privacy-7" index={7} title="الأطفال">
          <p>
            آثار ليست لمن هم دون الثالثة عشرة. وإن علمنا بحسابٍ لطفلٍ دون هذه
            السنّ حذفناه.
          </p>
        </DocSection>

        <DocSection id="privacy-world" index={8} title="اكتشف العالم وعمرك">
          <ul>
            <li>
              <strong>تاريخ ميلادك</strong>: نطلبه عند التسجيل لنتأكّد من أهليتك — آثار لمن بلغ ١٣ سنة،
              و«اكتشف العالم» لمن بلغ ١٨ سنة. يُحفظ مع حسابك ولا يظهر لأحد ولا في أي بطاقة، ويُحسب منه عمرك على
              خوادمنا. ومن صرّح بعمرٍ دون ١٣ لا يُحفظ تاريخه، ويُراجَع حسابه.
            </li>
            <li>
              <strong>ما يُعرض حين تختار الظهور</strong>: صورة العرض، وصورة الغلاف، والاسم، والنبذة — للحسابات
              البالغة المؤهّلة وحدها، ولغرض تكوين صداقات جديدة. لا عمرك ولا تاريخ ميلادك ولا موقعك ولا أصدقاؤك ولا لحظاتك.
              وملفك يبقى مغلقاً.
            </li>
            <li>
              <strong>الظهور اختياريّ</strong> بموافقةٍ مستقلّة عن شروط الاستخدام وعن آثار+، ونحفظ نصّ الموافقة
              ونسختها ووقتها لنثبتها. وتسحبها متى شئت من الخصوصية فيزول حسابك من النتائج في الحال، ولا يمسّ ذلك
              أصدقاءك ولا محادثاتك ولا لحظاتك.
              وإن حذفت حسابك يبقى سجلُّ موافقتك وسحبها — برقم عضويتك وحده بلا اسمٍ ولا بريد — سنةً واحدة ثمّ يُحذف،
              لإثبات ما وافقت عليه إن ثار نزاع.
            </li>
            <li>
              <strong>مع آثار+</strong>: تظهر بطاقتك بإطارٍ ذهبيّ وشارة الاشتراك وفرص ظهور أكبر — بلا ترتيبٍ
              مضمون ولا تجاوزٍ لاختيارك. وتصفيةُ الاكتشاف بالاهتمامات تُطابق ما اخترته من اهتمامات ولا تُظهرها
              لأحد. والحساباتُ التي تحفظها قائمةٌ لك وحدك لا يعرف أصحابها بها، ولا تُعرض إلا ما داموا ظاهرين.
              ورسالةُ التعريف تُحفظ مع طلب الصداقة ويقرؤها صاحبه وحده.
            </li>
            <li>
              وقد نتحقّق من فئتك العمرية بوسيلةٍ يوفّرها نظام جهازك حين تتاح (مثل Declared Age Range من آبل):
              نطاقٌ عمريّ لا تاريخ، ولا نستعمله لغير الأهليّة، ولا نبيعه ولا نشاركه.
            </li>
          </ul>
        </DocSection>

        <DocSection id="privacy-disclosure" index={9} title="متى نكشف بياناتك">
          <p>
            لا نبيع بياناتك ولا نشاركها مع معلنين. وقد نضطرّ إلى كشف بياناتٍ شخصية —
            ومنها سجلُّ رسائلك الخاصة ما دام محفوظاً — لجهاتٍ خارجية في حالاتٍ محدّدة
            ومشروعة وحدها:
          </p>
          <ul>
            <li>
              <strong>الجهات القضائية</strong>: تنفيذاً لأمرٍ أو طلبٍ قضائيّ نافذ.
            </li>
            <li>
              <strong>الجهات الحكومية المختصة</strong>: حين يُطلب منّا ذلك نظاماً، في
              المملكة العربية السعودية أو حيث يسري علينا النظام.
            </li>
            <li>
              <strong>حماية الحياة والسلامة</strong>: حين يكون في الكشف دفعُ خطرٍ وشيك
              على حياة شخصٍ أو سلامته.
            </li>
          </ul>
          <p>
            ولا يُكشف إلا ما يلزم الطلبَ نفسه. ولا يطّلع على المحادثات الخاصة لهذا
            الغرض إلا مالكُ التطبيق، بعد أن يسجّل سببَ الاطّلاع ومرجعَ الطلب في سجلٍّ
            يُحفظ باسمه. وما كُنس بعد ثلاثين يوماً لا يُستعاد ولا يُكشف — لأنّه لم يعد
            عندنا.
          </p>
        </DocSection>

        <DocSection id="privacy-8" index={10} title="تغيير هذه السياسة">
          <p>
            إن تغيّرت، كتبنا تاريخاً جديداً أعلى الصفحة. وما يمسّ بياناتك مسّاً
            جوهرياً نخبرك به داخل التطبيق لا في صمت.
          </p>
        </DocSection>
      </PageBody>
    </>
  );
}
