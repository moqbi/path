/**
 * نصٌّ روابطُه تُضغط (القاعدة ٥٣٣): النبذةُ كانت نصّاً عارياً فلا يُفتح رابطٌ كتبه صاحبُه.
 * `http(s)://` و`www.` وحدهما، وعلامةُ الترقيم في آخره ليست منه. ويُفتح في تبويبٍ جديد.
 */
export function LinkedText({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  const pattern = /(https?:\/\/[^\s]+|www\.[^\s]+)/gi;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const at = match.index ?? 0;
    const raw = match[0].replace(/[).,،!؟?]+$/, "");
    if (at > last) parts.push(text.slice(last, at));
    const href = raw.startsWith("www.") ? `https://${raw}` : raw;
    parts.push(
      <a key={at} href={href} target="_blank" rel="noopener noreferrer nofollow" dir="ltr" className="text-clay-ink underline">
        {raw}
      </a>,
    );
    last = at + raw.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}
