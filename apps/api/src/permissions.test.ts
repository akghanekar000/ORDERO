import { describe, expect, it } from "vitest";
import { hasPermission } from "./permissions.js";

describe("role permissions", () => {
  it("grants owners management rights while restricting staff", () => {
    expect(hasPermission("OWNER", "business", "manage")).toBe(true);
    expect(hasPermission("STAFF", "business", "manage")).toBe(false);
    expect(hasPermission("SALES", "business", "view")).toBe(true);
    expect(hasPermission("STAFF", "orders", "create")).toBe(true);
    expect(hasPermission("ACCOUNTANT", "orders", "create")).toBe(false);
  });
});
