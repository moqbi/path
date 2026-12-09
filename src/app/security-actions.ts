"use server";

import { revalidatePath } from "next/cache";
import { currentUserId, sessionFamily } from "@/lib/auth";
import { apiAs } from "@/lib/api-bridge";

/**
 * «الأجهزة وسجل الدخول» من المتصفّح (القاعدة ٥٤٠) — من الخادم نفسه (`apiAs`)
 * فلا يختلف جهازٌ بين الوجهين، وعائلةُ هذا المتصفّح تُمرَّر فيُعرف «هذا الجهاز».
 */
async function asMe(path: string, method: string): Promise<{ error?: string }> {
  const id = await currentUserId();
  if (!id) return { error: "سجّل الدخول" };
  const fam = await sessionFamily();
  try {
    await apiAs(id, path, { method, headers: fam ? { "x-session-family": fam } : {} });
  } catch (problem) {
    return { error: problem instanceof Error ? problem.message : "تعذّر الطلب" };
  }
  revalidatePath("/settings/security");
  return {};
}

export async function revokeDevice(family: string): Promise<{ error?: string }> {
  return asMe(`/v1/security/sessions/${encodeURIComponent(family)}`, "DELETE");
}

export async function revokeOtherDevices(): Promise<{ error?: string }> {
  return asMe("/v1/security/sessions/others", "POST");
}
