import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { once } from "node:events";
import test from "node:test";
import type { Server } from "node:http";
import { QueryClient } from "@tanstack/react-query";
import { fetchPracticalOffers, practicalFeedPaths } from "../../../burkinawatch-mobile/lib/practicalData";
import {
  createPracticalOfferTestApp,
} from "../../../api-server/src/routes/practicalOfferTestSupport";
import type {
  PracticalOfferRouteDependencies,
} from "../../../api-server/src/routes/practicalOfferRoutes";
import type { InsertOffer, Offer } from "@workspace/db";

test("une nouvelle offre soumise sur le Web apparaît après actualisation mobile et reste en cache hors ligne", async () => {
  const webPublisher = readFileSync(new URL("../pages/PublierOffre.tsx", import.meta.url), "utf8");
  assert.match(webPublisher, /apiRequest\("POST", "\/api\/pratique\/offers"/);

  const offers: Array<Offer & { placeName?: string | null }> = [];
  let nextId = 1;
  const summary = {
    confirm: 0,
    report: 0,
    contest: 0,
    currentAction: null,
    state: "unknown" as const,
  };

  const dependencies: PracticalOfferRouteDependencies = {
    storage: {
      getOffers: async () => [...offers],
      getOffer: async (id) => offers.find((offer) => offer.id === id),
      createOffer: async (input: InsertOffer & { sourceUserId?: string | null }) => {
        const created = {
          id: `web-offer-${nextId++}`,
          title: input.title,
          description: input.description,
          category: input.category,
          placeId: input.placeId ?? null,
          sourceUserId: input.sourceUserId ?? null,
          sourceType: input.sourceType ?? "USER",
          sourceName: input.sourceName ?? null,
          price: input.price ?? null,
          currency: input.currency ?? "XOF",
          zone: input.zone ?? null,
          publishedAt: new Date(),
          startsAt: input.startsAt ?? null,
          endsAt: input.endsAt ?? null,
          availability: input.availability ?? null,
          phone: input.phone ?? null,
          whatsapp: input.whatsapp ?? null,
          sourceUrl: input.sourceUrl ?? null,
          mediaUrl: input.mediaUrl ?? null,
          collectedAt: new Date(),
          status: input.status ?? "PENDING",
          confidenceScore: "0.35",
          createdAt: new Date(),
          updatedAt: new Date(),
          placeName: null,
        } satisfies Offer & { placeName: null };
        offers.unshift(created);
        return created;
      },
      getUser: async () => ({ firstName: "Awa", lastName: "Compaoré" }) as Awaited<
        ReturnType<PracticalOfferRouteDependencies["storage"]["getUser"]>
      >,
      getPracticalConfirmationSummary: async () => summary,
    },
    getPlaceById: async () => null,
    isAuthenticated: (req, _res, next) => {
      (req as typeof req & { user?: { claims: { sub: string } } }).user = {
        claims: { sub: "web-user-1" },
      };
      next();
    },
    mutationLimiter: (_req, _res, next) => next(),
  };

  const app = createPracticalOfferTestApp(dependencies);
  const server: Server = app.listen(0, "127.0.0.1");
  await once(server, "listening");

  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const feedPaths = practicalFeedPaths("");
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const queryKey = ["mobile-pratique-offers", feedPaths.offers];
  let networkAvailable = true;

  const mobileRequest = async (path: string): Promise<unknown> => {
    assert.equal(path, "/pratique/offers?limit=24");
    if (!networkAvailable) throw new Error("Network request failed");

    const response = await fetch(`${baseUrl}/api${path}`);
    if (!response.ok) throw new Error(`API ${response.status}`);
    return response.json();
  };

  const refreshMobileOffers = () => fetchPracticalOffers(mobileRequest, feedPaths.offers);

  try {
    const firstLoad = await queryClient.fetchQuery({
      queryKey,
      queryFn: refreshMobileOffers,
      staleTime: 60_000,
    });
    assert.deepEqual(firstLoad, []);

    const webResponse = await fetch(`${baseUrl}/api/pratique/offers`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Eau potable secteur 15",
        description: "Livraison disponible cette semaine",
        category: "services",
        zone: "Ouagadougou",
      }),
    });
    assert.equal(webResponse.status, 201);
    const submitted = await webResponse.json() as Offer;
    assert.equal(submitted.status, "PENDING");
    assert.equal(submitted.sourceName, "Awa Compaoré");

    const refreshed = await queryClient.fetchQuery({
      queryKey,
      queryFn: refreshMobileOffers,
      staleTime: 0,
    });
    assert.equal(refreshed.length, 1);
    assert.equal(refreshed[0]?.id, submitted.id);
    assert.equal(refreshed[0]?.title, "Eau potable secteur 15");
    assert.equal(refreshed[0]?.status, "PENDING");

    networkAvailable = false;
    await assert.rejects(
      queryClient.fetchQuery({
        queryKey,
        queryFn: refreshMobileOffers,
        staleTime: 0,
      }),
      /Network request failed/,
    );
    assert.deepEqual(queryClient.getQueryData(queryKey), refreshed);
    assert.equal(queryClient.getQueryState(queryKey)?.status, "error");
  } finally {
    queryClient.clear();
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
