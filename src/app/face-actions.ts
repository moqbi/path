"use server";

import { revalidatePath } from "next/cache";
import { currentUser } from "@/lib/auth";
import { apiAs, BridgeError } from "@/lib/api-bridge";

/**
 * وجوهُ اللحظة وتفاعلُ التعليق في الويب (القاعدتان ٥٢٤ و٥٢٦) — من الخادم نفسه (`apiAs`) لا
 * نسخةٌ هنا: شروطُ الرؤية و«الإجاباتُ لي وحدي» والحظرُ والإيموجي الحرّ لآثار+ وجرسُ كاتب
 * التعليق كلُّها هناك، فلا يختلف وجهٌ بين الجوّال والويب. والإجراءُ يردّ نصَّ الخطأ (القاعدة ٩٠).
 */

export type FacePerson = {
  id: string;
  name: string;
  avatarMediaId: string | null;
  reaction: { kind: string; emoji: string | null } | null;
  commented: boolean;
};

export type CommentReactionRow = { kind: string; emoji: string | null; userId: string };

const failed = (error: unknown) => ({ error: error instanceof BridgeError ? error.message : "تعذّر الطلب" });

/** كلُّ من لمس اللحظة — لنافذة الوجوه. */
export async function momentPeople(momentId: string): Promise<{ people: FacePerson[] } | { error: string }> {
  const user = await currentUser();
  if (!user) return { error: "سجّل الدخول" };
  try {
    return await apiAs<{ people: FacePerson[] }>(user.id, `/v1/moments/${encodeURIComponent(momentId)}/people`);
  } catch (error) {
    return failed(error);
  }
}

/** من تفاعل مع التعليق — لنافذته بتبويباتها. */
export async function commentReactors(commentId: string): Promise<{ people: FacePerson[] } | { error: string }> {
  const user = await currentUser();
  if (!user) return { error: "سجّل الدخول" };
  try {
    return await apiAs<{ people: FacePerson[] }>(user.id, `/v1/comments/${encodeURIComponent(commentId)}/reactions`);
  } catch (error) {
    return failed(error);
  }
}

/** حفظُ اللحظة في المفضّلة أو نزعُها (القاعدة ٥٢٥) — من الخادم نفسه بشرط الرؤية. */
export async function saveMoment(momentId: string, on: boolean): Promise<{ saved: boolean } | { error: string }> {
  const user = await currentUser();
  if (!user) return { error: "سجّل الدخول" };
  try {
    const res = await apiAs<{ saved: boolean }>(user.id, `/v1/moments/${encodeURIComponent(momentId)}/save`, {
      method: "PUT",
      body: { on: Boolean(on) },
    });
    revalidatePath("/");
    return res;
  } catch (error) {
    return failed(error);
  }
}

/** التفاعلُ على التعليق أو نزعُه (ضغطُ التفاعل نفسه يلغيه). */
export async function reactComment(
  commentId: string,
  kind: string,
  emoji?: string | null,
): Promise<{ reactions: CommentReactionRow[] } | { error: string }> {
  const user = await currentUser();
  if (!user) return { error: "سجّل الدخول" };
  if (typeof kind !== "string" || kind.length > 20) return { error: "تفاعلٌ غير صالح" };
  try {
    return await apiAs<{ reactions: CommentReactionRow[] }>(user.id, `/v1/comments/${encodeURIComponent(commentId)}/react`, {
      method: "POST",
      body: kind === "CUSTOM" && emoji ? { kind, emoji: String(emoji).slice(0, 16) } : { kind },
    });
  } catch (error) {
    return failed(error);
  }
}

/** أفضلُ إجابة (القاعدة ٥٣٧) — من الخادم نفسه: الشرطُ والتنبيهُ هناك. */
export async function pickBestAnswer(momentId: string, commentId: string | null): Promise<string | null> {
  const user = await currentUser();
  if (!user) return "سجّل الدخول أولاً";
  try {
    await apiAs(user.id, `/v1/moments/${encodeURIComponent(momentId)}/best`, { method: "POST", body: { commentId } });
  } catch (error) {
    return error instanceof Error ? error.message : "تعذّر — حاول ثانية";
  }
  revalidatePath("/", "layout");
  return null;
}
