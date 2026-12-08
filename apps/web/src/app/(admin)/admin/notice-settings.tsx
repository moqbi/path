"use client";

import { useEffect, useState, useTransition } from "react";
import { saveBanner, saveRateCard } from "@/app/actions";
import { ImagePicker } from "@/components/image-picker";
import { mediaUrl } from "@/lib/media";

const FIELD =
  "w-full rounded-xl border border-line bg-card px-4 py-3 text-[13.5px] text-ink outline-none focus:border-clay";

type Said = { ok: boolean; text: string } | null;

function Toggle({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) {
  return (
    <label className="flex items-center gap-2 text-[13px] font-bold">
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} className="h-4 w-4 accent-[var(--color-clay)]" />
      {label}
    </label>
  );
}

/**
 * شريطُ التنبيه تحت رأس التطبيق (القاعدة ٥٣٢): نصٌّ ولونا الخلفية والنصّ، ومعاينةٌ حيّة.
 * يظهر لكلّ مستخدم حتى يُطفأ من هنا.
 */
export function BannerSettings({ initial }: { initial: { on: boolean; text: string; bg: string; fg: string } }) {
  const [on, setOn] = useState(initial.on);
  const [text, setText] = useState(initial.text);
  const [bg, setBg] = useState(initial.bg);
  const [fg, setFg] = useState(initial.fg);
  const [said, setSaid] = useState<Said>(null);
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      const data = new FormData();
      data.set("on", on ? "1" : "0");
      data.set("text", text);
      data.set("bg", bg);
      data.set("fg", fg);
      const res = await saveBanner(data);
      setSaid(res?.error ? { ok: false, text: res.error } : { ok: true, text: res?.ok ?? "حُفظ" });
    });

  return (
    <section className="mb-6 flex flex-col gap-3 rounded-2xl border border-line bg-card p-4">
      <div>
        <h3 className="text-[14px] font-bold">شريط التنبيه</h3>
        <p className="text-[11.5px] text-muted">شريطٌ تحت رأس التطبيق لكلّ مستخدم، يبقى حتى تطفئه.</p>
      </div>
      <Toggle on={on} set={setOn} label="ظاهر" />
      <textarea className={FIELD} rows={2} maxLength={160} placeholder="نصّ التنبيه" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="flex flex-wrap gap-4 text-[12.5px]">
        <label className="flex items-center gap-2">
          لون الشريط <input type="color" value={bg} onChange={(e) => setBg(e.target.value)} />
        </label>
        <label className="flex items-center gap-2">
          لون النص <input type="color" value={fg} onChange={(e) => setFg(e.target.value)} />
        </label>
      </div>
      <div className="overflow-hidden rounded-xl border border-line">
        <div className="chrome px-4 py-3 text-[13px] font-bold">آثار</div>
        <div className="px-4 py-2.5 text-center text-[13px] font-semibold" style={{ background: bg, color: fg }}>
          {text || "نصّ التنبيه يظهر هنا"}
        </div>
      </div>
      <div className="flex items-center gap-3">
        <button type="button" disabled={pending} onClick={save} className="h-10 rounded-xl px-5 text-[13px] font-bold" style={{ background: "var(--color-clay)", color: "var(--color-on-brand)" }}>
          {pending ? "…" : "احفظ"}
        </button>
        {said ? <span className={`text-[12px] ${said.ok ? "text-muted" : "text-live"}`}>{said.text}</span> : null}
      </div>
    </section>
  );
}

/**
 * بطاقةُ التقييم (القاعدة ٥٣٢): تظهر في موعد طلب التقييم بصورةٍ وعنوانٍ ووصفٍ وزرّ،
 * والزرُّ يفتح نافذةَ تقييم المتجر. مطفأةً تبقى نافذةُ النظام وحدها.
 */
export function RateSettings({
  initial,
}: {
  initial: { on: boolean; title: string; text: string; button: string; mediaId: string | null };
}) {
  const [on, setOn] = useState(initial.on);
  const [title, setTitle] = useState(initial.title);
  const [text, setText] = useState(initial.text);
  const [button, setButton] = useState(initial.button);
  const [image, setImage] = useState<{ file: Blob; width: number; height: number; url: string } | null>(null);
  const [cleared, setCleared] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  const [pending, start] = useTransition();

  useEffect(() => () => (image ? URL.revokeObjectURL(image.url) : undefined), [image]);

  const shown = image?.url ?? (!cleared && initial.mediaId ? mediaUrl(initial.mediaId) : null);

  const save = () =>
    start(async () => {
      const data = new FormData();
      data.set("on", on ? "1" : "0");
      data.set("title", title);
      data.set("text", text);
      data.set("button", button);
      if (image) {
        data.set("image", image.file);
        data.set("width", String(image.width));
        data.set("height", String(image.height));
      } else if (cleared) data.set("clearImage", "1");
      const res = await saveRateCard(data);
      setSaid(res?.error ? { ok: false, text: res.error } : { ok: true, text: res?.ok ?? "حُفظ" });
    });

  return (
    <section className="mb-6 flex flex-col gap-3 rounded-2xl border border-line bg-card p-4">
      <div>
        <h3 className="text-[14px] font-bold">بطاقة التقييم</h3>
        <p className="text-[11.5px] leading-relaxed text-muted">
          تظهر بعد خمس دقائق من التسجيل ثمّ كلّ أربعة أشهر، وزرُّها يفتح نافذة تقييم المتجر. مطفأةً تظهر نافذةُ
          النظام وحدها. تنبيه: آبل لا تحبّ نافذةً قبل نافذة التقييم — إن رُدّت النسخة بسببها أطفئها من هنا.
        </p>
      </div>
      <Toggle on={on} set={setOn} label="مفعّلة" />
      <input className={FIELD} maxLength={60} placeholder="العنوان — أعجبك آثار؟" value={title} onChange={(e) => setTitle(e.target.value)} />
      <textarea className={FIELD} rows={3} maxLength={240} placeholder="الوصف" value={text} onChange={(e) => setText(e.target.value)} />
      <input className={FIELD} maxLength={24} placeholder="نصّ الزر — قيّم التطبيق" value={button} onChange={(e) => setButton(e.target.value)} />
      <div className="flex flex-wrap items-center gap-3">
        <ImagePicker
          label={shown ? "غيّر الصورة" : "اختر صورة (اختياري)"}
          maxSize={1200}
          onPicked={(file, width, height) => {
            setCleared(false);
            setImage({ file, width, height, url: URL.createObjectURL(file) });
          }}
        />
        {shown ? (
          <button type="button" className="text-[12px] text-live" onClick={() => { setImage(null); setCleared(true); }}>
            أزل الصورة
          </button>
        ) : null}
      </div>
      {/* المعاينة كما تظهر على الجوّال */}
      <div className="mx-auto w-full max-w-[300px] overflow-hidden rounded-3xl border border-line bg-paper text-center">
        {shown ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shown} alt="" className="aspect-[4/3] w-full object-cover" />
        ) : null}
        <div className="flex flex-col gap-2 p-4">
          <p className="text-[15px] font-bold">{title || "أعجبك آثار؟"}</p>
          <p className="text-[12.5px] leading-relaxed text-muted">{text || "تقييمك في المتجر يساعد غيرك يلقانا."}</p>
          <span className="mt-1 rounded-xl py-2.5 text-[13px] font-bold" style={{ background: "var(--color-clay)", color: "var(--color-on-brand)" }}>
            {button || "قيّم التطبيق"}
          </span>
          <span className="text-[12px] text-muted">لاحقاً</span>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <button type="button" disabled={pending} onClick={save} className="h-10 rounded-xl px-5 text-[13px] font-bold" style={{ background: "var(--color-clay)", color: "var(--color-on-brand)" }}>
          {pending ? "…" : "احفظ"}
        </button>
        {said ? <span className={`text-[12px] ${said.ok ? "text-muted" : "text-live"}`}>{said.text}</span> : null}
      </div>
    </section>
  );
}
