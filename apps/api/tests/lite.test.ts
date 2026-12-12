import { describe, expect, it } from "vitest";
import { isLiteEvent, liteOn, tierOf } from "../src/services/lite";

const later = new Date(Date.now() + 86_400_000);
const earlier = new Date(Date.now() - 86_400_000);

describe("آثار لايت (القاعدة ٥٨٣)", () => {
  it("لايت قائمٌ بتاريخه لا بعلامته", () => {
    expect(liteOn({ isLite: true, liteUntil: later })).toBe(true);
    expect(liteOn({ isLite: true, liteUntil: earlier })).toBe(false);
    expect(liteOn({ isLite: false, liteUntil: later })).toBe(false);
  });

  it("آثار+ فوق لايت", () => {
    expect(tierOf({ isPlus: true, isLite: true, liteUntil: later })).toBe("plus");
    expect(tierOf({ isPlus: false, isLite: true, liteUntil: later })).toBe("lite");
    expect(tierOf({ isPlus: false, isLite: true, liteUntil: earlier })).toBe("free");
  });

  it("الحدثُ يُعرف باستحقاقه ثمّ بمنتجه", () => {
    expect(isLiteEvent({ entitlement_ids: ["athr_lite"] })).toBe(true);
    expect(isLiteEvent({ entitlement_ids: ["athr_pro"], product_id: "athar_lite_monthly" })).toBe(false);
    expect(isLiteEvent({ entitlement_ids: [], product_id: "athar_lite_yearly" })).toBe(true);
    expect(isLiteEvent({ product_id: "athar_plus_monthly" })).toBe(false);
    expect(isLiteEvent({ product_id: "athar_plus_monthly", new_product_id: "athar_lite_monthly" })).toBe(true);
  });
});
