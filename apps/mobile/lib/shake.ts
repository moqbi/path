import { Animated } from "react-native";
import * as Haptics from "expo-haptics";

/**
 * هزّةُ الشاشة (القاعدة ٤٩٩): ضغطةٌ تفتح ما هو مفتوحٌ أمامك — صورةُ صاحب الملفّ وأنت في ملفّه —
 * لا تدفع الشاشةَ نفسَها مرّةً أخرى فوق نفسها، بل تهزّ ما على الشاشة مع نقرة تحذير: «أنت هنا».
 * القيمةُ يقرؤها جذرُ التطبيق (`_layout.tsx`)، والحركةُ على الخيط الأصليّ.
 */
export const shakeX = new Animated.Value(0);

let running = false;

export function shake(): void {
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
  if (running) return;
  running = true;
  const step = (to: number) => Animated.timing(shakeX, { toValue: to, duration: 45, useNativeDriver: true });
  Animated.sequence([step(10), step(-10), step(7), step(-7), step(3), step(0)]).start(() => {
    running = false;
  });
}

/** المسارُ الظاهر الآن — يكتبه الجذرُ من `usePathname`. */
let current = "";
export function setCurrentPath(path: string): void {
  current = path;
}
export function currentPath(): string {
  return current;
}
