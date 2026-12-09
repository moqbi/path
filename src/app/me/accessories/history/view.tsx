"use client";

import { useState } from "react";
import { Avatar } from "@/components/ui";
import { ar, daysLabel, MONTHS } from "@/lib/format";
import { Art, TABS, type Owned, type TabKey } from "../shared";
import { Tabs } from "../tabs";

export type Entry = {
  item: Owned;
  createdAt: string;
  expiresAt: string | null;
  active: boolean;
  days: number | null;
  giftedBy: { id: string; name: string; avatarMediaId: string | null } | null;
};

const date = (iso: string) => {
  const d = new Date(iso);
  return `${ar(d.getDate())} ${MONTHS[d.getMonth()]} ${ar(d.getFullYear())}`;
};

export function HistoryView({ startTab, items }: { startTab: TabKey; items: Entry[] | null }) {
  const [tab, setTab] = useState<TabKey>(startTab);
  const current = TABS.find((one) => one.key === tab)!;
  const list = (items ?? []).filter((row) => (current.kinds as readonly string[]).includes(row.item.kind));
  const active = list.filter((row) => row.active);
  const ended = list.filter((row) => !row.active);

  return (
    <main className="scroll-area flex flex-col gap-3.5 px-5 pb-10 pt-5">
      <Tabs value={tab} onChange={setTab} />
      {items === null ? (
        <p className="text-center text-[12.5px] text-ground-ink">تعذّر تحميل السجل — حاول لاحقاً.</p>
      ) : list.length === 0 ? (
        <p className="py-5 text-center text-[12.5px] text-ground-ink">ما في سجلك شيء هنا بعد.</p>
      ) : null}
      <Section title="الفعّال" rows={active} />
      <Section title="المنتهي" rows={ended} />
    </main>
  );
}

function Section({ title, rows }: { title: string; rows: Entry[] }) {
  if (rows.length === 0) return null;
  return (
    <section className="flex flex-col gap-2.5">
      <p className="text-[13px] font-bold text-ground-ink">
        {title} ({ar(rows.length)})
      </p>
      {rows.map((row) => (
        <div
          key={row.item.id}
          className="flex items-center gap-3.5 rounded-[18px] border border-line bg-card p-3.5"
          style={{ opacity: row.active ? 1 : 0.6 }}
        >
          <span className="flex w-[70px] shrink-0 items-center justify-center">
            <Art item={row.item} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <p className="truncate text-[15px] font-bold">{row.item.name}</p>
            <p className="text-[12px] text-muted">
              {row.expiresAt ? `${row.active ? "ينتهي" : "انتهى"} ${date(row.expiresAt)}` : "متاحة للأبد"}
            </p>
            {row.days ? <p className="text-[12px] text-muted">المدة: {daysLabel(row.days)}</p> : null}
            <p className="text-[11.5px] text-muted">
              {row.giftedBy ? "أُهدي إليك" : "اشتريته"} {date(row.createdAt)}
            </p>
            {row.giftedBy ? (
              <p className="mt-0.5 flex items-center gap-1.5 text-[12px] font-semibold text-gold-ink">
                من <Avatar name={row.giftedBy.name} mediaId={row.giftedBy.avatarMediaId} size={20} />
                <span dir="auto" className="truncate">{row.giftedBy.name}</span>
              </p>
            ) : null}
          </div>
        </div>
      ))}
    </section>
  );
}
