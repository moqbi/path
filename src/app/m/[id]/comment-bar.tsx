"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { addComment } from "@/app/actions";
import { SendIcon, StickerIcon } from "@/components/icons";
import { StickerPanel, useStickersAllowed } from "@/components/sticker-panel";
import { REPLY_EVENT, type ReplyDraft } from "@/components/reply";

/**
 * حقلُ التعليق في صفحة اللحظة، ومعه زرُّ الملصقات بجانب الإرسال (القاعدة ٢٩١). و«رد» تحت تعليقٍ
 * (القاعدة ٥٢٤) يكتب فيه «@فلان » ويُرسل معه من ردّ عليه — فيجلس الردُّ تحت تعليقه ما دام اسمُه
 * في النصّ (الخادمُ يفحص ذلك).
 */
export function CommentBar({ momentId, isPlus, reply = null }: { momentId: string; isPlus: boolean; reply?: ReplyDraft | null }) {
  const [open, setOpen] = useState(false);
  const [, start] = useTransition();
  const allowed = useStickersAllowed();
  const send = addComment.bind(null, momentId);
  const field = useRef<HTMLInputElement>(null);
  const [body, setBody] = useState(reply ? `@${reply.person.name} ` : "");
  const [target, setTarget] = useState<ReplyDraft | null>(reply);

  useEffect(() => {
    if (reply) field.current?.focus();
    const onReply = (event: Event) => {
      const draft = (event as CustomEvent<ReplyDraft>).detail;
      if (draft.momentId !== momentId) return;
      setTarget(draft);
      setBody((text) => {
        const tag = `@${draft.person.name} `;
        return text.includes(tag.trim()) ? text : `${tag}${text}`;
      });
      field.current?.focus();
    };
    window.addEventListener(REPLY_EVENT, onReply);
    return () => window.removeEventListener(REPLY_EVENT, onReply);
  }, [momentId, reply]);

  // الإشارةُ تبقى ما دام الاسمُ في النصّ؛ من محاه كتب تعليقاً عادياً.
  const live = target && body.includes(`@${target.person.name}`) ? target : null;

  return (
    <div className="px-5 pb-8 pt-3">
      {/*
        قرصٌ واحد كحقل الجوّال (القاعدة ٢٩٥): الحقلُ، فالملصقات، فالإرسالُ دائرةً باللمسة — لا ثلاثُ
        قطعٍ متجاورة يُقرأ كلٌّ وحده.
      */}
      <form
        action={(data) => {
          if (live) {
            data.set("mentions", live.person.id);
            data.set("replyTo", live.commentId);
          }
          setBody("");
          setTarget(null);
          return send(data);
        }}
        className="flex h-12 items-center gap-1 rounded-full border border-line bg-card pe-1.5 ps-5 focus-within:border-clay"
      >
        <input
          ref={field}
          name="body"
          required
          maxLength={500}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder={live ? `ردّك على ${live.person.name}…` : "اكتب تعليق…"}
          dir="auto"
          className="h-full min-w-0 grow bg-transparent text-[13.5px] outline-none"
        />
        {allowed ? (
          <button
            type="button"
            aria-label="الملصقات"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
            style={{ color: open ? "var(--color-clay-ink)" : "var(--color-ink-2)" }}
          >
            <StickerIcon size={20} />
          </button>
        ) : null}
        <button
          type="submit"
          aria-label="إرسال"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
          style={{ background: "var(--color-clay)", color: "var(--color-on-brand)" }}
        >
          <SendIcon size={17} />
        </button>
      </form>
      {open && allowed ? (
        <div className="mt-2">
          <StickerPanel
            tone="light"
            isPlus={isPlus}
            onPick={(stickerId) => {
              const data = new FormData();
              data.set("stickerId", stickerId);
              setOpen(false);
              start(() => void send(data));
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
