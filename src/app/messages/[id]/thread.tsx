"use client";

import { LinkPreview } from "@/components/link-preview";
import { ZoomImage } from "@/components/zoom-image";
import { useEffect, useRef, useState } from "react";
import { editMessage } from "@/app/actions";
import { Ticks, receiptOf } from "@/components/receipt";
import { PauseIcon, PlayIcon } from "@/components/icons";
import { ar } from "@/lib/format";
import { ChatLine, needsHead, type ChatPerson } from "@/components/chat-line";
import { BASE } from "@/lib/base";

/**
 * سطور المحادثة: فقاعة لكلّ رسالة، وتحت رسائلي إيصالها.
 *
 * صحٌّ واحد: خرجت من عندي. صحّان: وصلت جهازه. وإذا قرأها تلوّن الصحّان
 * بلون العلامة — ثلاث حالات تُقرأ بلمحة بلا كلمة.
 *
 * ولمسة على فقاعتي تكشف «تعديل»: النصّ يُصحَّح مكانه، ويبقى أثر التعديل
 * مكتوباً للطرفين — لا نُخفي أنّ الكلام تغيّر.
 */
export type Line = {
  id: string;
  body: string;
  kind: "TEXT" | "VOICE" | "PHOTO";
  mediaId: string | null;
  seconds: number | null;
  senderId: string;
  createdAt: Date;
  deliveredAt?: Date | null;
  readAt?: Date | null;
  editedAt?: Date | null;
  /** سطرُ حدثٍ في المجموعة (القاعدة ٢٦٤) — في الوسط لا فقاعة. */
  system?: boolean;
  /** ملصقٌ بدل النصّ (القاعدة ٢٩١): رسمُه وحده بلا فقاعة. */
  sticker?: { mediaId: string } | null;
  /** لحظةٌ شاركها المرسل (القاعدة ٥٤٦) — معاينتُها بشروط القارئ. */
  moment?: SharedPreview | null;
};

type SharedPreview =
  | { id: string; kind: string; text: string | null; mediaId: string | null; musicTitle: string | null; placeName: string | null; author: { id: string; name: string; avatarMediaId: string | null }; hidden?: undefined }
  | { id: string; hidden: true };

/** نصُّ الرسالة حين لا كلمةَ مع اللحظة — النسخُ القديمة تقرؤه وحده، وهنا لا يُكرَّر. */
const SHARE_DEFAULT = "شاركك لحظة";

function SharedMoment({ moment }: { moment: SharedPreview }) {
  if (moment.hidden) {
    return <div className="w-60 rounded-2xl border border-line bg-card p-3.5 text-center text-[13px] text-muted">اللحظة غير متاحة</div>;
  }
  const line = moment.text ?? (moment.musicTitle ? `يسمع «${moment.musicTitle}»` : moment.placeName ? `في ${moment.placeName}` : null);
  return (
    <a href={`${BASE}/m/${moment.id}`} className="block w-60 overflow-hidden rounded-2xl border border-line bg-card">
      <div className="flex items-center gap-2 p-2.5">
        {moment.author.avatarMediaId ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`${BASE}/api/media/${moment.author.avatarMediaId}`} alt="" width={26} height={26} className="h-[26px] w-[26px] rounded-full object-cover" />
        ) : (
          <span className="flex h-[26px] w-[26px] items-center justify-center rounded-full bg-chip text-[12px] font-bold">{moment.author.name.slice(0, 1)}</span>
        )}
        <span dir="auto" className="min-w-0 flex-1 truncate text-[13px] font-bold text-ink">{moment.author.name}</span>
      </div>
      {moment.mediaId ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`${BASE}/api/media/${moment.mediaId}`} alt="" className="aspect-square w-60 object-cover" />
      ) : null}
      {line ? <p dir="auto" className="line-clamp-3 px-3 py-2.5 text-[13.5px] leading-relaxed text-ink-2">{line}</p> : null}
    </a>
  );
}

/**
 * سطور المحادثة بهيئة الجوّال (القاعدة ٢١٦): وجهٌ واسمٌ وتاريخ ثمّ الفقاعة،
 * والرأسُ لا يتكرّر في سلسلة المرسل نفسه. وتحت رسائلي في الخاصّة إيصالُها،
 * ولمسةٌ على فقاعتي تكشف «تعديل» — ويبقى أثرُ التعديل مكتوباً للطرفين.
 */
export function Thread({
  lines,
  meId,
  people,
  receipts = true,
}: {
  lines: Line[];
  meId: string;
  people: Record<string, ChatPerson>;
  /** الإيصالُ والتعديلُ للخاصّة وحدها — المجموعةُ ختمُ قراءةٍ لكل عضو. */
  receipts?: boolean;
}) {
  // الفقاعة المفتوحة للتعديل، والفقاعة التي كُشف زرّها بلمسة.
  const [editing, setEditing] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) field.current?.focus();
  }, [editing]);

  if (lines.length === 0) {
    return (
      <p className="pb-6 text-center text-[13px] text-ground-muted">
        لا رسائل بعد. اكتب أول سطر.
      </p>
    );
  }

  return (
    <>
      {lines.map((line, index) => {
        if (line.system) {
          return (
            <p key={line.id} dir="auto" className="my-2 text-center text-[11.5px] text-ground-muted">
              {line.body}
            </p>
          );
        }
        const mine = line.senderId === meId;
        const open = editing === line.id;
        const person = people[line.senderId] ?? { id: line.senderId, name: "—", avatarMediaId: null };

        return (
          <div key={line.id} data-message={line.id}>
            <ChatLine
              person={person}
              mine={mine}
              at={line.createdAt}
              head={needsHead(line, lines[index - 1])}
              meta={
                receipts && (mine || line.editedAt) ? (
                  <>
                    {mine ? <Ticks state={receiptOf({ deliveredAt: line.deliveredAt ?? null, readAt: line.readAt ?? null })} /> : null}
                    {line.editedAt ? <span>معدّلة</span> : null}
                    {mine && line.kind === "TEXT" && !line.sticker && !line.moment && shown === line.id && !open ? (
                      <button type="button" onClick={() => setEditing(line.id)} className="font-bold text-clay-ink">
                        تعديل
                      </button>
                    ) : null}
                  </>
                ) : null
              }
            >
              {open ? (
                <form
                  className="flex w-full items-center gap-2"
                  action={async (formData: FormData) => {
                    await editMessage(line.id, formData);
                    setEditing(null);
                    setShown(null);
                  }}
                >
                  <input
                    ref={field}
                    name="body"
                    required
                    maxLength={2000}
                    defaultValue={line.body}
                    autoComplete="off"
                    aria-label="تعديل الرسالة"
                    className="min-w-0 grow rounded-2xl border border-clay bg-card px-3.5 text-[13.5px] text-ink outline-none"
                    style={{ height: 40 }}
                  />
                  <button
                    type="submit"
                    className="shrink-0 rounded-full px-3 text-[12px] font-bold"
                    style={{ height: 34, background: "var(--color-clay)", color: "var(--color-on-brand)" }}
                  >
                    حفظ
                  </button>
                  <button type="button" onClick={() => setEditing(null)} className="shrink-0 text-[12px] text-muted">
                    إلغاء
                  </button>
                </form>
              ) : line.moment ? (
                <div className="flex flex-col gap-1.5">
                  <SharedMoment moment={line.moment} />
                  {line.body && line.body !== SHARE_DEFAULT ? (
                    <p dir="auto" className="rounded-[18px] border border-line bg-card px-4 py-3 text-[14px] leading-relaxed text-ink">{line.body}</p>
                  ) : null}
                </div>
              ) : line.sticker ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`${BASE}/api/media/${line.sticker.mediaId}`} alt="ملصق" width={112} height={112} className="object-contain" />
              ) : line.kind === "PHOTO" && line.mediaId ? (
                <Shot mediaId={line.mediaId} />
              ) : line.kind === "VOICE" && line.mediaId ? (
                <Voice mediaId={line.mediaId} seconds={line.seconds ?? 0} mine={mine} />
              ) : (
                <button
                  type="button"
                  // لمسة على رسالتي تكشف التعديل؛ رسالة غيري لا تُلمس.
                  onClick={mine && receipts ? () => setShown((v) => (v === line.id ? null : line.id)) : undefined}
                  aria-label={mine && receipts ? "خيارات الرسالة" : undefined}
                  className="w-full cursor-default rounded-[18px] px-4 py-3 text-start"
                  style={{
                    background: mine ? "var(--color-clay-soft)" : "var(--color-card)",
                    color: "var(--color-ink)",
                    border: `1px solid ${mine ? "var(--color-clay-soft)" : "var(--color-line)"}`,
                  }}
                >
                  <p dir="auto" className="select-text whitespace-pre-wrap break-words text-[14px] leading-relaxed">
                    {line.body}
                  </p>
                </button>
              )}
              {editing === line.id ? null : <LinkPreview text={line.body} className="mt-1.5" />}
            </ChatLine>
          </div>
        );
      })}
    </>
  );
}

/** صورةٌ في المحادثة: تُفتح كاملةً بالضغط. */
function Shot({ mediaId }: { mediaId: string }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="افتح الصورة"
        className="block max-w-[72%] overflow-hidden rounded-2xl border border-line"
        style={{ lineHeight: 0, background: "var(--color-chip)" }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${BASE}/api/media/${mediaId}`} alt="" style={{ display: "block", maxHeight: 280 }} />
      </button>

      {open ? (
        <div
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: "rgba(8,14,20,.94)" }}
        >
          <ZoomImage src={`${BASE}/api/media/${mediaId}`} onClose={() => setOpen(false)} />
        </div>
      ) : null}
    </>
  );
}

/**
 * فقاعة الصوت: زرّ تشغيل، وشريط يمشي مع الصوت، والمدّة.
 *
 * التشغيل بعنصر `audio` واحد لكل فقاعة — لا مشغّل عامّ في الصفحة: صوتان
 * يعملان معاً أسوأ من ضغطتين.
 */
function Voice({ mediaId, seconds, mine }: { mediaId: string; seconds: number; mine: boolean }) {
  const sound = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);

  const ink = mine ? "var(--color-on-brand)" : "var(--color-ink)";
  const done = seconds > 0 ? Math.min(1, at / seconds) : 0;

  return (
    <div
      className="flex max-w-[78%] items-center gap-3 rounded-2xl px-3 py-2.5"
      style={{
        background: mine ? "var(--color-clay)" : "var(--color-card)",
        border: mine ? "none" : "1px solid var(--color-line)",
        minWidth: 180,
      }}
    >
      <audio
        ref={sound}
        src={`${BASE}/api/media/${mediaId}`}
        preload="none"
        onTimeUpdate={(event) => setAt(event.currentTarget.currentTime)}
        onEnded={() => {
          setPlaying(false);
          setAt(0);
        }}
      />
      <button
        type="button"
        aria-label={playing ? "إيقاف" : "تشغيل"}
        onClick={() => {
          const el = sound.current;
          if (!el) return;
          if (playing) {
            el.pause();
            setPlaying(false);
          } else {
            void el.play();
            setPlaying(true);
          }
        }}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
        style={{ background: mine ? "rgba(14,26,36,.16)" : "var(--color-chip)", color: ink }}
      >
        {playing ? <PauseIcon size={15} /> : <PlayIcon size={15} />}
      </button>

      <span className="relative block h-1 grow overflow-hidden rounded-full" style={{ background: mine ? "rgba(14,26,36,.22)" : "var(--color-line)" }}>
        <span
          className="absolute inset-y-0 right-0 block rounded-full"
          style={{ width: `${done * 100}%`, background: ink }}
        />
      </span>

      <span className="shrink-0 text-[11px] font-semibold" style={{ color: ink }}>
        {ar(Math.max(0, Math.round(seconds - at)))}″
      </span>
    </div>
  );
}
