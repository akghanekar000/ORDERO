import { describe, expect, it } from "vitest";
import { resolveTenant } from "./tenant.js";

describe("tenant resolution", () => {
  it("only resolves a tenant when the signed organization and local user membership match", async () => {
    const repository = {
      business: {
        findUnique: async ({ where }: { where: { clerkOrgId: string } }) =>
          where.clerkOrgId === "org-a" ? { id: "business-a", status: "ACTIVE" } : null,
      },
      membership: {
        findFirst: async ({ where }: { where: { businessId: string; clerkUserId: string; active: true } }) =>
          where.businessId === "business-a" && where.clerkUserId === "user-a" ? { role: "OWNER" as const } : null,
      },
    };

    await expect(resolveTenant(repository, {
      clerkOrgId: "org-a", clerkUserId: "user-a", organizationRole: "org:admin",
    })).resolves.toMatchObject({ businessId: "business-a", clerkUserId: "user-a" });
    await expect(resolveTenant(repository, {
      clerkOrgId: "org-b", clerkUserId: "user-a", organizationRole: "org:admin",
    })).resolves.toBeNull();
    await expect(resolveTenant(repository, {
      clerkOrgId: "org-a", clerkUserId: "user-b", organizationRole: "org:member",
    })).resolves.toBeNull();
  });
});
