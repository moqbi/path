import { splitHashtags } from "@athar/shared";
import { router } from "expo-router";
import { Text } from "./type";
import { colors } from "../theme/tokens";

/**
 * نصٌّ بوسومٍ تُضغط (القاعدة ٥٦٦): «#الرياض» بلون اللمسة، وضغطُه يفتح صفحةَ الوسم — من
 * استعمله ولحظاتُه ممّا يراه القارئ. يُوضع داخل `Text` صاحبِه فيرث خطَّه ومقاسه.
 */
export function TagSpans({ text }: { text: string }) {
  const parts = splitHashtags(text);
  if (parts.length === 1 && !parts[0]!.tag) return <>{text}</>;
  return (
    <>
      {parts.map((part, index) =>
        part.tag ? (
          <Text
            key={index}
            suppressHighlighting
            onPress={() => router.push(`/tag/${encodeURIComponent(part.tag!)}` as never)}
            style={{ color: colors.clay, fontWeight: "700" }}
          >
            {part.text}
          </Text>
        ) : (
          part.text
        ),
      )}
    </>
  );
}
