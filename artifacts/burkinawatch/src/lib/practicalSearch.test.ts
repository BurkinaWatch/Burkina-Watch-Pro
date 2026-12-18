import assert from "node:assert/strict";
import test from "node:test";
import { filterPracticalPlaces, parsePracticalSearch } from "./practicalSearch";

const lapellePlaces = [
  {
    id: "coiffure",
    name: "Salon Awa",
    placeType: "shop",
    latitude: "12.3714",
    longitude: "-1.5197",
    tags: { services: "Coiffure, Tresses", keywords: "coiffeur, salon de beauté" },
  },
  {
    id: "sacs",
    name: "Atelier Wendpanga",
    placeType: "shop",
    latitude: "12.36",
    longitude: "-1.53",
    tags: { products: "Sac à dos, Modèle scolaire", keywords: "sac, cartable" },
  },
] as unknown as Parameters<typeof filterPracticalPlaces>[0];

test("une demande de coiffeur est dirigée vers les commerces et nettoyée", () => {
  const intent = parsePracticalSearch("Je cherche un coiffeur");

  assert.equal(intent.matched, true);
  assert.equal(intent.explorerType, "shop");
  assert.equal(intent.href, "/boutiques");
  assert.equal(intent.searchText, "coiffeur");
  assert.deepEqual(
    filterPracticalPlaces(lapellePlaces, intent).map((place) => place.name),
    ["Salon Awa"],
  );
});

test("une demande de sac à dos ignore les mots de liaison et retrouve le catalogue", () => {
  const intent = parsePracticalSearch("Je vais acheter un sac à dos");

  assert.equal(intent.explorerType, "shop");
  assert.equal(intent.searchText, "sac dos");
  assert.deepEqual(
    filterPracticalPlaces(lapellePlaces, intent).map((place) => place.name),
    ["Atelier Wendpanga"],
  );
});

test("une recherche de station-service proche ne traite pas les mots de liaison comme des noms", () => {
  const intent = parsePracticalSearch("station-service la plus proche");

  assert.equal(intent.key, "stations");
  assert.equal(intent.explorerType, "fuel");
  assert.equal(intent.searchText, "");
  assert.ok(intent.filters.includes("proximity"));
});

test("les stations sont triées par distance quand la position est disponible", () => {
  const stations = [
    { id: "loin", name: "Station loin", placeType: "fuel", latitude: "12.5", longitude: "-1.5" },
    { id: "proche", name: "Station proche", placeType: "fuel", latitude: "12.3714", longitude: "-1.5197" },
  ] as unknown as Parameters<typeof filterPracticalPlaces>[0];
  const intent = parsePracticalSearch("station-service la plus proche");

  assert.deepEqual(
    filterPracticalPlaces(stations, intent, { latitude: 12.3714, longitude: -1.5197 }).map((place) => place.id),
    ["proche", "loin"],
  );
});
