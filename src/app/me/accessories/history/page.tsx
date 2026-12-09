import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { apiAs } from "@/lib/api-bridge";
import { ScreenHeader } from "@/components/ui";
import { TabBar } from "@/components/tab-bar";
import { tabOf } from "../shared";
import { HistoryView, type Entry } from "./view";

/** سجلّ الإكسسوارات — نسخةُ `apps/mobile/app/me/accessory-history.tsx` (القاعدة ٥٣١). */
export default async function AccessoryHistoryPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await currentUser();
  if (!user) redirect("/login");
  const { tab } = await searchParams;
  const history = await apiAs<{ items: Entry[] }>(user.id, "/v1/store/history", {
    method: "GET",
    headers: { "x-store-kinds": "gallery,book" },
  }).catch(() => null);

  return (
    <div className="screen">
      <ScreenHeader title="سجل الإكسسوارات" back={`/me/accessories?tab=${tabOf(tab).key}`} />
      <HistoryView startTab={tabOf(tab).key} items={history?.items ?? null} />
      <TabBar active="/me" />
    </div>
  );
}
