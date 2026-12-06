"use client";

import { useEffect, useMemo, useState } from "react";
import { buyStickerPack, stickerPacks } from "@/app/actions";
import { BASE } from "@/lib/base";
import { ar } from "@/lib/format";
import { LockIcon, SparkIcon } from "@/components/icons";
import type { StickerPack } from "@/lib/stickers";

/** قفلُ المجموعة: «plus» مع آثار+ لغير مشترك، و«buy» مدفوعةٌ لم تُشترَ. */
type Lock = "plus" | "buy" | null;

type Pack = {
  id: string;
  name: string;
  price: number;
  owned: boolean;
  lock: Lock;
  stickers: StickerPack["stickers"];
};

// المجموعاتُ تُجلب مرّةً في الصفحة: اللوحةُ تُفتح وتُغلق كثيراً.
let cached: Promise<{ allowed: boolean; packs: StickerPack[]; coins: number }> | null = null;

function load() {
  cached ??= stickerPacks().catch((problem) => {
    cached = null;
    throw problem;
  });
  return cached;
}

/** هل يُرسم زرُّ الملصقات — من الإجراء نفسه، فلا يظهر لمن لا تُفتح له. */
export function useStickersAllowed(): boolean {
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    let live = true;
    load()
      .then((said) => live && setAllowed(said.allowed))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return allowed;
}

/**
 * لوحةُ الملصقات تحت حقل الكتابة — نسخةُ `components/sticker-panel.tsx` في الجوّال:
 * ثمانيةٌ في الصفحة، والسحبُ يميناً ويساراً يقلّب الصفحات، واسمُ المجموعة في
 * أعلاها مع نقاط صفحاتها، والضغطةُ ترسل في الحال.
 *
 * والقفلُ لكلّ مجموعةٍ لا للّوحة (القاعدة ٢٩٤): مجموعةٌ مع آثار+ خلف حجابٍ بزرِّ
 * اشتراك لغير المشترك، ومجموعةٌ مدفوعة خلف حجابٍ بسعرها وزرِّ شرائها. والإجراءُ
 * يردّ الإرسال (`assertSticker`)، فالحجابُ دعوةٌ لا حارس.
 */
export function StickerPanel({
  tone,
  isPlus,
  onPick,
}: {
  /** «dark» في نافذة التفاعل الزجاجيّة، و«light» على ورق الشاشات. */
  tone: "dark" | "light";
  isPlus: boolean;
  onPick: (stickerId: string) => void;
}) {
  const [packs, setPacks] = useState<StickerPack[] | null>(null);
  const [coins, setCoins] = useState(0);
  const [packId, setPackId] = useState<string | null>(null);
  const [buying, setBuying] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ packId: string; text: string } | null>(null);

  useEffect(() => {
    let live = true;
    load()
      .then((said) => {
        if (!live) return;
        setPacks(said.packs);
        setCoins(said.coins);
      })
      .catch(() => live && setPacks([]));
    return () => {
      live = false;
    };
  }, []);

  const buy = async (packId: string) => {
    if (buying) return;
    setBuying(packId);
    setProblem(null);
    try {
      const said = await buyStickerPack(packId);
      if (said.error) return setProblem({ packId, text: said.error });
      // الملكيّةُ والرصيدُ تغيّرا: تُعاد القائمةُ من الإجراء لا من المخبأ.
      cached = null;
      const fresh = await load();
      setPacks(fresh.packs);
      setCoins(fresh.coins);
    } catch {
      setProblem({ packId, text: "تعذّر الشراء" });
    } finally {
      setBuying(null);
    }
  };

  const list = useMemo<Pack[]>(
    () =>
      (packs ?? [])
        .filter((pack) => pack.stickers.length > 0)
        .map((pack) => ({
          id: pack.id,
          name: pack.name,
          price: pack.priceCoins,
          owned: pack.owned,
          lock: pack.owned ? null : pack.priceCoins > 0 ? "buy" : isPlus ? null : "plus",
          stickers: pack.stickers,
        })),
    [packs, isPlus],
  );
  // المختارةُ ما ضُغط تبويبُها، وإلّا أوّلُ مجموعةٍ مفتوحة، وإلّا الأولى.
  const pack = list.find((one) => one.id === packId) ?? list.find((one) => !one.lock) ?? list[0];

  const dark = tone === "dark";
  // على الورق اللوحةُ على الأرضية لا في بطاقة، فحبرُها حبرُ الأرضية (القاعدة ٢٦٢).
  const ink = dark ? "#fff" : "var(--color-ground-ink)";
  const soft = dark ? "rgba(255,255,255,.55)" : "var(--color-ground-muted)";
  const cell = dark ? "rgba(255,255,255,.06)" : "var(--color-paper)";
  const tabBg = dark ? "rgba(255,255,255,.08)" : "var(--color-paper)";
  const tabs = list.length > 1;

  return (
    <div className="relative" style={{ height: 28 + 158 + (tabs ? 50 : 0) }}>
      {packs === null ? (
        <p className="pt-16 text-center text-[12.5px]" style={{ color: soft }}>
          …
        </p>
      ) : !pack ? (
        <p className="pt-16 text-center text-[12.5px]" style={{ color: soft }}>
          ما فيه ملصقات بعد
        </p>
      ) : (
        <>
          <PackHead pack={pack} ink={ink} soft={soft} />
          {/* المجموعةُ الظاهرة شبكةٌ تُمرَّر إلى أسفل، وتبويباتُ المجموعات تحتها (القاعدة ٥٢١). */}
          <div className="relative overflow-hidden rounded-[14px]" style={{ height: 158 }}>
            <div key={pack.id} className="no-bar grid h-full grid-cols-4 content-start gap-y-2.5" style={{ overflowY: pack.lock ? "hidden" : "auto" }}>
              {pack.stickers.map((sticker) => (
                <button
                  key={sticker.id}
                  type="button"
                  aria-label="أرسل الملصق"
                  disabled={pack.lock !== null}
                  onClick={() => onPick(sticker.id)}
                  className="flex h-[74px] items-center justify-center transition-transform active:scale-90"
                >
                  <span className="flex h-[68px] w-[68px] items-center justify-center rounded-[14px]" style={{ background: cell }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`${BASE}/api/media/${sticker.mediaId}`} alt="" width={60} height={60} className="object-contain" />
                  </span>
                </button>
              ))}
            </div>
            {pack.lock ? (
              <PackLock
                pack={pack}
                coins={coins}
                busy={buying === pack.id}
                problem={problem?.packId === pack.id ? problem.text : null}
                onBuy={() => buy(pack.id)}
              />
            ) : null}
          </div>

          {tabs ? (
            <div className="no-bar flex h-[50px] items-center gap-2 overflow-x-auto px-1">
              {list.map((one) => {
                const on = one.id === pack.id;
                return (
                  <button
                    key={one.id}
                    type="button"
                    aria-label={`مجموعة ${one.name}`}
                    aria-pressed={on}
                    onClick={() => setPackId(one.id)}
                    className="relative flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-[12px]"
                    style={{ background: on ? "rgba(255,122,90,.18)" : tabBg, boxShadow: on ? "inset 0 0 0 1.5px var(--color-clay)" : undefined }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`${BASE}/api/media/${one.stickers[0].mediaId}`} alt="" width={30} height={30} className="object-contain" style={{ opacity: one.lock ? 0.55 : 1 }} />
                    {one.lock ? (
                      <span className="absolute bottom-0.5 left-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full" style={{ background: "rgba(10,18,26,.85)", color: "#fff" }}>
                        <LockIcon size={8} />
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

/** رأسُ المجموعة: اسمُها في الوسط، والسعرُ أو «مملوكة» في طرف. */
function PackHead({ pack, ink, soft }: { pack: Pack; ink: string; soft: string }) {
  return (
    <div className="flex h-7 items-center gap-2 px-1">
      <span className="flex-1 basis-0" />
      <span className="min-w-0 truncate text-center text-[13px] font-bold" style={{ color: ink }}>
        {pack.name}
      </span>
      <span className="flex flex-1 basis-0 justify-end">
        {pack.price > 0 || pack.owned ? (
          <span className="text-[11px] font-bold" style={{ color: pack.owned ? soft : "var(--color-clay-ink)" }}>
            {pack.owned ? "مملوكة" : `${ar(pack.price)} نقطة`}
          </span>
        ) : null}
      </span>
    </div>
  );
}

/** حجابُ المجموعة المقفولة: اشتراكٌ لما مع آثار+، وشراءٌ بسعرها لما يُشترى. */
function PackLock({
  pack: page,
  coins,
  busy,
  problem,
  onBuy,
}: {
  pack: Pack;
  coins: number;
  busy: boolean;
  problem: string | null;
  onBuy: () => void;
}) {
  // النقصُ يُقال قبل الضغط (القاعدة ٩٣ب).
  const short = page.lock === "buy" && coins < page.price;
  const pill = "flex h-[38px] items-center gap-1.5 rounded-full px-[18px] text-[13px] font-extrabold";
  return (
    <div
      className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-[14px] px-4 text-center"
      style={{ background: "rgba(10,18,26,.82)", color: "#fff" }}
    >
      <LockIcon size={24} />
      <p className="max-w-full truncate text-[12px] font-bold" style={{ color: "rgba(255,255,255,.7)" }}>
        {page.name}
      </p>
      {page.lock === "plus" ? (
        <>
          <p className="text-[13.5px] font-bold">مع اشتراك آثار+</p>
          <a href={`${BASE}/subscribe`} className={pill} style={{ background: "var(--color-gold)", color: "#fff" }}>
            <SparkIcon size={15} />
            اشترك في آثار+
          </a>
        </>
      ) : (
        <>
          <p className="text-[13.5px] font-bold">
            {short ? `تحتاج ${ar(page.price)} نقطة — رصيدك ${ar(coins)}` : "تشتريها مرّة وتبقى لك"}
          </p>
          {short ? (
            <a href={`${BASE}/coins`} className={pill} style={{ background: "var(--color-gold)", color: "#fff" }}>
              باقات النقاط
            </a>
          ) : (
            <button type="button" onClick={onBuy} disabled={busy} className={pill} style={{ background: "var(--color-clay)", color: "#fff", opacity: busy ? 0.7 : 1 }}>
              {busy ? "…" : `اشترِها بـ${ar(page.price)} نقطة`}
            </button>
          )}
          {problem ? <p className="text-[12px]" style={{ color: "#FFB4A2" }}>{problem}</p> : null}
        </>
      )}
    </div>
  );
}
