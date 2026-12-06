"use client";

import { useEffect, useState } from "react";
import { badgeMap } from "@/app/actions";
import { BASE } from "@/lib/base";
import { GlassSheet } from "@/components/glass-sheet";

type Badge = { id: string; name: string; description: string; note: string; color: string; mediaId: string | null };
type Map = { badges: Badge[]; holders: Record<string, string[]> };

// الخريطةُ تُجلب مرّةً في الصفحة: أسماءٌ كثيرةٌ على الشاشة وسؤالٌ واحد.
let cached: Promise<Map> | null = null;
function load(): Promise<Map> {
  cached ??= badgeMap().catch(() => ({ badges: [], holders: {} }));
  return cached;
}

/**
 * شاراتُ صاحب الاسم بجانبه (القاعدة ٥٢٣) — نسخةُ الجوّال: صورٌ متجاورة، والضغطُ على إحداها يفتح
 * نافذتَها بالصورة والاسم والوصف وسطرٍ بلونها.
 */
export function NameBadges({ userId, size = 11 }: { userId: string; size?: number }) {
  const [mine, setMine] = useState<Badge[]>([]);
  const [open, setOpen] = useState<Badge | null>(null);
  useEffect(() => {
    let live = true;
    void load().then((map) => {
      if (!live) return;
      const ids = map.holders[userId] ?? [];
      setMine(ids.flatMap((id) => map.badges.find((badge) => badge.id === id) ?? []));
    });
    return () => {
      live = false;
    };
  }, [userId]);
  if (!mine.length) return null;
  const side = Math.min(22, Math.max(15, Math.round(size * 1.55)));
  return (
    <>
      {mine.map((badge) => (
        <button
          key={badge.id}
          type="button"
          aria-label={`شارة ${badge.name}`}
          onClick={(event) => {
            // الاسمُ قد يجلس داخل رابط (القاعدة ٢٨).
            event.preventDefault();
            event.stopPropagation();
            setOpen(badge);
          }}
          className="shrink-0"
        >
          {badge.mediaId ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`${BASE}/api/media/${badge.mediaId}`} alt="" width={side} height={side} className="object-contain" />
          ) : (
            <span className="block rounded-full" style={{ width: side, height: side, background: badge.color }} />
          )}
        </button>
      ))}
      {open ? (
        <GlassSheet title={open.name} onClose={() => setOpen(null)} centered width={380}>
          <div className="flex flex-col items-center gap-3 px-6 pb-7 pt-4 text-center">
            <div className="flex h-28 w-28 items-center justify-center rounded-full" style={{ background: open.mediaId ? "transparent" : open.color }}>
              {open.mediaId ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`${BASE}/api/media/${open.mediaId}`} alt="" className="h-28 w-28 object-contain" />
              ) : null}
            </div>
            <div className="text-[22px] font-extrabold text-white">{open.name}</div>
            {open.description ? <p className="text-[14.5px] leading-7" style={{ color: "rgba(255,255,255,.72)" }}>{open.description}</p> : null}
            {open.note ? (
              <div className="rounded-full px-4 py-2 text-[13px] font-bold" style={{ background: `${open.color}26`, color: open.color }}>
                {open.note}
              </div>
            ) : null}
          </div>
        </GlassSheet>
      ) : null}
    </>
  );
}
