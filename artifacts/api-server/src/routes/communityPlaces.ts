import type { Express, RequestHandler } from "express";
import { and, desc, eq, gte, ilike, inArray, lte, or } from "drizzle-orm";
import { z } from "zod/v4";
import { db } from "../db";
import { storage } from "../storage";
import { getAuthenticatedUserId } from "../authorization";
import { communityPlaceSubmissions, places } from "@workspace/db";
import {
  calculateDuplicateScore,
  communityPlaceSubmissionInputSchema,
  placeNameSimilarity,
} from "../communityPlaceRules";

interface CommunityPlaceRouteDependencies {
  isAuthenticated: RequestHandler;
  requireAdmin: RequestHandler;
  submissionLimiter: RequestHandler;
}

const duplicateSearchSchema = z.object({
  name: z.string().trim().min(2).max(160),
  placeType: z.string().trim().min(2).max(80),
  ville: z.string().trim().max(120).optional(),
  telephone: z.string().trim().max(40).optional(),
  latitude: z.coerce.number().finite().min(9.4).max(15.1).optional(),
  longitude: z.coerce.number().finite().min(-5.5).max(2.4).optional(),
}).superRefine((value, context) => {
  if ((value.latitude == null) !== (value.longitude == null)) {
    context.addIssue({ code: "custom", message: "La latitude et la longitude sont requises ensemble." });
  }
});

const mapBoundsSchema = z.object({
  south: z.coerce.number().finite().min(-90).max(90),
  west: z.coerce.number().finite().min(-180).max(180),
  north: z.coerce.number().finite().min(-90).max(90),
  east: z.coerce.number().finite().min(-180).max(180),
}).refine((bounds) => bounds.south < bounds.north && bounds.west <= bounds.east, {
  message: "Les limites de la carte sont invalides.",
});

const moderationInputSchema = z.object({
  status: z.enum(["NEEDS_INFO", "REJECTED", "PUBLISHED"]),
  reviewNote: z.string().trim().max(1000).nullable().optional(),
}).superRefine((value, context) => {
  if (value.status === "NEEDS_INFO" && !value.reviewNote?.trim()) {
    context.addIssue({
      code: "custom",
      message: "Une précision est nécessaire pour demander des informations.",
      path: ["reviewNote"],
    });
  }
});

type PlaceDuplicate = {
  id: string;
  name: string;
  placeType: string;
  address: string | null;
  quartier: string | null;
  ville: string | null;
  latitude: string;
  longitude: string;
  source: string;
};

function toSubmissionResponse(submission: typeof communityPlaceSubmissions.$inferSelect) {
  return {
    id: submission.id,
    userId: submission.userId,
    isOwner: submission.isOwner,
    placeType: submission.placeType,
    name: submission.name,
    description: submission.description,
    address: submission.address,
    ville: submission.ville,
    quartier: submission.quartier,
    region: submission.region,
    latitude: submission.latitude,
    longitude: submission.longitude,
    telephone: submission.telephone,
    whatsapp: submission.whatsapp,
    facebookUrl: submission.facebookUrl,
    website: submission.website,
    email: submission.email,
    imageUrl: submission.imageUrl,
    horaires: submission.horaires,
    services: submission.services,
    practicalInfo: submission.practicalInfo,
    status: submission.status,
    reviewNote: submission.reviewNote,
    reviewedBy: submission.reviewedBy,
    reviewedAt: submission.reviewedAt,
    publishedPlaceId: submission.publishedPlaceId,
    createdAt: submission.createdAt,
    updatedAt: submission.updatedAt,
  };
}

async function findNearbyCandidates(input: z.infer<typeof duplicateSearchSchema>) {
  const conditions = [eq(places.placeType, input.placeType)];
  if (input.ville) {
    conditions.push(ilike(places.ville, input.ville));
  }
  if (input.telephone) {
    const normalizedPhone = input.telephone.replace(/\D/g, "");
    if (normalizedPhone.length >= 6) {
      conditions.push(or(
        ilike(places.telephone, `%${input.telephone}%`),
        ilike(places.telephone, `%${normalizedPhone}%`),
      )!);
    }
  }

  const candidates = await db.select({
    id: places.id,
    name: places.name,
    placeType: places.placeType,
    address: places.address,
    quartier: places.quartier,
    ville: places.ville,
    latitude: places.latitude,
    longitude: places.longitude,
    telephone: places.telephone,
    source: places.source,
  }).from(places)
    .where(and(...conditions))
    .orderBy(desc(places.updatedAt))
    .limit(500);

  return candidates.map((candidate) => ({
    candidate,
    score: calculateDuplicateScore(input, candidate),
  }));
}

function recordAudit(
  req: any,
  input: {
    userId: string;
    action: string;
    resourceType: string;
    resourceId: string;
    details: Record<string, unknown>;
  },
) {
  void storage.logAudit({
    ...input,
    ipAddress: req.ip,
    userAgent: req.get("user-agent"),
    severity: "info",
  }).catch((error) => {
    req.log?.error({ err: error, action: input.action }, "Community place audit log failed");
  });
}

export function registerCommunityPlaceRoutes(
  app: Express,
  dependencies: CommunityPlaceRouteDependencies,
): void {
  app.post(
    "/api/community-places",
    dependencies.isAuthenticated,
    dependencies.submissionLimiter,
    async (req: any, res): Promise<void> => {
      const parsed = communityPlaceSubmissionInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || "Informations de lieu invalides." });
        return;
      }

      const userId = getAuthenticatedUserId(req);
      if (!userId) {
        res.status(401).json({ error: "Authentification requise." });
        return;
      }

      try {
        const user = await storage.getUser(userId);
        if (!user || user.isAnonymous || user.role === "guest") {
          res.status(403).json({ error: "Connectez-vous avec un compte pour proposer un établissement." });
          return;
        }

        const input = parsed.data;
        const duplicates = await findNearbyCandidates({
          name: input.name,
          placeType: input.placeType,
          ville: input.ville || undefined,
          telephone: input.telephone || undefined,
          latitude: input.latitude ?? undefined,
          longitude: input.longitude ?? undefined,
        });
        const exactDuplicate = duplicates.find(({ candidate }) => (
          placeNameSimilarity(input.name, candidate.name) >= 0.99 &&
          (!input.ville || !candidate.ville || input.ville.localeCompare(candidate.ville, "fr", { sensitivity: "base" }) === 0)
        ));
        if (exactDuplicate) {
          res.status(409).json({
            error: "Un établissement très similaire existe déjà. Consultez sa fiche ou proposez une correction.",
            duplicatePlaceId: exactDuplicate.candidate.id,
          });
          return;
        }

        const [submission] = await db.insert(communityPlaceSubmissions).values({
          userId,
          isOwner: input.isOwner,
          placeType: input.placeType,
          name: input.name,
          description: input.description || null,
          address: input.address || null,
          ville: input.ville || null,
          quartier: input.quartier || null,
          region: input.region || null,
          latitude: input.latitude == null ? null : String(input.latitude),
          longitude: input.longitude == null ? null : String(input.longitude),
          telephone: input.telephone || null,
          whatsapp: input.whatsapp || null,
          facebookUrl: input.facebookUrl || null,
          website: input.website || null,
          email: input.email || null,
          imageUrl: input.imageUrl || null,
          horaires: input.horaires || null,
          services: input.services || null,
          practicalInfo: input.practicalInfo || null,
        }).returning();

        recordAudit(req, {
          userId,
          action: "CREATE_COMMUNITY_PLACE_SUBMISSION",
          resourceType: "community_place_submission",
          resourceId: submission.id,
          details: { placeType: submission.placeType, hasCoordinates: Boolean(submission.latitude && submission.longitude) },
        });
        res.status(201).json(toSubmissionResponse(submission));
      } catch (error) {
        req.log?.error({ err: error }, "Could not create community place submission");
        res.status(500).json({ error: "Impossible d'enregistrer la proposition pour le moment." });
      }
    },
  );

  app.patch("/api/community-places/:id", dependencies.isAuthenticated, dependencies.submissionLimiter, async (req: any, res): Promise<void> => {
    const parsed = communityPlaceSubmissionInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Informations de lieu invalides." });
      return;
    }

    const userId = getAuthenticatedUserId(req);
    if (!userId) {
      res.status(401).json({ error: "Authentification requise." });
      return;
    }

    try {
      const user = await storage.getUser(userId);
      if (!user || user.isAnonymous || user.role === "guest") {
        res.status(403).json({ error: "Un compte membre est requis pour modifier cette proposition." });
        return;
      }

      const [existing] = await db.select().from(communityPlaceSubmissions)
        .where(and(
          eq(communityPlaceSubmissions.id, req.params.id),
          eq(communityPlaceSubmissions.userId, userId),
        ))
        .limit(1);
      if (!existing) {
        res.status(404).json({ error: "Proposition introuvable." });
        return;
      }
      if (!["PENDING", "NEEDS_INFO"].includes(existing.status)) {
        res.status(409).json({ error: "Cette proposition n'est plus modifiable." });
        return;
      }

      const input = parsed.data;
      const [updated] = await db.update(communityPlaceSubmissions).set({
        isOwner: input.isOwner,
        placeType: input.placeType,
        name: input.name,
        description: input.description || null,
        address: input.address || null,
        ville: input.ville || null,
        quartier: input.quartier || null,
        region: input.region || null,
        latitude: input.latitude == null ? null : String(input.latitude),
        longitude: input.longitude == null ? null : String(input.longitude),
        telephone: input.telephone || null,
        whatsapp: input.whatsapp || null,
        facebookUrl: input.facebookUrl || null,
        website: input.website || null,
        email: input.email || null,
        imageUrl: input.imageUrl || null,
        horaires: input.horaires || null,
        services: input.services || null,
        practicalInfo: input.practicalInfo || null,
        status: "PENDING",
        reviewNote: null,
        reviewedBy: null,
        reviewedAt: null,
        updatedAt: new Date(),
      }).where(and(
        eq(communityPlaceSubmissions.id, req.params.id),
        eq(communityPlaceSubmissions.userId, userId),
        inArray(communityPlaceSubmissions.status, ["PENDING", "NEEDS_INFO"]),
      )).returning();

      if (!updated) {
        res.status(409).json({ error: "Cette proposition vient d'être traitée et n'est plus modifiable." });
        return;
      }

      recordAudit(req, {
        userId,
        action: "UPDATE_COMMUNITY_PLACE_SUBMISSION",
        resourceType: "community_place_submission",
        resourceId: updated.id,
        details: { placeType: updated.placeType, hasCoordinates: Boolean(updated.latitude && updated.longitude) },
      });
      res.set("Cache-Control", "no-store").json(toSubmissionResponse(updated));
    } catch (error) {
      req.log?.error({ err: error }, "Could not update community place submission");
      res.status(500).json({ error: "Impossible de modifier la proposition pour le moment." });
    }
  });

  app.get("/api/community-places/mine", dependencies.isAuthenticated, async (req: any, res): Promise<void> => {
    const userId = getAuthenticatedUserId(req);
    if (!userId) {
      res.status(401).json({ error: "Authentification requise." });
      return;
    }
    const submissions = await db.select().from(communityPlaceSubmissions)
      .where(eq(communityPlaceSubmissions.userId, userId))
      .orderBy(desc(communityPlaceSubmissions.createdAt))
      .limit(50);
    res.set("Cache-Control", "no-store").json(submissions.map(toSubmissionResponse));
  });

  app.get("/api/community-places/duplicates", async (req, res): Promise<void> => {
    const parsed = duplicateSearchSchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: "Recherche de doublons invalide." });
      return;
    }

    try {
      const candidates = await findNearbyCandidates(parsed.data);
      const matches: PlaceDuplicate[] = candidates
        .filter(({ score }) => score >= 0.3)
        .sort((a, b) => b.score - a.score)
        .slice(0, 6)
        .map(({ candidate }) => ({
          id: candidate.id,
          name: candidate.name,
          placeType: candidate.placeType,
          address: candidate.address,
          quartier: candidate.quartier,
          ville: candidate.ville,
          latitude: candidate.latitude,
          longitude: candidate.longitude,
          source: candidate.source,
        }));
      res.set("Cache-Control", "no-store").json(matches);
    } catch (error) {
      req.log?.error({ err: error }, "Could not find community place duplicates");
      res.status(500).json({ error: "La vérification des doublons est momentanément indisponible." });
    }
  });

  app.get("/api/community-places/map", async (req, res): Promise<void> => {
    const parsed = mapBoundsSchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: "Zone de carte invalide." });
      return;
    }
    const bounds = parsed.data;

    try {
      const results = await db.select({
        id: places.id,
        title: places.name,
        placeType: places.placeType,
        lat: places.latitude,
        lng: places.longitude,
        address: places.address,
        quartier: places.quartier,
        ville: places.ville,
      }).from(places)
        .where(and(
          eq(places.source, "COMMUNAUTE"),
          gte(places.latitude, String(bounds.south)),
          lte(places.latitude, String(bounds.north)),
          gte(places.longitude, String(bounds.west)),
          lte(places.longitude, String(bounds.east)),
        ))
        .orderBy(desc(places.updatedAt))
        .limit(500);

      res.set("Cache-Control", "public, max-age=30").json(results.map((place) => ({
        id: place.id,
        title: place.title,
        placeType: place.placeType,
        lat: Number(place.lat),
        lng: Number(place.lng),
        address: [place.address, place.quartier, place.ville].filter(Boolean).join(", ") || null,
        source: "COMMUNAUTE",
      })));
    } catch (error) {
      req.log?.error({ err: error }, "Could not load community places for map");
      res.status(500).json({ error: "Impossible de charger les établissements de la carte." });
    }
  });

  app.get(
    "/api/admin/community-places",
    dependencies.requireAdmin,
    async (req, res): Promise<void> => {
      const statusSchema = z.enum(["PENDING", "NEEDS_INFO", "REJECTED", "PUBLISHED", "ALL"]).optional();
      const parsedStatus = statusSchema.safeParse(req.query.status);
      if (!parsedStatus.success) {
        res.status(400).json({ error: "Filtre de modération invalide." });
        return;
      }

      const statuses = !parsedStatus.data
        ? ["PENDING", "NEEDS_INFO"]
        : parsedStatus.data === "ALL"
          ? ["PENDING", "NEEDS_INFO", "REJECTED", "PUBLISHED"]
          : [parsedStatus.data];
      const submissions = await db.select().from(communityPlaceSubmissions)
        .where(inArray(communityPlaceSubmissions.status, statuses))
        .orderBy(desc(communityPlaceSubmissions.createdAt))
        .limit(100);
      res.set("Cache-Control", "no-store").json(submissions.map(toSubmissionResponse));
    },
  );

  app.patch(
    "/api/admin/community-places/:id",
    dependencies.requireAdmin,
    async (req: any, res): Promise<void> => {
      const parsed = moderationInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || "Décision de modération invalide." });
        return;
      }

      const moderatorId = getAuthenticatedUserId(req);
      if (!moderatorId) {
        res.status(401).json({ error: "Authentification requise." });
        return;
      }

      try {
        const result = await db.transaction(async (tx) => {
          const [submission] = await tx.select().from(communityPlaceSubmissions)
            .where(eq(communityPlaceSubmissions.id, req.params.id))
            .limit(1)
            .for("update");
          if (!submission) return { error: "NOT_FOUND" as const };
          if (!["PENDING", "NEEDS_INFO"].includes(submission.status)) {
            return { error: "ALREADY_REVIEWED" as const };
          }

          if (parsed.data.status === "PUBLISHED") {
            if (submission.latitude == null || submission.longitude == null) {
              return { error: "COORDINATES_REQUIRED" as const };
            }

            const now = new Date();
            const [publishedPlace] = await tx.insert(places).values({
              osmId: `community-${submission.id}`,
              osmType: "community",
              placeType: submission.placeType,
              name: submission.name,
              latitude: submission.latitude,
              longitude: submission.longitude,
              address: submission.address,
              quartier: submission.quartier,
              ville: submission.ville,
              region: submission.region,
              telephone: submission.telephone,
              email: submission.email,
              website: submission.website,
              horaires: submission.horaires,
              imageUrl: submission.imageUrl,
              tags: {
                description: submission.description,
                whatsapp: submission.whatsapp,
                facebookUrl: submission.facebookUrl,
                services: submission.services,
                practicalInfo: submission.practicalInfo,
                provenance: submission.isOwner ? "Fournie par le propriétaire" : "Référencée par un utilisateur",
              },
              source: "COMMUNAUTE",
              confidenceScore: "0.65",
              verificationStatus: "pending",
              lastSyncedAt: now,
            }).returning();

            const [updated] = await tx.update(communityPlaceSubmissions)
              .set({
                status: "PUBLISHED",
                reviewNote: parsed.data.reviewNote?.trim() || null,
                reviewedBy: moderatorId,
                reviewedAt: now,
                publishedPlaceId: publishedPlace.id,
                updatedAt: now,
              })
              .where(eq(communityPlaceSubmissions.id, submission.id))
              .returning();
            return { submission: updated };
          }

          const [updated] = await tx.update(communityPlaceSubmissions)
            .set({
              status: parsed.data.status,
              reviewNote: parsed.data.reviewNote?.trim() || null,
              reviewedBy: moderatorId,
              reviewedAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(communityPlaceSubmissions.id, submission.id))
            .returning();
          return { submission: updated };
        });

        if ("error" in result) {
          if (result.error === "NOT_FOUND") {
            res.status(404).json({ error: "Proposition introuvable." });
          } else if (result.error === "COORDINATES_REQUIRED") {
            res.status(400).json({ error: "Ajoutez une position GPS avant de publier cet établissement." });
          } else {
            res.status(409).json({ error: "Cette proposition a déjà été traitée." });
          }
          return;
        }

        recordAudit(req, {
          userId: moderatorId,
          action: `MODERATE_COMMUNITY_PLACE_${parsed.data.status}`,
          resourceType: "community_place_submission",
          resourceId: req.params.id,
          details: {
            status: parsed.data.status,
            publishedPlaceId: result.submission.publishedPlaceId,
            reviewNote: parsed.data.reviewNote?.trim() || null,
          },
        });
        res.json(toSubmissionResponse(result.submission));
      } catch (error) {
        req.log?.error({ err: error }, "Could not moderate community place submission");
        res.status(500).json({ error: "Impossible d'enregistrer la décision de modération." });
      }
    },
  );
}
