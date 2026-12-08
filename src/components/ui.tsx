import Link from "next/link";
import { NoticeBanner } from "@/components/notice-banner";
import { parseFit } from "@/lib/fit";
import { SUPPORTER_TAG } from "@/lib/supporter";
import { initial } from "@/lib/format";
import { VerifiedIcon } from "@/components/icons";
import { AthrPageMark } from "@/components/brand";
import { BackButton, BackSwipe } from "@/components/nav";
import { NameBadges } from "@/components/name-badges";
import { BASE } from "@/lib/base";

/**
 * خلفية الحرف تُشتق من الاسم لا تُخزَّن، فتبقى ثابتة لكل شخص بلا عمود إضافي
 * ولا رفع صور في النموذج الأولي.
 */
const TINTS = ["#f3e3cd", "#e8ddd0", "#f0e0d6", "#e4e0d4", "#f2e7d9", "#e9dcd2"];

function tintFor(name: string): string {
  let sum = 0;
  for (const ch of name) sum += ch.codePointAt(0) ?? 0;
  return TINTS[sum % TINTS.length];
}

/**
 * التشارم: شعارٌ صغير يجلس أسفل يسار صورة العرض أينما ظهرت الصورة.
 * صورةٌ إن رُفعت، وتدرّجٌ إن لم تُرفع — كبقية أصناف المتجر.
 */
export type Charm = { spec: string; mediaId: string | null; fit?: string | null } | null | undefined;

/**
 * الإطار الملبوس: صورةٌ إن رُفعت، وتدرّجٌ إن لم تُرفع — كالتشارم وكبقية
 * أصناف المتجر.
 *
 * ويُمرَّر **كاملاً** لا `spec` وحده: كان `Avatar` يقبل `frameSpec`
 * فقط، فصورةُ الإطار المرفوعة تُهمَل بلا خطأٍ يظهر ويُرسم التدرّج
 * مكانها — في المتجر وعلى الوجه معاً. والنوعُ يمنع تكرارها: من يمرّر
 * `spec` وحده لا يُترجَم أصلاً.
 */
export type Frame =
  | { spec: string; mediaId: string | null; frameHole?: number | null; fit?: string | null }
  | null
  | undefined;

/**
 * كم يُكبَّر رسمُ الإطار حول الصورة.
 *
 * رسمُ الإطار قد يمتدّ بعيداً عن حلقته — جناحا عنقاء، سعفُ نخيل، تاج —
 * فوضعُ الصورة كلّها في مربّع الوجه (`contain`) يصغّر الحلقةَ حتى تجلس
 * **داخل** الصورة، ويبقى الوجهُ ظاهراً من حولها. وهذا ما رآه المالك في
 * إطار العنقاء.
 *
 * فالمقياس من **الفراغ الأوسط** (`frameHole`): هو ما يجب أن يطابق
 * الوجه، فيُكبَّر الرسم بمقلوبه — فراغٌ نصفُ العرض يعني رسماً بضعف
 * القطر، وجناحاه يخرجان عن الصورة كما رُسما.
 *
 * وبلا قياسٍ محفوظ يبقى كما هو (١) — إطارُ حلقةٍ تملأ لوحتها يُرسم
 * صحيحاً بلا شيء.
 */
export function frameZoom(frame: NonNullable<Frame>): number {
  const hole = frame.frameHole ?? 0;
  if (hole < 20 || hole > 99) return 1;
  // والحلقةُ تركب حافّةَ الوجه قليلاً (٥٪) لا تلامسها: الحافّتان متطابقتين
  // تتركان خيطاً شفّافاً بينهما، وحلقةٌ غيرُ مستديرةٍ تمامًا تترك فراغاً.
  return (100 / hole) * HOLE_OVERLAP;
}

const HOLE_OVERLAP = 0.95;

/**
 * خلفية صنف المتجر: صورته إن رُفعت، وإلا قيمة `spec` كما هي.
 *
 * إمّا المختصر وإمّا المفصّل، لا الاثنان في كائنٍ واحد — خلطهما يجعل React
 * يحذّر ويترك بقايا الخلفية السابقة بعد إعادة الرسم.
 */
export function itemPaint(
  item: { spec: string; mediaId?: string | null },
  fit: "cover" | "contain" = "cover",
) {
  return item.mediaId
    ? {
        backgroundImage: `url(${BASE}/api/media/${item.mediaId})`,
        backgroundSize: fit,
        backgroundPosition: "center" as const,
        backgroundRepeat: "no-repeat" as const,
      }
    : { background: item.spec };
}

/**
 * كم ينحسر الوجه داخل الإطار المصوَّر.
 *
 * سبعةٌ في المئة من القطر: تكفي ليجلس الإطار على حافّة الصورة فيُقرآن
 * شيئاً واحداً، ولا تُصغّر الوجه حتى يضيع.
 */
const FRAME_INSET = 0.07;

/**
 * إزاحةُ الوجه داخل بطاقة الإطار — للمعاينات التي ترسم الإطار في
 * مربّعها لا حول وجهٍ حقيقيّ (المتجر، إكسسواراتي).
 *
 * البطاقةُ تعرض الرسمَ كاملاً، والوجهُ يجلس في فراغه الأوسط — فتُقرأ
 * البطاقةُ كما يُقرأ الإطار على الصورة. وبلا قياسٍ محفوظ: حلقةٌ تملأ
 * لوحتها، فالوجهُ تحتها بالحشوة المعتادة.
 */
export function frameInset(frame: { frameHole?: number | null }): string {
  const hole = frame.frameHole ?? 0;
  return hole >= 20 && hole <= 99 ? `${(100 - hole) / 2}%` : `${FRAME_INSET * 100}%`;
}

export function Avatar({
  name,
  size = 40,
  frame,
  mediaId,
  charm,
}: {
  name: string;
  size?: number;
  frame?: Frame;
  mediaId?: string | null;
  charm?: Charm;
}) {
  const inner = (
    <div
      className="flex items-center justify-center overflow-hidden rounded-full bg-cover bg-center font-semibold"
      style={{
        width: "100%",
        height: "100%",
        backgroundColor: mediaId ? undefined : tintFor(name),
        backgroundImage: mediaId ? `url(${BASE}/api/media/${mediaId})` : undefined,
        backgroundSize: mediaId ? "cover" : undefined,
        backgroundPosition: mediaId ? "center" : undefined,
        // الحرف على تدرّج فاتح دائماً، فحبره ثابت لا يتبع الوضع —
        // في الليل كان `--color-ink` أبيض على قرصٍ فاتح فاختفى الحرف.
        color: "#14212b",
        fontSize: size * 0.36,
      }}
    >
      {mediaId ? "" : initial(name)}
    </div>
  );

  // التشارم تُعلَّق على الحاوية لا على الصورة، فلا يقصّها الإطار.
  const badge = charm ? <CharmBadge charm={charm} size={size} /> : null;

  if (!frame) {
    return (
      <div style={{ width: size, height: size }} className="relative shrink-0 rounded-full">
        {inner}
        {badge}
      </div>
    );
  }

  /*
     **الإطار المصوَّر يُرسم فوق الصورة لا تحتها.**

     كان يُدهن خلفيةً للحاوية والصورةُ فوقه بحشوةٍ صغيرة، فلا يُرى منه
     إلا خيطٌ عند الحافة — وزخرفتُه (سعفُ النخيل، حبّاتُ الذهب) تختفي
     خلف الوجه. وإطارٌ نصفُه خلف الصورة ليس إطاراً.

     فصارت صورتُه طبقةً فوق الصورة: الوجه يجلس أصغر قليلاً
     (`FRAME_INSET`) والإطار يعلوه بـ`contain` فيُرى كاملاً بحافّتيه —
     الخارجية والداخلية — كما رُسم.

     والتدرّج يبقى تحتها حلقةً بالحشوة: تدرّجٌ فوق الوجه يحجبه، فهو
     لونٌ مصمت لا رسمٌ بشفافية.
  */
  const painted = Boolean(frame.mediaId);
  /*
    الوجه ينحسر قليلاً تحت إطارٍ بلا قياسٍ محفوظ (حلقةٌ تملأ لوحتها)،
    ولا ينحسر تحت إطارٍ قِيس فراغُه: الفراغ صار بقَدْر الوجه تماماً.
  */
  const zoom = painted ? frameZoom(frame) : 1;
  const pad = painted ? (zoom > 1.02 ? 0 : size * FRAME_INSET) : Math.max(2, size * 0.045);

  return (
    <div
      className="relative shrink-0 rounded-full"
      style={{
        width: size,
        height: size,
        ...(painted ? null : itemPaint(frame)),
        padding: pad,
      }}
    >
      {inner}

      {painted ? (
        <span
          aria-hidden="true"
          data-frame="1"
          className="pointer-events-none absolute block"
          style={{
            // الرسمُ يُكبَّر بمقلوب فراغه الأوسط، ويُوسَّط على الوجه — ثمّ ضبطُ اللوحة (القاعدة ٤٧٥).
            inset: `${((1 - frameZoom(frame) * (parseFit(frame.fit).s / 100)) / 2) * 100}%`,
            transform: `translate(${parseFit(frame.fit).x}%, ${parseFit(frame.fit).y}%)`,
            backgroundImage: `url(${BASE}/api/media/${frame.mediaId})`,
            backgroundSize: "contain",
            backgroundPosition: "center",
            backgroundRepeat: "no-repeat",
          }}
        />
      ) : null}

      {badge}
    </div>
  );
}

/**
 * حجمُ التشارم نسبةً من قطر الصورة.
 *
 * ونصفُ القطر تقريباً لا ثلثاه: التشارم شعارٌ يتدلّى من الصورة لا
 * قرصٌ يزاحمها. و٠٫٦٨ كانت تُقرأ مقبولةً مع رسمٍ صغيرٍ في وسط لوحته،
 * فإذا رُفعت تشارم يملأ رسمُها لوحتَها — هلالٌ من حافةٍ إلى حافة —
 * خرجت أكبر من الوجه نفسه. والنسبةُ واحدةٌ مهما كان الرسم، فما يُرفع
 * كبيراً يصغر في مكانه.
 */
const CHARM_RATIO = 0.5;

/**
 * أين تجلس التشارم: **يسارَ الصورة، أغلبُها خارجها** — بقرار المالك.
 *
 * رسم المالك مربّعاً أحمر على الشاشة: نطاقُها الرأسيّ كما كان (من محور
 * الصورة الأفقيّ إلى قاعها)، لكنّها مُزاحةٌ إلى الخارج — نحو ستّين في
 * المئة منها خارج الدائرة، والباقي يعبر حافّتها. كانت في الربع الأسفل
 * الأيسر **داخل** الدائرة، فغطّى الجناحُ كتفَ صاحب الصورة.
 * فمركزُها الأفقيّ على عُشر نصف القطر من حافّة الصورة اليسرى:
 * `left = −٠٫٤ × مقاسها` (ومقاسُها نصفُ القطر، `CHARM_RATIO`).
 *
 * وتُرسم **فوق الإطار** (`zIndex`): إطارٌ بجناحين يمتدّ خارج الصورة
 * لا يغطّيها.
 */
function charmSeat(
  size: number,
  base: number,
  badge: number = base,
  fit: { x: number; y: number } = { x: 0, y: 0 },
): { left: number; top: number } {
  // المقعدُ من مقاسها الأصليّ، والمقاسُ المضبوط يكبر حول مركزه، ثمّ إزاحةُ اللوحة (القاعدة ٤٧٥).
  const grow = (badge - base) / 2;
  return {
    left: -base * 0.3 - grow + (fit.x / 100) * base,
    top: size - base * 0.8 - grow + (fit.y / 100) * base,
  };
}

function CharmBadge({ charm, size }: { charm: NonNullable<Charm>; size: number }) {
  /*
   * قرابة ثلثي الصورة، حرّةً بلا إطار: التشارم شعارٌ يتدلّى من حافة
   * الصورة — قصُّها في قرصٍ صغير بحلقةٍ حوله كان يخنقها ويُخفي رسمها،
   * و٠٫٥٢ من قبل بقيت تُقرأ صغيرة بجانب الصورة الأكبر.
   * ولذلك `contain`: الشعار يُرى كاملاً، لا مقصوصاً ليملأ مربّعاً.
   */
  const fit = parseFit(charm.fit);
  const badge = Math.round(size * CHARM_RATIO * (fit.s / 100));
  if (badge < 12) return null;

  const paint = charm.mediaId
    ? {
        backgroundImage: `url(${BASE}/api/media/${charm.mediaId})`,
        backgroundSize: "contain" as const,
        backgroundPosition: "center" as const,
        backgroundRepeat: "no-repeat" as const,
      }
    : { background: charm.spec };

  return (
    <span
      aria-hidden="true"
      data-charm="1"
      className="pointer-events-none absolute"
      style={{
        width: badge,
        height: badge,
        // يسارَ الصورة وأغلبُها خارجها، وفوق الإطار (القاعدة ٥٩).
        ...charmSeat(size, Math.round(size * CHARM_RATIO), badge, fit),
        zIndex: 2,
        // ظلٌّ خفيف يفصلها عن الصورة تحتها بلا حلقةٍ تحيط بها.
        filter: "drop-shadow(0 2px 4px rgba(14,26,36,.35))",
        ...paint,
      }}
    />
  );
}

/** غلافُ صاحبه فوق غلاف الثيم: نسبُ الجوّال نفسها (`COVER_BLEND` في `components/cover.tsx`). */
const BLEND: React.CSSProperties = {
  opacity: 0.4,
  mixBlendMode: "luminosity",
  maskImage: "linear-gradient(to bottom, #000 35%, transparent 100%)",
  WebkitMaskImage: "linear-gradient(to bottom, #000 35%, transparent 100%)",
};

/** التدرّج الافتراضي للغلاف حين لا صورة ولا خلفية مشتراة. */
export const DEFAULT_COVER = "linear-gradient(140deg,#f2e6d5,#e8cdb4 45%,#c9a68f)";

/**
 * طبقة الغلاف: صورته وحدها.
 *
 * كان تحته قناعُ ذوبانٍ ودرعٌ داكن يعمّ ارتفاعه — والاثنان يُقرآن على
 * غلافٍ فاتح لطخةً رماديةً أسفل الصورة، لا ذوباناً. أُلغيا بطلب
 * المالك، فالغلاف ينتهي بحافّةٍ نظيفة.
 *
 * وما يُكتب فوقه يحمل ظلّه بنفسه (`textShadow` في رأس الخط الزمني):
 * إعتامُ الغلاف كلّه ليُقرأ سطران فوقه ثمنٌ تدفعه الصورة كلّها.
 *
 * وتُستعمل في الخط الزمني والملف الشخصي وملف الصديق بلا اختلاف —
 * فالغلاف يُرى واحداً في كل مكان.
 */
export function CoverLayer({
  mediaId,
  themeMediaId,
  spec,
  y = 50,
  x = 50,
  zoom = 100,
}: {
  mediaId: string | null | undefined;
  /** غلافُ الثيم الملبوس — يُرسم خلف غلاف صاحبه (القاعدة ٢٨٨). */
  themeMediaId?: string | null;
  spec: string | null | undefined;
  y?: number;
  x?: number;
  /** القُرب (١٠٠–٣٠٠) — يضبطه الجوّال بإصبعين، ويُرسم هنا بالمعادلة نفسها. */
  zoom?: number;
}) {
  /*
    المعادلةُ نفسها في الجوّال (`coverFrame` في `components/cover.tsx`):
    الصورةُ تملأ الإطار بموضعها (`background-position`)، ثمّ تُكبَّر حول
    النقطة نفسها (`transform-origin`). والغلافُ الخارجيّ يقصّ ما خرج.
  */
  const scale = mediaId ? Math.min(300, Math.max(100, zoom)) / 100 : 1;
  /*
    وفوق غلاف الثيم — **بقرار المالك** (القاعدة ٢٨٨): غلافُ صاحبه بشفافية ٤٠٪
    ومزجِ «الإضاءة» فتأخذ صورتُه ألوانَ الثيم، ويذوب أسفلُها فيه حيث الصورةُ
    والاسم. و`isolation` تحصر المزجَ في الغلاف فلا يمسّ ما خلفه في الصفحة.
  */
  const blended = Boolean(themeMediaId);
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 block overflow-hidden"
      style={blended ? { isolation: "isolate" } : undefined}
    >
      {blended ? <span className="absolute inset-0 block" style={coverStyle(themeMediaId, null)} /> : null}
      {blended && !mediaId ? null : (
        <span
          className="absolute inset-0 block"
          style={{
            ...coverStyle(mediaId, spec, y, x),
            transform: scale === 1 ? undefined : `scale(${scale})`,
            transformOrigin: `${x}% ${y}%`,
            ...(blended ? BLEND : null),
          }}
        />
      )}
    </span>
  );
}

/**
 * خلفية الغلاف في مكان واحد.
 *
 * كلها `background-image` وحدها بلا اختصار `background`: خلط الاختصار مع
 * `background-size` يجعل React يحذف أحدهما عند إعادة الرسم — وهو الطريق
 * الذي يختفي به الغلاف بلا خطأ يظهر.
 */
export function coverStyle(
  mediaId: string | null | undefined,
  spec: string | null | undefined,
  /** موضع الصورة عمودياً (٪) — يضبطه صاحب الحساب بسحب الغلاف. */
  y: number = 50,
  /** وأفقياً — يضبطه الجوّال. */
  x: number = 50,
): React.CSSProperties {
  if (mediaId) {
    const pct = (value: number) => Math.min(100, Math.max(0, value));
    return {
      backgroundImage: `url(${BASE}/api/media/${mediaId})`,
      backgroundSize: "cover",
      backgroundPosition: `${pct(x)}% ${pct(y)}%`,
    };
  }

  const value = (spec ?? DEFAULT_COVER).trim();
  // لونٌ مصمت لا يصلح صورةً — يوضع لوناً وإلا لم يُرسم شيء.
  return /^(linear|radial|conic|repeating-linear|repeating-conic|repeating-radial)-gradient\(|^url\(/.test(value)
    ? { backgroundImage: value, backgroundSize: "cover", backgroundPosition: "center" }
    : { backgroundColor: value };
}

export function ScreenHeader({
  title,
  back,
  action,
  titleHref,
  face,
}: {
  title: string;
  /** ما يحلّ محلَّ العلامة: صورةُ الصديق في المحادثة الخاصّة (القاعدة ٣٨٩). */
  face?: React.ReactNode;
  back?: string;
  action?: React.ReactNode;
  /** اسمٌ في الرأس قد يكون باباً: اسمُ من تحادثه يفتح ملفّه. */
  titleHref?: string;
  display?: boolean;
  /** العلامة بدل الاسم العاري: الرمز، ثم فاصل، ثم اسم الشاشة. */
  mark?: boolean;
}) {
  /*
    بهيئة رأس الجوّال (`apps/mobile/components/screen-header.tsx`) — **بقرار المالك**
    (القاعدة ٢٩٩): الرجوعُ ثمّ العلامةُ والاسم في طرف البداية، والفعلُ في الطرف الآخر (القاعدة ٣٣٠).
    و`mark` و`display` يُقبلان ولا يُقرآن: الاسمُ يحمل العلامةَ دائماً (القاعدة ٨٦).
  */
  return (
    <>
    <header className="chrome flex items-center gap-2.5 px-5 pb-3 pt-4">
      {/*
        السحب من الحافة يرجع في كل شاشةٍ لها رجوع — والزرّ يرجع إلى ما
        جاء منه المستخدم فعلاً لا إلى وجهةٍ مكتوبة هنا.
      */}
      <BackSwipe href={back} />
      {/*
        **الرجوعُ في طرف البداية — اليمين** (القاعدة ٣٣٠): أوّلُ الصفّ في جذرٍ من اليمين،
        وسهمُه يشير يميناً إلى حيث جئت. والفعلُ (`action`) آخرُ الصفّ — اليسار.
      */}
      {back ? <BackButton href={back} end /> : null}
      <div className="min-w-0 grow">
        {titleHref ? (
          <Link href={titleHref} className="block min-w-0">
            <AthrPageMark label={title} face={face} />
          </Link>
        ) : (
          <AthrPageMark label={title} face={face} />
        )}
      </div>
      {action}
    </header>
    {/* شريطُ التنبيه تحت رأس كلّ تبويب — الشاشةُ برجوعٍ ليست تبويباً (القاعدة ٥٣٢). */}
    {back ? null : <NoticeBanner />}
    </>
  );
}

/**
 * الحالة الفارغة: عنوان وسطر يشرح، ومعهما فعلٌ واحد حين يوجد.
 * شاشةٌ فارغة بلا مخرج تُقرأ كعطل، لا كبداية.
 */
export function Empty({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: { href: string; label: string };
}) {
  return (
    <div className="px-8 py-14 text-center">
      <span
        className="mx-auto mb-4 block h-12 w-12 rounded-full"
        style={{ background: "var(--color-chip)" }}
      />
      <p className="text-[15px] font-semibold text-ink">{title}</p>
      {hint ? <p className="mt-2 text-[12.5px] leading-relaxed text-muted">{hint}</p> : null}
      {action ? (
        <Link
          href={action.href}
          className="mt-4 inline-flex items-center justify-center rounded-xl px-5 text-[13.5px] font-bold"
          style={{ height: 44, background: "var(--color-clay)", color: "var(--color-on-brand)" }}
        >
          {action.label}
        </Link>
      ) : null}
    </div>
  );
}

/**
 * وسم بجانب الاسم بلونَي المشرف. حجمه صغير عمداً: الاسم هو البطل،
 * والوسم صفة عليه لا عنوان فوقه.
 */
/**
 * ما يلي الاسم: نجمةُ المشترك ثم وسمه الممنوح.
 *
 * الاشتراك كان وسماً نصّياً يُمنح تلقائياً («داعم»)، فصار نجمةً: أصغر،
 * ولا يزاحم وسماً حقيقياً منحه المشرف، ولا يحتاج ترجمةً حين يكون الاسم
 * لاتينياً. والوسم الممنوح يبقى كما هو بجانبها.
 */
export function NameTag({
  isPlus,
  tag,
  size = 11,
  userId,
}: {
  isPlus?: boolean;
  tag?: { name: string; bg: string; fg: string } | null;
  size?: number;
  /** صاحبُ الاسم — لشاراته (القاعدة ٥٢٣). */
  userId?: string;
}) {
  const pill = tag ?? (isPlus ? SUPPORTER_TAG : null);
  if (!pill && !userId) return null;
  return (
    <>
      {/* وسمُ المشرف يسبق، وإلّا «داعم» لكل مشترك (`SUPPORTER_TAG`) — ولا شارةَ توثيق (القاعدة ٥٢٣). */}
      {/* الشاراتُ قبل الوسم — بقرار المالك. */}
      {userId ? <NameBadges userId={userId} size={size} /> : null}
      <TagPill tag={pill} size={size} />
    </>
  );
}

export function TagPill({
  tag,
  size = 11,
}: {
  tag: { name: string; bg: string; fg: string } | null;
  size?: number;
}) {
  if (!tag) return null;
  return (
    <span
      className="inline-flex shrink-0 items-center rounded-full font-bold"
      style={{
        background: tag.bg,
        color: tag.fg,
        fontSize: size,
        lineHeight: 1,
        padding: `${Math.round(size * 0.35)}px ${Math.round(size * 0.66)}px`,
      }}
    >
      {tag.name}
    </span>
  );
}
