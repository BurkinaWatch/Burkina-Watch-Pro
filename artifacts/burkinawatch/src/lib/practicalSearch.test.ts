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
