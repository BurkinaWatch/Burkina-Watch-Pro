import type { Request, RequestHandler } from "express";
import { getAuthenticatedPrincipal } from "./authorization";

export const DEFAULT_ADMIN_EMAILS = ["sotyssi@proton.me"] as const;
export const ALLOWED_USER_ROLES = ["user", "moderateur", "admin"] as const;
export type AllowedUserRole = (typeof ALLOWED_USER_ROLES)[number];

export function normalizeAdminEmail(email: string | null | undefined): string | null {
  if (typeof email !== "string") return null;
  const normalized = email.trim().toLowerCase();
  return normalized.length > 0 ? normalized : null;
}

export function getConfiguredAdminEmails(
  envValue: string | undefined = process.env.ADMIN_EMAILS,
): Set<string> {
  const emails = new Set<string>(DEFAULT_ADMIN_EMAILS);
  if (typeof envValue === "string" && envValue.trim().length > 0) {
    for (const part of envValue.split(",")) {
      const normalized = normalizeAdminEmail(part);
      if (normalized && normalized.includes("@")) {
        emails.add(normalized);
      }
    }
  }
  return emails;
}

export function isProtectedAdminEmail(
  email: string | null | undefined,
  envValue: string | undefined = process.env.ADMIN_EMAILS,
): boolean {
  const normalized = normalizeAdminEmail(email);
  if (!normalized) return false;
  return getConfiguredAdminEmails(envValue).has(normalized);
}

export function resolveRoleForEmail(
  email: string | null | undefined,
  currentRole?: string | null,
  envValue: string | undefined = process.env.ADMIN_EMAILS,
): string {
  if (isProtectedAdminEmail(email, envValue)) {
    return "admin";
  }
  return currentRole && currentRole !== "guest" ? currentRole : "user";
}

export function canChangeUserRole(
  targetEmail: string | null | undefined,
  nextRole: string,
  envValue: string | undefined = process.env.ADMIN_EMAILS,
): { allowed: boolean; reason?: string } {
  if (!ALLOWED_USER_ROLES.includes(nextRole as AllowedUserRole)) {
    return {
      allowed: false,
      reason: "Rôle invalide. Rôles autorisés : user, moderateur, admin.",
    };
  }

  if (isProtectedAdminEmail(targetEmail, envValue) && nextRole !== "admin") {
    return {
      allowed: false,
      reason: "Impossible de rétrograder un administrateur principal protégé.",
    };
  }

  return { allowed: true };
}

export type AdminUserLookup = (userId: string) => Promise<
  | {
      id: string;
      email?: string | null;
      role?: string | null;
      isAnonymous?: boolean | null;
    }
  | undefined
>;

export function createRequireAdminMiddleware(
  lookupUser: AdminUserLookup,
  options?: {
    envValue?: string;
    promoteProtectedAdmin?: (userId: string) => Promise<void>;
  },
): RequestHandler {
  return async (req: Request, res, next) => {
    const principal = getAuthenticatedPrincipal(req);
    if (!principal) {
      return res.status(401).json({ error: "Authentification requise" });
    }

    try {
      const user = await lookupUser(principal.id);
      if (!user || user.isAnonymous) {
        return res.status(401).json({ error: "Authentification requise" });
      }

      const isProtected = isProtectedAdminEmail(user.email, options?.envValue);
      if (isProtected && user.role !== "admin" && options?.promoteProtectedAdmin) {
        await options.promoteProtectedAdmin(user.id);
      }

      if (user.role !== "admin" && !isProtected) {
        return res.status(403).json({ error: "Accès réservé aux administrateurs" });
      }

      return next();
    } catch (error) {
      console.error("[ADMIN] Authorization check failed:", error);
      return res.status(500).json({ error: "Erreur lors de la vérification des droits administrateur" });
    }
  };
}
