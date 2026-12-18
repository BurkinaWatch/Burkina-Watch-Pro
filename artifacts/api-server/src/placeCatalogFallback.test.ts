import assert from "node:assert/strict";
import test from "node:test";
import {
  CATALOG_FALLBACK_PLACE_TYPES,
  getCatalogFallbackEntries,
  mergeOsmAndCatalogPlaces,
  selectPlacesWithCatalogFallback,
} from "./placeCatalogFallback";

test("chaque catalogue local reste alimenté comme repli quand OSM est vide", () => {
  for (const placeType of CATALOG_FALLBACK_PLACE_TYPES) {
    const entries = getCatalogFallbackEntries(placeType);

    assert.ok(
      entries.length > 0,
      `Le catalogue local ${placeType} ne doit pas être vide`,
    );
    assert.deepEqual(
      selectPlacesWithCatalogFallback([], entries),
      entries,
      `Une réponse OSM vide doit conserver le catalogue ${placeType}`,
    );
  }
});

test("des données OSM disponibles restent prioritaires sans supprimer le repli", () => {
  const osmPlaces = [{ id: "osm-1" }];
  const catalogPlaces = [{ id: "local-1" }];

  assert.deepEqual(
    selectPlacesWithCatalogFallback(osmPlaces, catalogPlaces),
    osmPlaces,
  );
});

test("le catalogue de stations est complété par OSM sans doublons", () => {
  const osmPlaces = [
    { id: "osm-1", name: "Station A", latitude: "12.3714", longitude: "-1.5197" },
  ];
  const catalogPlaces = [
    { id: "local-1", name: "Station A", latitude: "12.37141", longitude: "-1.51971" },
    { id: "local-2", name: "Station B", latitude: "12.4", longitude: "-1.5" },
  ];

  assert.deepEqual(
    mergeOsmAndCatalogPlaces(osmPlaces, catalogPlaces).map((place) => place.id),
    ["osm-1", "local-2"],
  );
});