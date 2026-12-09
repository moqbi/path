"use server";

import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { consume, sendReset } from "@/lib/email-tokens";

/**
 * «ما كنت أنا؟ أمّن حسابي» (القاعدة ٥٤٠).
 *
 * زرٌّ لا رابط: زاحفُ البريد يفتح الروابط ليفحصها، فلو كان الفتحُ هو الفعل لأُخرج
 * صاحبُ الحساب من أجهزته كلّما وصلته رسالة. والرمزُ مرّةً واحدة ويوماً.
 *
 * يُخرج كلَّ جهاز — الجوّالات بعائلاتها، والمتصفّحات بالختم — ويرسل رابطَ ضبط
 * كلمة المرور إلى البريد نفسه: من دخل بكلمته سيعود بها حتى تُغيَّر.
 */
export async function secureAccount(_: unknown, form: FormData): Promise<{ error?: string; done?: boolean }> {
  const token = String(form.get("token") ?? "");
  const read = await consume(token, "SECURE");
  if ("error" in read) return { error: read.error };

  const now = new Date();
  const user = await prisma.$transaction(async (tx) => {
    await tx.refreshToken.updateMany({ where: { userId: read.userId, revokedAt: null }, data: { revokedAt: now } });
    await tx.loginEvent.create({ data: { userId: read.userId, kind: "SECURED", label: "من رابط البريد" } });
    return tx.user.update({
      where: { id: read.userId },
      data: { sessionsResetAt: now },
      select: { id: true, email: true, name: true },
    });
  });

  if (user.email) await sendReset(user.id, user.email, user.name).catch(() => false);
  (await cookies()).delete("athar_session");
  return { done: true };
}
