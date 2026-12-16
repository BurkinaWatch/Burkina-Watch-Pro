import type { Express, RequestHandler } from "express";
import { insertOfferSchema } from "@workspace/db";
import { fromZodError } from "zod-validation-error";
import type { IStorage } from "../storage";

export type PracticalOfferStorage = Pick<
  IStorage,
  "getOffers" | "getOffer" | "createOffer" | "getUser" | "getPracticalConfirmationSummary"
>;

export type PracticalOfferRouteDependencies = {
  storage: PracticalOfferStorage;
  getPlaceById: (id: string) => Promise<unknown>;
  isAuthenticated: RequestHandler;
  mutationLimiter: RequestHandler;
};

export function registerPracticalOfferRoutes(
  app: Express,
  dependencies: PracticalOfferRouteDependencies,
): void {
  const { storage } = dependencies;

  app.get("/api/pratique/offers", async (req, res) => {
    try {
      const { category, placeId, status, limit } = req.query;
      const offers = await storage.getOffers({
        category: typeof category === "string" ? category : undefined,
        placeId: typeof placeId === "string" ? placeId : undefined,
        status: typeof status === "string" ? status : undefined,
        limit: typeof limit === "string" ? Number.parseInt(limit, 10) : undefined,
      });

      const userId = (req as any).user?.claims?.sub;
      const enriched = await Promise.all(
        offers.map(async (offer) => ({
          ...offer,
          confirmations: await storage.getPracticalConfirmationSummary({ offerId: offer.id }, userId),
        })),
      );

      res.set("Cache-Control", "public, max-age=60");
      res.json(enriched);
    } catch (error) {
      console.error("Error fetching practical offers:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des offres" });
    }
  });

  app.get("/api/pratique/offers/:id", async (req, res) => {
    try {
      const offer = await storage.getOffer(req.params.id);
      if (!offer) {
        return res.status(404).json({ error: "Offre non trouvée ou expirée" });
      }

      const userId = (req as any).user?.claims?.sub;
      const confirmations = await storage.getPracticalConfirmationSummary({ offerId: offer.id }, userId);
      res.json({ ...offer, confirmations });
    } catch (error) {
      console.error("Error fetching practical offer:", error);
      res.status(500).json({ error: "Erreur lors de la récupération de l'offre" });
    }
  });

  app.post(
    "/api/pratique/offers",
    dependencies.isAuthenticated,
    dependencies.mutationLimiter,
    async (req: any, res) => {
      try {
        const body = {
          ...req.body,
          sourceType: "USER",
          status: "PENDING",
          currency: req.body.currency || "XOF",
        };
        const parsed = insertOfferSchema.safeParse(body);
        if (!parsed.success) {
          return res.status(400).json({ error: fromZodError(parsed.error).toString() });
        }

        if (parsed.data.startsAt && parsed.data.endsAt && parsed.data.endsAt <= parsed.data.startsAt) {
          return res.status(400).json({ error: "La date de fin doit être postérieure à la date de début." });
        }

        if (parsed.data.placeId) {
          const place = await dependencies.getPlaceById(parsed.data.placeId);
          if (!place) {
            return res.status(400).json({ error: "Le lieu associé n'existe plus." });
          }
        }

        const currentUser = await storage.getUser(req.user.claims.sub);
        const sourceName = parsed.data.sourceName ||
          [currentUser?.firstName, currentUser?.lastName].filter(Boolean).join(" ") ||
          "Utilisateur BurkinaWatch";

        const offer = await storage.createOffer({
          ...parsed.data,
          sourceUserId: req.user.claims.sub,
          sourceName,
        });

        const confirmations = await storage.getPracticalConfirmationSummary(
          { offerId: offer.id },
          req.user.claims.sub,
        );
        res.status(201).json({ ...offer, confirmations });
      } catch (error) {
        console.error("Error creating practical offer:", error);
        res.status(500).json({ error: "Erreur lors de la création de l'offre" });
      }
    },
  );
}
