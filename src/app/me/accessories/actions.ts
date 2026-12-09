"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { apiAs } from "@/lib/api-bridge";

/**
 * إكسسواراتي في الويب (القاعدة ٥٣٧) — **من الخادم نفسه** كالتطبيق: اللبسُ والنزعُ وشروطُ المدّة
 * والتشارمُ الحصريّ وثوبُ المعرض كلُّها هناك، فلا يختلف صنفٌ بين الوجهين.
 * والإجراءُ يردّ نصَّ الخطأ ولا يرميه (القاعدة ٩٠).
 */
export async function wearItem(id: string): Promise<string | null> {
  const user = await requireUser();
  try {
    await apiAs(user.id, `/v1/store/${encodeURIComponent(id)}/equip`, { method: "POST", headers: { "x-store-kinds": "gallery,book" } });
  } catch (error) {
    return error instanceof Error ? error.message : "تعذّر — حاول ثانية";
  }
  revalidatePath("/", "layout");
  return null;
}

export async function stripItem(kind: "FRAME" | "BACKGROUND" | "CHARM" | "GALLERY"): Promise<string | null> {
  const user = await requireUser();
  try {
    await apiAs(user.id, "/v1/store/unequip", { method: "POST", body: { kind }, headers: { "x-store-kinds": "gallery,book" } });
  } catch (error) {
    return error instanceof Error ? error.message : "تعذّر — حاول ثانية";
  }
  revalidatePath("/", "layout");
  return null;
}
