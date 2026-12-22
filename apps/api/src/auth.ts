import { getAuth } from "@clerk/express";
import type { Request, Response, NextFunction } from "express";
import { env } from "./config.js";
import type { AuthContext } from "./types.js";

export function getVerifiedAuth(req: Request): AuthContext | null {
  const auth = getAuth(req);
  if (!auth.userId || !auth.orgId) return null;
  return { clerkUserId: auth.userId, clerkOrgId: auth.orgId, organizationRole: auth.orgRole ?? null };
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const auth = getVerifiedAuth(req);
  if (!auth) {
    res.status(401).json({ error: "Authentication and an active organization are required." });
    return;
  }
  res.locals.auth = auth;
  next();
}

export function clerkIsConfigured(): boolean {
  return Boolean(env.CLERK_SECRET_KEY);
}
