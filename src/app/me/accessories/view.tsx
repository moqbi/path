"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Avatar, ScreenHeader, type Charm, type Frame } from "@/components/ui";
import { CheckIcon, StoreIcon } from "@/components/icons";
import { ar } from "@/lib/format";
import { Art, TABS, type Kind, type Owned, type TabKey } from "./shared";
import { Tabs } from "./tabs";
import { stripItem, wearItem } from "./actions";

export type Row = { item: Owned; expiresAt: string | null; giftedBy: { id: string; name: string } | null };
type Worn = { FRAME: string | null; CHARM: string | null; THEME: string | null; GALLERY: string | null };

function leftUntil(iso: string): string {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return "انتهت مدّته";
  const hours = Math.ceil(ms / 3_600_000);
  if (hours < 24) return `ينتهي بعد ${ar(hours)} ساعة`;
  const days = Math.ceil(hours / 24);
  return `ينتهي بعد ${days === 1 ? "يوم" : days === 2 ? "يومين" : `${ar(days)} أيام`}`;
}

const HistoryIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" />
    <path d="M3 4v4h4" />
    <path d="M12 8v4.2l2.8 1.8" />
  </svg>
);

/** نسخةُ شاشة التطبيق: المعاينةُ ثمّ الفعلُ ثمّ التبويباتُ وبابُ المتجر ثمّ الشبكة. */
export function AccessoriesView({
  startTab,
  rows,
  worn,
  me,
}: {
  startTab: TabKey;
  rows: Row[] | null;
  worn: Worn;
  me: { name: string; avatarMediaId: string | null; frame: Frame; charm: Charm };
}) {
  const router = useRouter();
  const [tab, setTab] = useState<TabKey>(startTab);
  const [picked, setPicked] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();

  const current = TABS.find((one) => one.key === tab)!;
  const list = useMemo(
    () => (rows ?? []).filter((row) => (current.kinds as readonly string[]).includes(row.item.kind)),
    [rows, current],
  );
  const wornOf = (kind: Kind): string | null =>
    kind === "FRAME" ? worn.FRAME : kind === "CHARM" ? worn.CHARM : kind === "GALLERY" ? worn.GALLERY : kind === "BOOK" ? null : worn.THEME;

  const chosen =
    list.find((row) => row.item.id === picked) ?? list.find((row) => wornOf(row.item.kind) === row.item.id) ?? list[0] ?? null;
  const on = chosen ? wornOf(chosen.item.kind) === chosen.item.id : false;

  const pickTab = (key: TabKey) => {
    setTab(key);
    setPicked(null);
    setError(null);
  };

  const act = () => {
    if (!chosen) return;
    const item = chosen.item;
    setError(null);
    if (item.kind === "BOOK") {
      router.push(`/archive/book/${new Date().getFullYear()}`);
      return;
    }
    start(async () => {
      const slot = item.kind === "FRAME" ? "FRAME" : item.kind === "CHARM" ? "CHARM" : item.kind === "GALLERY" ? "GALLERY" : "BACKGROUND";
      const said = on ? await stripItem(slot) : await wearItem(item.id);
      if (said) setError(said);
      else router.refresh();
    });
  };

  // الإطارُ والتشارمُ على صورتك: المختارُ مكانَ ما تلبسه من نوعه.
  const previewFrame: Frame = tab === "frames" && chosen ? chosen.item : me.frame;
  const previewCharm: Charm = tab === "charms" && chosen ? chosen.item : me.charm;

  return (
    <>
      <ScreenHeader
        title="إكسسواراتي"
        back="/me"
        action={
          <Link
            href={`/me/accessories/history?tab=${tab}`}
            aria-label="سجل الإكسسوارات"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white"
          >
            <HistoryIcon />
          </Link>
        }
      />

      <main className="scroll-area pb-10">
        <section className="flex flex-col items-center gap-3 px-5 pb-4 pt-6">
          {tab === "frames" || tab === "charms" ? (
            <div className="flex items-center justify-center" style={{ height: 176 }}>
              <Avatar name={me.name} mediaId={me.avatarMediaId} size={150} frame={previewFrame} charm={previewCharm} />
            </div>
          ) : chosen ? (
            <div className="w-full max-w-[320px]">
              <Art item={chosen.item} big />
            </div>
          ) : (
            <div style={{ height: 176 }} />
          )}

          {chosen ? (
            <div className="flex flex-col items-center gap-0.5 text-center">
              <p className="text-[15px] font-bold text-ground-ink">{chosen.item.name}</p>
              <p className="text-[11.5px] text-ground-ink opacity-75">
                {[chosen.giftedBy ? `هدية من ${chosen.giftedBy.name}` : null, chosen.expiresAt ? leftUntil(chosen.expiresAt) : "متاح للأبد"]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
          ) : null}

          {chosen ? (
            <button
              type="button"
              disabled={busy}
              onClick={act}
              className="flex h-11 min-w-[170px] items-center justify-center gap-1.5 rounded-full px-6 text-[13.5px] font-bold disabled:opacity-60"
              style={{
                background: on ? "var(--color-card)" : "var(--color-clay)",
                color: on ? "var(--color-ink)" : "var(--color-on-brand)",
                border: on ? "1px solid var(--color-line)" : "0",
              }}
            >
              {busy ? "…" : (
                <>
                  {on ? <CheckIcon size={14} /> : null}
                  {chosen.item.kind === "BOOK" ? "اختره في تجهيز الكتاب" : on ? "ملبوس — انزعه" : "ألبسه"}
                </>
              )}
            </button>
          ) : null}
          {error ? <p className="text-[12.5px] text-coral">{error}</p> : null}
        </section>

        <section className="flex flex-col gap-3 px-5">
          <Tabs value={tab} onChange={pickTab} />
          <Link
            href={tab === "frames" || tab === "charms" || tab === "themes" ? `/store?k=${tab}` : "/store"}
            className="flex h-12 items-center justify-center gap-2 rounded-2xl border border-line bg-card text-[13.5px] font-bold text-clay-ink"
          >
            <StoreIcon size={18} />
            زيارة المتجر
          </Link>

          {rows === null ? (
            <p className="py-5 text-center text-[12.5px] text-ground-ink">تعذّر التحميل — حاول لاحقاً.</p>
          ) : list.length === 0 ? (
            <p className="py-5 text-center text-[12.5px] text-ground-ink">{current.empty}</p>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-3">
              {list.map((row) => {
                const item = row.item;
                const isPicked = chosen?.item.id === item.id;
                const isOn = wornOf(item.kind) === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setPicked(item.id);
                      setError(null);
                    }}
                    className="flex min-w-0 flex-col items-center gap-1.5 rounded-2xl bg-card px-2 pb-2.5 pt-3.5"
                    style={{ border: `${isPicked ? 1.5 : 1}px solid ${isPicked ? "var(--color-clay)" : "var(--color-line)"}` }}
                  >
                    <Art item={item} />
                    <span className="w-full truncate text-[11.5px] font-medium">{item.name}</span>
                    {isOn ? (
                      <span className="flex items-center gap-1 text-[10px] font-bold text-clay">
                        <CheckIcon size={11} /> ملبوس
                      </span>
                    ) : row.giftedBy ? (
                      <span className="w-full truncate text-[10px] text-gold-ink">هدية من {row.giftedBy.name}</span>
                    ) : row.expiresAt ? (
                      <span className="w-full truncate text-[10px] text-muted">{leftUntil(row.expiresAt)}</span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </>
  );
}
