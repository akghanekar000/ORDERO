import type { MemberRole } from "@prisma/client";
import type { AuthContext, TenantContext } from "./types.js";

interface TenantRepository {
  business: {
    findUnique(args: { where: { clerkOrgId: string } }): Promise<{ id: string; status: string } | null>;
  };
  membership: {
    findFirst(args: { where: { businessId: string; clerkUserId: string; active: true } }): Promise<{ role: MemberRole } | null>;
  };
}

export async function resolveTenant(repository: TenantRepository, auth: AuthContext): Promise<TenantContext | null> {
  const business = await repository.business.findUnique({ where: { clerkOrgId: auth.clerkOrgId } });
  if (!business || business.status !== "ACTIVE") return null;
  const membership = await repository.membership.findFirst({
    where: { businessId: business.id, clerkUserId: auth.clerkUserId, active: true },
  });
  if (!membership) return null;
  return {
    businessId: business.id,
    clerkOrgId: auth.clerkOrgId,
    clerkUserId: auth.clerkUserId,
    role: membership.role,
    organizationRole: auth.organizationRole,
  };
}
