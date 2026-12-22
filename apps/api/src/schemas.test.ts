import { describe, expect, it } from "vitest";
import { orderSchema, productSchema } from "./schemas.js";

describe("API financial input validation", () => {
  it("rejects negative order quantities and tax rates over 100 percent", () => {
    const invalidOrder = orderSchema.safeParse({
      items: [{ description: "Service", quantity: "-1", unitPrice: "10" }],
    });
    const invalidProduct = productSchema.safeParse({ name: "Item", sellingPrice: "10", taxPercent: "101" });

    expect(invalidOrder.success).toBe(false);
    expect(invalidProduct.success).toBe(false);
  });
});
