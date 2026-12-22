import type { MemberRole } from "@prisma/client";

export interface AuthContext {
  clerkUserId: string;
  clerkOrgId: string;
  organizationRole: string | null;
}

export interface TenantContext extends AuthContext {
  businessId: string;
  role: MemberRole;
}

declare global {
  namespace Express {
    interface Request {
      tenant?: TenantContext;
    }
  }
}
