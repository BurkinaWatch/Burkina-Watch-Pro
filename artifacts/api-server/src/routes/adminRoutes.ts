import type { Express, Request, RequestHandler } from "express";
import { z } from "zod";
import { storage } from "../storage";
import {
  ALLOWED_USER_ROLES,
  canChangeUserRole,
  createRequireAdminMiddleware,
  isProtectedAdminEmail,
} from "../adminConfig";
import { getAuthenticatedUserId } from "../authorization";
import { getPublicActiveMobileSessions } from "../mobileSessions";
import { revokeAllMobileTokensForUser } from "../replitAuth";
import { overpassService } from "../overpassService";
import { dataMigrationService } from "../dataMigrationService";

export const requireAdmin: RequestHandler = createRequireAdminMiddleware(
  (userId) => storage.getUser(userId),
  {
    promoteProtectedAdmin: async (userId) => {
      await storage.updateUserRole(userId, "admin");
    },
  },
);

export type AdminRouteDeps = {
  storage: Pick<
    typeof storage,
    | "getUser"
    | "updateUserRole"
    | "awardPointsToUser"
    | "getActiveMobileSessions"
    | "getAdminOverview"
    | "getAdminUsers"
    | "getAdminSignalements"
    | "getAdminPanicAlerts"
    | "getAdminOffers"
    | "moderateOffer"
    | "getAdminAuditLogs"
    | "getAdminModerationLogs"
    | "getSignalement"
    | "updateSignalementStatut"
    | "deleteSignalement"
    | "createCommentaire"
    | "notifySignalementOwner"
    | "logAudit"
  >;
  revokeAllMobileTokensForUser: (userId: string) => Promise<number>;
  getOperationsStatus?: () => Promise<Record<string, unknown>>;
  requireAdminMiddleware?: RequestHandler;
};

async function logAdminAudit(
  auditStore: Pick<typeof storage, "logAudit">,
  req: Request,
  payload: {
    action: string;
    resourceType: string;
    resourceId?: string;
    details?: Record<string, unknown>;
    severity?: "info" | "warning" | "critical";
  },
) {
  const actorId = getAuthenticatedUserId(req);
  try {
    await auditStore.logAudit({
      userId: actorId,
      action: payload.action,
      resourceType: payload.resourceType,
      resourceId: payload.resourceId,
      details: payload.details,
      ipAddress: req.ip,
      userAgent: req.get("user-agent") ?? undefined,
      severity: payload.severity ?? "info",
    });
  } catch (error) {
    console.error("[ADMIN][AUDIT] Failed to write audit log:", error);
  }
}

async function defaultGetOperationsStatus(): Promise<Record<string, unknown>> {
  const [placesStats, migrationStatus, stationsStats] = await Promise.all([
    overpassService.getStats().catch(() => null),
    dataMigrationService.getMigrationStatus().catch(() => null),
    import("../stationsService")
      .then(({ stationsService }) => stationsService.getStats())
      .catch(() => null),
  ]);

  return {
    places: placesStats,
    migration: migrationStatus,
    stations: stationsStats,
    checkedAt: new Date().toISOString(),
  };
}

export function registerAdminRoutes(app: Express, overrides?: Partial<AdminRouteDeps>) {
  const store = overrides?.storage ?? storage;
  const revokeSessions =
    overrides?.revokeAllMobileTokensForUser ?? revokeAllMobileTokensForUser;
  const getOperationsStatus =
    overrides?.getOperationsStatus ?? defaultGetOperationsStatus;
  const adminGuard =
    overrides?.requireAdminMiddleware ??
    createRequireAdminMiddleware((userId) => store.getUser(userId), {
      promoteProtectedAdmin: async (userId) => {
        await store.updateUserRole(userId, "admin");
      },
    });

  // ----------------------------------------
  // VUE D'ENSEMBLE & ANALYTICS
  // ----------------------------------------
  app.get("/api/admin/overview", adminGuard, async (req, res) => {
    try {
      const days = req.query.days ? Number(req.query.days) : 14;
      const overview = await store.getAdminOverview(days);
      res.setHeader("Cache-Control", "no-store");
      res.json(overview);
    } catch (error) {
      console.error("[ADMIN] Error fetching overview:", error);
      res.status(500).json({ error: "Erreur lors du chargement de la vue d'ensemble" });
    }
  });

  // ----------------------------------------
  // SIGNALEMENTS, SOS & ALERTES PANIQUE
  // ----------------------------------------
  app.get("/api/admin/signalements", adminGuard, async (req, res) => {
    try {
      const isSOSParam = req.query.isSOS;
      const isSOS =
        isSOSParam === "true" ? true : isSOSParam === "false" ? false : undefined;

      const result = await store.getAdminSignalements({
        search: typeof req.query.search === "string" ? req.query.search : undefined,
        statut: typeof req.query.statut === "string" ? req.query.statut : undefined,
        categorie: typeof req.query.categorie === "string" ? req.query.categorie : undefined,
        isSOS,
        limit: req.query.limit ? Number(req.query.limit) : 50,
        offset: req.query.offset ? Number(req.query.offset) : 0,
      });

      res.setHeader("Cache-Control", "no-store");
      res.json(result);
    } catch (error) {
      console.error("[ADMIN] Error listing signalements:", error);
      res.status(500).json({ error: "Erreur lors du chargement des signalements" });
    }
  });

  app.patch("/api/admin/signalements/:id/statut", adminGuard, async (req, res) => {
    const schema = z.object({
      statut: z.enum(["en_attente", "en_cours", "resolu", "rejete"]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Statut invalide" });
    }

    try {
      const signalementId = String(req.params.id);
      const existing = await store.getSignalement(signalementId);
      if (!existing) {
        return res.status(404).json({ error: "Signalement non trouvé" });
      }

      const updated = await store.updateSignalementStatut(signalementId, parsed.data.statut);
      if (!updated) {
        return res.status(404).json({ error: "Signalement non trouvé" });
      }

      const statusMessages: Record<string, string> = {
        en_attente: "Votre signalement est en attente de traitement.",
        en_cours: "Votre signalement est en cours de traitement par l'équipe BurkinaWatch.",
        resolu:
          updated.categorie === "personne_recherchee"
            ? "La personne recherchée a été marquée comme retrouvée."
            : "Votre signalement a été marqué comme résolu.",
        rejete: "Votre signalement a été rejeté par l'administration.",
      };

      await store
        .notifySignalementOwner(
          signalementId,
          parsed.data.statut === "resolu" ? "resolu" : "info",
          "Mise à jour du statut",
          statusMessages[parsed.data.statut] || "Le statut de votre signalement a été mis à jour.",
        )
        .catch((err) => console.error("[ADMIN] Notification owner error:", err));

      await logAdminAudit(store, req, {
        action: "ADMIN_UPDATE_SIGNALEMENT_STATUS",
        resourceType: "signalement",
        resourceId: updated.id,
        details: {
          previousStatus: existing.statut,
          newStatus: parsed.data.statut,
          titre: existing.titre,
        },
        severity: "info",
      });

      res.json(updated);
    } catch (error) {
      console.error("[ADMIN] Error updating signalement status:", error);
      res.status(500).json({ error: "Erreur lors de la mise à jour du statut" });
    }
  });

  app.post("/api/admin/signalements/:id/respond", adminGuard, async (req, res) => {
    const schema = z.object({
      message: z.string().trim().min(2, "La réponse doit contenir au moins 2 caractères").max(2000),
      nextStatus: z.enum(["en_attente", "en_cours", "resolu", "rejete"]).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Message de réponse officielle invalide" });
    }

    try {
      const existing = await store.getSignalement(String(req.params.id));
      if (!existing) {
        return res.status(404).json({ error: "Signalement non trouvé" });
      }

      const actorId = getAuthenticatedUserId(req)!;
      const officialContent = `[Réponse officielle BurkinaWatch]\n${parsed.data.message}`;
      const comment = await store.createCommentaire({
        signalementId: existing.id,
        userId: actorId,
        contenu: officialContent,
      });

      let updatedSignalement = existing;
      if (parsed.data.nextStatus && parsed.data.nextStatus !== existing.statut) {
        const updated = await store.updateSignalementStatut(existing.id, parsed.data.nextStatus);
        if (updated) updatedSignalement = updated;
      }

      await store
        .notifySignalementOwner(
          existing.id,
          parsed.data.nextStatus === "resolu" ? "resolu" : "info",
          "Réponse officielle de BurkinaWatch",
          parsed.data.message,
        )
        .catch((err) => console.error("[ADMIN] Official response notify error:", err));

      await logAdminAudit(store, req, {
        action: "ADMIN_OFFICIAL_RESPONSE",
        resourceType: "signalement",
        resourceId: existing.id,
        details: {
          commentId: comment.id,
          nextStatus: parsed.data.nextStatus ?? existing.statut,
          excerpt: parsed.data.message.slice(0, 160),
        },
        severity: "info",
      });

      res.status(201).json({ comment, signalement: updatedSignalement });
    } catch (error) {
      console.error("[ADMIN] Error posting official response:", error);
      res.status(500).json({ error: "Erreur lors de l'envoi de la réponse officielle" });
    }
  });

  app.delete("/api/admin/signalements/:id", adminGuard, async (req, res) => {
    try {
      const signalementId = String(req.params.id);
      const existing = await store.getSignalement(signalementId);
      if (!existing) {
        return res.status(404).json({ error: "Signalement non trouvé" });
      }

      const deleted = await store.deleteSignalement(signalementId);
      if (!deleted) {
        return res.status(404).json({ error: "Signalement non trouvé" });
      }

      await logAdminAudit(store, req, {
        action: "ADMIN_DELETE_SIGNALEMENT",
        resourceType: "signalement",
        resourceId: signalementId,
        details: {
          titre: existing.titre,
          categorie: existing.categorie,
          isSOS: existing.isSOS,
        },
        severity: "warning",
      });

      res.json({ success: true, message: "Signalement supprimé" });
    } catch (error) {
      console.error("[ADMIN] Error deleting signalement:", error);
      res.status(500).json({ error: "Erreur lors de la suppression du signalement" });
    }
  });

  app.get("/api/admin/panic-alerts", adminGuard, async (req, res) => {
    try {
      const limit = req.query.limit ? Number(req.query.limit) : 50;
      const alerts = await store.getAdminPanicAlerts(limit);
      res.setHeader("Cache-Control", "no-store");
      res.json({ alerts });
    } catch (error) {
      console.error("[ADMIN] Error fetching panic alerts:", error);
      res.status(500).json({ error: "Erreur lors du chargement des alertes panique" });
    }
  });

  // ----------------------------------------
  // UTILISATEURS, RÔLES & SESSIONS MOBILES
  // ----------------------------------------
  app.get("/api/admin/users", adminGuard, async (req, res) => {
    try {
      const result = await store.getAdminUsers({
        search: typeof req.query.search === "string" ? req.query.search : undefined,
        role: typeof req.query.role === "string" ? req.query.role : undefined,
        limit: req.query.limit ? Number(req.query.limit) : 50,
        offset: req.query.offset ? Number(req.query.offset) : 0,
      });
      res.setHeader("Cache-Control", "no-store");
      res.json(result);
    } catch (error) {
      console.error("[ADMIN] Error listing users:", error);
      res.status(500).json({ error: "Erreur lors du chargement des utilisateurs" });
    }
  });

  app.patch("/api/admin/users/:userId/role", adminGuard, async (req, res) => {
    const schema = z.object({
      role: z.enum(ALLOWED_USER_ROLES),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Rôle invalide. Valeurs autorisées : user, moderateur, admin.",
      });
    }

    try {
      const targetUser = await store.getUser(String(req.params.userId));
      if (!targetUser) {
        return res.status(404).json({ error: "Utilisateur non trouvé" });
      }

      const roleCheck = canChangeUserRole(targetUser.email, parsed.data.role);
      if (!roleCheck.allowed) {
        return res.status(403).json({ error: roleCheck.reason });
      }

      const actorId = getAuthenticatedUserId(req);
      if (actorId === targetUser.id && parsed.data.role !== "admin") {
        return res.status(400).json({
          error: "Vous ne pouvez pas retirer votre propre rôle administrateur.",
        });
      }

      const updated = await store.updateUserRole(targetUser.id, parsed.data.role);
      if (!updated) {
        return res.status(404).json({ error: "Utilisateur non trouvé" });
      }

      await logAdminAudit(store, req, {
        action: "ADMIN_UPDATE_USER_ROLE",
        resourceType: "user",
        resourceId: targetUser.id,
        details: {
          targetEmail: targetUser.email,
          previousRole: targetUser.role,
          newRole: parsed.data.role,
        },
        severity: "warning",
      });

      res.json({
        id: updated.id,
        email: updated.email,
        role: updated.role,
        isProtectedAdmin: isProtectedAdminEmail(updated.email),
      });
    } catch (error) {
      console.error("[ADMIN] Error updating user role:", error);
      res.status(500).json({ error: "Erreur lors de la mise à jour du rôle" });
    }
  });

  app.post("/api/admin/users/:userId/award-points", adminGuard, async (req, res) => {
    const schema = z.object({
      points: z.coerce.number().int().min(1).max(1000),
      reason: z.string().trim().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Le nombre de points doit être un entier entre 1 et 1000.",
      });
    }

    try {
      const targetUser = await store.getUser(String(req.params.userId));
      if (!targetUser) {
        return res.status(404).json({ error: "Utilisateur non trouvé" });
      }

      const result = await store.awardPointsToUser(targetUser.id, parsed.data.points);

      await logAdminAudit(store, req, {
        action: "ADMIN_AWARD_POINTS",
        resourceType: "user",
        resourceId: targetUser.id,
        details: {
          targetEmail: targetUser.email,
          points: parsed.data.points,
          reason: parsed.data.reason || null,
          newLevel: result.newLevel,
        },
        severity: "info",
      });

      res.json(result);
    } catch (error) {
      console.error("[ADMIN] Error awarding points:", error);
      res.status(500).json({ error: "Erreur lors de l'attribution des points" });
    }
  });

  app.get("/api/admin/users/:userId/mobile-sessions", adminGuard, async (req, res) => {
    try {
      const targetUser = await store.getUser(String(req.params.userId));
      if (!targetUser) {
        return res.status(404).json({ error: "Utilisateur non trouvé" });
      }

      const sessions = await store.getActiveMobileSessions(targetUser.id);
      res.setHeader("Cache-Control", "no-store");
      res.json({ sessions: getPublicActiveMobileSessions(sessions) });
    } catch (error) {
      console.error("[ADMIN] Error listing user mobile sessions:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des sessions mobiles" });
    }
  });

  app.post("/api/admin/users/:userId/revoke-mobile-sessions", adminGuard, async (req, res) => {
    try {
      const targetUser = await store.getUser(String(req.params.userId));
      if (!targetUser) {
        return res.status(404).json({ error: "Utilisateur non trouvé" });
      }

      const revokedCount = await revokeSessions(targetUser.id);

      await logAdminAudit(store, req, {
        action: "ADMIN_REVOKE_MOBILE_SESSIONS",
        resourceType: "user",
        resourceId: targetUser.id,
        details: {
          targetEmail: targetUser.email,
          revokedCount,
        },
        severity: "warning",
      });

      res.json({
        success: true,
        revokedCount,
        message: `${revokedCount} session(s) mobile(s) révoquée(s).`,
      });
    } catch (error) {
      console.error("[ADMIN] Error revoking mobile sessions:", error);
      res.status(500).json({ error: "Erreur lors de la révocation des sessions mobiles" });
    }
  });

  // ----------------------------------------
  // MODÉRATION DES OFFRES PRATIQUES
  // ----------------------------------------
  app.get("/api/admin/offers", adminGuard, async (req, res) => {
    try {
      const offers = await store.getAdminOffers({
        status: typeof req.query.status === "string" ? req.query.status : "ALL",
        search: typeof req.query.search === "string" ? req.query.search : undefined,
        limit: req.query.limit ? Number(req.query.limit) : 100,
      });
      res.setHeader("Cache-Control", "no-store");
      res.json({ offers });
    } catch (error) {
      console.error("[ADMIN] Error listing offers:", error);
      res.status(500).json({ error: "Erreur lors du chargement des offres pratiques" });
    }
  });

  app.patch("/api/admin/offers/:offerId/moderation", adminGuard, async (req, res) => {
    const schema = z.object({
      status: z.enum(["APPROVED", "REJECTED", "PENDING"]),
      note: z.string().trim().max(500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Statut de modération invalide" });
    }

    try {
      const updated = await store.moderateOffer(String(req.params.offerId), parsed.data.status);
      if (!updated) {
        return res.status(404).json({ error: "Offre pratique introuvable" });
      }

      await logAdminAudit(store, req, {
        action: "ADMIN_MODERATE_OFFER",
        resourceType: "offer",
        resourceId: updated.id,
        details: {
          title: updated.title,
          status: parsed.data.status,
          note: parsed.data.note || null,
        },
        severity: "info",
      });

      res.json(updated);
    } catch (error) {
      console.error("[ADMIN] Error moderating offer:", error);
      res.status(500).json({ error: "Erreur lors de la modération de l'offre" });
    }
  });

  // ----------------------------------------
  // JOURNAUX D'AUDIT & MODÉRATION
  // ----------------------------------------
  app.get("/api/admin/audit-logs", adminGuard, async (req, res) => {
    try {
      const result = await store.getAdminAuditLogs({
        action: typeof req.query.action === "string" ? req.query.action : undefined,
        severity: typeof req.query.severity === "string" ? req.query.severity : undefined,
        resourceType: typeof req.query.resourceType === "string" ? req.query.resourceType : undefined,
        search: typeof req.query.search === "string" ? req.query.search : undefined,
        limit: req.query.limit ? Number(req.query.limit) : 50,
        offset: req.query.offset ? Number(req.query.offset) : 0,
      });
      res.setHeader("Cache-Control", "no-store");
      res.json(result);
    } catch (error) {
      console.error("[ADMIN] Error listing audit logs:", error);
      res.status(500).json({ error: "Erreur lors du chargement des journaux d'audit" });
    }
  });

  app.get("/api/admin/moderation-logs", adminGuard, async (req, res) => {
    try {
      const result = await store.getAdminModerationLogs({
        severity: typeof req.query.severity === "string" ? req.query.severity : undefined,
        contentType: typeof req.query.contentType === "string" ? req.query.contentType : undefined,
        search: typeof req.query.search === "string" ? req.query.search : undefined,
        limit: req.query.limit ? Number(req.query.limit) : 50,
        offset: req.query.offset ? Number(req.query.offset) : 0,
      });
      res.setHeader("Cache-Control", "no-store");
      res.json(result);
    } catch (error) {
      console.error("[ADMIN] Error listing moderation logs:", error);
      res.status(500).json({ error: "Erreur lors du chargement des journaux de modération" });
    }
  });

  // ----------------------------------------
  // STATUT DES OPÉRATIONS & SYNCHRONISATIONS
  // ----------------------------------------
  app.get("/api/admin/operations/status", adminGuard, async (_req, res) => {
    try {
      const status = await getOperationsStatus();
      res.setHeader("Cache-Control", "no-store");
      res.json(status);
    } catch (error) {
      console.error("[ADMIN] Error fetching operations status:", error);
      res.status(500).json({ error: "Erreur lors de la récupération de l'état des opérations" });
    }
  });
}
