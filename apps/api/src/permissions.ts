import type { MemberRole } from "@prisma/client";

export type Resource = "business" | "customers" | "products" | "orders" | "payments" | "dashboard";
export type Action = "view" | "create" | "edit" | "delete" | "approve" | "cancel" | "manage";

const grants: Record<MemberRole, Partial<Record<Resource, readonly Action[]>>> = {
  OWNER: {
    business: ["view", "manage"], customers: ["view", "create", "edit", "delete"],
    products: ["view", "create", "edit", "delete"], orders: ["view", "create", "edit", "delete", "approve", "cancel"],
    payments: ["view", "create", "edit"], dashboard: ["view"],
  },
  ADMIN: {
    business: ["view", "manage"], customers: ["view", "create", "edit", "delete"],
    products: ["view", "create", "edit", "delete"], orders: ["view", "create", "edit", "delete", "approve", "cancel"],
    payments: ["view", "create", "edit"], dashboard: ["view"],
  },
  MANAGER: {
    business: ["view"], customers: ["view", "create", "edit"], products: ["view", "create", "edit"],
    orders: ["view", "create", "edit", "approve", "cancel"], payments: ["view", "create"], dashboard: ["view"],
  },
  SALES: {
    business: ["view"], customers: ["view", "create", "edit"], products: ["view"], orders: ["view", "create", "edit"],
    payments: ["view"], dashboard: ["view"],
  },
  PURCHASE: { business: ["view"], products: ["view", "create", "edit"], orders: ["view", "create", "edit"], dashboard: ["view"] },
  ACCOUNTANT: { business: ["view"], customers: ["view"], orders: ["view"], payments: ["view", "create", "edit"], dashboard: ["view"] },
  WAREHOUSE: { business: ["view"], products: ["view"], orders: ["view", "edit"], dashboard: ["view"] },
  STAFF: { business: ["view"], customers: ["view"], products: ["view"], orders: ["view", "create"], dashboard: ["view"] },
};

export function hasPermission(role: MemberRole, resource: Resource, action: Action): boolean {
  return grants[role][resource]?.includes(action) ?? false;
}
