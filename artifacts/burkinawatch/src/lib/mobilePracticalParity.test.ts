import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  fetchPracticalPlacesWithFallback,
  formatPracticalCacheDate,
  filterPracticalOffers,
  filterPracticalSignals,
  normalizePracticalOffers,
  normalizePracticalSignals,
  normalizePublicPracticalSources,
  practicalFeedPaths,
  practicalPlacesPath,
} from "../../../burkinawatch-mobile/lib/practicalData";
import { buildPracticalRoute, parsePracticalSearch } from "../../../burkinawatch-mobile/lib/practicalSearch";

const readWorkspaceFile = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

test("mobile practical feed paths match the Web query contracts", () => {
  const search = parsePracticalSearch("Je cherche une pharmacie à Ouaga").searchText;
  const paths = practicalFeedPaths(search);
  assert.equal(paths.offers, "/pratique/offers?limit=24");
  assert.equal(paths.signals, "/pratique/signals?limit=12");
  assert.equal(paths.publicSources, "/pratique/public-sources?search=ouaga");

  const web = readWorkspaceFile("../components/PratiqueExplorer.tsx");
  const server = readWorkspaceFile("../../../api-server/src/routes/routes.ts");
  const offerRoutes = readWorkspaceFile("../../../api-server/src/routes/practicalOfferRoutes.ts");
  for (const route of ["/pratique/offers", "/pratique/signals", "/pratique/public-sources"]) {
    assert.ok(web.includes(`/api${route}`), `Web should request /api${route}`);
    const routeSource = route === "/pratique/offers" ? offerRoutes : server;
    assert.ok(routeSource.includes(`app.get("/api${route}"`), `API should serve /api${route}`);
    assert.ok(paths[route.includes("offers") ? "offers" : route.includes("signals") ? "signals" : "publicSources"].startsWith(route));
  }
});

test("mobile search recognizes a nearby station request and keeps it location-aware", () => {
  const intent = parsePracticalSearch("station-service la plus proche");

  assert.equal(intent.key, "stations");
  assert.equal(intent.searchText, "");
  assert.ok(intent.filters.includes("proximity"));
  assert.match(buildPracticalRoute(intent), /nearby=1/);
});

test("shared practical categories use the same canonical places route as the Web explorer", () => {
  const web = readWorkspaceFile("../components/PratiqueExplorer.tsx");
  const server = readWorkspaceFile("../../../api-server/src/routes/routes.ts");
  const mobile = readWorkspaceFile("../../../burkinawatch-mobile/app/burkina-pratique.tsx");
  const sharedTypes = ["pharmacy", "fuel", "restaurant", "shop", "marketplace", "mobile_phone"];

  assert.match(web, /fetch\(`\/api\/places\?placeType=\$\{encodeURIComponent\(placeType\)\}`\)/);
  assert.match(server, /app\.get\("\/api\/places", async/);
  for (const type of sharedTypes) {
    assert.equal(practicalPlacesPath(type), `/places?placeType=${type}`);
    assert.ok(mobile.includes(`practicalPlacesPath('${type}')`), `Mobile should use the shared ${type} catalogue route`);
  }
});

test("mobile normalizes API arrays and endpoint-specific envelopes", () => {
  const offer = { id: "offer-1", title: "Médicaments", description: "Disponibles" };
  const signal = { id: "signal-1", titre: "Route bloquée" };
  const publicItem = {
    id: "source-1",
    title: "Publication",
    description: "Détails",
    sourceName: "Source publique",
    sourceUrl: "https://example.test/source",
    publishedAt: null,
  };

  assert.deepEqual(normalizePracticalOffers([offer]), [offer]);
  assert.deepEqual(normalizePracticalOffers({ offers: [offer] }), [offer]);
  assert.deepEqual(normalizePracticalSignals([signal]), [signal]);
  assert.deepEqual(normalizePracticalSignals({ signalements: [signal] }), [signal]);
  assert.deepEqual(
    normalizePublicPracticalSources({ places: [{ id: "place-1" }], items: [publicItem], sources: [{ name: "RSS" }] }),
    { places: [{ id: "place-1" }], items: [publicItem], sources: [{ name: "RSS" }] },
  );
  assert.deepEqual(normalizePublicPracticalSources({ items: [{ title: "Incomplete" }] }).items, []);
  assert.deepEqual(normalizePublicPracticalSources(null), { places: [], items: [], sources: [] });
});

test("mobile search preserves Web filtering rules and section limits", () => {
  const offers = Array.from({ length: 8 }, (_, index) => ({
    id: index,
    title: `Pharmacie ${index}`,
    description: "Ouagadougou",
  }));
  const signals = Array.from({ length: 7 }, (_, index) => ({
    id: index,
    titre: index === 0 ? "Inondation" : "Route bloquée",
    description: "Ouagadougou",
  }));

  assert.equal(filterPracticalOffers(offers, "pharmacie Ouagadougou").length, 6);
  assert.equal(filterPracticalOffers(offers, "pharmacie absente").length, 0);
  assert.equal(filterPracticalSignals(signals, "inondation absente").length, 1);
  assert.equal(filterPracticalSignals(signals, "").length, 4);
});

test("mobile practical screens expose loading, retry, and cache-age states", () => {
  const pratique = readWorkspaceFile("../../../burkinawatch-mobile/app/burkina-pratique.tsx");
  const results = readWorkspaceFile("../../../burkinawatch-mobile/app/place-results.tsx");
  const storage = readWorkspaceFile("../../../burkinawatch-mobile/lib/storage.ts");

  assert.match(pratique, /LoadingState label="Chargement des offres/);
  assert.match(pratique, /offersQuery\.isError \? <ErrorState/);
  assert.match(pratique, /LoadingState label="Chargement des signaux/);
  assert.match(pratique, /signalsQuery\.isError \? <ErrorState/);
  assert.match(pratique, /LoadingState label="Chargement des sources publiques/);
  assert.match(pratique, /publicSourcesQuery\.isError \? <ErrorState/);
  assert.match(results, /isCachedFallback/);
  assert.match(results, /catalogue de secours enregistré le/);
  assert.match(storage, /savedAt: typeof parsed\.savedAt === 'string' \? parsed\.savedAt : null/);
});

test("place refresh prefers server data and uses the dated cache only after failure", async () => {
  let cachedWrite: unknown;
  const current = await fetchPracticalPlacesWithFallback(
    async () => [{ id: "latest" }],
    async (data) => { cachedWrite = data; },
    async () => ({ data: [{ id: "old" }], savedAt: "2026-12-15T10:30:00.000Z" }),
  );
  assert.deepEqual(current.data, [{ id: "latest" }]);
  assert.equal(current.isCachedFallback, false);
  assert.deepEqual(cachedWrite, [{ id: "latest" }]);

  const offline = await fetchPracticalPlacesWithFallback(
    async () => { throw new Error("offline"); },
    async () => {},
    async () => ({ data: [{ id: "old" }], savedAt: "2026-12-15T10:30:00.000Z" }),
  );
  assert.deepEqual(offline.data, [{ id: "old" }]);
  assert.equal(offline.isCachedFallback, true);
  assert.equal(offline.cachedAt, "2026-12-15T10:30:00.000Z");
  assert.match(formatPracticalCacheDate(offline.cachedAt), /2026/);

  await assert.rejects(
    fetchPracticalPlacesWithFallback(
      async () => { throw new Error("offline"); },
      async () => {},
      async () => null,
    ),
    /offline/,
  );
});
