import { describe, expect, it } from "vitest";
import { calculateOrderLine, calculateOrderTotals } from "./order-calculations.js";

describe("order calculations", () => {
  it("calculates discount, tax, shipping, and totals using decimal arithmetic", () => {
    const line = calculateOrderLine({ quantity: "3", unitPrice: "19.99", discountPercent: "10", taxPercent: "18" });
    const totals = calculateOrderTotals([line], "5.00", "0");
    expect(line.discountAmount.toString()).toBe("6");
    expect(line.taxAmount.toString()).toBe("9.71");
    expect(totals.subtotal.toString()).toBe("59.97");
    expect(totals.total.toString()).toBe("68.68");
  });

  it("rejects zero quantities, negative values, and percentages above 100", () => {
    expect(() => calculateOrderLine({ quantity: "0", unitPrice: "2", discountPercent: "0", taxPercent: "0" })).toThrow();
    expect(() => calculateOrderLine({ quantity: "1", unitPrice: "-1", discountPercent: "0", taxPercent: "0" })).toThrow();
    expect(() => calculateOrderLine({ quantity: "1", unitPrice: "1", discountPercent: "101", taxPercent: "0" })).toThrow();
  });
});
