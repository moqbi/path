/** مولّدٌ ثابتٌ بالبذرة — النقاطُ واحدةٌ في الخادم والمتصفّح فلا يختلف الترطيب. */
function seeded(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
}

function dots(seed: number, width: number, height: number) {
  const rand = seeded(seed);
  const out: { x: number; y: number; r: number; o: number }[] = [];
  let x = width;
  while (x > 8) {
    const word = 18 + rand() * 42;
    const count = Math.round(word * height * 0.16);
    for (let i = 0; i < count; i++) {
      out.push({ x: +(x - rand() * word).toFixed(1), y: +(2 + rand() * (height - 4)).toFixed(1), r: +(0.5 + rand() * 0.9).toFixed(2), o: +(0.35 + rand() * 0.65).toFixed(2) });
    }
    x -= word + 6 + rand() * 4;
  }
  return out;
}

/**
 * إجابةٌ مغطّاة بنقاطٍ تتلألأ (القاعدة ٥٣٩) — نسخةُ `spoiler.tsx` في الجوّال. لا نصَّ تحتها:
 * الإجاباتُ لا تُرسل قبل إجابتك.
 */
export function SpoilerLine({ seed, width, height = 16 }: { seed: number; width: number; height?: number }) {
  const layers = [dots(seed, width, height), dots(seed * 7 + 3, width, height)];
  return (
    <span aria-hidden className="spoiler-line relative block" style={{ width, maxWidth: "100%", height }}>
      {layers.map((list, n) => (
        <svg key={n} width={width} height={height} className={n ? "spoiler-b" : "spoiler-a"} style={{ position: "absolute", inset: 0 }}>
          {list.map((d, i) => (
            <circle key={i} cx={d.x} cy={d.y} r={d.r} fill="currentColor" opacity={d.o * 0.75} />
          ))}
        </svg>
      ))}
    </span>
  );
}
