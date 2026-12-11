"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Avatar } from "@/components/ui";
import { GlassSheet } from "@/components/glass-sheet";
import { EmojiBoard, FACES, ReactionGlyph } from "@/components/reactions";
import { BookmarkIcon, LockIcon, MessageIcon } from "@/components/icons";
import { ar } from "@/lib/format";
import { commentReactors, momentPeople, reactComment, saveMoment, type CommentReactionRow, type FacePerson } from "@/app/face-actions";

/** صفّان: سبعةٌ ثمّ ستّة ومعها «+N» (القاعدة ٥٢٦) — كالجوّال. */
const FIRST_ROW = 7;
const SHOWN = 13;

type Glyph = { kind: string; emoji: string | null };
const keyOf = (r: Glyph) => (r.kind === "CUSTOM" ? `CUSTOM:${r.emoji}` : r.kind);

// البطاقةُ رابطٌ أحياناً: الضغطُ هنا لا يصعد إليه (القاعدة ٢٨).
const stop = (event: React.SyntheticEvent) => {
  event.preventDefault();
  event.stopPropagation();
};

/** شارةُ الوجه: تفاعلُه، أو فقاعةُ التعليق لمن علّق بلا تفاعل، أو لا شيء لمن شاهد. */
function FaceBadge({ face, size }: { face: Pick<FacePerson, "reaction" | "commented">; size: number }) {
  if (!face.reaction && !face.commented) return null;
  const glyph = Math.round(size * 0.42);
  return (
    <span
      className="absolute flex items-center justify-center rounded-full"
      style={{
        bottom: -size * 0.06,
        right: -size * 0.06,
        width: glyph + 6,
        height: glyph + 6,
        background: "var(--color-card)",
        boxShadow: "0 1px 3px rgba(14,26,36,.16)",
      }}
    >
      {face.reaction ? (
        <ReactionGlyph kind={face.reaction.kind} emoji={face.reaction.emoji} size={glyph} />
      ) : (
        <ReactionGlyph kind="CHAT" size={glyph} />
      )}
    </span>
  );
}

/**
 * وجوهُ اللحظة في صفّين تحت البطاقة (القاعدة ٥٢٦) — نسخةُ الجوّال: من تفاعل بوجهه، ومن علّق
 * بفقاعة التعليق، ومن شاهد باهتاً — للجميع. والصفُّ الثاني ستّةٌ ثمّ «+N»، والضغطُ على أيّ وجهٍ
 * يفتح النافذةَ بتبويباتها. والوجوهُ من الصفحة (`withFaces`) فلا طلبَ لكلّ بطاقة.
 */
export function FaceRows({ momentId, faces, people, size = 32 }: { momentId: string; faces: FacePerson[]; people: number; size?: number }) {
  const [open, setOpen] = useState(false);
  if (faces.length === 0) return null;
  const extra = Math.max(0, people - SHOWN);
  const shown = faces.slice(0, extra ? SHOWN : FIRST_ROW * 2);
  const rows = [shown.slice(0, FIRST_ROW), shown.slice(FIRST_ROW)];
  const show = (event: React.SyntheticEvent) => {
    stop(event);
    setOpen(true);
  };

  return (
    <div data-reactors className="flex flex-col gap-3 pt-1" onClick={(event) => event.stopPropagation()}>
      {rows.map((row, index) =>
        row.length || (index === 1 && extra) ? (
          <div key={index} className="flex items-center gap-2.5">
            {row.map((face) => (
              <button
                key={face.id}
                type="button"
                title={face.name}
                aria-label={face.name}
                onClick={show}
                className="relative block shrink-0"
                style={{ width: size, height: size }}
              >
                {/* من شاهد ولم يتفاعل ولم يعلّق باهتٌ — ظاهرٌ للجميع. */}
                <span className="block" style={{ opacity: face.reaction || face.commented ? 1 : 0.4 }}>
                  <Avatar name={face.name} size={size} mediaId={face.avatarMediaId} />
                </span>
                <FaceBadge face={face} size={size} />
              </button>
            ))}
            {index === 1 && extra ? (
              <button
                type="button"
                aria-label={`و${ar(extra)} غيرهم`}
                onClick={show}
                className="flex shrink-0 items-center justify-center rounded-full bg-chip font-extrabold text-ink-2"
                style={{ width: size, height: size, fontSize: size * 0.32 }}
              >
                +{ar(extra)}
              </button>
            ) : null}
          </div>
        ) : null,
      )}
      {open ? <FacesSheet target={{ kind: "moment", id: momentId }} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}

/**
 * نافذةُ الوجوه (القاعدة ٥٢٦): «الكل» بعدد من لمس اللحظة — ومن شاهد بلا تفاعل فيها بلا شارة —
 * ثمّ تبويبٌ لكلّ وجهٍ بعدده بالأكثر أوّلاً، ثمّ فقاعةُ التعليق لمن علّق بلا تفاعل. وللتعليق
 * من تفاعل معه. والضغطُ على صفٍّ يفتح ملفّه.
 */
export function FacesSheet({ target, onClose }: { target: { kind: "moment" | "comment"; id: string }; onClose: () => void }) {
  const router = useRouter();
  const [list, setList] = useState<FacePerson[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState("all");

  useEffect(() => {
    let alive = true;
    void (target.kind === "moment" ? momentPeople(target.id) : commentReactors(target.id)).then((res) => {
      if (!alive) return;
      if ("error" in res) setError(res.error);
      else setList(res.people);
    });
    return () => {
      alive = false;
    };
  }, [target.kind, target.id]);

  const people = list ?? [];
  const reacted = people.filter((one) => one.reaction).length;
  const commented = people.filter((one) => !one.reaction && one.commented).length;
  const tabs = useMemo(() => {
    const counts = new Map<string, Glyph & { count: number }>();
    for (const one of people) {
      if (!one.reaction) continue;
      const row = counts.get(keyOf(one.reaction)) ?? { ...one.reaction, count: 0 };
      row.count += 1;
      counts.set(keyOf(one.reaction), row);
    }
    return [...counts.entries()].sort(([, a], [, b]) => b.count - a.count);
  }, [people]);

  const shown =
    tab === "all"
      ? people
      : tab === "comment"
        ? people.filter((one) => !one.reaction && one.commented)
        : people.filter((one) => one.reaction && keyOf(one.reaction) === tab);

  const pill = (key: string, children: React.ReactNode) => (
    <button
      key={key}
      type="button"
      onClick={() => setTab(key)}
      className="flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[14px] font-bold"
      style={{
        background: tab === key ? "var(--color-clay)" : "rgba(255,255,255,.08)",
        color: tab === key ? "var(--color-on-brand, #0E1A24)" : "#fff",
      }}
    >
      {children}
    </button>
  );

  const title =
    target.kind === "moment"
      ? list
        ? `${ar(reacted || people.length)} ${reacted ? "تفاعل" : "شاهدها"}`
        : "الوجوه"
      : `${ar(people.length)} تفاعل`;

  return (
    <GlassSheet title={title} onClose={onClose}>
      <div className="no-bar flex shrink-0 gap-2 overflow-x-auto px-4 pb-1.5 pt-3">
        {pill("all", <>الكل {ar(people.length)}</>)}
        {tabs.map(([key, row]) =>
          pill(
            key,
            <>
              <ReactionGlyph kind={row.kind} emoji={row.emoji} size={20} />
              {ar(row.count)}
            </>,
          ),
        )}
        {commented
          ? pill(
              "comment",
              <>
                <ReactionGlyph kind="CHAT" size={20} />
                {ar(commented)}
              </>,
            )
          : null}
      </div>
      <div className="px-[18px] pb-6">
        {error ? <p className="py-6 text-center text-[13px] text-white/70">{error}</p> : null}
        {!list && !error ? <p className="py-6 text-center text-[13px] text-white/60">…</p> : null}
        {shown.map((one, index) => (
          <button
            key={one.id}
            type="button"
            onClick={() => {
              onClose();
              router.push(`/u/${one.id}`);
            }}
            className="flex w-full items-center gap-3.5 py-3 text-start"
            style={{ borderTop: index ? "1px solid rgba(255,255,255,.1)" : undefined }}
          >
            <span className="relative block shrink-0" style={{ width: 48, height: 48, opacity: one.reaction || one.commented ? 1 : 0.45 }}>
              <Avatar name={one.name} size={48} mediaId={one.avatarMediaId} />
              <FaceBadge face={one} size={48} />
            </span>
            <span dir="auto" className="min-w-0 grow truncate text-[16px] font-semibold text-white">
              {one.name}
            </span>
          </button>
        ))}
      </div>
    </GlassSheet>
  );
}

/** الوجهُ المبتسم — بابُ التفاعل مع التعليق. */
function SmileIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M8.5 14.5c.9 1.2 2.1 1.8 3.5 1.8s2.6-.6 3.5-1.8" />
      <path d="M9 9.5h.01M15 9.5h.01" strokeWidth={2.6} />
    </svg>
  );
}

/** دائرةُ الناس — قرصُ من تفاعل. */
function PeopleIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3.5 19c.6-3 2.8-4.6 5.5-4.6s4.9 1.6 5.5 4.6" />
      <path d="M16 5.2a3 3 0 0 1 0 5.6M18 14.6c1.5.6 2.5 2 2.8 4.4" />
    </svg>
  );
}

/**
 * تفاعلُ التعليق (القاعدة ٥٢٤) — نسخةُ الجوّال: بعد أوّل تفاعل قرصٌ لكلّ وجهٍ بعدده (ضغطُه يتفاعل
 * به أو ينزعه إن كان تفاعلَك)، ثمّ قرصُ الناس بعددهم يفتح النافذةَ بتبويباتها. وتحتها الوجهُ
 * المبتسم يفتح نافذةَ التفاعل — ويغيب بعد تفاعلك. والتفاعلُ يُرى في الحال ويُعاد إن ردّه الخادم.
 */
export function CommentReacts({
  commentId,
  initial,
  viewerId,
  isPlus,
  extra,
}: {
  commentId: string;
  initial: CommentReactionRow[];
  viewerId: string;
  isPlus: boolean;
  /** «رد» بجانب الوجه المبتسم (القاعدة ٥٢٤). */
  extra?: React.ReactNode;
}) {
  const [reactions, setReactions] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [who, setWho] = useState(false);
  const [, start] = useTransition();
  // ما يأتي من الصفحة لا يكتب فوق ضغطةٍ لم يردّ عليها الخادمُ بعد.
  const inFlight = useRef(0);
  useEffect(() => {
    if (inFlight.current === 0) setReactions(initial);
  }, [initial]);
  const mine = reactions.find((one) => one.userId === viewerId);

  const react = (kind: string, emoji: string | null = null) => {
    setError(null);
    inFlight.current += 1;
    const before = reactions;
    setReactions((list) => {
      const rest = list.filter((one) => one.userId !== viewerId);
      const same = mine && mine.kind === kind && (mine.emoji ?? null) === emoji;
      return same ? rest : [...rest, { kind, emoji, userId: viewerId }];
    });
    start(async () => {
      const res = await reactComment(commentId, kind, emoji);
      inFlight.current -= 1;
      if ("error" in res) {
        setError(res.error);
        if (inFlight.current === 0) setReactions(before);
      } else if (inFlight.current === 0) setReactions(res.reactions);
    });
  };

  const groups = useMemo(() => {
    const map = new Map<string, Glyph & { count: number }>();
    for (const one of reactions) {
      const row = map.get(keyOf(one)) ?? { kind: one.kind, emoji: one.emoji, count: 0 };
      row.count += 1;
      map.set(keyOf(one), row);
    }
    return [...map.values()].sort((a, b) => b.count - a.count);
  }, [reactions]);

  return (
    <div className="mt-1.5 flex flex-col gap-1.5" onClick={(event) => event.stopPropagation()}>
      {groups.length ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {groups.map((group) => {
            const on = mine?.kind === group.kind && (mine.emoji ?? null) === (group.emoji ?? null);
            return (
              <button
                key={keyOf(group)}
                type="button"
                aria-label={`${ar(group.count)} تفاعل`}
                onClick={(event) => {
                  stop(event);
                  if (group.kind === "CUSTOM" && !isPlus && !on) return setWho(true);
                  react(group.kind, group.emoji);
                }}
                className="flex h-[26px] items-center gap-1 rounded-full px-2.5 text-[12px] font-bold text-ink-2"
                style={{
                  background: on ? "rgba(255,122,90,.18)" : "var(--color-chip)",
                  border: on ? "1px solid var(--color-clay)" : "1px solid transparent",
                }}
              >
                <ReactionGlyph kind={group.kind} emoji={group.emoji} size={16} />
                {ar(group.count)}
              </button>
            );
          })}
          <button
            type="button"
            aria-label="من تفاعل مع التعليق"
            onClick={(event) => {
              stop(event);
              setWho(true);
            }}
            className="flex h-[26px] items-center gap-1 rounded-full bg-chip px-2.5 text-[12px] font-bold text-ink-2"
          >
            <PeopleIcon size={15} />
            {ar(reactions.length)}
          </button>
        </div>
      ) : null}

      <div className="flex items-center gap-3.5 empty:hidden">
      {/* بعد تفاعلك يغيب الوجهُ المبتسم: تفاعلُك قرصٌ فوقه، وضغطُه ينزعه فيعود. */}
      {mine ? null : (
        <button
          type="button"
          aria-label="تفاعل مع التعليق"
          onClick={(event) => {
            stop(event);
            setPicking(true);
          }}
          className="text-muted hover:text-ink-2"
        >
          <SmileIcon size={18} />
        </button>
      )}
      {extra}
      </div>
      {error ? <p className="text-[11px] text-live">{error}</p> : null}

      {picking ? (
        <CommentReactSheet
          isPlus={isPlus}
          onClose={() => setPicking(false)}
          onPick={(kind, emoji) => {
            setPicking(false);
            react(kind, emoji ?? null);
          }}
        />
      ) : null}
      {who ? <FacesSheet target={{ kind: "comment", id: commentId }} onClose={() => setWho(false)} /> : null}
    </div>
  );
}

/** نافذةُ التفاعل مع التعليق: الوجوهُ الثمانية للجميع (القاعدة ٣)، والإيموجي كلُّه لآثار+. */
function CommentReactSheet({
  isPlus,
  onClose,
  onPick,
}: {
  isPlus: boolean;
  onClose: () => void;
  onPick: (kind: string, emoji?: string) => void;
}) {
  return (
    <GlassSheet title="تفاعل مع التعليق" onClose={onClose}>
      <div className="no-bar flex shrink-0 gap-2 overflow-x-auto px-4 pb-2 pt-3">
        {FACES.map((kind) => (
          <button
            key={kind}
            type="button"
            aria-label={kind}
            onClick={() => onPick(kind)}
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full"
            style={{ background: "rgba(255,255,255,.08)" }}
          >
            <ReactionGlyph kind={kind} size={46} />
          </button>
        ))}
      </div>
      <div className="flex justify-center px-4 pb-6 pt-2">
        {isPlus ? (
          <EmojiBoard glass onPick={(emoji) => onPick("CUSTOM", emoji)} stop={(event) => event.stopPropagation()} />
        ) : (
          <Link href="/subscribe" className="flex items-center gap-1.5 text-[13px] font-semibold" style={{ color: "var(--color-gold-ink, #F6B93B)" }}>
            <LockIcon size={14} />
            الإيموجي الحر لمشتركي آثار+
          </Link>
        )}
      </div>
    </GlassSheet>
  );
}

/**
 * شريطُ أسفل البطاقة (القاعدة ٥٢٥) — نسخةُ الجوّال: في طرف البداية عددُ التعليقات وضغطُه يفتح
 * اللحظة، وفي الطرف الآخر علامةُ «المفضلة». والحفظُ لصاحبه وحده ويُرى في عدسة «المفضلة»؛
 * يُكتب في الحال ويُعاد إن ردّه الخادم.
 */
export function MomentActions({ momentId, comments, saved, savers = 0 }: { momentId: string; comments: number; saved: boolean; savers?: number }) {
  const router = useRouter();
  const [on, setOn] = useState(saved);
  // كم حفظها (القاعدة ٥٤٦): عددٌ بلا أسماء للجميع، ويتبع ضغطةَ القارئ في الحال.
  const [count, setCount] = useState(savers);
  const [busy, setBusy] = useState(false);
  useEffect(() => setOn(saved), [saved]);
  useEffect(() => setCount(savers), [savers]);
  const toggle = async (event: React.SyntheticEvent) => {
    stop(event);
    if (busy) return;
    const next = !on;
    setOn(next);
    setCount((n) => Math.max(0, n + (next ? 1 : -1)));
    setBusy(true);
    const res = await saveMoment(momentId, next);
    setBusy(false);
    if ("error" in res) {
      setOn(!next);
      setCount((n) => Math.max(0, n + (next ? -1 : 1)));
    }
  };
  return (
    <div className="flex items-center justify-between pt-2.5" onClick={(event) => event.stopPropagation()}>
      <button
        type="button"
        aria-label={`${ar(comments)} تعليق`}
        onClick={(event) => {
          stop(event);
          router.push(`/m/${momentId}`);
        }}
        className="flex items-center gap-1.5 text-[14px] font-bold text-ink-2"
      >
        <MessageIcon size={20} />
        {ar(comments)}
      </button>
      <button
        type="button"
        aria-label={on ? "أزلها من المفضلة" : "أضفها إلى المفضلة"}
        aria-pressed={on}
        onClick={toggle}
        style={{ color: on ? "var(--color-clay)" : "var(--color-ink-2)" }}
        className="flex items-center gap-1.5 text-[14px] font-bold"
      >
        {count > 0 ? <span>{ar(count)}</span> : null}
        <BookmarkIcon size={21} filled={on} />
      </button>
    </div>
  );
}
