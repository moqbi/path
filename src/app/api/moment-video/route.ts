import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { apiAs, BridgeError } from "@/lib/api-bridge";
import { hit } from "@/lib/rate-limit";

/**
 * مقطعُ اللحظة من الويب (القاعدة ٥٤٧): كالتطبيق — يُرفع ثمّ يقصّه الخادمُ ويضغطه ويصنع غلافه.
 * الويبُ لا يحمل ffmpeg، فيمرّ الملفُّ بباب الخادم نفسه (`/v1/media/presign` ثمّ الاعتماد)
 * بتوكن صاحب الجلسة (`apiAs`) — قاعدةٌ واحدة لما يُقصّ ويُقبل، لا نسختان تفترقان.
 *
 * والملفُّ يُقرأ كلُّه قبل رفعه: الرابطُ الموقَّع يشترط طولَه، ورفعٌ مجزّأٌ بلا طولٍ يُردّ.
 * والحدُّ هنا أصغرُ من حدّ التطبيق (١٥٠ ميغا): ذاكرةُ عمليّة الويب ليست للفيديو.
 */
const MAX_BYTES = 100_000_000;
const VIDEO = new Set(["video/mp4", "video/quicktime", "video/webm"]);

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "سجّل الدخول" }, { status: 401 });
  // الملفُّ يُقرأ كلُّه في الذاكرة (حتى ١٠٠ ميغا)، فبابٌ بلا حدٍّ يُثقل عمليّةَ الويب كلّها.
  if (!hit(`moment-video:${user.id}`, 10, 10 * 60_000)) {
    return NextResponse.json({ error: "محاولات كثيرة — جرّب بعد دقائق" }, { status: 429 });
  }

  const mime = (request.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
  if (!VIDEO.has(mime)) return NextResponse.json({ error: "صيغة الفيديو غير مدعومة" }, { status: 400 });
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BYTES) return NextResponse.json({ error: "الفيديو كبير — اختر مقطعاً أقصر" }, { status: 413 });

  // يُقرأ قطعةً قطعة بسقفه: طلبٌ مجزّأ بلا طولٍ صادق كان يُقرأ كلُّه قبل أن يُفحص.
  const bytes = await readCapped(request, MAX_BYTES);
  if (!bytes) return NextResponse.json({ error: "الفيديو كبير — اختر مقطعاً أقصر" }, { status: 413 });
  if (!bytes.length) return NextResponse.json({ error: "الملف فارغ" }, { status: 400 });
  if (bytes.length > MAX_BYTES) return NextResponse.json({ error: "الفيديو كبير — اختر مقطعاً أقصر" }, { status: 413 });

  const num = (name: string) => {
    const value = Number(request.headers.get(name));
    return Number.isFinite(value) && value >= 0 ? value : 0;
  };

  try {
    const ticket = await apiAs<{ mediaId: string; url: string; headers: Record<string, string> }>(user.id, "/v1/media/presign", {
      method: "POST",
      body: { mime, bytes: bytes.length, width: Math.round(num("x-width")), height: Math.round(num("x-height")), purpose: "MOMENT" },
    });
    const put = await fetch(ticket.url, { method: "PUT", headers: { ...ticket.headers, "content-type": mime }, body: bytes });
    if (!put.ok) return NextResponse.json({ error: "تعذّر رفع الفيديو" }, { status: 502 });
    // القصُّ والضغطُ في الخادم: من حيث اختار صاحبُه، عشرون ثانيةً على الأكثر، ٣:٤ قائماً.
    await apiAs(user.id, `/v1/media/${ticket.mediaId}/commit`, {
      method: "POST",
      body: { start: num("x-start"), length: Math.min(20, num("x-length") || 20), portrait: true },
    });
    return NextResponse.json({ mediaId: ticket.mediaId });
  } catch (error) {
    return NextResponse.json({ error: error instanceof BridgeError ? error.message : "تعذّر رفع الفيديو" }, { status: 400 });
  }
}

async function readCapped(request: Request, max: number): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    parts.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.byteLength;
  }
  return out;
}
