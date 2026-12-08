"use server";

import { currentUser } from "@/lib/auth";
import { apiAs, BridgeError } from "@/lib/api-bridge";

/**
 * «اكتشف العالم» في الويب (القاعدة ٥٠١) — من الخادم نفسه (`apiAs` ← `/v1/world`) لا نسخةً هنا:
 * الأهليّةُ والترتيبُ والحدُّ اليوميّ ومزايا آثار+ تُفحص هناك في كلّ باب، فلا يختلف الوجهان.
 * وكلُّ إجراءٍ يردّ نصَّ الخطأ ولا يرميه (القاعدة ٩٠).
 */

export type WorldAccess = "ok" | "needBirth" | "minor" | "review" | "suspended" | "banned";
export type WorldCorrection = {
  state: "PENDING" | "APPROVED" | "REJECTED";
  reason: string | null;
  createdAt: string;
  retryAt: string | null;
};
export type WorldState = {
  access: WorldAccess;
  plus?: boolean;
  on: boolean;
  hidden: boolean;
  hasBirth: boolean;
  correction?: WorldCorrection | null;
  consent: { version: string; text: string };
};
type Frame = { spec: string; mediaId: string | null; frameHole?: number | null; fit?: string | null };
export type WorldPerson = {
  id: string;
  name: string;
  bio: string | null;
  avatarMediaId: string | null;
  coverMediaId: string | null;
  coverX: number;
  coverY: number;
  coverZoom?: number;
  sent: boolean;
  saved?: boolean;
  friend?: boolean;
  isPlus?: boolean;
  tag?: { name: string; bg: string; fg: string } | null;
  frame?: Frame | null;
  charm?: Frame | null;
  rank?: number;
};
export type WorldPage = { people: WorldPerson[]; next: number | null };

type Fail = { error: string };

async function call<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T | Fail> {
  const user = await currentUser();
  if (!user) return { error: "سجّل الدخول" };
  try {
    return await apiAs<T>(user.id, path, { method: init?.method ?? "GET", body: init?.body });
  } catch (error) {
    return { error: error instanceof BridgeError || error instanceof Error ? error.message : "تعذّر الطلب" };
  }
}

export async function worldState() {
  return call<WorldState>("/v1/world/state");
}

export async function worldPage(offset: number, seed: string, interests: string[]) {
  const filter = interests.length ? `&interests=${encodeURIComponent(interests.join(","))}` : "";
  return call<WorldPage>(`/v1/world?offset=${Math.max(0, Math.floor(offset))}&seed=${encodeURIComponent(seed.slice(0, 20))}${filter}`);
}

export async function worldSaved() {
  return call<WorldPage>("/v1/world/saved");
}

export async function worldConsent(on: boolean) {
  return call<WorldState>("/v1/world/consent", { method: "POST", body: { on, via: "web" } });
}

export async function worldSave(id: string, on: boolean) {
  return call<{ saved: boolean }>(`/v1/world/${encodeURIComponent(id)}/save`, { method: "PUT", body: { on } });
}

export async function worldAdd(id: string, note?: string) {
  return call<{ status: string }>(`/v1/world/${encodeURIComponent(id)}/add`, {
    method: "POST",
    body: note ? { note: note.slice(0, 120) } : {},
  });
}

export async function worldBirth(date: string) {
  return call<WorldState>("/v1/me/birth", { method: "PUT", body: { date: date.slice(0, 10) } });
}

export async function worldCorrection(date: string, note: string) {
  return call<WorldState>("/v1/me/birth/correction", { method: "POST", body: { date: date.slice(0, 10), note: note.slice(0, 300) } });
}

export async function worldReport(id: string, reason: string, note: string) {
  const res = await call<unknown>("/v1/reports", {
    method: "POST",
    body: { target: "USER", targetId: id, reason, note: note.trim() || undefined },
  });
  return res && typeof res === "object" && "error" in res ? (res as Fail) : { ok: "وصل بلاغك — شكراً لك." };
}

export type InterestGroup = { id: string; label: string; emoji: string; items: { id: string; label: string }[] };

export async function interestGroups(): Promise<InterestGroup[]> {
  const res = await call<{ groups: InterestGroup[] }>("/v1/site/interests");
  return "error" in res ? [] : res.groups;
}
