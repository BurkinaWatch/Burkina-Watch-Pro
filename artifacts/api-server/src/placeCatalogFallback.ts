import { BANQUES_DATA } from "./banquesData";
import { BOUTIQUES_DATA } from "./boutiquesData";
import { stationsService } from "./stationsService";
import { ALL_AGENCES_TELEPHONIE } from "./telephonieData";

export const CATALOG_FALLBACK_PLACE_TYPES = [
  "fuel",
  "shop",
  "mobile_phone",
  "bank",
] as const;

export type CatalogFallbackPlaceType =
  (typeof CATALOG_FALLBACK_PLACE_TYPES)[number];

export function getCatalogFallbackEntries(placeType: string): Record<string, any>[] {
  switch (placeType) {
    case "fuel":
      return stationsService.getAllStations();
    case "shop":
      return BOUTIQUES_DATA;
    case "mobile_phone":
      return ALL_AGENCES_TELEPHONIE;
    case "bank":
      return BANQUES_DATA;
    default:
      return [];
  }
}

export function selectPlacesWithCatalogFallback<OsmPlace, CatalogPlace>(
  osmPlaces: OsmPlace[],
  catalogPlaces: CatalogPlace[],
): OsmPlace[] | CatalogPlace[] {
  return osmPlaces.length > 0 ? osmPlaces : catalogPlaces;
}

type PlaceIdentity = {
  id?: unknown;
  name?: unknown;
  latitude?: unknown;
  longitude?: unknown;
};

export function mergeOsmAndCatalogPlaces<
  OsmPlace extends PlaceIdentity,
  CatalogPlace extends PlaceIdentity,
>(
  osmPlaces: OsmPlace[],
  catalogPlaces: CatalogPlace[],
): Array<OsmPlace | CatalogPlace> {
  const seen = new Set<string>();
  return [...osmPlaces, ...catalogPlaces].filter((place) => {
    const name = typeof place.name === "string"
      ? place.name.toLocaleLowerCase("fr-FR").normalize("NFD").replace(/\p{Diacritic}/gu, "").trim()
      : "";
    const latitude = Number(place.latitude);
    const longitude = Number(place.longitude);
    const identity = name && Number.isFinite(latitude) && Number.isFinite(longitude)
      ? `${name}|${latitude.toFixed(4)}|${longitude.toFixed(4)}`
      : place.id == null
        ? ""
        : `id:${String(place.id)}`;

    if (!identity) return true;
    if (seen.has(identity)) return false;
    seen.add(identity);
    return true;
  });
}