import { useEffect, useState } from "react";

/**
 * تحيّةُ رأس اللحظات (القاعدة ٥٢٠) — **بقرار المالك**: «☀️ صباح الخير» من منتصف الليل إلى
 * الثانية عشرة ظهراً بساعة الجهاز، و«🌙 مساء الخير» فيما سواها — كانت تبدأ الرابعة، فالواحدةُ
 * فجراً «مساء الخير». ساعةُ الجهاز لا الرياض: من سافر
 * يُحيّا بصباحه هو.
 */
export function greetingAt(date: Date): string {
  const hour = date.getHours();
  return hour < 12 ? "☀️ صباح الخير" : "🌙 مساء الخير";
}

/** التحيّةُ وهي تتبدّل مع الوقت والتطبيقُ مفتوح — سؤالٌ كلَّ دقيقة، ورسمٌ حين تتغيّر وحده. */
export function useGreeting(): string {
  const [text, setText] = useState(() => greetingAt(new Date()));
  useEffect(() => {
    const tick = setInterval(() => setText(greetingAt(new Date())), 60_000);
    return () => clearInterval(tick);
  }, []);
  return text;
}
