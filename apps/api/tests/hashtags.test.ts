import { describe, expect, it } from "vitest";
import { extractHashtags, splitHashtags } from "@athar/shared";

describe("الوسوم (القاعدة ٥٦٦)", () => {
  it("تُستخرج مطويّةً بلا تكرار", () => {
    expect(extractHashtags("جو #الرياض اليوم يجنن #الرياض #Coffee و#قهوة_الصباح")).toEqual(["الرياض", "coffee", "قهوه_الصباح"]);
  });
  it("الأرقامُ وحدها والحرفُ الواحد ليست وسوماً", () => {
    expect(extractHashtags("#١ #2 #a #ب")).toEqual([]);
  });
  it("الهمزاتُ والتاءُ المربوطة واحدة", () => {
    expect(extractHashtags("#أبها #ابها")).toEqual(["ابها"]);
  });
  it("القطعُ تحفظ النصّ كما كُتب", () => {
    const parts = splitHashtags("صباح #الخير يا ناس");
    expect(parts.map((p) => p.text).join("")).toBe("صباح #الخير يا ناس");
    expect(parts[1]).toEqual({ text: "#الخير", tag: "الخير" });
  });
});
