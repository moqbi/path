"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { RefreshIcon } from "@/components/icons";
import { LogoRefresh } from "@/components/logo-refresh";
import { CoverLayer } from "@/components/ui";
import { playRefresh } from "@/lib/sound";

const COVER = 176;
/** أقصى ما يتمدّد الغلاف بالسحب، وحدّ الإفلات الذي يعني «حدّث». */
const MAX_PULL = 96;
const TRIGGER = 56;
const rubber = (delta: number) => (delta <= 0 ? 0 : MAX_PULL * (1 - Math.exp(-delta / 130)));

/**
 * رأس الخط الزمني: الغلاف، وصورة العرض **داخله** جالسة على محور خط
 * المخطط، ومن أسفلها ينزل الخط إلى لحظات اليوم. الساعة إلى جانبها
 * وزر التحديث في الطرف المقابل.
 *
 * السحب من الأعلى يمدّ الغلاف وحده — الشريط العلوي ثابت — وبالإفلات
 * يُعاد جلب الصفحة. اللمس يُعالَج بمستمعات أصلية غير سالبة
 * (`passive: false`) لأن المتصفح يبتلع الإيماءة قبل أن تصل إلى React،
 * فيُلغي `pointer` ولا يتمدّد شيء تحت الإصبع.
 */
export function TimelineHead({
  coverMediaId,
  themeCoverMediaId,
  coverSpec,
  coverY = 50,
  coverX = 50,
  coverZoom = 100,
  avatar,
  name,
  tag,
  since,
  children,
  logo = false,
}: {
  /** مؤشّرُ التحديث بالشعار (القاعدة ٣٢١) — للمالك وممنوحي اللوحة كلّها. */
  logo?: boolean;
  coverMediaId: string | null;
  /** غلافُ الثيم الملبوس (القاعدة ٢٨٨). */
  themeCoverMediaId?: string | null;
  coverSpec: string | null;
  coverY?: number;
  coverX?: number;
  coverZoom?: number;
  avatar: ReactNode;
  name: string;
  tag: ReactNode;
  /** طول العضوية: «٦ أشهر» — يُحسب على الخادم فلا يختلف عند الترطيب. */
  since: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const scroll = useRef<HTMLElement>(null);
  const pulled = useRef(0);
  const [pull, setPull] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [pending, start] = useTransition();

  function set(value: number) {
    pulled.current = value;
    setPull(value);
  }

  function refresh() {
    // نقرة خفيفة تُسمع عند انطلاق الطلب — الأذن تؤكّد ما رأته العين.
    playRefresh();
    start(() => router.refresh());
  }

  function release() {
    setDragging(false);
    if (pulled.current >= TRIGGER) refresh();
    set(0);
  }

  // تحيّةُ الرأس (القاعدة ٥٢٠): بساعة الجهاز، وتتبدّل والصفحةُ مفتوحة.
  const [greeting, setGreeting] = useState("");
  useEffect(() => {
    const pick = () => {
      const hour = new Date().getHours();
      setGreeting(hour >= 4 && hour < 12 ? "☀️ صباح الخير" : "🌙 مساء الخير");
    };
    pick();
    const tick = setInterval(pick, 60_000);
    return () => clearInterval(tick);
  }, []);

  // اللمس: المتصفح يملك الإيماءة ما لم نمنعه، فالمستمع أصليّ لا React.
  useEffect(() => {
    const el = scroll.current;
    if (!el) return;
    let from: number | null = null;

    const onStart = (event: TouchEvent) => {
      from = el.scrollTop <= 0 ? event.touches[0].clientY : null;
    };
    const onMove = (event: TouchEvent) => {
      if (from === null) return;
      if (el.scrollTop > 0) {
        from = null;
        set(0);
        return;
      }
      const delta = event.touches[0].clientY - from;
      if (delta <= 0) {
        if (pulled.current !== 0) set(0);
        return;
      }
      event.preventDefault();
      setDragging(true);
      // مقاومةٌ تثقل تدريجاً نحو الحدّ ولا تصطدم به (القاعدة ٣٤٢).
      set(rubber(delta));
    };
    const onEnd = () => {
      if (from === null) return;
      from = null;
      release();
    };

    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // الفأرة: للمتصفح على الحاسب، حيث لا لمس أصلاً.
  const mouse = useRef<number | null>(null);

  function down(event: React.PointerEvent<HTMLElement>) {
    if (event.pointerType !== "mouse") return;
    if ((scroll.current?.scrollTop ?? 0) > 0) return;
    mouse.current = event.clientY;
    setDragging(true);
  }
  function move(event: React.PointerEvent<HTMLElement>) {
    if (event.pointerType !== "mouse" || mouse.current === null) return;
    const delta = event.clientY - mouse.current;
    set(rubber(delta));
  }
  function up(event: React.PointerEvent<HTMLElement>) {
    if (event.pointerType !== "mouse" || mouse.current === null) return;
    mouse.current = null;
    release();
  }

  const spinning = pending || pull >= TRIGGER;

  return (
    <>
      {/*
        الرأس ثابت: الغلاف والصورة والساعة لا تتحرّك، واللحظات وحدها تمرّ
        تحتها — وهذا ما يجعل السحب يمدّ الغلاف بدل أن يزيحه عن الشاشة.
      */}
      <div className="shrink-0">
        <div
          className="relative overflow-hidden"
          style={{
            height: COVER + pull,
            transition: dragging ? "none" : "height 260ms cubic-bezier(.2,.9,.3,1)",
          }}
        >
          {/* الغلاف ودرعه يذوبان معاً في أرضية الصفحة — طبقةٌ واحدة لكل الشاشات. */}
          <CoverLayer mediaId={coverMediaId} themeMediaId={themeCoverMediaId} spec={coverSpec} y={coverY} x={coverX} zoom={coverZoom} />

          {/*
            زرُّ التحديث يمينَ الغلاف قبل الصورة، والاسمُ بعدها — كالجوّال
            (القاعدتان ١٥٨ و١٦٥: قرصٌ ٢٤ ورسمُه ١٤)، بلا وصلِ خيطٍ تحت الصورة.
          */}
          <div className="absolute inset-x-0 bottom-0 flex items-center gap-3 px-4 pb-4">
            <button
              type="button"
              onClick={refresh}
              disabled={pending}
              aria-label="تحديث الخط الزمني"
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${logo ? "" : "disabled:opacity-60"}`}
              // قرصٌ داكن لا شفّاف: بلا درعٍ على الغلاف كان الأبيضُ يذوب في صورةٍ فاتحة.
              style={{ background: "rgba(14,26,36,.38)", color: "#fff" }}
            >
              {logo && (pending || pull > 0) ? (
                // والجلبُ الجاري شعارُ التطبيق يتنفّس وقوسُه يدور (القاعدة ٣٢١)، وقبله وهو
                // يسحب العلامةُ ثابتةٌ والقوسُ وحده يدور حتى يُفلت (القاعدة ٣٤٧).
                <LogoRefresh size={22} held={!pending} />
              ) : (
              <span
                style={{
                  display: "block",
                  transform: `rotate(${pull * 3.4}deg)`,
                  transition: dragging ? "none" : "transform 300ms ease",
                  animation: spinning ? "athr-spin 900ms linear infinite" : undefined,
                }}
              >
                <RefreshIcon size={14} />
              </span>
              )}
            </button>
            <div className="shrink-0">{avatar}</div>
            <div className="min-w-0 grow">
              <p
                className="flex items-center gap-1.5 truncate text-[16px] font-bold"
                style={{ color: "#fff", textShadow: "0 1px 2px rgba(14,26,36,.6), 0 0 12px rgba(14,26,36,.45)" }}
              >
                {/* التحيّةُ بعد التركيب لا على الخادم (القاعدة ١٤): ساعةُ الخادم غيرُ ساعة القارئ. */}
                {greeting ? <span className="shrink-0">{greeting}</span> : null}
                <span dir="auto" className="min-w-0 truncate">{name}</span>
                {tag}
              </p>
              {/* تحت الاسم: كم لك معنا. الساعة يعرفها الجهاز، والمدة لا. */}
              <p
                className="text-[12px]"
                style={{ color: "rgba(255,255,255,.92)", textShadow: "0 1px 2px rgba(14,26,36,.6), 0 0 12px rgba(14,26,36,.45)" }}
              >
                لك معانا {since}
              </p>
            </div>
          </div>
        </div>
        <div style={{ height: 8 }} />
      </div>

      <main
        ref={scroll}
        className="scroll-area relative px-5"
        style={{
          overscrollBehaviorY: "contain",
          // السحب لا يجب أن يظلّل النصوص تحت الإصبع.
          userSelect: dragging ? "none" : undefined,
          WebkitUserSelect: dragging ? "none" : undefined,
        }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        {children}
      </main>
    </>
  );
}
