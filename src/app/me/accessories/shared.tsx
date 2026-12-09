import { BASE } from "@/lib/base";
import { itemPaint } from "@/components/ui";

export type Kind = "FRAME" | "BACKGROUND" | "THEME" | "CHARM" | "GALLERY" | "BOOK";
export type Owned = {
  id: string;
  name: string;
  spec: string;
  kind: Kind;
  mediaId: string | null;
  promoMediaId?: string | null;
  frameHole?: number | null;
  fit?: string | null;
};

/** التصنيفاتُ الخمس — نسخةُ `TABS` في `apps/mobile/app/me/accessories.tsx` (القاعدة ٥٣١). */
export const TABS = [
  { key: "frames", name: "الإطارات", kinds: ["FRAME"], store: "kind:FRAME", empty: "ما عندك إطارات بعد." },
  { key: "charms", name: "التشارمز", kinds: ["CHARM"], store: "kind:CHARM", empty: "ما عندك تشارمز بعد." },
  { key: "themes", name: "الثيمات", kinds: ["THEME", "BACKGROUND"], store: "kind:THEME", empty: "ما عندك ثيمات بعد." },
  { key: "halls", name: "المعرض", kinds: ["GALLERY"], store: "kind:GALLERY", empty: "ما عندك أثواب للمعرض بعد." },
  { key: "books", name: "الكتاب", kinds: ["BOOK"], store: "kind:BOOK", empty: "ما عندك تصاميم للكتاب بعد." },
] as const;
export type TabKey = (typeof TABS)[number]["key"];
export const tabOf = (key?: string) => TABS.find((one) => one.key === key) ?? TABS[0];

/** رسمُ الصنف كبطاقته في المتجر: الإطارُ والتشارمُ برسمهما، والبقيّةُ صورةُ الإعلان ثمّ الصورة ثمّ اللون. */
export function Art({ item, big = false }: { item: Owned; big?: boolean }) {
  if (item.kind === "FRAME") {
    const side = big ? 120 : 58;
    if (item.mediaId) return <span className="block" style={{ width: side, height: side, ...itemPaint(item, "contain") }} />;
    return (
      <span className="block rounded-full" style={{ width: side, height: side, ...itemPaint(item), padding: 3 }}>
        <span className="block h-full w-full rounded-full" style={{ background: "var(--color-card)" }} />
      </span>
    );
  }
  if (item.kind === "CHARM") {
    const side = big ? 100 : 50;
    return <span className="block" style={{ width: side, height: side, marginBlock: 4, ...itemPaint(item, "contain") }} />;
  }
  const picture = item.promoMediaId ?? item.mediaId;
  const height = big ? 176 : 58;
  if (!picture) return <span className="block w-full" style={{ height, borderRadius: big ? 20 : 12, ...itemPaint(item) }} />;
  const url = `url(${BASE}/api/media/${picture})`;
  return (
    <span className="relative block w-full overflow-hidden" style={{ height, borderRadius: big ? 20 : 12 }}>
      <span aria-hidden className="absolute inset-0 scale-125 bg-cover bg-center blur-md" style={{ backgroundImage: url }} />
      <span className="absolute inset-0 bg-contain bg-center bg-no-repeat" style={{ backgroundImage: url }} />
    </span>
  );
}
