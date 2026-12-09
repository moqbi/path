import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { apiAs } from "@/lib/api-bridge";
import { TabBar } from "@/components/tab-bar";
import { AccessoriesView, type Row } from "./view";
import { tabOf } from "./shared";

/**
 * إكسسواراتي — صفحةٌ كالتطبيق (القاعدة ٥٣٧، نسخةُ `apps/mobile/app/me/accessories.tsx`):
 * تبويباتٌ خمس، ومعاينةٌ على صورتك قبل أن تلبس، وزرُّ الفعل تحتها، وسجلٌّ في الرأس.
 * كانت نافذةً بثلاثة أقسامٍ تلبس بالضغطة. والبياناتُ من الخادم نفسه (`apiAs`).
 */
export default async function AccessoriesPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await currentUser();
  if (!user) redirect("/login");
  const { tab } = await searchParams;
  const kinds = { "x-store-kinds": "gallery,book" };

  const [mine, store] = await Promise.all([
    apiAs<{ items: Row[] }>(user.id, "/v1/store/mine", { method: "GET", headers: kinds }).catch(() => null),
    apiAs<{ equipped: { frame?: string | null; theme?: string | null; charm?: string | null; hall?: string | null } }>(
      user.id,
      "/v1/store",
      { method: "GET", headers: kinds },
    ).catch(() => null),
  ]);

  return (
    <div className="screen">
      <AccessoriesView
        startTab={tabOf(tab).key}
        rows={mine?.items ?? null}
        worn={{
          FRAME: store?.equipped.frame ?? null,
          CHARM: store?.equipped.charm ?? null,
          THEME: store?.equipped.theme ?? null,
          GALLERY: store?.equipped.hall ?? null,
        }}
        me={{ name: user.name, avatarMediaId: user.avatarMediaId, frame: user.frame, charm: user.charm }}
      />
      <TabBar active="/me" />
    </div>
  );
}
