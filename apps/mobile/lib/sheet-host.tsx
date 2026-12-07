import { createContext, useCallback, useContext, type ReactNode } from "react";
import { useFocusEffect } from "expo-router";
import { create } from "zustand";

/**
 * أين تُرسم النوافذُ العامّة (القاعدة ١٢٦): آبل تعرض نافذةً واحدة فوق الشاشة، فنافذةٌ من الجذر
 * لا تظهر ونافذةُ اللحظة (`transparentModal`) فوقه — ويبقى حاجبُها الشفّاف فيعلق التطبيق. فما
 * دامت نافذةُ اللحظة ظاهرةً تُرسم النوافذُ داخلها، ونسخُ الجذر لا ترسم شيئاً.
 */
const useHosts = create<{ n: number }>(() => ({ n: 0 }));
const Inner = createContext(false);

/** هل تُرسم النافذةُ هنا: داخل مضيفٍ داخليّ، أو في الجذر ولا مضيفَ داخليّاً ظاهر. */
export function useHostHere() {
  const inner = useContext(Inner);
  const hosts = useHosts((s) => s.n);
  return inner || hosts === 0;
}

/** مضيفٌ داخليّ — يُحسب ما دامت شاشتُه في المقدّمة. */
export function SheetHost({ children }: { children: ReactNode }) {
  useFocusEffect(
    useCallback(() => {
      useHosts.setState((s) => ({ n: s.n + 1 }));
      return () => useHosts.setState((s) => ({ n: Math.max(0, s.n - 1) }));
    }, []),
  );
  return <Inner.Provider value>{children}</Inner.Provider>;
}
