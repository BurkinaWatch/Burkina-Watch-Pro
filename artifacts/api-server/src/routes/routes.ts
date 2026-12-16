import crypto from "node:crypto";
// ============================================
// IMPORTS
// ============================================
import express, { type Express, Request, Response } from "express";
import { createServer, type Server } from "http";
import { db } from "../db";
import { eq } from "drizzle-orm";
import { storage } from "../storage";
import { 
  places,
  insertSignalementSchema, 
  insertOfferSchema,
  updateSignalementSchema, 
  insertCommentaireSchema, 
  updateUserProfileSchema, 
  insertLocationPointSchema, 
  insertEmergencyContactSchema, 
  insertChatMessageSchema,
  ouaga3dSceneTiles,
  streetviewScenes,
} from "@workspace/db";
import { fromZodError } from "zod-validation-error";
import { z } from "zod/v4";
import {
  setupAuth,
  isAuthenticated,
  issueMobileTokens,
  rotateMobileTokens,
  revokeMobileToken,
  revokeAllMobileTokensForUser,
} from "../replitAuth";
import { createMobileSessionsHandler } from "../mobileSessions";
import { csrfProtection, issueCsrfToken } from "../csrfProtection";
import { getAuthenticatedUserId } from "../authorization";
import { registerAdminRoutes, requireAdmin } from "./adminRoutes";
import { streetviewConfig } from "../streetviewConfig";
import { ImagePrivacyError } from "../imagePrivacy";
import {
  abortStreetviewMultipartUpload,
  completeStreetviewMultipartUpload,
  createStreetviewDownloadUrl,
  createStreetviewMultipartPartUrl,
  createStreetviewMultipartUpload,
  deleteStreetviewObject,
  getStreetviewStorageInfo,
  getStreetviewMultipartPartSizeBytes,
  headStreetviewObject,
  readStreetviewObject,
  streetviewStorageKey,
  streetviewThumbnailKey,
  writeStreetviewBuffer,
  writeStreetviewDataUrl,
} from "../streetviewStorage";
import {
  issueStreetviewUploadSession,
  verifyStreetviewUploadSession,
  type StreetviewUploadSession,
} from "../streetviewUploadSession";
import { getCpuPreparationArtifactKeys } from "../streetviewArtifacts";
import { OverpassService } from "../overpassService";
import { reverseGeocode } from "../geocoding";
import {
  sendAccountDeletionRequestEmail,
  sendLocationEmail,
  sendEmergencyTrackingStartEmail,
} from "../emailService";
import {
  startTrackingSignalMonitor,
  toTrackingSessionView,
} from "../trackingSignalMonitor";
import { verifySignalement } from "../aiVerification";
import { moderateContent, logModerationAction } from "../contentModeration";
import {
  accountDeletionRequestLimiter,
  signalementMutationLimiter,
  placeExperienceMutationLimiter,
  placeExperienceReadLimiter,
  surveillanceConnectionTestLimiter,
  surveillanceAgentEnrollmentLimiter,
  surveillanceAgentHeartbeatLimiter,
  surveillanceMutationLimiter,
} from "../securityHardening";
import {
  attachPlaceExperienceCandidateMedia,
  canReadPlaceExperienceCandidateMedia,
  createPlaceExperienceCandidate,
  deferPlaceExperience,
  getPlaceExperienceContext,
  getPlaceExperienceBlockReason,
  listPlaceExperienceCandidates,
  moderatePlaceExperienceCandidate,
  getOwnedCandidate,
  getPlaceExperienceCandidate,
  getOwnedVisit,
  getPlaceExperienceConfig,
  getPlaceExperienceReadiness,
  placeExperienceConsentInputSchema,
  placeExperiencePresenceInputSchema,
  placeExperienceResponseInputSchema,
  purgeExpiredPlaceExperienceData,
  readPlaceExperienceCandidateMedia,
  recordPlaceExperience,
  recordPresence,
  savePlaceExperienceConsent,
} from "../placeExperience";
import {
  insertPlaceExperienceCandidateSchema,
} from "@workspace/db";
import {
  CAMERA_AGENT_ENROLLMENT_TTL_SECONDS,
  CAMERA_AGENT_MEDIA_SESSION_TTL_SECONDS,
  getAgentStatus,
  generateAgentSecret,
  hashAgentSecret,
} from "../agentProtocol";
import { generateChatResponse, isAIAvailable } from "../aiService";
import { fetchBulletins, clearCache } from "../rssService";
import { getOfficialNews } from "../newsService";
import { CINEMAS_INFO, RECENT_FILMS } from "../cineData";
import { fetchEvents, clearEventsCache } from "../eventsService";
import { overpassService } from "../overpassService";
import { fetchPublicPracticalSources } from "../publicPracticalSources";
import {
  buildFacebookAuthorizeUrl,
  clearFacebookPostsCache,
  createFacebookOAuthState,
  disconnectFacebookPage,
  exchangeFacebookCodeAndSavePages,
  fetchConnectedFacebookPagePosts,
  getFacebookOAuthConfigStatus,
  listConnectedFacebookPages,
  removeConnectedFacebookPagesForMetaUser,
  resolveFacebookCallbackUrl,
  sanitizeReturnTo,
  verifyFacebookOAuthState,
} from "../facebookPratiqueService";
import {
  createMetaDeletionStatusToken,
  verifyMetaDeletionStatusToken,
  verifyMetaSignedRequest,
} from "../facebookDeauthorization";
import { dataMigrationService } from "../dataMigrationService";
import { BOUTIQUES_DATA } from "../boutiquesData";
import { PHARMACIES_DATA } from "../pharmaciesData";
import {
  getCatalogFallbackEntries,
  selectPlacesWithCatalogFallback,
} from "../placeCatalogFallback";
import type { Place } from "@workspace/db";
import {
  encryptCameraPassword,
  decryptCameraPassword,
  buildCameraRtspUrl,
  parseCreateSurveillanceCamera,
  parseUpdateSurveillanceCamera,
  toSurveillanceCameraDto,
} from "../surveillanceService";
import { probeRtspConnection } from "../rtspConnection";
import { validateOutboundUrl } from "../ssrfProtection";
import {
  SURVEILLANCE_NO_STORE_HEADERS,
  SurveillanceValidationError,
} from "../surveillancePreparation";
import {
  createVideoGateway,
  getViewerAccessGrant,
  readVideoGatewayConfig,
  validateViewerAccess,
  revokeViewerAccessForCamera,
  type VideoGatewayStreamStatus,
  VideoGatewayCapacityError,
  VideoGatewayAuthorizationError,
  VideoGatewayUnavailableError,
} from "../videoGateway";
import {
  getSurveillanceTestCamera,
  isSurveillanceGatewayPathName,
  isSurveillanceTestCameraForUser,
  SURVEILLANCE_TEST_SOURCE_URL,
  SURVEILLANCE_TEST_PATH_NAME,
  SURVEILLANCE_AGENT_TEST_SOURCE_PATH_NAME,
} from "../surveillancePrototype";
import {
  assertStreamId,
  deriveOpaqueStreamPath,
} from "@workspace/db";

const PUBLIC_SIGNALEMENT_IDENTITY_FIELDS = new Set([
  "userId",
  "sourceName",
  "auteurFirstName",
  "auteurLastName",
]);

function roundGpsCoordinate(value: unknown): string | null | undefined {
  if (value === null || value === undefined) {
    return value;
  }

  if (typeof value !== "string" && typeof value !== "number") {
    throw new Error("Invalid GPS coordinate");
  }

  if (typeof value === "string" && value.trim() === "") {
    throw new Error("Invalid GPS coordinate");
  }

  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) {
    throw new Error("Invalid GPS coordinate");
  }

  return numericValue.toFixed(3);
}

function toPublicSignalement(
  signalement: object,
  options: { roundCoordinates?: boolean } = {},
) {
  const publicSignalement = Object.fromEntries(
    Object.entries(signalement).filter(
      ([field]) => !PUBLIC_SIGNALEMENT_IDENTITY_FIELDS.has(field),
    ),
  );

  if (options.roundCoordinates === true) {
    for (const field of ["latitude", "longitude"] as const) {
      if (!(field in publicSignalement)) {
        continue;
      }

      try {
        publicSignalement[field] = roundGpsCoordinate(publicSignalement[field]);
      } catch {
        publicSignalement[field] = null;
      }
    }
  }

  return publicSignalement;
}

// Create a Map for quick pharmacy lookups by name
const pharmaciesDataMap = new Map<string, typeof PHARMACIES_DATA[0]>();
PHARMACIES_DATA.forEach(p => {
  const normalizedName = p.nom.toLowerCase().replace(/pharmacie\s*/i, "").trim();
  pharmaciesDataMap.set(normalizedName, p);
  pharmaciesDataMap.set(p.nom.toLowerCase(), p);
});

// Helper function to get merged pharmacy data (local + OSM)
function getMergedPharmacies(): any[] {
  // Use PHARMACIES_DATA as the primary source (has accurate guard status)
  const localPharmacies = PHARMACIES_DATA.map(p => {
    let typeGarde: "jour" | "nuit" | "24h" = "jour";
    if (p.is24h) {
      typeGarde = "24h";
    } else if (p.gardeNuit) {
      typeGarde = "nuit";
    }
    
    return {
      id: `local-pharm-${p.id}`,
      nom: p.nom,
      name: p.nom,
      adresse: p.adresse,
      quartier: p.quartier,
      ville: p.ville,
      city: p.ville,
      region: p.region,
      latitude: p.latitude,
      lat: p.latitude,
      longitude: p.longitude,
      lon: p.longitude,
      telephone: p.telephone,
      phone: p.telephone,
      horaires: p.horaires,
      typeGarde,
      is24h: p.is24h,
      gardeNuit: p.gardeNuit,
      services: p.services,
      specialites: p.specialites,
      tags: { 
        is_on_duty: p.is24h || p.gardeNuit,
        opening_hours: p.horaires 
      },
      source: "LOCAL"
    };
  });
  
  return localPharmacies;
}

// ============================================
// HELPERS POUR TRANSFORMER LES DONNÉES OSM
// ============================================

function preservePlaceContributionData<T extends object>(place: Place, transformed: T) {
  const enrichedPlace = place as Place & {
    placeContributions?: unknown;
    placeContributionSummary?: unknown;
  };

  return {
    ...transformed,
    placeContributions: enrichedPlace.placeContributions,
    placeContributionSummary: enrichedPlace.placeContributionSummary,
  };
}

function transformOsmToRestaurant(place: Place, index?: number) {
  const tags = place.tags as Record<string, string> || {};
  const name = place.name || tags.name || tags["name:fr"] || tags["name:en"] || tags.operator || tags.brand || tags.owner || tags.ref || "Restaurant";
  return {
    id: `osm-rest-${place.id}`,
    name: name,
    nom: name,
    type: mapOsmCuisineToType(tags.cuisine || tags.amenity || "restaurant") as any,
    adresse: place.address || "Burkina Faso",
    quartier: place.quartier || "Quartier non spécifié",
    ville: place.ville || "Ville non spécifiée",
    region: place.region || "Région non spécifiée",
    latitude: parseFloat(place.latitude),
    longitude: parseFloat(place.longitude),
    telephone: place.telephone || tags.contact || tags.phone || undefined,
    email: place.email || tags.email || undefined,
    siteWeb: place.website || tags.website || undefined,
    horaires: place.horaires || tags.opening_hours || "Horaires à vérifier",
    gammePrix: "Moyen" as const,
    services: tags.services ? tags.services.split(";").map((s: string) => s.trim()) : [],
    specialites: tags.cuisine ? tags.cuisine.split(";").map((c: string) => c.trim()) : [],
    wifi: tags.internet_access === "wlan" || tags.internet_access === "yes",
    climatisation: false,
    parking: tags.parking === "yes",
    terrasse: tags.outdoor_seating === "yes",
    livraison: tags.delivery === "yes",
    source: "OSM" as const,
    plats: tags.menu || tags.dishes || undefined
  };
}

function mapOsmCuisineToType(cuisine: string): string {
  const cuisineMap: Record<string, string> = {
    "african": "Africain",
    "burkinabe": "Burkinabè",
    "french": "Français",
    "lebanese": "Libanais",
    "asian": "Asiatique",
    "chinese": "Asiatique",
    "vietnamese": "Asiatique",
    "japanese": "Asiatique",
    "fast_food": "Fast-food",
    "pizza": "Pizzeria",
    "grill": "Grillades",
    "cafe": "Café",
    "coffee": "Café",
    "pastry": "Pâtisserie",
    "international": "International",
    "italian": "Italien",
    "restaurant": "Africain",
    "bar": "Maquis"
  };
  return cuisineMap[cuisine.toLowerCase()] || "Africain";
}

function transformOsmToPharmacy(place: Place) {
  const tags = place.tags as Record<string, string> || {};
  const name = place.name || tags.name || tags["name:fr"] || tags["name:en"] || tags.operator || "Pharmacie";
  
  // Try to match with local pharmacy data for guard status
  const normalizedName = name.toLowerCase().replace(/pharmacie\s*/i, "").trim();
  const localData = pharmaciesDataMap.get(normalizedName) || pharmaciesDataMap.get(name.toLowerCase());
  
  // Determine type of guard from local data or OSM tags
  let typeGarde: "jour" | "nuit" | "24h" = "jour";
  let isOnDuty = false;
  
  if (localData) {
    // Use local data for guard status (most accurate)
    if (localData.is24h) {
      typeGarde = "24h";
      isOnDuty = true;
    } else if (localData.gardeNuit) {
      typeGarde = "nuit";
      isOnDuty = true;
    }
  } else {
    // Fallback to OSM tags
    const osmIsOnDuty = tags.is_on_duty || tags.opening_hours === "24/7" || tags.emergency === "yes" || tags["healthcare:speciality:emergency"] === "yes";
    if (osmIsOnDuty || tags.opening_hours?.includes("24")) {
      typeGarde = "24h";
      isOnDuty = true;
    }
  }
  
  return {
    id: `osm-pharm-${place.id}`,
    nom: name,
    adresse: place.address || localData?.adresse || "Burkina Faso",
    quartier: place.quartier || localData?.quartier || "Quartier non spécifié",
    ville: place.ville || localData?.ville || "Ville non spécifiée",
    region: place.region || localData?.region || "Région non spécifiée",
    latitude: parseFloat(place.latitude),
    longitude: parseFloat(place.longitude),
    telephone: place.telephone || localData?.telephone || undefined,
    horaires: place.horaires || localData?.horaires || tags.opening_hours || "Horaires à vérifier",
    typeGarde,
    services: localData?.services || [
      tags.dispensing === "yes" ? "Délivrance d'ordonnances" : null,
      tags.wheelchair === "yes" ? "Accès handicapé" : null,
      tags.operator ? `Opérateur: ${tags.operator}` : null
    ].filter(Boolean),
    tags: { ...tags, is_on_duty: isOnDuty },
    source: "OSM" as const
  };
}

function transformOsmToBoutique(place: Place) {
  const tags = place.tags as Record<string, string> || {};
  const shopType = tags.shop || place.placeType;
  const name = place.name || tags.name || tags["name:fr"] || tags["name:en"] || tags.operator || "Boutique";
  return {
    id: `osm-bout-${place.id}`,
    nom: name,
    categorie: mapOsmShopToCategory(shopType),
    adresse: place.address || "Burkina Faso",
    quartier: place.quartier || "Quartier non spécifié",
    ville: place.ville || "Ville non spécifiée",
    region: place.region || "Région non spécifiée",
    latitude: parseFloat(place.latitude),
    longitude: parseFloat(place.longitude),
    telephone: place.telephone || undefined,
    horaires: place.horaires || "Horaires à vérifier",
    produits: [],
    services: [],
    source: "OSM" as const,
    placeId: place.id,
    confirmations: place.confirmations || 0,
    reports: place.reports || 0,
  };
}

function mapOsmShopToCategory(shop: string): string {
  const shopMap: Record<string, string> = {
    "supermarket": "Supermarché",
    "convenience": "Alimentation",
    "grocery": "Alimentation",
    "butcher": "Alimentation",
    "bakery": "Alimentation",
    "electronics": "Électronique",
    "mobile_phone": "Téléphonie",
    "clothes": "Mode",
    "shoes": "Mode",
    "hardware": "Quincaillerie",
    "cosmetics": "Cosmétiques",
    "furniture": "Ameublement",
    "books": "Librairie",
    "sports": "Sport",
    "jewelry": "Bijouterie",
    "hairdresser": "Cosmétiques",
    "beauty": "Cosmétiques"
  };
  return shopMap[shop.toLowerCase()] || "Divers";
}

function transformOsmToMarche(place: Place) {
  const tags = place.tags as Record<string, string> || {};
  const name = place.name || tags.name || tags["name:fr"] || tags["name:en"] || "Marché";
  
  // Extraire les jours d'ouverture à partir d'opening_hours si disponible
  let joursOuverture = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
  if (tags.opening_hours) {
    if (tags.opening_hours.toLowerCase().includes("daily") || tags.opening_hours.includes("24/7")) {
      joursOuverture = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
    }
  }

  // Extraire les produits courants à partir des tags shop, product, etc.
  const produits = [];
  if (tags.shop === "supermarket") produits.push("Alimentation générale");
  if (tags.craft) produits.push("Artisanat");
  if (tags.amenity === "marketplace") produits.push("Fruits et légumes", "Viande", "Produits locaux");
  
  return {
    id: `osm-march-${place.id}`,
    nom: place.name,
    type: tags.marketplace === "periodic" ? "Hebdomadaire" : "Quartier",
    adresse: place.address || "Burkina Faso",
    quartier: place.quartier || "Quartier non spécifié",
    ville: place.ville || "Ville non spécifiée",
    region: place.region || "Région non spécifiée",
    latitude: parseFloat(place.latitude),
    longitude: parseFloat(place.longitude),
    telephone: place.telephone || undefined,
    horaires: place.horaires || (tags.opening_hours || "07:00 - 18:00"),
    joursOuverture: joursOuverture,
    produits: produits.length > 0 ? produits : ["Produits divers"],
    nombreCommercants: parseInt(tags.capacity || "0") || undefined,
    superficie: tags.area ? `${tags.area} m²` : undefined,
    source: "OSM" as const,
    placeId: place.id,
    confirmations: place.confirmations || 0,
    reports: place.reports || 0,
  };
}

function transformOsmToBanque(place: Place) {
  const tags = place.tags as Record<string, any> || {};
  const rawName = place.name || tags.name || tags["name:fr"] || tags["name:en"] || tags.operator || tags.brand || "";
  const operator = tags.operator || tags.brand || "";

  const knownBanks: Record<string, { nom: string; sigle: string }> = {
    "coris": { nom: "Coris Bank International", sigle: "CBI" },
    "ecobank": { nom: "Ecobank Burkina", sigle: "EBF" },
    "boa": { nom: "Bank of Africa", sigle: "BOA-BF" },
    "bank of africa": { nom: "Bank of Africa", sigle: "BOA-BF" },
    "bicia": { nom: "BICIA-B (Groupe BNP Paribas)", sigle: "BICIA-B" },
    "bnp": { nom: "BICIA-B (Groupe BNP Paribas)", sigle: "BICIA-B" },
    "sgbf": { nom: "Société Générale Burkina Faso", sigle: "SGBF" },
    "societe generale": { nom: "Société Générale Burkina Faso", sigle: "SGBF" },
    "société générale": { nom: "Société Générale Burkina Faso", sigle: "SGBF" },
    "uba": { nom: "United Bank for Africa", sigle: "UBA-BF" },
    "united bank": { nom: "United Bank for Africa", sigle: "UBA-BF" },
    "bcb": { nom: "Banque Commerciale du Burkina", sigle: "BCB" },
    "bsic": { nom: "Banque Sahélo-Saharienne pour l'Investissement et le Commerce", sigle: "BSIC-BF" },
    "wendkuni": { nom: "Banque Wendkuni", sigle: "WENDKUNI" },
    "cbao": { nom: "Compagnie Bancaire de l'Afrique de l'Ouest", sigle: "CBAO" },
    "orabank": { nom: "Orabank Burkina Faso", sigle: "ORABANK" },
    "bab": { nom: "Banque Agricole du Burkina", sigle: "BAB" },
    "banque agricole": { nom: "Banque Agricole du Burkina", sigle: "BAB" },
    "bhbf": { nom: "Banque de l'Habitat du Burkina Faso", sigle: "BHBF" },
    "habitat": { nom: "Banque de l'Habitat du Burkina Faso", sigle: "BHBF" },
    "sonapost": { nom: "SONAPOST - Services Financiers Postaux", sigle: "SONAPOST" },
    "rcpb": { nom: "Réseau des Caisses Populaires du Burkina", sigle: "RCPB" },
    "caisses populaires": { nom: "Réseau des Caisses Populaires du Burkina", sigle: "RCPB" },
    "caisse populaire": { nom: "Caisse Populaire du Burkina", sigle: "CP" },
    "premiere caisse": { nom: "Première Caisse d'Épargne", sigle: "PCE" },
    "pamf": { nom: "Première Agence de Microfinance", sigle: "PAMF" },
    "western union": { nom: "Western Union", sigle: "WU" },
    "moneygram": { nom: "MoneyGram", sigle: "MG" },
    "orange money": { nom: "Orange Money", sigle: "OM" },
    "moov money": { nom: "Moov Money", sigle: "MM" },
    "ria": { nom: "Ria Money Transfer", sigle: "RIA" },
  };

  const searchStr = (rawName + " " + operator).toLowerCase();
  let matchedBank: { nom: string; sigle: string } | null = null;
  for (const [key, value] of Object.entries(knownBanks)) {
    if (searchStr.includes(key)) {
      matchedBank = value;
      break;
    }
  }

  const isAtm = place.placeType === "atm";
  const nom = matchedBank?.nom || rawName || (isAtm ? "GAB" : "Banque");
  const sigle = matchedBank?.sigle || (rawName ? rawName.split(/\s+/).map((w: string) => w[0]).join("").toUpperCase().slice(0, 5) : (isAtm ? "GAB" : "BQ"));

  const displayNom = matchedBank ? matchedBank.nom : (rawName || (isAtm ? "Guichet Automatique" : "Etablissement bancaire"));

  return {
    id: `osm-bank-${place.id}`,
    nom: displayNom,
    sigle: sigle,
    type: isAtm ? "GAB" : (searchStr.includes("caisse") || searchStr.includes("rcpb") ? "Caisse Populaire" : (searchStr.includes("microfinance") || searchStr.includes("pamf") ? "Microfinance" : "Banque")),
    categorie: "Commerciale",
    adresse: place.address || tags["addr:street"] || tags["addr:full"] || place.quartier || place.ville || "Adresse non precisee",
    quartier: place.quartier || "Quartier non spécifié",
    ville: place.ville || "Ville non spécifiée",
    region: place.region || "Région non spécifiée",
    latitude: parseFloat(place.latitude),
    longitude: parseFloat(place.longitude),
    telephone: place.telephone || undefined,
    horaires: place.horaires || "8h-16h",
    services: [],
    nombreGAB: isAtm ? 1 : (tags.hasGAB ? 1 : 0),
    hasGAB: isAtm || tags.hasGAB || false,
    importanceSystemique: tags.importanceSystemique || false,
    source: "OSM" as const,
    placeId: place.id,
    confirmations: place.confirmations || 0,
    reports: place.reports || 0,
  };
}

function transformOsmToStation(place: Place) {
  const tags = place.tags as Record<string, string> || {};
  const brand = tags.brand || tags.operator || tags.name || "Station";
  const name = place.name || tags.name || tags["name:fr"] || tags["name:en"] || brand;
  return {
    id: `osm-fuel-${place.id}`,
    nom: name,
    marque: mapOsmBrandToMarque(brand),
    adresse: place.address || "Burkina Faso",
    quartier: place.quartier || "Quartier non spécifié",
    ville: place.ville || "Ville non spécifiée",
    region: place.region || "Région non spécifiée",
    latitude: parseFloat(place.latitude),
    longitude: parseFloat(place.longitude),
    telephone: place.telephone || undefined,
    horaires: place.horaires || "6h-22h",
    is24h: tags.opening_hours?.includes("24") || false,
    services: [],
    carburants: ["Essence", "Gasoil"],
    source: "OSM" as const,
    placeId: place.id,
    confirmations: place.confirmations || 0,
    reports: place.reports || 0,
  };
}

function transformLocalToPlace(entry: Record<string, any>, placeType: string) {
  const name = entry.name || entry.nom || "Lieu sans nom";
  const latitude = Number(entry.latitude);
  const longitude = Number(entry.longitude);

  return {
    id: `local-${placeType}-${entry.id || name}`,
    osmId: null,
    osmType: null,
    placeType,
    name,
    latitude: Number.isFinite(latitude) ? String(latitude) : "0",
    longitude: Number.isFinite(longitude) ? String(longitude) : "0",
    address: entry.address || entry.adresse || null,
    quartier: entry.quartier || null,
    ville: entry.ville || null,
    region: entry.region || null,
    telephone: entry.telephone || entry.phone || null,
    email: entry.email || null,
    website: entry.website || entry.siteWeb || null,
    horaires: entry.horaires || null,
    imageUrl: null,
    tags: {
      ...(entry.tags || {}),
      category: entry.categorie || entry.type || placeType,
      operator: entry.operateur || undefined,
    },
    source: "BurkinaWatch",
    confidenceScore: "1.00",
    confirmations: entry.confirmations || 0,
    reports: entry.reports || 0,
    verificationStatus: "verified",
  };
}

function transformOsmToHopital(place: Place) {
  const tags = place.tags as Record<string, string> || {};
  return {
    id: `osm-hosp-${place.id}`,
    placeId: place.id,
    name: place.name,
    latitude: parseFloat(place.latitude),
    longitude: parseFloat(place.longitude),
    address: place.address || "Burkina Faso",
    city: place.ville || "Ville non spécifiée",
    region: place.region || "Région non spécifiée",
    phone: place.telephone || undefined,
    opening_hours: place.horaires || "24h/24",
    type: tags.healthcare || tags.amenity || "hospital",
    operator_type: tags.operator || tags["operator:type"] || (place.name?.toLowerCase().includes("csps") || place.name?.toLowerCase().includes("chur") || place.name?.toLowerCase().includes("chr") || place.name?.toLowerCase().includes("cma") ? "government" : "private"),
    tags: tags,
    source: "OSM" as const,
    confirmations: place.confirmations || 0,
    reports: place.reports || 0,
  };
}

function transformOsmToUniversity(place: Place) {
  const tags = place.tags as Record<string, string> || {};
  const name = place.name || tags.name || tags["name:fr"] || tags.operator || "Établissement";
  
  // Déterminer le type d'établissement
  let institutionType = "Université";
  const nameLower = name.toLowerCase();
  const amenity = tags.amenity || "";
  
  if (amenity === "college" || nameLower.includes("institut") || nameLower.includes("isge") || nameLower.includes("istic")) {
    institutionType = "Institut";
  } else if (nameLower.includes("école") || nameLower.includes("ecole")) {
    if (nameLower.includes("supérieur") || nameLower.includes("superieur") || nameLower.includes("ingénieur")) {
      institutionType = "Grande École";
    } else {
      institutionType = "École Supérieure";
    }
  } else if (nameLower.includes("centre") && nameLower.includes("formation")) {
    institutionType = "Centre de Formation";
  } else if (amenity === "research_institute" || nameLower.includes("recherche")) {
    institutionType = "Institut de Recherche";
  } else if (nameLower.includes("lycée") || nameLower.includes("lycee")) {
    institutionType = "Lycée Technique";
  }
  
  // Extraire les filières et cursus depuis les tags OSM
  const filieres = tags.subject || tags.description || tags.courses || tags.faculty || "";
  const filieresArray = filieres ? filieres.split(';').map(f => f.trim()).filter(f => f) : [];
  
  // Extraire les niveaux d'études
  const niveaux = tags.isced_level || tags.level || "";
  const niveauxArray = niveaux ? niveaux.split(';').map(n => n.trim()) : [];
  
  return {
    id: `osm-uni-${place.id}`,
    name: name,
    nom: name,
    address: place.address || tags["addr:full"] || tags["addr:street"] || "Burkina Faso",
    adresse: place.address || tags["addr:full"] || tags["addr:street"] || "Burkina Faso",
    quartier: place.quartier || tags["addr:suburb"] || "Quartier non spécifié",
    ville: place.ville || tags["addr:city"] || "Ville non spécifiée",
    region: place.region || "Région non spécifiée",
    lat: parseFloat(place.latitude),
    lon: parseFloat(place.longitude),
    latitude: parseFloat(place.latitude),
    longitude: parseFloat(place.longitude),
    telephone: place.telephone || tags.phone || tags["contact:phone"] || undefined,
    email: place.email || tags.email || tags["contact:email"] || undefined,
    website: place.website || tags.website || tags["contact:website"] || undefined,
    filieres: filieresArray.length > 0 ? filieresArray : undefined,
    niveaux: niveauxArray.length > 0 ? niveauxArray : undefined,
    capacite: tags.capacity ? parseInt(tags.capacity) : undefined,
    anneeCreation: tags.start_date || tags.opening_date || undefined,
    operateur: tags.operator || undefined,
    tags: {
      type: institutionType,
      amenity: amenity,
      filieres: filieres || undefined,
      niveaux: niveaux || undefined,
      ...tags
    },
    type: institutionType,
    source: "OSM" as const,
    placeId: place.id,
    confirmations: place.confirmations || 0,
    reports: place.reports || 0,
  };
}

function transformOsmToCimetiere(place: Place) {
  const tags = place.tags as Record<string, string> || {};
  const name = place.name || tags.name || tags["name:fr"] || "Cimetiere";

  let type = "Municipal";
  const nameLower = name.toLowerCase();
  if (tags.religion === "muslim" || tags.religion === "islam" || nameLower.includes("musulman") || nameLower.includes("islam")) {
    type = "Musulman";
  } else if (tags.religion === "christian" || nameLower.includes("chretien") || nameLower.includes("catholique") || nameLower.includes("protestant")) {
    type = "Chretien";
  } else if (tags.religion === "animist" || nameLower.includes("traditionnel")) {
    type = "Traditionnel";
  } else if (tags.ownership === "private" || nameLower.includes("prive")) {
    type = "Prive";
  } else if (tags.denomination || tags.religion) {
    type = "Religieux";
  }

  return {
    id: `osm-cim-${place.id}`,
    nom: name,
    type,
    adresse: place.address || tags["addr:full"] || tags["addr:street"] || "Burkina Faso",
    quartier: place.quartier || tags["addr:suburb"] || "Quartier non specifie",
    ville: place.ville || tags["addr:city"] || "Ville non specifiee",
    region: place.region || "Region non specifiee",
    latitude: parseFloat(place.latitude),
    longitude: parseFloat(place.longitude),
    telephone: place.telephone || tags.phone || tags["contact:phone"] || undefined,
    horaires: place.horaires || tags.opening_hours || "06:00 - 18:00",
    superficie: tags.area ? `${Math.round(parseFloat(tags.area))} m2` : undefined,
    gestionnaire: tags.operator || undefined,
    religion: tags.religion || undefined,
    denomination: tags.denomination || undefined,
    website: place.website || tags.website || undefined,
    source: "OSM" as const,
    placeId: place.id,
    confirmations: place.confirmations || 0,
    reports: place.reports || 0,
  };
}

function transformOsmToLieuDeCulte(place: Place) {
  const tags = place.tags as Record<string, string> || {};
  const name = place.name || tags.name || tags["name:fr"] || tags["name:en"] || tags.operator || "Lieu de culte";
  const nameLower = name.toLowerCase();
  const religion = (tags.religion || "").toLowerCase();
  const denomination = (tags.denomination || "").toLowerCase();
  const building = (tags.building || "").toLowerCase();

  let type = "Autre";
  let religionLabel = "Autre";

  if (religion === "muslim" || religion === "islam" || nameLower.includes("mosquee") || nameLower.includes("mosquée") || nameLower.includes("mosque") || nameLower.includes("masjid") || nameLower.includes("jama") || nameLower.includes("مسجد")) {
    religionLabel = "Islam";
    if (nameLower.includes("grande mosquee") || nameLower.includes("grande mosquée") || nameLower.includes("jama") || nameLower.includes("friday") || tags["mosque:type"] === "jami") {
      type = "Grande Mosquee";
    } else if (nameLower.includes("medersa") || nameLower.includes("madrasa") || nameLower.includes("ecole coranique") || nameLower.includes("école coranique")) {
      type = "Medersa";
    } else {
      type = "Mosquee";
    }
  } else if (religion === "christian" || religion === "christianity" || nameLower.includes("eglise") || nameLower.includes("église") || nameLower.includes("church") || nameLower.includes("paroisse") || nameLower.includes("cathedrale") || nameLower.includes("cathédrale") || nameLower.includes("temple") || nameLower.includes("chapelle") || nameLower.includes("basilique")) {
    if (denomination.includes("catholic") || denomination.includes("catholique") || nameLower.includes("catholique") || nameLower.includes("paroisse") || nameLower.includes("cathedrale") || nameLower.includes("cathédrale") || nameLower.includes("basilique")) {
      religionLabel = "Catholique";
    } else if (denomination.includes("protestant") || denomination.includes("evangel") || denomination.includes("baptist") || denomination.includes("methodist") || denomination.includes("pentecost") || denomination.includes("assembl") || nameLower.includes("protestant") || nameLower.includes("evangel") || nameLower.includes("pentecot") || nameLower.includes("assemblee")) {
      religionLabel = "Protestant / Evangelique";
    } else {
      religionLabel = "Chretien";
    }

    if (nameLower.includes("cathedrale") || nameLower.includes("cathédrale") || building === "cathedral") {
      type = "Cathedrale";
    } else if (nameLower.includes("basilique")) {
      type = "Basilique";
    } else if (nameLower.includes("paroisse")) {
      type = "Paroisse";
    } else if (nameLower.includes("chapelle")) {
      type = "Chapelle";
    } else if (nameLower.includes("temple")) {
      type = "Temple";
    } else {
      type = "Eglise";
    }
  } else if (religion === "animist" || nameLower.includes("animiste") || nameLower.includes("fetiche") || nameLower.includes("fétiche") || nameLower.includes("sacre") || nameLower.includes("sacré")) {
    religionLabel = "Traditionnel";
    type = "Lieu sacre";
  } else {
    if (nameLower.includes("mosquee") || nameLower.includes("mosquée")) {
      religionLabel = "Islam";
      type = "Mosquee";
    } else if (nameLower.includes("eglise") || nameLower.includes("église")) {
      religionLabel = "Chretien";
      type = "Eglise";
    } else if (nameLower.includes("temple")) {
      religionLabel = "Chretien";
      type = "Temple";
    }
  }

  const services: string[] = [];
  if (tags.service_times) services.push("Offices reguliers");
  if (tags.community_centre) services.push("Centre communautaire");
  if (nameLower.includes("paroisse") || denomination.includes("catholic")) services.push("Sacrements");
  if (type === "Medersa") services.push("Enseignement coranique");
  if (type === "Grande Mosquee") services.push("Priere du vendredi");
  if (type === "Cathedrale" || type === "Basilique") services.push("Siege episcopal");

  return {
    id: `osm-culte-${place.id}`,
    nom: name,
    type,
    religion: religionLabel,
    denomination: tags.denomination || undefined,
    adresse: place.address || tags["addr:full"] || tags["addr:street"] || "Burkina Faso",
    quartier: place.quartier || tags["addr:suburb"] || "Quartier non specifie",
    ville: place.ville || tags["addr:city"] || "Ville non specifiee",
    region: place.region || "Region non specifiee",
    latitude: parseFloat(place.latitude),
    longitude: parseFloat(place.longitude),
    telephone: place.telephone || tags.phone || tags["contact:phone"] || undefined,
    email: tags.email || tags["contact:email"] || undefined,
    website: place.website || tags.website || tags["contact:website"] || undefined,
    horaires: place.horaires || tags.opening_hours || tags.service_times || undefined,
    operateur: tags.operator || undefined,
    capacite: tags.capacity ? parseInt(tags.capacity) : undefined,
    anneeConstruction: tags.start_date || tags["building:year"] || undefined,
    description: tags.description || tags["description:fr"] || undefined,
    wikidata: tags.wikidata || undefined,
    wikipedia: tags.wikipedia || undefined,
    image: tags.image || tags.wikimedia_commons || undefined,
    services,
    source: "OSM" as const,
    placeId: place.id,
    confirmations: place.confirmations || 0,
    reports: place.reports || 0,
  };
}

function mapOsmBrandToMarque(brand: string): string {
  const brandLower = brand.toLowerCase();
  if (brandLower.includes("total")) return "TotalEnergies";
  if (brandLower.includes("shell")) return "Shell";
  if (brandLower.includes("oryx")) return "Oryx";
  if (brandLower.includes("sob")) return "SOB Petrol";
  if (brandLower.includes("sonabhy")) return "Sonabhy";
  if (brandLower.includes("barka")) return "Barka Energies";
  return "Autre";
}

// ============================================
// ENREGISTREMENT DES ROUTES
// ============================================
export function registerPlaceExperienceCandidateMediaRoute(
  app: Express,
  dependencies: {
    getCandidate?: typeof getPlaceExperienceCandidate;
    readMedia?: typeof readPlaceExperienceCandidateMedia;
  } = {},
): void {
  const getCandidate = dependencies.getCandidate ?? getPlaceExperienceCandidate;
  const readMedia = dependencies.readMedia ?? readPlaceExperienceCandidateMedia;

  app.get("/api/place-experience/candidates/:candidateId/media", async (req: any, res) => {
    try {
      const candidate = await getCandidate(req.params.candidateId);
      if (!candidate?.mediaUrl) return res.status(404).end();
      if (!canReadPlaceExperienceCandidateMedia(candidate, req.user)) {
        return res.status(403).json({ error: "Accès refusé" });
      }
      const content = await readMedia(candidate.id);
      res
        .type("jpg")
        .set(
          "Cache-Control",
          candidate.status === "APPROVED" ? "public, max-age=3600" : "private, no-store",
        )
        .send(content);
    } catch (error) {
      console.error("Error reading place experience candidate media:", error);
      res.status(404).end();
    }
  });
}

export async function registerRoutes(app: Express): Promise<Server> {
  await setupAuth(app);
  startTrackingSignalMonitor();
  const videoGatewayConfig = readVideoGatewayConfig();
  const videoGateway = createVideoGateway(videoGatewayConfig);
  app.get("/api/auth/csrf", issueCsrfToken);
  app.use(csrfProtection);

  // ----------------------------------------
  // ROUTES D'AUTHENTIFICATION HYBRIDE (OTP Email + SMS)
  // ----------------------------------------
  
  const { sendEmailOtp, sendSmsOtp, verifyOtp, checkTwilioAvailability } = await import("../hybridAuthService");
  const { authLimiter } = await import("../securityHardening");

  const toAuthenticatedUser = (user: any) => ({
    id: user.id,
    email: user.email,
    isAnonymous: user.isAnonymous,
    authProvider: user.authProvider,
    firstName: user.firstName,
    lastName: user.lastName,
    profileImageUrl: user.profileImageUrl,
    telephone: user.telephone,
    bio: user.bio,
    ville: user.ville,
    metier: user.metier,
    role: user.role,
    emailTrackingEnabled: user.emailTrackingEnabled,
    userPoints: user.userPoints,
    userLevel: user.userLevel,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    claims: { sub: user.id },
  });

  app.post("/api/auth/send-otp", authLimiter, async (req: any, res) => {
    const { identifier, type } = req.body;
    
    if (!identifier) {
      return res.status(400).json({ success: false, message: "Email ou téléphone requis" });
    }
    
    if (!type || !["email", "sms"].includes(type)) {
      return res.status(400).json({ success: false, message: "Type doit être 'email' ou 'sms'" });
    }

    try {
      let result;
      if (type === "email") {
        result = await sendEmailOtp(identifier);
      } else {
        result = await sendSmsOtp(identifier);
      }
      
      if (result.success) {
        res.json(result);
      } else {
        res.status(400).json(result);
      }
    } catch (error: any) {
      console.error("Send OTP error:", error);
      res.status(500).json({ success: false, message: error.message || "Erreur serveur" });
    }
  });

  app.post("/api/auth/verify-otp", authLimiter, async (req: any, res) => {
    const { identifier, code, type } = req.body;
    
    if (!identifier || !code || !type) {
      return res.status(400).json({ success: false, message: "Identifiant, code et type requis" });
    }

    try {
      const result = await verifyOtp(identifier, code, type);
      
      if (result.success && result.userId) {
        const user = await storage.getUser(result.userId);
        if (user) {
          const wrappedUser = {
            ...user,
            claims: { sub: user.id }
          };
          req.login(wrappedUser, (err: any) => {
            if (err) {
              console.error("Login error:", err);
              return res.status(500).json({ success: false, message: "Erreur de connexion" });
            }
            req.session.save((saveErr: any) => {
              if (saveErr) {
                console.error("Session save error:", saveErr);
                return res.status(500).json({ success: false, message: "Erreur de sauvegarde de session" });
              }
              console.log("✅ User logged in and session saved:", user.id);
              res.json({ success: true, user: toAuthenticatedUser(user), message: "Connexion réussie" });
            });
          });
        } else {
          res.status(404).json({ success: false, message: "Utilisateur non trouvé" });
        }
      } else {
        res.status(400).json(result);
      }
    } catch (error: any) {
      console.error("Verify OTP error:", error);
      res.status(500).json({ success: false, message: error.message || "Erreur serveur" });
    }
  });

  // Mobile authentication deliberately does not create a browser session.
  // The OTP is the same account verification used by the Web flow, while the
  // response is an access/refresh pair stored by the native client.
  app.post("/api/auth/mobile/token", authLimiter, async (req: any, res) => {
    const { identifier, code, type } = req.body;

    if (
      typeof identifier !== "string" ||
      typeof code !== "string" ||
      !["email", "sms"].includes(type)
    ) {
      return res.status(400).json({
        success: false,
        message: "Identifiant, code et type requis",
      });
    }

    try {
      const result = await verifyOtp(identifier, code, type);
      if (!result.success || !result.userId) {
        return res.status(400).json(result);
      }

      const user = await storage.getUser(result.userId);
      if (!user || user.isAnonymous) {
        return res.status(404).json({
          success: false,
          message: "Utilisateur non trouvé",
        });
      }

      return res.json(await issueMobileTokens(user, req));
    } catch (error: any) {
      console.error("Mobile token issue error:", error);
      return res.status(500).json({
        success: false,
        message: error.message || "Erreur serveur",
      });
    }
  });

  app.post("/api/auth/mobile/refresh", async (req: any, res) => {
    const { refreshToken } = req.body;
    if (typeof refreshToken !== "string" || refreshToken.length < 40) {
      return res.status(400).json({
        success: false,
        message: "Refresh token requis",
      });
    }

    const tokenResponse = await rotateMobileTokens(refreshToken, req);
    if (!tokenResponse) {
      return res.status(401).json({
        success: false,
        message: "Session mobile expirée",
      });
    }

    return res.json(tokenResponse);
  });

  app.post("/api/auth/mobile/logout", async (req: any, res) => {
    const { refreshToken } = req.body;
    if (typeof refreshToken === "string" && refreshToken.length >= 40) {
      await revokeMobileToken(refreshToken);
    }
    return res.json({ success: true });
  });

  app.post("/api/auth/mobile/revoke-all", isAuthenticated, async (req: any, res) => {
    const userId = getAuthenticatedUserId(req);
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Authentification requise",
      });
    }

    try {
      const revokedCount = await revokeAllMobileTokensForUser(userId);
      return res.json({ success: true, revokedCount });
    } catch (error) {
      console.error("Mobile session revocation error:", error);
      return res.status(500).json({
        success: false,
        message: "Impossible de révoquer les sessions mobiles",
      });
    }
  });

  app.get(
    "/api/auth/mobile/sessions",
    isAuthenticated,
    createMobileSessionsHandler(storage),
  );

  app.get("/api/auth/check-sms-availability", async (req, res) => {
    try {
      const available = await checkTwilioAvailability();
      res.json({ available });
    } catch (error) {
      res.json({ available: false });
    }
  });

  app.post("/api/auth/logout", (req: any, res) => {
    req.logout((err: any) => {
      if (err) {
        return res.status(500).json({ success: false, message: "Erreur de déconnexion" });
      }
      req.session.destroy((err: any) => {
        if (err) {
          return res.status(500).json({ success: false, message: "Erreur de destruction de session" });
        }
        res.clearCookie("connect.sid");
        res.json({ success: true, message: "Déconnexion réussie" });
      });
    });
  });

  app.post(
    "/api/auth/account-deletion-request",
    isAuthenticated,
    accountDeletionRequestLimiter,
    async (req: any, res: Response) => {
      try {
        const userId = getAuthenticatedUserId(req);
        if (!userId) {
          return res.status(401).json({ error: "Connexion requise." });
        }

        const user = await storage.getUser(userId);
        if (!user) {
          return res.status(404).json({ error: "Compte utilisateur introuvable." });
        }

        const emailResult = await sendAccountDeletionRequestEmail({
          id: user.id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          telephone: user.telephone,
        });
        if (!emailResult.success) {
          return res.status(503).json({ error: "Impossible d'envoyer la demande pour le moment." });
        }

        return res.json({ success: true });
      } catch (error) {
        console.error("Account deletion request email failed.");
        return res.status(500).json({ error: "Une erreur est survenue lors de l'envoi de la demande." });
      }
    },
  );

  app.get("/api/auth/user", (req: any, res) => {
    if (req.isAuthenticated()) {
      return res.json(toAuthenticatedUser(req.user));
    }
    res.status(401).json({ message: "Unauthorized" });
  });

  app.post("/api/auth/magic-link", async (req: any, res) => {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: "Email requis" });

    const token = crypto.randomUUID();
    const userId = req.user?.id;
    
    if (!userId) return res.status(401).json({ error: "Utilisateur non identifié" });

    try {
      await storage.createMagicLink(userId, email, token);
      
      const domain = req.get("host");
      const magicLink = `${req.protocol}://${domain}/api/auth/verify?token=${token}`;
      
       console.log("[MagicLink] Lien généré; le jeton n'est pas journalisé.");
      
      // En production, on utiliserait Resend ici
      // await sendMagicLinkEmail(email, magicLink);

      res.json({ message: "Lien magique envoyé (vérifiez les logs en dév)" });
    } catch (error) {
      console.error("Magic link error:", error);
      res.status(500).json({ error: "Erreur lors de la génération du lien" });
    }
  });

  app.get("/api/auth/verify", async (req: any, res) => {
    const { token } = req.query;
    if (!token) return res.redirect("/?error=token_missing");

    try {
      const link = await storage.getMagicLinkByToken(token as string);
      if (!link) return res.redirect("/?error=invalid_token");

      // Vérifier si un compte avec cet email existe déjà
      const existingUser = await storage.getUserByEmail(link.email);
      
      if (existingUser) {
        // Fusionner les données si nécessaire, mais ici on va simplement logger l'utilisateur existant
        // Pour cet exercice, on va simplement associer l'email à l'utilisateur actuel s'il est anonyme
        await storage.associateEmailWithUser(link.userId, link.email);
      } else {
        await storage.associateEmailWithUser(link.userId, link.email);
      }

      await storage.consumeMagicLink(token as string);
      
      res.redirect("/?auth=success");
    } catch (error) {
      console.error("Verification error:", error);
      res.redirect("/?error=server_error");
    }
  });

  app.patch("/api/auth/user", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const validationResult = updateUserProfileSchema.safeParse(req.body);

      if (!validationResult.success) {
        const errorMessage = fromZodError(validationResult.error).toString();
        return res.status(400).json({ error: errorMessage });
      }

      const user = await storage.updateUserProfile(userId, validationResult.data);

      if (!user) {
        return res.status(404).json({ error: "Utilisateur non trouvé" });
      }

      res.json(user);
    } catch (error) {
      console.error("Error updating user profile:", error);
      res.status(500).json({ error: "Erreur lors de la mise à jour du profil" });
    }
  });

  // Get leaderboard
  app.get("/api/leaderboard", async (req, res) => {
    try {
      const topUsers = await storage.getTopUsersByPoints(50);
      res.json(topUsers);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // Sync user points based on signalements
  app.post("/api/auth/user/sync-points", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const result = await storage.syncUserPointsFromSignalements(userId);
      res.json(result);
    } catch (error: any) {
      console.error("Error syncing user points:", error);
      res.status(500).json({ error: error.message });
    }
  });

  // Award points to user
  app.post("/api/users/:userId/award-points", isAuthenticated, async (req: any, res) => {
    try {
      const { userId } = req.params;
      const { points, reason } = req.body;

      const user = await storage.getUser(req.user.claims.sub);
      if (user?.role !== "admin") {
        return res.status(403).json({ error: "Non autorisé" });
      }

      const numericPoints = Number(points);
      if (!Number.isInteger(numericPoints) || numericPoints < 0 || numericPoints > 1000) {
        return res.status(400).json({ error: "Le nombre de points doit être un entier entre 0 et 1000" });
      }

      void reason;
      const updatedUser = await storage.awardPointsToUser(userId, numericPoints);
      res.json(updatedUser);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // ----------------------------------------
  // ROUTES STATISTIQUES
  // ----------------------------------------
  app.get("/api/stats", async (_req, res) => {
    try {
      const stats = await storage.getStats();
      
      const fuelResponse = await overpassService.getPlaces({ placeType: "fuel" });
      const pharmacyResponse = await overpassService.getPlaces({ placeType: "pharmacy" });
      const bankResponse = await overpassService.getPlaces({ placeType: "bank" });
      const caisseResponse = await overpassService.getPlaces({ placeType: "caisses_populaires" });
      
      const banks = bankResponse.places.filter(p => p.placeType === "bank");
      const gabs = bankResponse.places.filter(p => p.placeType === "atm" || (p.tags as any)?.hasGAB);
      const ebis = bankResponse.places.filter(p => (p.tags as any)?.importanceSystemique);
      
      const allFinancial = [...bankResponse.places, ...caisseResponse.places];
      const cities = new Set(allFinancial.map(p => p.ville).filter(v => v && v !== "Ville non spécifiée"));

      const finalStats = {
        ...stats,
        totalPharmacies: pharmacyResponse.places.length,
        totalStations: fuelResponse.places.length,
        banques: banks.length,
        caissesPopulaires: caisseResponse.places.length,
        totalGAB: gabs.length,
        importanceSystemique: ebis.length,
        nombreVilles: cities.size || 12
      };

      res.header("Cache-Control", "no-cache, no-store, must-revalidate");
      res.json(finalStats);
    } catch (error) {
      console.error("[STATS] Error fetching stats:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des statistiques" });
    }
  });

  app.get("/api/places/:type", async (req, res) => {
    try {
      const { type } = req.params;
      const { region } = req.query;
      
      let response = await overpassService.getPlaces({ 
        placeType: type,
        region: region as string | undefined
      });

      if (type === "hospital" && response.places.length === 0) {
        try {
          await overpassService.syncPlaceType("hospital");
          response = await overpassService.getPlaces({
            placeType: type,
            region: region as string | undefined,
          });
        } catch (syncError) {
          console.error("Erreur sync hôpitaux OSM:", syncError);
        }
      }
      
      // Transform based on type if needed
      let transformed: any[] = response.places;
      if (type === "hospital") {
        transformed = response.places.map(transformOsmToHopital);
      } else if (type === "pharmacy") {
        // Use local PHARMACIES_DATA as primary source (has accurate guard status)
        transformed = getMergedPharmacies();
      } else if (type === "restaurant") {
        transformed = response.places.map((p, i) => transformOsmToRestaurant(p, i));
      } else if (type === "shop" || type === "supermarket") {
        transformed = response.places.map(transformOsmToBoutique);
      } else if (type === "marketplace") {
        transformed = response.places.map(transformOsmToMarche);
      } else if (type === "bank" || type === "atm" || type === "caisses_populaires") {
        transformed = response.places.map(transformOsmToBanque);
      } else if (type === "fuel") {
        transformed = response.places.map(transformOsmToStation);
      } else if (type === "university") {
        transformed = response.places.map(transformOsmToUniversity);
      }

      res.json(transformed);
    } catch (error) {
      console.error(`Error fetching places for ${req.params.type}:`, error);
      res.status(500).json({ error: "Erreur lors de la récupération des lieux" });
    }
  });

  // ----------------------------------------
  // ROUTES SIGNALEMENTS
  // ----------------------------------------
  app.get("/api/signalements", async (req, res) => {
    try {
      const { categorie, statut, isSOS, limit, placeContributions, placeId, moderationStatus } = req.query;
      let isControlledModerationRequest = false;

      if (placeContributions === "true") {
        if (!(await storage.supportsPlaceContributions())) {
          return res.status(503).json({ error: "La modération des lieux sera disponible après la migration du schéma." });
        }
        const currentUser = (req as any).user?.claims?.sub
          ? await storage.getUser((req as any).user.claims.sub)
          : undefined;
        if (!currentUser || !["admin", "moderateur", "moderator"].includes(currentUser.role || "")) {
          return res.status(403).json({ error: "Accès réservé à la modération" });
        }
        isControlledModerationRequest = true;
      }

      const signalements = await storage.getSignalements({
        categorie: categorie as string | undefined,
        statut: statut as string | undefined,
        isSOS: isSOS === "true" ? true : isSOS === "false" ? false : undefined,
        placeContributionsOnly: placeContributions === "true",
        excludePlaceContributions: placeContributions !== "true",
        placeId: placeId as string | undefined,
        moderationStatus: moderationStatus as string | undefined,
        limit: limit ? parseInt(limit as string) : 50, // Limite par défaut de 50 pour réduire la charge
      });

      // Ajouter les headers de cache (jamais de cache sur les requêtes de modération authentifiées)
      res.set(
        "Cache-Control",
        isControlledModerationRequest ? "no-store" : "public, max-age=300",
      );
      res.json(
        isControlledModerationRequest
          ? signalements
          : signalements.map((signalement) =>
              toPublicSignalement(signalement, { roundCoordinates: true }),
            ),
      );
    } catch (error) {
      console.error("Error fetching signalements:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des signalements" });
    }
  });

  app.get("/api/signalements/:id", async (req, res) => {
    try {
      const signalement = await storage.getSignalement(req.params.id);

      if (!signalement) {
        return res.status(404).json({ error: "Signalement non trouvé" });
      }

       const userId = (req as any).user?.claims?.sub;
       const confirmations = await storage.getPracticalConfirmationSummary(
         { signalementId: req.params.id },
         userId,
       );

       res.json({
         ...toPublicSignalement(signalement, { roundCoordinates: true }),
         confirmations,
       });
    } catch (error) {
      console.error("Error fetching signalement:", error);
      res.status(500).json({ error: "Erreur lors de la récupération du signalement" });
    }
  });

  // ----------------------------------------
  // ROUTES BURKINA PRATIQUE — OFFRES
  // ----------------------------------------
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

  app.post("/api/pratique/offers", isAuthenticated, signalementMutationLimiter, async (req: any, res) => {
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
        const place = await overpassService.getPlaceById(parsed.data.placeId);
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

      const confirmations = await storage.getPracticalConfirmationSummary({ offerId: offer.id }, req.user.claims.sub);
      res.status(201).json({ ...offer, confirmations });
    } catch (error) {
      console.error("Error creating practical offer:", error);
      res.status(500).json({ error: "Erreur lors de la création de l'offre" });
    }
  });

  app.get("/api/pratique/signals", async (req, res) => {
    try {
      const limit = typeof req.query.limit === "string" ? Number.parseInt(req.query.limit, 10) : 12;
      const now = Date.now();
      const signalements = await storage.getSignalements({
        limit: Math.min(Math.max(limit, 1), 50),
        excludePlaceContributions: true,
        placeId: typeof req.query.placeId === "string" ? req.query.placeId : undefined,
      });
      const userId = (req as any).user?.claims?.sub;
      const freshSignals = signalements
        .filter((signalement: any) => !signalement.expiresAt || new Date(signalement.expiresAt).getTime() > now)
        .map(async (signalement: any) => ({
          ...toPublicSignalement(signalement, { roundCoordinates: true }),
          confirmations: await storage.getPracticalConfirmationSummary({ signalementId: signalement.id }, userId),
        }));

      res.set("Cache-Control", "public, max-age=60");
      res.json(await Promise.all(freshSignals));
    } catch (error) {
      console.error("Error fetching practical signals:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des signaux" });
    }
  });

  app.get("/api/pratique/public-sources", async (req, res) => {
    try {
      const search = typeof req.query.search === "string" ? req.query.search.slice(0, 160) : "";
      const result = await fetchPublicPracticalSources(search);
      res.set("Cache-Control", "public, max-age=120");
      res.json(result);
    } catch (error) {
      console.error("Error fetching public practical sources:", error instanceof Error ? error.message : error);
      res.status(502).json({ error: "Les sources publiques sont temporairement indisponibles", places: [], items: [], sources: [] });
    }
  });

  app.get("/api/pratique/facebook/status", async (req, res) => {
    try {
      const config = getFacebookOAuthConfigStatus(req);
      const { pages, schemaAvailable } = await listConnectedFacebookPages();
      res.set("Cache-Control", "no-store");
      res.json({
        configured: config.configured,
        appIdFormatValid: config.appIdFormatValid,
        callbackUrl: config.callbackUrl,
        schemaAvailable,
        pages,
      });
    } catch (error) {
      console.error("Error fetching Facebook sources status:", error instanceof Error ? error.message : error);
      res.status(500).json({ error: "Impossible de vérifier l'état des pages Facebook." });
    }
  });

  app.post("/api/auth/facebook/deauthorize", async (req, res) => {
    const appSecret = process.env.FACEBOOK_CLIENT_SECRET?.trim() || "";
    if (!appSecret) {
      return res.status(503).json({ error: "Le rappel de désautorisation Meta n'est pas configuré." });
    }

    const signedRequest = verifyMetaSignedRequest(req.body?.signed_request, appSecret);
    if (!signedRequest) {
      return res.status(400).json({ error: "Rappel de désautorisation Meta invalide." });
    }

    try {
      await removeConnectedFacebookPagesForMetaUser(signedRequest.user_id);
      clearFacebookPostsCache();

      const { confirmationCode, statusToken } = createMetaDeletionStatusToken(appSecret);
      const forwardedProto = req.get("x-forwarded-proto")?.split(",")[0]?.trim();
      const protocol = forwardedProto || req.protocol || "https";
      const forwardedHost = req.get("x-forwarded-host")?.split(",")[0]?.trim();
      const host = forwardedHost || req.get("host");
      if (!host || !/^https?$/.test(protocol)) {
        return res.status(503).json({ error: "URL publique de rappel indisponible." });
      }

      const statusUrl = new URL(
        "/api/auth/facebook/deletion-status",
        `${protocol}://${host}`,
      );
      statusUrl.searchParams.set("code", statusToken);

      return res.json({
        url: statusUrl.toString(),
        confirmation_code: confirmationCode,
      });
    } catch (error) {
      console.error("[FACEBOOK DEAUTHORIZATION] Failed to remove linked pages:", error instanceof Error ? error.message : error);
      return res.status(500).json({ error: "Impossible de traiter le rappel de désautorisation Meta." });
    }
  });

  app.get("/api/auth/facebook/deletion-status", (req, res) => {
    const appSecret = process.env.FACEBOOK_CLIENT_SECRET?.trim() || "";
    const confirmationCode = verifyMetaDeletionStatusToken(req.query.code, appSecret);
    if (!confirmationCode) {
      return res.status(404).json({ error: "État de suppression introuvable." });
    }
    return res.json({
      status: "complete",
      confirmation_code: confirmationCode,
    });
  });

  app.get("/api/auth/facebook/start", async (req, res) => {
    const returnTo = sanitizeReturnTo(req.query.returnTo, "/burkina-pratique");
    const userId = getAuthenticatedUserId(req);
    if (!userId) {
      return res.redirect(`/connexion?redirect=${encodeURIComponent(returnTo)}`);
    }

    const config = getFacebookOAuthConfigStatus(req);
    if (!config.configured) {
      const sep = returnTo.includes("?") ? "&" : "?";
      return res.redirect(`${returnTo}${sep}fb_status=error&fb_reason=${encodeURIComponent("Les identifiants Facebook ne sont pas configurés sur le serveur.")}`);
    }
    if (!config.appIdFormatValid) {
      const sep = returnTo.includes("?") ? "&" : "?";
      return res.redirect(`${returnTo}${sep}fb_status=error&fb_reason=${encodeURIComponent("FACEBOOK_CLIENT_ID doit contenir uniquement les chiffres de l'Identifiant de l'app Meta.")}`);
    }

    try {
      const state = createFacebookOAuthState(userId, returnTo);
      const authorizeUrl = buildFacebookAuthorizeUrl(config.callbackUrl, state);
      return res.redirect(authorizeUrl);
    } catch (error) {
      const sep = returnTo.includes("?") ? "&" : "?";
      const reason = error instanceof Error ? error.message : "Impossible de démarrer la connexion Facebook.";
      return res.redirect(`${returnTo}${sep}fb_status=error&fb_reason=${encodeURIComponent(reason)}`);
    }
  });

  app.get("/api/auth/facebook/callback", async (req, res) => {
    const rawState = typeof req.query.state === "string" ? req.query.state : "";
    const verifiedState = verifyFacebookOAuthState(rawState);
    const returnTo = verifiedState?.returnTo || "/burkina-pratique";
    const sep = returnTo.includes("?") ? "&" : "?";

    const metaError = typeof req.query.error === "string" ? req.query.error : "";
    if (metaError) {
      const description =
        typeof req.query.error_description === "string" && req.query.error_description.trim()
          ? req.query.error_description.trim().slice(0, 200)
          : "Autorisation Facebook annulée ou refusée.";
      return res.redirect(`${returnTo}${sep}fb_status=error&fb_reason=${encodeURIComponent(description)}`);
    }

    if (!verifiedState) {
      return res.redirect(`${returnTo}${sep}fb_status=error&fb_reason=${encodeURIComponent("Session de connexion Facebook expirée ou invalide. Réessayez.")}`);
    }

    const currentUserId = getAuthenticatedUserId(req);
    if (!currentUserId || currentUserId !== verifiedState.userId) {
      return res.redirect(`${returnTo}${sep}fb_status=error&fb_reason=${encodeURIComponent("Veuillez rester connecté à votre compte BurkinaWatch pendant l'autorisation Facebook.")}`);
    }

    const code = typeof req.query.code === "string" ? req.query.code.trim() : "";
    if (!code) {
      return res.redirect(`${returnTo}${sep}fb_status=error&fb_reason=${encodeURIComponent("Code d'autorisation Facebook manquant.")}`);
    }

    try {
      const callbackUrl = resolveFacebookCallbackUrl(req);
      const { connectedPages } = await exchangeFacebookCodeAndSavePages({
        code,
        callbackUrl,
        userId: currentUserId,
      });
      clearFacebookPostsCache();

      if (!connectedPages.length) {
        return res.redirect(`${returnTo}${sep}fb_status=no_pages`);
      }

      return res.redirect(`${returnTo}${sep}fb_status=connected&fb_pages=${connectedPages.length}`);
    } catch (error) {
      console.error("[FACEBOOK OAUTH] Callback error:", error instanceof Error ? error.message : error);
      const reason = error instanceof Error ? error.message.slice(0, 200) : "Échec de la connexion Facebook.";
      return res.redirect(`${returnTo}${sep}fb_status=error&fb_reason=${encodeURIComponent(reason)}`);
    }
  });

  app.post("/api/pratique/facebook/sync", isAuthenticated, signalementMutationLimiter, async (_req, res) => {
    try {
      clearFacebookPostsCache();
      const postsResult = await fetchConnectedFacebookPagePosts("");
      const { pages } = await listConnectedFacebookPages();
      res.json({
        syncedPages: pages.length,
        itemCount: postsResult.items.length,
        pages,
      });
    } catch (error) {
      console.error("Error syncing Facebook pages:", error instanceof Error ? error.message : error);
      res.status(500).json({ error: "Impossible de synchroniser les publications Facebook." });
    }
  });

  app.delete("/api/pratique/facebook/pages/:pageId", isAuthenticated, signalementMutationLimiter, async (req: any, res) => {
    try {
      const pageId = String(req.params.pageId || "").trim();
      if (!pageId) {
        return res.status(400).json({ error: "Identifiant de page invalide." });
      }
      const userId = getAuthenticatedUserId(req);
      if (!userId) {
        return res.status(401).json({ error: "Connexion requise." });
      }
      const result = await disconnectFacebookPage({
        pageId,
        userId,
        userRole: typeof req.user?.role === "string" ? req.user.role : undefined,
      });
      if (result.forbidden) {
        return res.status(403).json({ error: "Vous ne pouvez déconnecter que les pages que vous avez ajoutées." });
      }
      if (!result.deleted) {
        return res.status(404).json({ error: "Page Facebook introuvable." });
      }
      res.json({ deleted: true, pageId });
    } catch (error) {
      console.error("Error disconnecting Facebook page:", error instanceof Error ? error.message : error);
      res.status(500).json({ error: "Impossible de déconnecter cette page Facebook." });
    }
  });

  app.get("/api/pratique/confirmations", async (req, res) => {
    try {
      const offerId = typeof req.query.offerId === "string" ? req.query.offerId : undefined;
      const signalementId = typeof req.query.signalementId === "string" ? req.query.signalementId : undefined;
      if (Boolean(offerId) === Boolean(signalementId)) {
        return res.status(400).json({ error: "Précisez une offre ou un signalement." });
      }

      const userId = (req as any).user?.claims?.sub;
      res.json(await storage.getPracticalConfirmationSummary({ offerId, signalementId }, userId));
    } catch (error) {
      console.error("Error fetching practical confirmations:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des confirmations" });
    }
  });

  app.post("/api/pratique/confirmations", isAuthenticated, signalementMutationLimiter, async (req: any, res) => {
    try {
      const schema = z.object({
        offerId: z.string().min(1).optional(),
        signalementId: z.string().min(1).optional(),
        action: z.enum(["confirm", "report", "contest"]),
        comment: z.string().max(500).optional().nullable(),
      }).refine((value) => Boolean(value.offerId) !== Boolean(value.signalementId), {
        message: "Précisez une seule offre ou un seul signalement.",
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: fromZodError(parsed.error).toString() });
      }

      if (parsed.data.offerId && !(await storage.getOffer(parsed.data.offerId))) {
        return res.status(404).json({ error: "Offre non trouvée ou expirée" });
      }
      if (parsed.data.signalementId && !(await storage.getSignalement(parsed.data.signalementId))) {
        return res.status(404).json({ error: "Signalement non trouvé" });
      }

      const summary = await storage.recordPracticalConfirmation({
        ...parsed.data,
        userId: req.user.claims.sub,
      });
      res.json(summary);
    } catch (error) {
      console.error("Error recording practical confirmation:", error);
      res.status(500).json({ error: "Erreur lors de l'enregistrement de votre avis" });
    }
  });

  app.post("/api/signalements", isAuthenticated, signalementMutationLimiter, async (req: any, res: Response) => {
    try {
      const userId = req.user.claims.sub;

      // 🔍 Modération du contenu
      const moderationResult = await moderateContent(
        `${req.body.titre} ${req.body.description}`,
        req.body.isSOS ? "sos" : "signalement",
        req.body.language || "fr"
      );

      // Log de l'action de modération
      await logModerationAction(userId, req.body.titre, moderationResult, "signalement");

      if (!moderationResult.isApproved) {
        return res.status(400).json({
          error: "content_moderated",
          severity: moderationResult.severity,
          flaggedWords: moderationResult.flaggedWords,
          reason: moderationResult.reason,
          suggestion: moderationResult.suggestion,
        });
      }

      const isPlaceContribution = Boolean(req.body.placeId || req.body.contributionType);
      if (isPlaceContribution) {
        if (
          !req.body.placeId ||
          !["place_correction", "place_media"].includes(req.body.contributionType)
        ) {
          return res.status(400).json({
            error: "Une contribution de lieu doit préciser le lieu et son type.",
          });
        }

        const place = await overpassService.getPlaceById(req.body.placeId);
        if (!place) {
          return res.status(400).json({ error: "Le lieu ciblé n'existe plus." });
        }
      }

      const currentUser = await storage.getUser(userId);
      const signalType = typeof req.body.signalType === "string" ? req.body.signalType : undefined;
      const now = new Date();
      const isShortLivedSignal = Boolean(signalType?.startsWith("mobile_money"));
      const validationResult = insertSignalementSchema.safeParse({
        ...req.body,
        userId,
        sourceType: "USER",
        sourceName: [currentUser?.firstName, currentUser?.lastName].filter(Boolean).join(" ") || "Utilisateur BurkinaWatch",
        freshnessExpiresAt: new Date(now.getTime() + (isShortLivedSignal ? 6 : 24) * 60 * 60 * 1000),
        ...(isShortLivedSignal ? { expiresAt: new Date(now.getTime() + 12 * 60 * 60 * 1000) } : {}),
      });

      if (!validationResult.success) {
        const errorMessage = fromZodError(validationResult.error).toString();
        return res.status(400).json({ error: errorMessage });
      }

      const signalement = await storage.createSignalement(validationResult.data);

      // Vérification IA en arrière-plan : la publication ne dépend pas de ce service.
      const verificationPromise = (async () => {
        try {
          const verification = await verifySignalement(validationResult.data);

          await storage.updateSignalement(signalement.id, {
            reliabilityScore: verification.score,
            verificationStatus: verification.status,
            verificationMode: verification.mode,
          });

          console.log(
            `✅ Signalement ${signalement.id} vérifié: ${verification.score}/100 ` +
            `(${verification.status}, ${verification.mode})`,
          );
        } catch (error) {
          console.error("❌ Erreur vérification IA:", error);
        }
      });

      // Lancer la vérification sans bloquer la réponse
      void verificationPromise();

      // 🔒 Audit logging (non-bloquant)
      storage.logAudit({
        userId,
        action: signalement.isSOS ? "CREATE_SOS" : "CREATE_SIGNALEMENT",
        resourceType: "signalement",
        resourceId: signalement.id,
        details: {
          categorie: signalement.categorie,
          isSOS: signalement.isSOS,
          niveauUrgence: signalement.niveauUrgence,
        },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
        severity: signalement.isSOS ? "warning" : "info",
      }).catch(err => console.error("[AUDIT] Erreur log:", err));

      // Broadcast notification to all users about new post
      if (signalement.userId !== "demo-user") {
        const notifType = signalement.isSOS ? "urgence" : "info";
        const notifTitle = signalement.isSOS ? "Nouveau SOS" : "Nouveau signalement";
        const notifDesc = signalement.isSOS
          ? `Un nouveau signal d'urgence a été publié: ${signalement.titre}`
          : `Nouveau signalement publié: ${signalement.titre}`;

        await storage.broadcastNotification(
          notifType,
          notifTitle,
          notifDesc,
          signalement.id,
          userId // Exclude the author
        );

        // Send push notifications to nearby users (non-blocking)
        import("../pushService").then(({ notifyNewSignalement }) => {
          notifyNewSignalement(signalement.id).then((count) => {
            if (count > 0) {
              console.log(`Push notifications sent to ${count} nearby users for signalement ${signalement.id}`);
            }
          }).catch(err => console.error("Push notification error:", err));
        }).catch(err => console.error("Push service import error:", err));
      }

      // Renvoyer le signalement sans les données base64 volumineuses
      const { medias, ...signalementWithoutMedia } = signalement;
      const verificationStatus = signalement.verificationStatus || "pending";
      const verificationMode = signalement.verificationMode || "pending";
      res.status(201).json({
        ...toPublicSignalement(signalementWithoutMedia, {
          roundCoordinates: true,
        }),
        medias: medias ? medias.map(() => "[MEDIA_DATA]") : [],
        verification: {
          status: verificationStatus,
          mode: verificationMode,
        },
        verificationStatus,
        verificationMode,
      });
    } catch (error) {
      if (error instanceof Error && error.message === "PLACE_CONTRIBUTION_SCHEMA_MISSING") {
        res.status(503).json({ error: "Les contributions de lieux nécessitent la migration du schéma." });
        return;
      }
      if (error instanceof ImagePrivacyError) {
        res.status(400).json({ error: error.message });
        return;
      }
      console.error("Error creating signalement:", error);
      res.status(500).json({ error: "Erreur lors de la création du signalement" });
    }
  });

  app.patch("/api/signalements/:id/moderation", isAuthenticated, signalementMutationLimiter, async (req: any, res) => {
    try {
      const currentUser = await storage.getUser(req.user.claims.sub);
      if (!currentUser || !["admin", "moderateur", "moderator"].includes(currentUser.role || "")) {
        return res.status(403).json({ error: "Seuls les modérateurs peuvent traiter une contribution" });
      }

      const moderationSchema = z.object({
        status: z.enum(["approved", "rejected", "needs_info"]),
        note: z.string().max(1000).nullable().optional(),
      });
      const parsed = moderationSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Statut de modération ou note invalide" });
      }

      if (parsed.data.status === "needs_info" && !parsed.data.note?.trim()) {
        return res.status(400).json({ error: "Une précision est requise pour demander une information" });
      }

      const contribution = await storage.moderatePlaceContribution(
        req.params.id,
        parsed.data.status,
        parsed.data.note?.trim() || null,
        req.user.claims.sub,
      );
      if (!contribution) {
        return res.status(404).json({ error: "Contribution de lieu non trouvée" });
      }

      const messages = {
        approved: "Votre contribution a été validée et enrichit maintenant la fiche du lieu.",
        rejected: "Votre contribution a été rejetée par la modération.",
        needs_info: `La modération demande une précision : ${parsed.data.note?.trim()}`,
      } as const;
      await storage.notifySignalementOwner(
        req.params.id,
        parsed.data.status === "approved" ? "resolu" : "info",
        "Mise à jour de votre contribution",
        messages[parsed.data.status],
      );

      storage.logAudit({
        userId: req.user.claims.sub,
        action: "ADMIN_MODERATE_PLACE_CONTRIBUTION",
        resourceType: "signalement",
        resourceId: req.params.id,
        details: {
          status: parsed.data.status,
          note: parsed.data.note?.trim() || null,
        },
        ipAddress: req.ip,
        userAgent: req.get("user-agent"),
        severity: "info",
      }).catch((err) => console.error("[AUDIT] Erreur log moderation contribution:", err));

      res.json(contribution);
    } catch (error) {
      console.error("Error moderating place contribution:", error);
      res.status(500).json({ error: "Erreur lors de la modération de la contribution" });
    }
  });

  app.get("/api/auth/user/signalements", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const signalements = await storage.getUserSignalements(userId);
      res.json(signalements);
    } catch (error) {
      console.error("Error fetching user signalements:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des signalements" });
    }
  });

  app.patch("/api/signalements/:id", isAuthenticated, signalementMutationLimiter, async (req: any, res) => {
    try {
      const signalement = await storage.getSignalement(req.params.id);

      if (!signalement) {
        console.log("❌ Signalement non trouvé:", req.params.id);
        return res.status(404).json({ error: "Signalement non trouvé" });
      }

      const userId = req.user.claims.sub;
      const userRole = req.user.role;
      const isModerator = ["admin", "moderateur", "moderator"].includes(userRole);
      const isOwner = signalement.userId === userId;

      if (!isOwner && !isModerator) {
        return res.status(403).json({ error: "Vous n'êtes pas autorisé à modifier ce signalement" });
      }

      const validationResult = updateSignalementSchema.safeParse(req.body);

      if (!validationResult.success) {
        const errorMessage = fromZodError(validationResult.error).toString();
        console.log("❌ Erreur validation:", errorMessage);
        console.log("Erreurs détaillées:", validationResult.error.issues);
        return res.status(400).json({ error: errorMessage });
      }

      if (validationResult.data.statut && !isModerator) {
        return res.status(403).json({ error: "Seuls les modérateurs peuvent modifier le statut" });
      }

      const updateData = isModerator
        ? validationResult.data
        : (() => {
            const { statut: _statut, ...ownerUpdates } = validationResult.data;
            return ownerUpdates;
          })();

      const updatedSignalement = await storage.updateSignalement(req.params.id, updateData);

      console.log("✅ Signalement mis à jour:", updatedSignalement);

      // 🔒 Audit logging (non-bloquant)
      if (updatedSignalement) {
        storage.logAudit({
          userId,
          action: "UPDATE_SIGNALEMENT",
          resourceType: "signalement",
          resourceId: updatedSignalement.id,
          details: {
            modifications: updateData,
          },
          ipAddress: req.ip,
          userAgent: req.get('user-agent'),
          severity: "info",
        }).catch(err => console.error("[AUDIT] Erreur log:", err));
      }

      // Notify all users about the modification
      if (updatedSignalement && userId !== "demo-user") {
        await storage.broadcastNotification(
          "info",
          "✏️ Signalement modifié",
          `Un signalement a été mis à jour: ${updatedSignalement.titre}`,
          updatedSignalement.id,
          userId
        );
      }

      res.json(
        isModerator
          ? updatedSignalement
          : updatedSignalement
            ? toPublicSignalement(updatedSignalement, {
                roundCoordinates: !isOwner,
              })
            : updatedSignalement,
      );
    } catch (error) {
      if (error instanceof ImagePrivacyError) {
        res.status(400).json({ error: error.message });
        return;
      }
      console.error("❌ Error updating signalement:", error);
      res.status(500).json({ error: "Erreur lors de la mise à jour du signalement" });
    }
  });

  app.delete("/api/signalements/:id", isAuthenticated, signalementMutationLimiter, async (req: any, res) => {
    try {
      const signalement = await storage.getSignalement(req.params.id);

      if (!signalement) {
        return res.status(404).json({ error: "Signalement non trouvé" });
      }

      const userId = req.user.claims.sub;
      const isModerator = ["admin", "moderateur", "moderator"].includes(req.user.role);
      const isOwner = signalement.userId === userId;

      if (!isOwner && !isModerator) {
        return res.status(403).json({ error: "Vous n'êtes pas autorisé à supprimer ce signalement" });
      }

      const success = await storage.deleteSignalement(req.params.id);

      if (!success) {
        return res.status(404).json({ error: "Signalement non trouvé" });
      }

      // 🔒 Audit logging (non-bloquant) - Log après suppression réussie
      storage.logAudit({
        userId,
        action: "DELETE_SIGNALEMENT",
        resourceType: "signalement",
        resourceId: req.params.id,
        details: {
          titre: signalement.titre,
          categorie: signalement.categorie,
          isSOS: signalement.isSOS,
        },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
        severity: "warning",
      }).catch(err => console.error("[AUDIT] Erreur log:", err));

      res.json({ message: "Signalement supprimé avec succès" });
    } catch (error) {
      console.error("Error deleting signalement:", error);
      res.status(500).json({ error: "Erreur lors de la suppression du signalement" });
    }
  });

  app.patch("/api/signalements/:id/statut", isAuthenticated, signalementMutationLimiter, async (req: any, res) => {
    try {
      const currentUser = await storage.getUser(req.user.claims.sub);
      if (!currentUser || !["admin", "moderateur", "moderator"].includes(currentUser.role || "")) {
        return res.status(403).json({ error: "Seuls les modérateurs peuvent modifier le statut" });
      }

      const { statut } = req.body;

      if (!statut || !["en_attente", "en_cours", "resolu", "rejete"].includes(statut)) {
        return res.status(400).json({ error: "Statut invalide" });
      }

      const existingSignalement = await storage.getSignalement(req.params.id);
      if (!existingSignalement) {
        return res.status(404).json({ error: "Signalement non trouvé" });
      }

      const signalement = await storage.updateSignalementStatut(req.params.id, statut);

      if (!signalement) {
        return res.status(404).json({ error: "Signalement non trouvé" });
      }

      // Les points sont attribués automatiquement dans updateSignalementStatut
      // +10 points quand le statut passe à "résolu"

      // Notify signalement owner
      const statusMessages: Record<string, string> = {
        en_attente: "Votre signalement est en attente de traitement",
        en_cours: "Votre signalement est en cours de traitement",
        resolu: signalement.categorie === "personne_recherchee" ? "La personne recherchée a été retrouvée" : "Votre signalement a été résolu",
        rejete: "Votre signalement a été rejeté"
      };

      await storage.notifySignalementOwner(
        req.params.id,
        statut === "resolu" ? "resolu" : "info",
        "Mise à jour du statut",
        statusMessages[statut] || "Le statut de votre signalement a été mis à jour"
      );

      res.json(signalement);
    } catch (error) {
      console.error("Error updating signalement statut:", error);
      res.status(500).json({ error: "Erreur lors de la mise à jour du statut" });
    }
  });

  app.post("/api/signalements/:id/like", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const signalement = await storage.getSignalement(req.params.id);

      if (!signalement) {
        return res.status(404).json({ error: "Signalement non trouvé" });
      }

      const { signalement: updatedSignalement, isLiked } = await storage.likeSignalement(req.params.id, userId);

      if (!updatedSignalement) {
        return res.status(404).json({ error: "Signalement non trouvé" });
      }

      // Notify signalement owner only on like (not unlike)
      if (isLiked) {
        await storage.notifySignalementOwner(
          req.params.id,
          "like",
          "❤️ Nouveau like",
          "Quelqu'un a aimé votre signalement"
        );
      }

      res.json({
        ...toPublicSignalement(updatedSignalement, {
          roundCoordinates: true,
        }),
        isLiked,
      });
    } catch (error) {
      console.error("Error liking signalement:", error);
      res.status(500).json({ error: "Erreur lors du like" });
    }
  });

  app.post("/api/signalements/:id/share", async (req, res) => {
    try {
      const signalement = await storage.shareSignalement(req.params.id);

      if (!signalement) {
        return res.status(404).json({ error: "Signalement non trouvé" });
      }

      // Notify signalement owner about share
      await storage.notifySignalementOwner(
        req.params.id,
        "info",
        "🔗 Partage",
        "Quelqu'un a partagé votre signalement"
      );

      res.json(toPublicSignalement(signalement));
    } catch (error) {
      console.error("Error sharing signalement:", error);
      res.status(500).json({ error: "Erreur lors du partage" });
    }
  });

  // ----------------------------------------
  // ROUTES COMMENTAIRES
  // ----------------------------------------
  app.get("/api/signalements/:id/commentaires", async (req, res) => {
    try {
      const commentaires = await storage.getCommentaires(req.params.id);
      res.json(commentaires);
    } catch (error) {
      console.error("Error fetching commentaires:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des commentaires" });
    }
  });

  app.post("/api/commentaires", isAuthenticated, async (req: any, res: Response) => {
    try {
      const userId = req.user.claims.sub;
      const { signalementId, contenu, auteur } = req.body;

      // 🔍 Modération du commentaire
      const moderationResult = await moderateContent(
        contenu,
        "commentaire",
        req.body.language || "fr"
      );

      await logModerationAction(userId, contenu, moderationResult, "commentaire");

      if (!moderationResult.isApproved) {
        return res.status(400).json({
          error: "content_moderated",
          severity: moderationResult.severity,
          flaggedWords: moderationResult.flaggedWords,
          reason: moderationResult.reason,
          suggestion: moderationResult.suggestion,
        });
      }

      const validationResult = insertCommentaireSchema.safeParse({
        ...req.body,
        userId: userId, // Use authenticated user ID
      });

      if (!validationResult.success) {
        const errorMessage = fromZodError(validationResult.error).toString();
        return res.status(400).json({ error: errorMessage });
      }

      const commentaire = await storage.createCommentaire(validationResult.data);

      // Notify signalement owner about new comment
      await storage.notifySignalementOwner(
        validationResult.data.signalementId,
        "comment",
        "💬 Nouveau commentaire",
        "Quelqu'un a commenté votre signalement"
      );

      res.status(201).json(commentaire);
    } catch (error) {
      console.error("Error creating commentaire:", error);
      res.status(500).json({ error: "Erreur lors de la création du commentaire" });
    }
  });

  // ----------------------------------------
  // ROUTES NOTIFICATIONS
  // ----------------------------------------
  app.get("/api/notifications", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const notifications = await storage.getUserNotifications(userId);
      res.json(notifications);
    } catch (error) {
      console.error("Error fetching notifications:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des notifications" });
    }
  });

  app.get("/api/notifications/unread-count", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const count = await storage.getUnreadNotificationsCount(userId);
      res.json({ count });
    } catch (error) {
      console.error("Error fetching unread count:", error);
      res.status(500).json({ error: "Erreur lors de la récupération du nombre de notifications non lues" });
    }
  });

  app.patch("/api/notifications/:id/read", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const existing = await storage.getNotificationById(req.params.id);
      if (!existing) {
        return res.status(404).json({ error: "Notification non trouvée" });
      }
      if (existing.userId !== userId) {
        return res.status(403).json({ error: "Accès non autorisé" });
      }
      const notification = await storage.markNotificationAsRead(req.params.id);
      res.json(notification);
    } catch (error) {
      console.error("Error marking notification as read:", error);
      res.status(500).json({ error: "Erreur lors de la mise à jour de la notification" });
    }
  });

  app.post("/api/notifications/mark-all-read", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      await storage.markAllNotificationsAsRead(userId);
      res.json({ message: "Toutes les notifications ont été marquées comme lues" });
    } catch (error) {
      console.error("Error marking all notifications as read:", error);
      res.status(500).json({ error: "Erreur lors de la mise à jour des notifications" });
    }
  });

  app.delete("/api/notifications/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const notificationId = req.params.id;

      const notification = await storage.getNotificationById(notificationId);

      if (!notification) {
        return res.status(404).json({ error: "Notification non trouvée" });
      }

      if (notification.userId !== userId) {
        return res.status(403).json({ error: "Non autorisé" });
      }

      const success = await storage.deleteNotification(notificationId);

      if (!success) {
        return res.status(500).json({ error: "Erreur lors de la suppression" });
      }

      res.json({ message: "Notification supprimée avec succès" });
    } catch (error) {
      console.error("Error deleting notification:", error);
      res.status(500).json({ error: "Erreur lors de la suppression de la notification" });
    }
  });

  app.delete("/api/notifications", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      await storage.deleteAllUserNotifications(userId);
      res.json({ message: "Toutes les notifications ont été supprimées" });
    } catch (error) {
      console.error("Error deleting all notifications:", error);
      res.status(500).json({ error: "Erreur lors de la suppression des notifications" });
    }
  });

  // ----------------------------------------
  // ROUTES PUSH NOTIFICATIONS
  // ----------------------------------------
  app.post("/api/push/subscribe", async (req: any, res) => {
    try {
      const { endpoint, keys, latitude, longitude, radiusKm } = req.body;
      const userId = req.user?.claims?.sub || null;
      
      if (!endpoint || !keys?.p256dh || !keys?.auth) {
        return res.status(400).json({ error: "Données d'abonnement invalides" });
      }

      const { saveSubscription } = await import("../pushService");
      await saveSubscription(userId, { endpoint, keys }, latitude, longitude, radiusKm);
      
      res.json({ message: "Abonnement aux notifications activé" });
    } catch (error) {
      console.error("Error subscribing to push:", error);
      res.status(500).json({ error: "Erreur lors de l'abonnement" });
    }
  });

  app.post("/api/push/native-subscribe", isAuthenticated, async (req: any, res) => {
    const parsed = z.object({ token: z.string().trim().min(20).max(512) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Jeton de notification mobile invalide" });
    try {
      const { saveSubscription } = await import("../pushService");
      await saveSubscription(req.user.claims.sub, {
        endpoint: `expo:${parsed.data.token}`,
        keys: { p256dh: "native", auth: "native" },
      });
      res.json({ message: "Notifications mobiles activées" });
    } catch (error) {
      console.error("Error subscribing native push:", error);
      res.status(500).json({ error: "Erreur lors de l'activation des notifications mobiles" });
    }
  });

  app.post("/api/push/unsubscribe", async (req: any, res) => {
    try {
      const { endpoint } = req.body;
      
      if (!endpoint) {
        return res.status(400).json({ error: "Endpoint requis" });
      }

      const { removeSubscription } = await import("../pushService");
      await removeSubscription(endpoint);
      
      res.json({ message: "Désabonnement réussi" });
    } catch (error) {
      console.error("Error unsubscribing from push:", error);
      res.status(500).json({ error: "Erreur lors du désabonnement" });
    }
  });

  app.post("/api/push/update-location", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const { endpoint, latitude, longitude, radiusKm } = req.body;
      
      if (!endpoint || latitude === undefined || longitude === undefined) {
        return res.status(400).json({ error: "Données de localisation invalides" });
      }

      const { db } = await import("../db");
      const { pushSubscriptions } = await import("@workspace/db");
      const { eq, and } = await import("drizzle-orm");
      
      const [subscription] = await db.select().from(pushSubscriptions)
        .where(and(
          eq(pushSubscriptions.endpoint, endpoint),
          eq(pushSubscriptions.userId, userId)
        ));
      
      if (!subscription) {
        return res.status(403).json({ error: "Subscription non autorisée" });
      }

      const { updateSubscriptionLocation } = await import("../pushService");
      await updateSubscriptionLocation(endpoint, latitude, longitude, radiusKm);
      
      res.json({ message: "Localisation mise à jour" });
    } catch (error) {
      console.error("Error updating push location:", error);
      res.status(500).json({ error: "Erreur lors de la mise à jour" });
    }
  });

  app.get("/api/push/vapid-key", (req, res) => {
    const vapidPublicKey = process.env.VAPID_PUBLIC_KEY || '';
    res.json({ vapidPublicKey });
  });

  app.get("/api/push/preferences", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const { getPreferences } = await import("../pushService");
      const preferences = await getPreferences(userId);
      res.json(preferences);
    } catch (error) {
      console.error("Error getting notification preferences:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des préférences" });
    }
  });

  app.put("/api/push/preferences", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const { securityAlerts, weatherAlerts, pharmacyUpdates, generalNews, radiusKm } = req.body;
      const { updatePreferences } = await import("../pushService");
      const updated = await updatePreferences(userId, {
        securityAlerts,
        weatherAlerts,
        pharmacyUpdates,
        generalNews,
        radiusKm,
      });
      res.json(updated);
    } catch (error) {
      console.error("Error updating notification preferences:", error);
      res.status(500).json({ error: "Erreur lors de la mise à jour des préférences" });
    }
  });

  app.get("/api/push/subscriptions", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const { getUserSubscriptions } = await import("../pushService");
      const subscriptions = await getUserSubscriptions(userId);
      res.json(subscriptions);
    } catch (error) {
      console.error("Error getting subscriptions:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des abonnements" });
    }
  });

  // ----------------------------------------
  // EXPÉRIENCE DU LIEU (OPT-IN, PHASE 1)
  // ----------------------------------------
  app.get("/api/place-experience/config", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const [config, readiness] = await Promise.all([
        getPlaceExperienceConfig(),
        getPlaceExperienceReadiness(userId),
      ]);
      res.json({
        config,
        readiness: {
          enabled: readiness.enabled,
          locationPermissionGranted: readiness.locationPermissionGranted,
          pushSubscriptionActive: readiness.pushSubscriptionActive,
        },
      });
    } catch (error) {
      console.error("Error getting place experience config:", error);
      res.status(500).json({ error: "Erreur lors de la récupération de la configuration" });
    }
  });

  // Public minimized context: no identity, visit history, comments or coordinates.
  app.get("/api/place-experience/context/:placeId", placeExperienceReadLimiter, async (req, res) => {
    try {
      const placeId = String(req.params.placeId);
      const context = await getPlaceExperienceContext(placeId);
      if (!context) return res.status(404).json({ error: "Lieu introuvable" });
      const [signals, offers] = await Promise.all([
        storage.getSignalements({ placeId, limit: 20 }),
        storage.getOffers({ placeId, limit: 20 }),
      ]);
      const now = Date.now();
      const freshness = (value: Date | string | null | undefined) => {
        if (!value) return "date inconnue";
        const days = Math.max(0, Math.floor((now - new Date(value).getTime()) / 86_400_000));
        return days === 0 ? "aujourd'hui" : days === 1 ? "il y a 1 jour" : `il y a ${days} jours`;
      };
      const practicalSignalTypes = new Set([
        "route_bloquee",
        "travaux",
        "inondation",
        "embouteillage",
        "etablissement_ferme",
        "service_indisponible",
        "mobile_money_retrait",
        "mobile_money_depot",
        "mobile_money_liquidite",
      ]);
      const eligibleSignals = signals.filter((item: any) =>
        item.statut !== "rejete" && item.moderationStatus !== "rejected" &&
        (!item.expiresAt || new Date(item.expiresAt).getTime() > now),
      );
      const signalEntries = eligibleSignals.filter((item: any) =>
        Boolean(item.signalType) || practicalSignalTypes.has(item.contributionType),
      ).map((item: any) => ({
        type: "signal",
        title: item.titre,
        category: item.categorie,
        source: item.sourceName || item.sourceType || "Contribution citoyenne",
        status: item.statut || item.verificationStatus || "Information non confirmée",
        observedAt: item.createdAt,
        freshness: freshness(item.createdAt),
      }));
      const incidents = eligibleSignals.filter((item: any) =>
        !item.signalType && !practicalSignalTypes.has(item.contributionType),
      ).map((item: any) => ({
        type: "incident",
        title: item.titre,
        category: item.categorie,
        source: item.sourceName || item.sourceType || "Contribution citoyenne",
        status: item.statut || item.verificationStatus || "Information non confirmée",
        observedAt: item.createdAt,
        freshness: freshness(item.createdAt),
      }));
      const practicalOffers = offers.map((item: any) => ({
        type: "signal",
        title: item.title,
        category: item.category,
        source: item.sourceName || item.sourceType || "Source externe",
        status: item.status || "Information non confirmée",
        observedAt: item.updatedAt || item.createdAt,
        freshness: freshness(item.updatedAt || item.createdAt),
      }));
      res.json({
        ...context,
        incidents,
        signals: [...signalEntries, ...practicalOffers],
        insufficientData: context.insufficientData && incidents.length === 0 && practicalOffers.length === 0,
        disclaimer: "Informations communautaires et pratiques, sans score de sécurité ni garantie.",
        // Keep the categories explicit for consumers (and avoid implying that
        // an offer is an incident or a community perception).
        practicalSignals: [...signalEntries, ...practicalOffers],
        offers: practicalOffers,
      });
    } catch (error) {
      console.error("Error getting place experience context:", error);
      res.status(500).json({ error: "Erreur lors de la récupération du contexte du lieu" });
    }
  });

  app.put(
    "/api/place-experience/consent",
    isAuthenticated,
    placeExperienceMutationLimiter,
    async (req: any, res) => {
      const parsed = placeExperienceConsentInputSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Consentement d'expérience du lieu invalide" });
      }

      try {
        const userId = req.user.claims.sub;
        const config = await getPlaceExperienceConfig();
        if (parsed.data.enabled && !config.enabled) {
          return res.status(409).json({ error: "La fonctionnalité n'est pas disponible" });
        }
        if (parsed.data.enabled && !parsed.data.locationPermissionGranted) {
          return res.status(400).json({ error: "La permission de localisation est requise" });
        }

        const readiness = await getPlaceExperienceReadiness(userId);
        if (parsed.data.enabled && !readiness.pushSubscriptionActive) {
          return res.status(409).json({ error: "Un abonnement push actif est requis" });
        }

        const consent = await savePlaceExperienceConsent(
          userId,
          parsed.data.enabled,
          parsed.data.locationPermissionGranted,
        );
        res.json({
          consent: {
            enabled: consent.enabled,
            locationPermissionGranted: consent.locationPermissionGranted,
            updatedAt: consent.updatedAt,
          },
        });
      } catch (error) {
        console.error("Error saving place experience consent:", error);
        res.status(500).json({ error: "Erreur lors de l'enregistrement du consentement" });
      }
    },
  );

  app.post(
    "/api/place-experience/presence",
    isAuthenticated,
    placeExperienceMutationLimiter,
    async (req: any, res) => {
      const parsed = placeExperiencePresenceInputSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Observation de présence invalide" });
      }

      try {
        const userId = req.user.claims.sub;
        const [config, readiness] = await Promise.all([
          getPlaceExperienceConfig(),
          getPlaceExperienceReadiness(userId),
        ]);
        const blockReason = getPlaceExperienceBlockReason(config, readiness);
        if (blockReason === "feature_disabled") {
          return res.status(409).json({ error: "La fonctionnalité n'est pas disponible", reason: blockReason });
        }
        if (blockReason) {
          return res.status(403).json({
            error: "Le consentement, la localisation et les notifications push sont requis",
            reason: blockReason,
            readiness: {
              enabled: readiness.enabled,
              locationPermissionGranted: readiness.locationPermissionGranted,
              pushSubscriptionActive: readiness.pushSubscriptionActive,
            },
          });
        }

        const result = await recordPresence(userId, {
          ...parsed.data,
          observedAt: new Date(),
        }, config);

        if (!result) {
          return res.json({
            place: null,
            placeState: "unmapped",
            previouslyVisited: false,
            checkInEligible: false,
            reason: "no_place_nearby",
          });
        }

        res.json({
          place: {
            id: result.place?.id,
            name: result.place?.name,
            placeType: result.place?.placeType,
            latitude: result.place?.latitude,
            longitude: result.place?.longitude,
          },
          visit: {
            id: result.visit.id,
            status: result.visit.status,
            startedAt: result.visit.startedAt,
            lastSeenAt: result.visit.lastSeenAt,
            estimatedDurationSeconds: result.visit.estimatedDurationSeconds,
            checkInTriggeredAt: result.visit.checkInTriggeredAt,
          },
          placeState: result.placeState,
          previouslyVisited: result.previouslyVisited,
          checkInEligible: result.checkInEligible,
          reason: result.reason,
        });
      } catch (error) {
        console.error("Error recording place experience presence:", error);
        res.status(500).json({ error: "Erreur lors de l'enregistrement de la présence" });
      }
    },
  );

  app.post(
    "/api/place-experience/visits/:visitId/response",
    isAuthenticated,
    placeExperienceMutationLimiter,
    async (req: any, res) => {
      const parsed = placeExperienceResponseInputSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Réponse d'expérience du lieu invalide" });
      }

      try {
        const experience = await recordPlaceExperience({
          userId: req.user.claims.sub,
          visitId: req.params.visitId,
          ...parsed.data,
        });
        if (experience.outcome === "not_found") {
          return res.status(404).json({ error: "Présence éligible introuvable" });
        }
        if (experience.outcome === "duplicate") {
          return res.status(409).json({ error: "Une réponse existe déjà pour cette présence" });
        }
        res.status(201).json({
          id: experience.experience.id,
          visitId: experience.experience.visitId,
          perception: experience.experience.perception,
          createdAt: experience.experience.createdAt,
        });
      } catch (error: any) {
        if (error?.code === "23505") {
          return res.status(409).json({ error: "Une réponse existe déjà pour cette présence" });
        }
        console.error("Error recording place experience response:", error);
        res.status(500).json({ error: "Erreur lors de l'enregistrement de la perception" });
      }
    },
  );

  app.post(
    "/api/place-experience/visits/:visitId/defer",
    isAuthenticated,
    placeExperienceMutationLimiter,
    async (req: any, res) => {
      try {
        const visit = await deferPlaceExperience(req.user.claims.sub, req.params.visitId);
        if (!visit) {
          return res.status(404).json({ error: "Présence éligible introuvable" });
        }
        res.json({
          id: visit.id,
          status: visit.status,
          checkInTriggeredAt: visit.checkInTriggeredAt,
        });
      } catch (error) {
        console.error("Error deferring place experience:", error);
        res.status(500).json({ error: "Erreur lors du report de l'expérience" });
      }
    },
  );

  app.post(
    "/api/place-experience/candidates",
    isAuthenticated,
    placeExperienceMutationLimiter,
    async (req: any, res) => {
      const mediaDataUrl = typeof req.body?.mediaDataUrl === "string" ? req.body.mediaDataUrl : undefined;
      if (mediaDataUrl && (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=\s]+$/i.test(mediaDataUrl) || mediaDataUrl.length > 7_000_000)) {
        return res.status(400).json({ error: "Photo JPEG invalide ou trop volumineuse" });
      }
      const parsed = insertPlaceExperienceCandidateSchema.safeParse({
        ...req.body,
        mediaUrl: undefined,
        userId: req.user.claims.sub,
      });
      if (!parsed.success) {
        return res.status(400).json({ error: "Candidat de lieu invalide" });
      }

      try {
        let candidate = await createPlaceExperienceCandidate(parsed.data);
        if (mediaDataUrl) {
          candidate = (await attachPlaceExperienceCandidateMedia(
            req.user.claims.sub,
            candidate.id,
            mediaDataUrl,
          )) ?? candidate;
        }
        res.status(201).json({
          id: candidate.id,
          name: candidate.name,
          category: candidate.category,
          status: candidate.status,
          createdAt: candidate.createdAt,
        });
      } catch (error) {
        console.error("Error creating place experience candidate:", error);
        res.status(500).json({ error: "Erreur lors de la création du candidat de lieu" });
      }
    },
  );

  registerPlaceExperienceCandidateMediaRoute(app);

  app.get(
    "/api/admin/place-experience/candidates",
    isAuthenticated,
    async (req: any, res) => {
      const role = req.user?.role;
      if (!["admin", "moderateur", "moderator"].includes(role)) {
        return res.status(403).json({ error: "Accès réservé à la modération" });
      }
      try {
        const status = typeof req.query.status === "string" ? req.query.status : "PENDING";
        if (!["PENDING", "APPROVED", "REJECTED"].includes(status)) {
          return res.status(400).json({ error: "Statut de modération invalide" });
        }
        res.setHeader("Cache-Control", "no-store");
        res.json(await listPlaceExperienceCandidates(status));
      } catch (error) {
        console.error("Error listing place experience candidates:", error);
        res.status(500).json({ error: "Erreur lors de la récupération des candidats" });
      }
    },
  );

  app.patch(
    "/api/admin/place-experience/candidates/:candidateId",
    isAuthenticated,
    placeExperienceMutationLimiter,
    async (req: any, res) => {
      const role = req.user?.role;
      if (!["admin", "moderateur", "moderator"].includes(role)) {
        return res.status(403).json({ error: "Accès réservé à la modération" });
      }
      const parsed = z.object({
        status: z.enum(["APPROVED", "REJECTED"]),
        note: z.string().trim().max(1000).optional().nullable(),
      }).safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: "Décision de modération invalide" });
      try {
        const candidate = await moderatePlaceExperienceCandidate({
          candidateId: req.params.candidateId,
          status: parsed.data.status,
          note: parsed.data.note,
          moderatorId: req.user.claims.sub,
        });
        if (!candidate) return res.status(404).json({ error: "Candidat introuvable ou déjà modéré" });
        // Approval only changes candidate status; it does not fabricate an official place.
        storage.logAudit({
          userId: req.user.claims.sub,
          action: "ADMIN_MODERATE_PLACE_CANDIDATE",
          resourceType: "place_experience_candidate",
          resourceId: candidate.id,
          details: {
            status: parsed.data.status,
            note: parsed.data.note ?? null,
          },
          ipAddress: req.ip,
          userAgent: req.get("user-agent"),
          severity: "info",
        }).catch((err) => console.error("[AUDIT] Erreur log moderation candidat:", err));

        res.json({
          id: candidate.id,
          status: candidate.status,
          associatedPlaceId: candidate.associatedPlaceId,
          moderationNote: candidate.moderationNote,
          moderatedAt: candidate.moderatedAt,
        });
      } catch (error) {
        console.error("Error moderating place experience candidate:", error);
        res.status(500).json({ error: "Erreur lors de la modération du candidat" });
      }
    },
  );

  app.get(
    "/api/place-experience/candidates/:candidateId",
    isAuthenticated,
    async (req: any, res) => {
      try {
        const candidate = await getOwnedCandidate(req.user.claims.sub, req.params.candidateId);
        if (!candidate) {
          return res.status(404).json({ error: "Candidat de lieu introuvable" });
        }
        res.json(candidate);
      } catch (error) {
        console.error("Error getting place experience candidate:", error);
        res.status(500).json({ error: "Erreur lors de la récupération du candidat" });
      }
    },
  );

  app.get(
    "/api/place-experience/visits/:visitId",
    isAuthenticated,
    async (req: any, res) => {
      try {
        const visit = await getOwnedVisit(req.user.claims.sub, req.params.visitId);
        if (!visit) {
          return res.status(404).json({ error: "Présence introuvable" });
        }
        res.json(visit);
      } catch (error) {
        console.error("Error getting place experience visit:", error);
        res.status(500).json({ error: "Erreur lors de la récupération de la présence" });
      }
    },
  );

  // ----------------------------------------
  // ROUTES PROFIL PUBLIC
  // ----------------------------------------
  app.get("/api/users/:userId", async (req, res) => {
    try {
      const user = await storage.getUserById(req.params.userId);
      if (!user) {
        return res.status(404).json({ error: "Utilisateur non trouvé" });
      }
      // Ne retourner que les informations publiques
      const publicUser = {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        ville: user.ville,
        metier: user.metier,
        bio: user.bio,
        profileImageUrl: user.profileImageUrl,
        createdAt: user.createdAt,
      };
      res.json(publicUser);
    } catch (error) {
      console.error("Error fetching user:", error);
      res.status(500).json({ error: "Erreur lors de la récupération de l'utilisateur" });
    }
  });

  app.get("/api/users/:userId/signalements", async (req: any, res) => {
    try {
      const requestedUserId = req.params.userId;
      const authenticatedUserId = req.user?.claims?.sub ?? req.user?.id;

      if (!authenticatedUserId) {
        return res.status(401).json({ error: "Authentification requise" });
      }

      const isModerator = ["admin", "moderateur", "moderator"].includes(
        req.user?.role,
      );
      const isOwner = authenticatedUserId === requestedUserId;

      if (!isOwner && !isModerator) {
        return res.status(403).json({ error: "Accès non autorisé" });
      }

      const signalements = await storage.getSignalementsByUserId(requestedUserId);
      res.json(
        isModerator
          ? signalements
          : signalements.map((signalement) =>
              toPublicSignalement(signalement, {
                roundCoordinates: !isOwner,
              }),
            ),
      );
    } catch (error) {
      console.error("Error fetching user signalements:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des signalements" });
    }
  });

  // ----------------------------------------
  // ROUTES TRACKING GPS
  // ----------------------------------------
  app.post("/api/tracking/start", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const {
        latitude,
        longitude,
        destinationLabel,
        destinationPlaceId,
        destinationLatitude,
        destinationLongitude,
        contactIds,
      } = req.body || {};
      const requestedContactIds = Array.isArray(contactIds)
        ? contactIds.filter((id: unknown): id is string => typeof id === "string")
        : [];
      const emergencyContacts = await storage.getEmergencyContacts(userId);
      const selectedContacts = requestedContactIds.length > 0
        ? emergencyContacts.filter((contact) => requestedContactIds.includes(contact.id))
        : emergencyContacts;
      let safeDestinationPlaceId: string | null = null;
      if (typeof destinationPlaceId === "string" && destinationPlaceId.trim()) {
        const [destinationPlace] = await db
          .select({ id: places.id })
          .from(places)
          .where(eq(places.id, destinationPlaceId.trim()))
          .limit(1);
        safeDestinationPlaceId = destinationPlace?.id || null;
      }
      const session = await storage.startTrackingSession(userId, {
        destinationLabel: typeof destinationLabel === "string" ? destinationLabel.trim() : null,
        destinationPlaceId: safeDestinationPlaceId,
        destinationLatitude: typeof destinationLatitude === "number" || typeof destinationLatitude === "string" ? destinationLatitude : null,
        destinationLongitude: typeof destinationLongitude === "number" || typeof destinationLongitude === "string" ? destinationLongitude : null,
        sharedContactIds: requestedContactIds.length > 0 ? selectedContacts.map((contact) => contact.id) : null,
      });
      
      // Envoyer une notification aux contacts d'urgence
      try {
        const user = await storage.getUser(userId);
        
        if (user && selectedContacts.length > 0) {
          const userName = `${user.firstName || ''} ${user.lastName || ''}`.trim() || 'Utilisateur';
          
          // Get initial location if provided
          let initialLocation: { latitude: number; longitude: number; address?: string } | undefined;
          if (latitude && longitude) {
            const geocodeResult = await reverseGeocode(latitude, longitude);
            initialLocation = {
              latitude,
              longitude,
              address: geocodeResult.address
            };
          }
          
          // Envoyer des emails à tous les contacts avec email
          const emailPromises = selectedContacts
            .filter(contact => contact.email)
            .map(contact => 
              sendEmergencyTrackingStartEmail(
                contact.email!,
                contact.name,
                userName,
                `https://${process.env.RAILWAY_PUBLIC_DOMAIN || process.env.REPLIT_DEV_DOMAIN || process.env.APP_DOMAIN || 'burkinawatch.com'}/tracking-live`,
                initialLocation
              ).catch(err => {
                console.error(`❌ Erreur envoi email à ${contact.email}:`, err);
                return null;
              })
            );
          
          await Promise.all(emailPromises);
          console.log(`✅ Notifications envoyées à ${emailPromises.length} contacts d'urgence pour ${userName}`);
        }
      } catch (notificationError) {
        console.error("⚠️ Erreur lors de l'envoi des notifications (non bloquant):", notificationError);
        // Ne pas bloquer le démarrage du tracking si les notifications échouent
      }
      
      res.status(201).json(session);
    } catch (error) {
      console.error("Error starting tracking session:", error);
      res.status(500).json({ error: "Erreur lors du démarrage du tracking" });
    }
  });

  // Stop tracking session
  app.post("/api/tracking/stop", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;

      // Récupérer la session active
      const activeSession = await storage.getActiveTrackingSession(userId);

      if (!activeSession) {
        console.log(`⚠️ Tentative d'arrêt de tracking sans session active pour l'utilisateur ${userId}`);
        return res.status(404).json({ error: "Aucune session de tracking active" });
      }

      // Arrêter la session en utilisant l'ID de la session
      const session = await storage.stopTrackingSession(activeSession.id);

      if (!session) {
        return res.status(404).json({ error: "Erreur lors de l'arrêt de la session" });
      }

      // Récupérer les points de localisation de cette session
      const locations = await storage.getLocationPointsBySession(session.id);

      let geocodedAddress = "Adresse non disponible";
      let lastLocation: any = null;

      // Send email with location address and GPX file
      if (locations.length > 0) {
        // Get the last location point for address
        lastLocation = locations[locations.length - 1];

        // Get user info for email
        const user = await storage.getUser(userId);

        // Reverse geocode the last location to get address
        const geocodeResult = await reverseGeocode(lastLocation.latitude, lastLocation.longitude);
        geocodedAddress = geocodeResult.address;

        if (user?.email) {
          // Générer le fichier GPX
          const gpxContent = generateGPX(locations);

          // Send email with address and GPX file
          try {
            await sendLocationEmail(
              user.email,
              `${user.firstName || ''} ${user.lastName || ''}`.trim() || 'Utilisateur',
              geocodedAddress,
              locations.length,
              gpxContent,
              session.id
            );
            console.log(`✅ Email envoyé à ${user.email} avec l'adresse: ${geocodedAddress} et le fichier GPX`);
          } catch (emailError) {
            console.error('❌ Échec de l\'envoi de l\'email:', emailError);
            // Don't fail the request if email fails
          }
        } else {
          console.log(`⚠️ Aucun email configuré pour l'utilisateur ${userId}`);
        }
      }

      // Récupérer les contacts d'urgence
      const allContacts = await storage.getEmergencyContacts(userId);
      const contacts = activeSession.sharedContactIds?.length
        ? allContacts.filter((contact) => activeSession.sharedContactIds?.includes(contact.id))
        : allContacts;

      // Si des contacts existent, créer les URLs WhatsApp avec l'adresse géocodée
      if (contacts && contacts.length > 0 && lastLocation) {
        const mapsUrl = `https://www.google.com/maps?q=${lastLocation.latitude},${lastLocation.longitude}`;

        const user = await storage.getUser(userId);
        const userName = `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || 'Un utilisateur';

        // Message avec l'adresse géocodée
        const message = `🚨 ${userName} a terminé son suivi de localisation.\n\n📍 Position finale:\n${geocodedAddress}\n\n🗺️ Voir sur la carte:\n${mapsUrl}\n\n${locations.length} points enregistrés.`;

        const whatsappUrls = contacts.map(contact => {
          const cleanPhone = contact.phone.replace(/[^\d+]/g, '');
          return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
        });

        console.log(`✅ ${whatsappUrls.length} URLs WhatsApp générées avec l'adresse: ${geocodedAddress}`);
        return res.json({ ...session, whatsappUrls, address: geocodedAddress });
      }

      res.json(session);
    } catch (error) {
      console.error("Error stopping tracking session:", error);
      res.status(500).json({ error: "Erreur lors de l'arrêt du tracking" });
    }
  });

  app.post("/api/tracking/arrive", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const session = await storage.confirmTrackingArrival(userId);
      if (!session) {
        return res.status(404).json({ error: "Aucune protection de déplacement active" });
      }
      res.json(session);
    } catch (error) {
      console.error("Error confirming tracking arrival:", error);
      res.status(500).json({ error: "Impossible de confirmer l'arrivée" });
    }
  });

  // Helper function to generate GPX file
  function generateGPX(locations: any[]): string {
    const gpxHeader = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Burkina Watch" xmlns="http://www.topografix.com/GPX/1/1">
  <trk>
    <name>Session de localisation en direct</name>
    <trkseg>`;

    const gpxPoints = locations.map(loc =>
      `      <trkpt lat="${loc.latitude}" lon="${loc.longitude}">
        <time>${new Date(loc.timestamp).toISOString()}</time>
      </trkpt>`
    ).join('\n');

    const gpxFooter = `
    </trkseg>
  </trk>
</gpx>`;

    return gpxHeader + '\n' + gpxPoints + gpxFooter;
  }

  app.get("/api/tracking/session", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const session = await storage.getActiveTrackingSession(userId);

      if (!session) {
        return res.status(404).json({ error: "Aucune session de tracking active" });
      }

      const lastPoint = await storage.getLatestLocationPointBySession(session.id);
      res.json(toTrackingSessionView(session, lastPoint));
    } catch (error) {
      console.error("Error fetching active tracking session:", error);
      res.status(500).json({ error: "Erreur lors de la récupération de la session" });
    }
  });

  app.post("/api/tracking/location", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const activeSession = await storage.getActiveTrackingSession(userId);

      if (!activeSession) {
        return res.status(404).json({ error: "Aucune session de tracking active" });
      }

      const validationResult = insertLocationPointSchema.safeParse({
        ...req.body,
        sessionId: activeSession.id,
        userId,
      });

      if (!validationResult.success) {
        const errorMessage = fromZodError(validationResult.error).toString();
        return res.status(400).json({ error: errorMessage });
      }

      const locationPoint = await storage.addLocationPoint(validationResult.data);
      res.status(201).json(locationPoint);
    } catch (error) {
      console.error("Error adding location point:", error);
      res.status(500).json({ error: "Erreur lors de l'ajout du point de localisation" });
    }
  });

  app.get("/api/tracking/sessions", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const sessions = await storage.getUserTrackingSessions(userId);

      const sessionsWithTrajectory = await Promise.all(
        sessions.map(async (session) => {
          const points = await storage.getSessionLocationPoints(session.id);

          let trajectoryUrl = null;
          if (points.length > 0) {
            const sortedPoints = points.sort((a, b) =>
              new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
            );

            if (sortedPoints.length === 1) {
              const point = sortedPoints[0];
              trajectoryUrl = `https://www.google.com/maps?q=${point.latitude},${point.longitude}`;
            } else {
              const firstPoint = sortedPoints[0];
              const lastPoint = sortedPoints[sortedPoints.length - 1];

              const waypoints = sortedPoints.slice(1, -1)
                .filter((_, index) => index % Math.max(1, Math.floor((sortedPoints.length - 2) / 8)) === 0)
                .map(p => `${p.latitude},${p.longitude}`)
                .join('|');

              const origin = `${firstPoint.latitude},${firstPoint.longitude}`;
              const destination = `${lastPoint.latitude},${lastPoint.longitude}`;

              if (waypoints) {
                trajectoryUrl = `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}&waypoints=${waypoints}&travelmode=walking`;
              } else {
                trajectoryUrl = `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}&travelmode=walking`;
              }
            }
          }

          const lastPoint = points[points.length - 1];
          return {
            ...session,
            ...toTrackingSessionView(session, lastPoint),
            trajectoryUrl,
            pointCount: points.length
          };
        })
      );

      res.json(sessionsWithTrajectory);
    } catch (error) {
      console.error("Error fetching tracking sessions:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des sessions" });
    }
  });

  app.get("/api/tracking/sessions/:id/points", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const sessionId = req.params.id;

      const session = await storage.getActiveTrackingSession(userId);
      if (!session || session.id !== sessionId) {
        const sessions = await storage.getUserTrackingSessions(userId);
        const sessionExists = sessions.find(s => s.id === sessionId);

        if (!sessionExists) {
          return res.status(403).json({ error: "Session non trouvée ou non autorisée" });
        }
      }

      const points = await storage.getSessionLocationPoints(sessionId);
      res.json(points);
    } catch (error) {
      console.error("Error fetching session location points:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des points" });
    }
  });

  app.delete("/api/tracking/sessions/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const sessionId = req.params.id;

      const sessions = await storage.getUserTrackingSessions(userId);
      const sessionExists = sessions.find(s => s.id === sessionId);

      if (!sessionExists) {
        return res.status(404).json({ error: "Session non trouvée" });
      }

      const success = await storage.deleteTrackingSession(sessionId);

      if (!success) {
        return res.status(500).json({ error: "Erreur lors de la suppression de la session" });
      }

      res.json({ message: "Session supprimée avec succès" });
    } catch (error) {
      console.error("Error deleting tracking session:", error);
      res.status(500).json({ error: "Erreur lors de la suppression de la session" });
    }
  });

  // New routes for emergency contacts and panic alerts
  app.get("/api/emergency-contacts", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const contacts = await storage.getEmergencyContacts(userId);
      res.json(contacts);
    } catch (error) {
      console.error("Error fetching emergency contacts:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des contacts" });
    }
  });

  app.post("/api/emergency-contacts", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const validationResult = insertEmergencyContactSchema.safeParse({
        ...req.body,
        userId,
      });

      if (!validationResult.success) {
        const errorMessage = fromZodError(validationResult.error).toString();
        return res.status(400).json({ error: errorMessage });
      }

      const contact = await storage.createEmergencyContact(validationResult.data);
      res.status(201).json(contact);
    } catch (error) {
      console.error("Error creating emergency contact:", error);
      res.status(500).json({ error: "Erreur lors de la création du contact" });
    }
  });

  app.delete("/api/emergency-contacts/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const success = await storage.deleteEmergencyContact(req.params.id, userId);
      if (!success) {
        return res.status(404).json({ error: "Contact non trouvé ou accès non autorisé" });
      }
      res.json({ message: "Contact supprimé avec succès" });
    } catch (error) {
      console.error("Error deleting emergency contact:", error);
      res.status(500).json({ error: "Erreur lors de la suppression du contact" });
    }
  });

  app.post("/api/panic-alert", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const { latitude, longitude, address } = req.body;

      const contacts = await storage.getEmergencyContacts(userId);

      if (contacts.length === 0) {
        return res.status(400).json({ error: "Aucun contact d'urgence configuré" });
      }

      const user = await storage.getUser(userId);
      const userName = `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || 'Un utilisateur';

      // Demarrer une session de tracking d'urgence avec live location
      const trackingSession = await storage.startPanicTrackingSession(userId);

      // Ajouter le premier point de localisation
      await storage.addLocationPoint({
        sessionId: trackingSession.id,
        userId,
        latitude,
        longitude,
        accuracy: "10",
      });

      const sentTo = contacts.map(c => c.phone);

      // Creer le lien de suivi en direct
      const host = req.get('host') || process.env.RAILWAY_PUBLIC_DOMAIN || process.env.APP_DOMAIN || 'burkinawatch.com';
      const protocol = req.get('x-forwarded-proto') || 'https';
      const liveTrackingUrl = `${protocol}://${host}/track/${trackingSession.shareToken}`;

      // Message avec le lien de suivi en direct
      const message = `🚨 ALERTE URGENCE - ${userName} a besoin d'aide!\n\n📍 SUIVI EN DIRECT:\n${liveTrackingUrl}\n\nCliquez sur ce lien pour suivre sa position en temps reel. Reagissez rapidement!`;

      // Envoyer via WhatsApp pour chaque contact
      const whatsappPromises = contacts.map(contact => {
        const cleanPhone = contact.phone.replace(/[^\d+]/g, '');
        const whatsappUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;

        console.log(`Lien WhatsApp préparé pour le contact ${contact.name}`);
        return whatsappUrl;
      });

      const alert = await storage.createPanicAlert({
        userId,
        latitude,
        longitude,
        address: address || null,
        sentTo,
      });

      await storage.createNotification({
        userId,
        type: "panic_alert",
        title: "🚨 Alerte de securite avec suivi en direct",
        description: `Alerte panique envoyee a ${contacts.length} contact(s). Suivi en direct actif.`,
      });

      console.log(`🚨 Alerte panique avec Live Location activee pour ${userName}. Token: ${trackingSession.shareToken}`);

      // Retourner les URLs WhatsApp et les infos de tracking pour que le client puisse continuer le suivi
      res.status(201).json({
        ...alert,
        whatsappUrls: whatsappPromises,
        trackingSessionId: trackingSession.id,
        shareToken: trackingSession.shareToken,
        liveTrackingUrl,
        message: `Alerte envoyee avec suivi en direct. ${contacts.length} contact(s) notifies.`
      });
    } catch (error) {
      console.error("Error creating panic alert:", error);
      res.status(500).json({ error: "Erreur lors de l'envoi de l'alerte" });
    }
  });

  // Endpoint public pour recuperer la position en direct (sans authentification)
  // Securite: expose uniquement les donnees minimales necessaires
  app.get("/api/track/:shareToken", async (req, res) => {
    try {
      const { shareToken } = req.params;

      // Validation du format UUID
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (!uuidRegex.test(shareToken)) {
        return res.status(400).json({ error: "Token invalide" });
      }

      const session = await storage.getTrackingSessionByShareToken(shareToken);

      if (!session) {
        return res.status(404).json({ error: "Session de tracking introuvable" });
      }

      // Verifier que la session n'est pas trop ancienne (24h max)
      const sessionAge = Date.now() - new Date(session.startTime).getTime();
      const maxAge = 24 * 60 * 60 * 1000; // 24 heures
      if (sessionAge > maxAge) {
        return res.status(410).json({ error: "Session expiree" });
      }

      // Recuperer les points de localisation (limites aux 50 derniers pour la confidentialite)
      const allLocations = await storage.getSessionLocationPoints(session.id);
      const locations = allLocations.slice(-50);
      const lastPoint = allLocations[allLocations.length - 1];
      const sessionView = toTrackingSessionView(session, lastPoint);

      // Recuperer les infos de l'utilisateur - ANONYMISE (prenom uniquement)
      const user = await storage.getUser(session.userId);
      const userName = user?.firstName || 'Utilisateur';

      res.json({
        isActive: session.isActive,
        signalStatus: sessionView.signalStatus,
        lastLocationAt: sessionView.lastLocationAt,
        lastLocation: sessionView.lastLocation,
        isPanicMode: session.isPanicMode,
        startTime: session.startTime,
        endTime: session.endTime,
        userName, // Prenom uniquement, pas le nom complet
        locations: locations.map(loc => ({
          latitude: parseFloat(loc.latitude),
          longitude: parseFloat(loc.longitude),
          accuracy: loc.accuracy ? parseFloat(loc.accuracy) : null,
          timestamp: loc.timestamp,
        })),
      });
    } catch (error) {
      console.error("Error fetching live tracking:", error);
      res.status(500).json({ error: "Erreur lors de la recuperation du tracking" });
    }
  });

  app.get("/api/panic-alerts", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const alerts = await storage.getUserPanicAlerts(userId);
      res.json(alerts);
    } catch (error) {
      console.error("Error fetching panic alerts:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des alertes" });
    }
  });

  // ----------------------------------------
  // ROUTES ANALYSE DES RISQUES ET RECOMMANDATIONS
  // ----------------------------------------
  let riskZonesCache: { data: any; expiresAt: number } | null = null;
  const RISK_ZONES_TTL_MS = 5 * 60 * 1000; // 5 minutes

  app.get("/api/risk-zones", async (req, res) => {
    try {
      const now = Date.now();
      if (riskZonesCache && now < riskZonesCache.expiresAt) {
        res.set('Cache-Control', 'public, max-age=300');
        return res.json(riskZonesCache.data);
      }
      const { analyzeRiskZones } = await import("../riskAnalysisService");
      const zones = await analyzeRiskZones();
      riskZonesCache = { data: zones, expiresAt: now + RISK_ZONES_TTL_MS };
      res.set('Cache-Control', 'public, max-age=300');
      res.json(zones);
    } catch (error) {
      console.error("Error analyzing risk zones:", error);
      res.status(500).json({ error: "Erreur lors de l'analyse des zones a risque" });
    }
  });

  app.get("/api/recommendations", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const { getPersonalizedRecommendations } = await import("../riskAnalysisService");
      const recommendations = await getPersonalizedRecommendations(userId);
      res.json(recommendations);
    } catch (error) {
      console.error("Error getting recommendations:", error);
      res.status(500).json({ error: "Erreur lors de la generation des recommandations" });
    }
  });

  app.get("/api/risk-stats", async (req, res) => {
    try {
      const { getRiskStats } = await import("../riskAnalysisService");
      const stats = await getRiskStats();
      res.json(stats);
    } catch (error) {
      console.error("Error getting risk stats:", error);
      res.status(500).json({ error: "Erreur lors de la recuperation des statistiques" });
    }
  });

  // ----------------------------------------
  // ROUTES CHATBOT
  // ----------------------------------------
  let chatStaticDataCache: any = null;
  const chatRequestSchema = insertChatMessageSchema.omit({ role: true, userId: true });

  app.post("/api/chat", async (req: any, res) => {
    try {
      if (!isAIAvailable()) {
        return res.status(503).json({
          error: "L'assistant IA n'est pas disponible. Veuillez configurer GOOGLE_API_KEY ou GROQ_API_KEY.",
          unavailable: true
        });
      }

      const validationResult = chatRequestSchema.safeParse(req.body);

      if (!validationResult.success) {
        const errorMessage = fromZodError(validationResult.error).toString();
        return res.status(400).json({ error: errorMessage });
      }

      const { sessionId, content } = validationResult.data;
      const authenticatedUserId = getAuthenticatedUserId(req);
      const session = req.session as { chatSessionId?: string };

      if (!authenticatedUserId) {
        if (session.chatSessionId && session.chatSessionId !== sessionId) {
          return res.status(403).json({ error: "Session de chat non autorisée" });
        }
        session.chatSessionId = sessionId;
      }
      const chatUserId = authenticatedUserId || null;

      // Sauvegarder le message de l'utilisateur
      await storage.saveChatMessage({
        sessionId,
        userId: chatUserId,
        role: "user",
        content,
      });

      // Récupérer l'historique de la conversation
      const history = await storage.getChatHistory(sessionId, chatUserId);

      // Mapper l'historique au format attendu par le service IA
      const chatMessages = history.map(msg => ({
        role: msg.role as "user" | "assistant",
        content: msg.content
      }));

      // Récupérer le contexte de l'application pour enrichir la réponse
      const appContext: any = {};
      
      try {
        const [stats, recentSignalements] = await Promise.all([
          storage.getStats(),
          storage.getSignalements({ limit: 5 })
        ]);
        
        appContext.stats = stats;
        appContext.signalements = recentSignalements;
        
        if (!chatStaticDataCache) {
          const [
            { PHARMACIES_DATA },
            { EMERGENCY_SERVICES },
            { PRESIDENCE_PRIMATURE, MINISTERES },
            { ALL_AGENCES_TELEPHONIE },
            { BANQUES_DATA },
            { GOUVERNORATS, HAUTS_COMMISSARIATS, MAIRIES, PREFECTURES },
            { ALL_AGENCES },
            { RESTAURANTS_DATA },
            { UNIVERSITES_DATA },
          ] = await Promise.all([
            import('../pharmaciesData'),
            import('../urgenciesService'),
            import('../ministeresData'),
            import('../telephonieData'),
            import('../banquesData'),
            import('../mairiesPrefecturesData'),
            import('../sonabelOneaData'),
            import('../restaurantsData'),
            import('../universitesData'),
          ]);
          chatStaticDataCache = {
            pharmacies: PHARMACIES_DATA,
            urgences: EMERGENCY_SERVICES,
            ministeres: [...PRESIDENCE_PRIMATURE, ...MINISTERES],
            telephonie: ALL_AGENCES_TELEPHONIE,
            banques: BANQUES_DATA,
            mairiesPrefectures: [...GOUVERNORATS, ...HAUTS_COMMISSARIATS, ...MAIRIES, ...PREFECTURES],
            sonabelOnea: ALL_AGENCES,
            restaurants: RESTAURANTS_DATA,
            universites: UNIVERSITES_DATA,
          };
        }
        
        Object.assign(appContext, chatStaticDataCache);
      } catch (contextError) {
        console.error("Erreur récupération contexte:", contextError);
      }

      // Appeler le service IA (Gemini avec fallback Groq) avec le contexte
      const { message: assistantMessage, engine } = await generateChatResponse(chatMessages, appContext);

      console.log(`✅ Réponse générée par ${engine === "gemini" ? "Google Gemini" : "Groq LLaMA3"}`);

      // Sauvegarder la réponse de l'assistant
      await storage.saveChatMessage({
        sessionId,
        userId: chatUserId,
        role: "assistant",
        content: assistantMessage,
      });

      res.json({ message: assistantMessage, engine });
    } catch (error: any) {
      console.error("Error in chat:", error);

      // Erreur de quota ou service indisponible (case-insensitive)
      const errorMsg = error?.message?.toLowerCase() || "";
      if (errorMsg.includes("quota") || errorMsg.includes("rate limit") || error?.status === 429) {
        return res.status(503).json({
          error: "Le quota d'utilisation de l'assistant IA est temporairement épuisé. Veuillez réessayer dans quelques instants.",
          quotaExceeded: true
        });
      }

      // Erreur générique
      res.status(500).json({ 
        error: error?.message || "Erreur lors du traitement de votre message"
      });
    }
  });

  app.get("/api/chat/history/:sessionId", async (req, res) => {
    try {
      const { sessionId } = req.params;
      const authenticatedUserId = getAuthenticatedUserId(req);
      const session = req.session as { chatSessionId?: string };
      if (!authenticatedUserId && session.chatSessionId !== sessionId) {
        return res.status(403).json({ error: "Session de chat non autorisée" });
      }
      const history = await storage.getChatHistory(sessionId, authenticatedUserId || null);
      res.json(history);
    } catch (error) {
      console.error("Error fetching chat history:", error);
      res.status(500).json({ error: "Erreur lors de la récupération de l'historique" });
    }
  });

  // ----------------------------------------
  // ROUTES VIE QUOTIDIENNE (PostgreSQL based)
  // ----------------------------------------

  // Pharmacies
  app.get("/api/pharmacies", async (req, res) => {
    try {
      const { region, typeGarde, search } = req.query;
      // Use local PHARMACIES_DATA as primary source (has accurate guard status)
      let pharmacies = getMergedPharmacies();

      if (search) {
        const query = (search as string).toLowerCase();
        pharmacies = pharmacies.filter((p: any) =>
          p.nom?.toLowerCase().includes(query) ||
          p.ville?.toLowerCase().includes(query) ||
          p.quartier?.toLowerCase().includes(query) ||
          p.adresse?.toLowerCase().includes(query)
        );
      }
      if (region && region !== "all") {
        pharmacies = pharmacies.filter((p: any) => p.region === region);
      }
      if (typeGarde && typeGarde !== "all") {
        pharmacies = pharmacies.filter((p: any) => p.typeGarde === typeGarde);
      }

      res.set('Cache-Control', 'public, max-age=3600');
      res.json({
        pharmacies,
        lastUpdated: new Date().toISOString()
      });
    } catch (error) {
      console.error("Error fetching pharmacies:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des pharmacies" });
    }
  });

  app.get("/api/pharmacies/stats", async (req, res) => {
    try {
      const result = await overpassService.getPlaces({ placeType: "pharmacy" });
      const pharmacies = result.places || [];
      const total = pharmacies.length;
      const par24h = pharmacies.filter(p => (p.tags as any)?.opening_hours?.includes("24")).length;
      
      res.json({
        total,
        par24h,
        lastUpdate: new Date(),
        source: "PostgreSQL"
      });
    } catch (error) {
      console.error("Erreur stats pharmacies:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des statistiques" });
    }
  });



  // Restaurants
  app.get("/api/restaurants", async (req, res) => {
    try {
      const { region, type, search } = req.query;
      const { RESTAURANTS_DATA } = await import("../restaurantsData");
      
      const osmRestaurants = await overpassService.getPlaces({ placeType: "restaurant" });
      const osmFastFood = await overpassService.getPlaces({ placeType: "fast_food" });
      const osmCafe = await overpassService.getPlaces({ placeType: "cafe" });
      const osmBar = await overpassService.getPlaces({ placeType: "bar" });
      const osmPub = await overpassService.getPlaces({ placeType: "pub" });
      const osmIceCream = await overpassService.getPlaces({ placeType: "ice_cream" });
      const osmFoodCourt = await overpassService.getPlaces({ placeType: "food_court" });

      const allOsm = [
        ...osmRestaurants.places,
        ...osmFastFood.places,
        ...osmCafe.places,
        ...osmBar.places,
        ...osmPub.places,
        ...osmIceCream.places,
        ...osmFoodCourt.places
      ];
      
      console.log(`[API] Restaurants found in DB: ${allOsm.length}`);
      
      // Fallback si la DB est vide
      if (allOsm.length === 0 && !search && (!region || region === "all") && (!type || type === "all")) {
        console.log("[API] Aucun restaurant trouvé dans la DB, lancement de la synchronisation...");
        // Sync minimal sets to get started
        try {
          // Utilisation de Promise.all pour accélérer la synchronisation initiale
          await Promise.all([
            overpassService.syncPlaceType("restaurant"),
            overpassService.syncPlaceType("fast_food"),
            overpassService.syncPlaceType("cafe"),
            overpassService.syncPlaceType("bar")
          ]);
          
          // Re-fetch after sync to ensure we have data
          const [retryRestaurants, retryFastFood, retryCafe, retryBar] = await Promise.all([
            overpassService.getPlaces({ placeType: "restaurant" }),
            overpassService.getPlaces({ placeType: "fast_food" }),
            overpassService.getPlaces({ placeType: "cafe" }),
            overpassService.getPlaces({ placeType: "bar" })
          ]);
          
          const retryAllOsm = [
            ...(retryRestaurants.places || []),
            ...(retryFastFood.places || []),
            ...(retryCafe.places || []),
            ...(retryBar.places || [])
          ];
          
          if (retryAllOsm.length > 0) {
            let transformedRestaurants = retryAllOsm.map((p, i) => transformOsmToRestaurant(p, i));
            let combined = [...RESTAURANTS_DATA];
            transformedRestaurants.forEach(osmRest => {
              const isDuplicate = combined.some(localRest => 
                localRest.nom.toLowerCase() === osmRest.nom.toLowerCase() ||
                (Math.abs(localRest.latitude - osmRest.latitude) < 0.0001 && 
                 Math.abs(localRest.longitude - osmRest.longitude) < 0.0001)
              );
              if (!isDuplicate) combined.push(osmRest as any);
            });
            
            return res.json({
              restaurants: combined,
              lastUpdated: new Date().toISOString()
            });
          }
        } catch (syncError) {
          console.error("Error during initial restaurant sync:", syncError);
        }
      }

      let transformedRestaurants = allOsm.map((p, i) => transformOsmToRestaurant(p, i));
      
      // Merge with local data
      let combined = [...RESTAURANTS_DATA];
      transformedRestaurants.forEach(osmRest => {
        const isDuplicate = combined.some(localRest => 
          localRest.nom.toLowerCase() === osmRest.nom.toLowerCase() ||
          (Math.abs(localRest.latitude - osmRest.latitude) < 0.0001 && 
           Math.abs(localRest.longitude - osmRest.longitude) < 0.0001)
        );
        if (!isDuplicate) combined.push(osmRest as any);
      });

      if (search) {
        const query = (search as string).toLowerCase();
        combined = combined.filter(r =>
          r.nom.toLowerCase().includes(query) ||
          r.ville?.toLowerCase().includes(query) ||
          r.quartier?.toLowerCase().includes(query) ||
          r.type?.toLowerCase().includes(query)
        );
      }
      if (region && region !== "all") {
        combined = combined.filter(r => r.region === region);
      }
      if (type && type !== "all") {
        combined = combined.filter(r => r.type === type);
      }

      res.set('Cache-Control', 'public, max-age=3600');
      res.json({
        restaurants: combined,
        lastUpdated: new Date().toISOString()
      });
    } catch (error) {
      console.error("Error fetching restaurants:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des restaurants" });
    }
  });

  app.get("/api/restaurants/stats", async (req, res) => {
    try {
      const result = await overpassService.getPlaces({ placeType: "restaurant" });
      const restaurants = result.places || [];
      
      const parType: Record<string, number> = {};
      const parRegion: Record<string, number> = {};
      const villes = new Set<string>();
      let avecLivraison = 0;
      let avecWifi = 0;
      let fromGoogle = 0;
      
      restaurants.forEach((r, i) => {
        const transformed = transformOsmToRestaurant(r, i);
        parType[transformed.type] = (parType[transformed.type] || 0) + 1;
        if (transformed.region) {
          parRegion[transformed.region] = (parRegion[transformed.region] || 0) + 1;
        }
        if (transformed.ville) {
          villes.add(transformed.ville);
        }
        if (transformed.livraison) avecLivraison++;
        if (transformed.wifi) avecWifi++;
        if (r.source === "Google") fromGoogle++;
      });

      res.json({
        total: restaurants.length,
        avecLivraison,
        avecWifi,
        fromGoogle,
        parType,
        parRegion,
        nombreVilles: villes.size,
        lastUpdate: new Date(),
        source: "OpenStreetMap"
      });
    } catch (error) {
      console.error("Erreur stats restaurants:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des statistiques" });
    }
  });

  // Stations-service
  app.get("/api/stations", async (req, res) => {
    try {
      const { stationsService } = await import("../stationsService");
      const { region, search, marque, ville, is24h } = req.query;
      let stations: any[] = [...stationsService.getAllStations()];

      try {
        const [fuelResult, carWashResult] = await Promise.all([
          overpassService.getPlaces({ placeType: "fuel" }),
          overpassService.getPlaces({ placeType: "car_wash" }),
        ]);
        const osmPlaces = [...(fuelResult.places || []), ...(carWashResult.places || [])];
        stations = [...stations, ...osmPlaces.map(transformOsmToStation)];
      } catch (osmError) {
        console.error("Erreur chargement OSM stations:", osmError);
      }

      if (search) {
        const query = (search as string).toLowerCase();
        stations = stations.filter(s =>
          s.nom?.toLowerCase().includes(query) ||
          s.ville?.toLowerCase().includes(query) ||
          s.marque?.toLowerCase().includes(query)
        );
      }
      if (region && region !== "all") {
        stations = stations.filter(s => s.region === region);
      }
      if (marque && marque !== "all") {
        stations = stations.filter(s => s.marque === marque);
      }
      if (ville) {
        stations = stations.filter(s => s.ville?.toLowerCase().includes((ville as string).toLowerCase()));
      }
      if (is24h === "true") {
        stations = stations.filter(s => s.is24h);
      }

      res.set('Cache-Control', 'public, max-age=3600');
      res.json({
        stations,
        lastUpdated: stationsService.getStats().lastUpdate,
        source: "Données BurkinaWatch + OpenStreetMap",
      });
    } catch (error) {
      console.error("Error fetching stations:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des stations" });
    }
  });

  app.get("/api/stations/stats", async (req, res) => {
    try {
      const { stationsService } = await import("../stationsService");
      const stats = stationsService.getStats();

      res.json({
        ...stats,
        source: "Données BurkinaWatch + OpenStreetMap",
      });
    } catch (error) {
      console.error("Erreur stats stations:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des statistiques" });
    }
  });

  // Boutiques et Commerces
  app.get("/api/boutiques", async (req, res) => {
    try {
      const { region, categorie, search } = req.query;
      const result = await overpassService.getPlaces({ placeType: "shop" });
      const shops = result.places || [];
      const lastUpdated = result.lastUpdated;
      
      // Combiner les données statiques (BOUTIQUES_DATA) et les données dynamiques (OSM)
      let boutiques = [
        ...BOUTIQUES_DATA,
        ...(shops || []).map(transformOsmToBoutique)
      ];

      if (search) {
        const query = (search as string).toLowerCase();
        boutiques = boutiques.filter(b => b.nom.toLowerCase().includes(query));
      }
      if (region && region !== "all") {
        boutiques = boutiques.filter(b => b.region === region);
      }
      if (categorie && categorie !== "all") {
        boutiques = boutiques.filter(b => b.categorie === categorie);
      }

      res.json({
        boutiques,
        lastUpdated: lastUpdated?.toISOString() || new Date().toISOString()
      });
    } catch (error) {
      console.error("Error fetching shops:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des boutiques" });
    }
  });

  // Marchés
  app.get("/api/marches", async (req, res) => {
    try {
      const { region, search } = req.query;
      let result = await overpassService.getPlaces({ placeType: "marketplace" });
      let dbPlaces = result.places || [];
      let lastUpdated = result.lastUpdated;
      
      console.log(`[API] Requête Marchés: ${dbPlaces.length} lieux trouvés dans la DB`);
      
      if (dbPlaces.length === 0) {
        console.log("[API] Aucun marché trouvé dans la DB, utilisation des données de secours...");
        const fallbackData = overpassService.getFallbackPlaces("marketplace");
        // Injecter les données de secours dans la DB pour les prochaines requêtes
        for (const p of fallbackData) {
          try {
            await db.insert(places).values(p).onConflictDoNothing();
          } catch (e) {}
        }
        const retry = await overpassService.getPlaces({ placeType: "marketplace" });
        dbPlaces = retry.places;
        lastUpdated = retry.lastUpdated;
      }

      let marches = dbPlaces.map(transformOsmToMarche);

      if (search) {
        const query = (search as string).toLowerCase();
        marches = marches.filter(m => m.nom.toLowerCase().includes(query));
      }
      if (region && region !== "all") {
        marches = marches.filter(m => m.region === region);
      }

      res.json({
        marches,
        lastUpdated: lastUpdated?.toISOString() || new Date().toISOString()
      });
    } catch (error) {
      console.error("Error fetching markets:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des marchés" });
    }
  });

  // ----------------------------------------
  // ROUTES FIABILITE - CONFIRMATION ET SIGNALEMENT
  // ----------------------------------------
  
  // Stocker les confirmations et signalements en mémoire (en production, utiliser la base de données)
  const placeInteractions: Record<string, { confirmations: number; reports: number; confirmedBy: Set<string>; reportedBy: Set<string> }> = {};
  
  app.post("/api/places/:placeType/:placeId/confirm", async (req, res) => {
    try {
      const { placeType, placeId } = req.params;
      const key = `${placeType}-${placeId}`;
      const userIp = req.ip || req.socket.remoteAddress || "anonymous";
      
      if (!placeInteractions[key]) {
        placeInteractions[key] = { confirmations: 0, reports: 0, confirmedBy: new Set(), reportedBy: new Set() };
      }
      
      // Vérifier si l'utilisateur a déjà confirmé
      if (placeInteractions[key].confirmedBy.has(userIp)) {
        return res.status(400).json({ error: "Vous avez deja confirme cette information" });
      }
      
      placeInteractions[key].confirmations++;
      placeInteractions[key].confirmedBy.add(userIp);
      
      res.json({ 
        success: true, 
        confirmations: placeInteractions[key].confirmations,
        reports: placeInteractions[key].reports
      });
    } catch (error) {
      console.error("Erreur confirmation:", error);
      res.status(500).json({ error: "Erreur lors de la confirmation" });
    }
  });
  
  app.post("/api/places/:placeType/:placeId/report", async (req, res) => {
    try {
      const { placeType, placeId } = req.params;
      const key = `${placeType}-${placeId}`;
      const userIp = req.ip || req.socket.remoteAddress || "anonymous";
      
      if (!placeInteractions[key]) {
        placeInteractions[key] = { confirmations: 0, reports: 0, confirmedBy: new Set(), reportedBy: new Set() };
      }
      
      // Vérifier si l'utilisateur a déjà signalé
      if (placeInteractions[key].reportedBy.has(userIp)) {
        return res.status(400).json({ error: "Vous avez deja signale cette information" });
      }
      
      placeInteractions[key].reports++;
      placeInteractions[key].reportedBy.add(userIp);
      
      res.json({ 
        success: true, 
        confirmations: placeInteractions[key].confirmations,
        reports: placeInteractions[key].reports
      });
    } catch (error) {
      console.error("Erreur signalement:", error);
      res.status(500).json({ error: "Erreur lors du signalement" });
    }
  });
  
  app.get("/api/places/:placeType/:placeId/interactions", async (req, res) => {
    try {
      const { placeType, placeId } = req.params;
      const key = `${placeType}-${placeId}`;
      
      const data = placeInteractions[key] || { confirmations: 0, reports: 0 };
      res.json({ 
        confirmations: data.confirmations,
        reports: data.reports
      });
    } catch (error) {
      res.status(500).json({ error: "Erreur" });
    }
  });



  // ----------------------------------------
  // ROUTES MARCHÉS
  // ----------------------------------------
  app.get("/api/marches", async (req, res) => {
    try {
      const { region, ville, search } = req.query;
      const result = await overpassService.getPlaces({
        placeType: "marketplace",
        region: region as string,
        ville: ville as string,
        search: search as string,
      });
      const dbPlaces = result.places || [];

      const marches = dbPlaces.map(p => transformOsmToMarche(p));
      res.set('Cache-Control', 'public, max-age=3600');
      res.json(marches);
    } catch (error) {
      console.error("Erreur récupération marchés:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des marchés" });
    }
  });

  // ----------------------------------------
  // ROUTES MAIRIES & PREFECTURES
  // ----------------------------------------
  app.get("/api/mairies-prefectures", async (req, res) => {
    try {
      const { region, type, search, province } = req.query;
      const { ALL_INSTITUTIONS } = await import("../mairiesPrefecturesData");

      let institutions = [...ALL_INSTITUTIONS];

      if (search) {
        const query = (search as string).toLowerCase();
        institutions = institutions.filter(i =>
          i.nom.toLowerCase().includes(query) ||
          i.ville.toLowerCase().includes(query) ||
          i.province.toLowerCase().includes(query) ||
          i.adresse.toLowerCase().includes(query) ||
          i.services.some(s => s.toLowerCase().includes(query))
        );
      }
      if (type && type !== "all") {
        institutions = institutions.filter(i => i.type === type);
      }
      if (region && region !== "all") {
        institutions = institutions.filter(i => i.region === region);
      }
      if (province && province !== "all") {
        institutions = institutions.filter(i => i.province === province);
      }

      institutions.sort((a, b) => {
        const typeOrder: Record<string, number> = { "Gouvernorat": 0, "Haut-Commissariat": 1, "Prefecture": 2, "Mairie": 3 };
        const diff = (typeOrder[a.type] || 99) - (typeOrder[b.type] || 99);
        if (diff !== 0) return diff;
        return a.nom.localeCompare(b.nom);
      });

      const mairieCount = institutions.filter(i => i.type === "Mairie").length;
      const prefectureCount = institutions.filter(i => i.type === "Prefecture").length;
      const hautCommCount = institutions.filter(i => i.type === "Haut-Commissariat").length;
      const gouvernoratCount = institutions.filter(i => i.type === "Gouvernorat").length;
      const villes = new Set(institutions.map(i => i.ville));

      res.set('Cache-Control', 'public, max-age=3600');
      res.json({
        institutions,
        total: institutions.length,
        mairieCount,
        prefectureCount,
        hautCommCount,
        gouvernoratCount,
        villesCount: villes.size,
      });
    } catch (error) {
      console.error("Erreur recuperation mairies/prefectures:", error);
      res.status(500).json({ error: "Erreur lors de la recuperation des institutions" });
    }
  });

  // ----------------------------------------
  // ROUTES SONABEL & ONEA
  // ----------------------------------------
  app.get("/api/sonabel-onea", async (req, res) => {
    try {
      const { region, societe, type, search } = req.query;
      const { ALL_AGENCES } = await import("../sonabelOneaData");

      let agences = [...ALL_AGENCES];

      if (search) {
        const query = (search as string).toLowerCase();
        agences = agences.filter(a =>
          a.nom.toLowerCase().includes(query) ||
          a.ville.toLowerCase().includes(query) ||
          a.quartier.toLowerCase().includes(query) ||
          a.adresse.toLowerCase().includes(query) ||
          a.services.some(s => s.toLowerCase().includes(query))
        );
      }
      if (societe && societe !== "all") {
        agences = agences.filter(a => a.societe === societe);
      }
      if (type && type !== "all") {
        agences = agences.filter(a => a.type === type);
      }
      if (region && region !== "all") {
        agences = agences.filter(a => a.region === region);
      }

      agences.sort((a, b) => {
        const typeOrder: Record<string, number> = { "Siege": 0, "Direction Regionale": 1, "Agence Commerciale": 2, "Centre": 3, "Antenne": 4 };
        const diff = (typeOrder[a.type] || 99) - (typeOrder[b.type] || 99);
        if (diff !== 0) return diff;
        return a.nom.localeCompare(b.nom);
      });

      const sonabelCount = agences.filter(a => a.societe === "SONABEL").length;
      const oneaCount = agences.filter(a => a.societe === "ONEA").length;
      const villes = new Set(agences.map(a => a.ville));

      res.set('Cache-Control', 'public, max-age=3600');
      res.json({
        agences,
        total: agences.length,
        sonabelCount,
        oneaCount,
        villesCount: villes.size,
      });
    } catch (error) {
      console.error("Erreur recuperation agences SONABEL/ONEA:", error);
      res.status(500).json({ error: "Erreur lors de la recuperation des agences" });
    }
  });

  app.get("/api/lieux-de-culte", async (req, res) => {
    try {
      const { region, type, religion, search } = req.query;

      let response = await overpassService.getPlaces({ placeType: "place_of_worship" });
      let allPlaces = response.places || [];

      if (allPlaces.length < 10) {
        console.log("[API] Peu de lieux de culte trouves, lancement de la synchronisation OSM...");
        try {
          await overpassService.syncPlaceType("place_of_worship");
          response = await overpassService.getPlaces({ placeType: "place_of_worship" });
          allPlaces = response.places || [];
        } catch (syncError) {
          console.error("Erreur sync lieux de culte:", syncError);
        }
      }

      const uniqueIds = new Set<string>();
      const uniquePlaces = allPlaces.filter(p => {
        const key = `${p.latitude}-${p.longitude}`;
        if (uniqueIds.has(key)) return false;
        uniqueIds.add(key);
        return true;
      });

      let lieux = uniquePlaces.map(p => transformOsmToLieuDeCulte(p));

      if (search) {
        const query = (search as string).toLowerCase();
        lieux = lieux.filter(l =>
          l.nom.toLowerCase().includes(query) ||
          l.ville.toLowerCase().includes(query) ||
          l.quartier.toLowerCase().includes(query) ||
          l.type.toLowerCase().includes(query) ||
          l.religion.toLowerCase().includes(query)
        );
      }
      if (region && region !== "all") {
        lieux = lieux.filter(l => l.region === region);
      }
      if (type && type !== "all") {
        lieux = lieux.filter(l => l.type === type);
      }
      if (religion && religion !== "all") {
        lieux = lieux.filter(l => l.religion === religion);
      }

      lieux.sort((a, b) => a.nom.localeCompare(b.nom));

      const stats = {
        total: lieux.length,
        mosquees: lieux.filter(l => l.religion === "Islam").length,
        eglises: lieux.filter(l => ["Catholique", "Protestant / Evangelique", "Chretien"].includes(l.religion)).length,
        traditionnels: lieux.filter(l => l.religion === "Traditionnel").length,
        autres: lieux.filter(l => l.religion === "Autre").length,
      };

      res.set('Cache-Control', 'public, max-age=3600');
      res.json({ lieux, ...stats });
    } catch (error) {
      console.error("Erreur recuperation lieux de culte:", error);
      res.status(500).json({ error: "Erreur lors de la recuperation des lieux de culte" });
    }
  });

  app.get("/api/ministeres", async (req, res) => {
    try {
      const { rang, search } = req.query;
      const { MINISTERES, PRESIDENCE_PRIMATURE } = await import("../ministeresData");

      let ministeres = [...MINISTERES];
      const institutions = [...PRESIDENCE_PRIMATURE];

      if (search) {
        const query = (search as string).toLowerCase();
        ministeres = ministeres.filter(m =>
          m.nom.toLowerCase().includes(query) ||
          m.nomCourt.toLowerCase().includes(query) ||
          m.ministre.toLowerCase().includes(query) ||
          m.domaines.some(d => d.toLowerCase().includes(query)) ||
          m.attributions.some(a => a.toLowerCase().includes(query))
        );
      }
      if (rang && rang !== "all") {
        ministeres = ministeres.filter(m => m.rang === rang);
      }

      const rangOrder: Record<string, number> = { "Ministre d'Etat": 0, "Ministre": 1, "Ministre Delegue": 2 };
      ministeres.sort((a, b) => {
        const diff = (rangOrder[a.rang] ?? 99) - (rangOrder[b.rang] ?? 99);
        if (diff !== 0) return diff;
        return a.nom.localeCompare(b.nom);
      });

      const ministresEtat = ministeres.filter(m => m.rang === "Ministre d'Etat").length;
      const ministresCount = ministeres.filter(m => m.rang === "Ministre").length;
      const deleguesCount = ministeres.filter(m => m.rang === "Ministre Delegue").length;

      res.set('Cache-Control', 'no-cache');
      res.json({
        institutions,
        ministeres,
        total: ministeres.length,
        ministresEtat,
        ministresCount,
        deleguesCount,
      });
    } catch (error) {
      console.error("Erreur recuperation ministeres:", error);
      res.status(500).json({ error: "Erreur lors de la recuperation des ministeres" });
    }
  });

  app.get("/api/telephonie", async (req, res) => {
    try {
      const { region, operateur, type, search } = req.query;
      const { ALL_AGENCES_TELEPHONIE } = await import("../telephonieData");

      let agences = [...ALL_AGENCES_TELEPHONIE];

      if (search) {
        const query = (search as string).toLowerCase();
        agences = agences.filter(a =>
          a.nom.toLowerCase().includes(query) ||
          a.ville.toLowerCase().includes(query) ||
          a.quartier.toLowerCase().includes(query) ||
          a.adresse.toLowerCase().includes(query) ||
          a.operateur.toLowerCase().includes(query) ||
          a.services.some(s => s.toLowerCase().includes(query))
        );
      }
      if (operateur && operateur !== "all") {
        agences = agences.filter(a => a.operateur === operateur);
      }
      if (type && type !== "all") {
        agences = agences.filter(a => a.type === type);
      }
      if (region && region !== "all") {
        agences = agences.filter(a => a.region === region);
      }

      agences.sort((a, b) => {
        const typeOrder: Record<string, number> = { "Direction": 0, "Agence Principale": 1, "Centre de Service": 2, "Boutique": 3, "Point de Vente": 4 };
        const diff = (typeOrder[a.type] || 99) - (typeOrder[b.type] || 99);
        if (diff !== 0) return diff;
        return a.nom.localeCompare(b.nom);
      });

      const orangeCount = agences.filter(a => a.operateur === "Orange Burkina").length;
      const moovCount = agences.filter(a => a.operateur === "Moov Africa").length;
      const telecelCount = agences.filter(a => a.operateur === "Telecel Faso").length;
      const villes = new Set(agences.map(a => a.ville));

      res.set('Cache-Control', 'public, max-age=3600');
      res.json({
        agences,
        total: agences.length,
        orangeCount,
        moovCount,
        telecelCount,
        villesCount: villes.size,
      });
    } catch (error) {
      console.error("Erreur recuperation agences telephonie:", error);
      res.status(500).json({ error: "Erreur lors de la recuperation des agences de telephonie" });
    }
  });

  // ----------------------------------------
  // ROUTES CIMETIERES
  // ----------------------------------------
  app.get("/api/cimetieres", async (req, res) => {
    try {
      const { region, search } = req.query;

      const [cemeteries, graveYards] = await Promise.all([
        overpassService.getPlaces({ placeType: "cemetery" }),
        overpassService.getPlaces({ placeType: "grave_yard" })
      ]);

      let allPlaces = [
        ...(cemeteries.places || []),
        ...(graveYards.places || [])
      ];

      if (allPlaces.length < 5) {
        console.log("[API] Peu de cimetieres trouves, lancement de la synchronisation OSM...");
        try {
          await Promise.all([
            overpassService.syncPlaceType("cemetery"),
            overpassService.syncPlaceType("grave_yard")
          ]);
          const [retryCem, retryGrave] = await Promise.all([
            overpassService.getPlaces({ placeType: "cemetery" }),
            overpassService.getPlaces({ placeType: "grave_yard" })
          ]);
          allPlaces = [
            ...(retryCem.places || []),
            ...(retryGrave.places || [])
          ];
        } catch (syncError) {
          console.error("Erreur sync cimetieres:", syncError);
        }
      }

      const uniqueIds = new Set<string>();
      const uniquePlaces = allPlaces.filter(p => {
        const key = `${p.latitude}-${p.longitude}`;
        if (uniqueIds.has(key)) return false;
        uniqueIds.add(key);
        return true;
      });

      let cimetieres = uniquePlaces.map(p => transformOsmToCimetiere(p));

      if (search) {
        const query = (search as string).toLowerCase();
        cimetieres = cimetieres.filter(c =>
          c.nom.toLowerCase().includes(query) ||
          c.ville.toLowerCase().includes(query) ||
          c.quartier.toLowerCase().includes(query)
        );
      }
      if (region && region !== "all") {
        cimetieres = cimetieres.filter(c => c.region === region);
      }

      cimetieres.sort((a, b) => a.nom.localeCompare(b.nom));

      res.set('Cache-Control', 'public, max-age=3600');
      res.json({ cimetieres, total: cimetieres.length });
    } catch (error) {
      console.error("Erreur recuperation cimetieres:", error);
      res.status(500).json({ error: "Erreur lors de la recuperation des cimetieres" });
    }
  });

  // ----------------------------------------
  // ROUTES BOUTIQUES (duplicate removed - using combined route above)
  // ----------------------------------------

  // ----------------------------------------
  // ROUTES UNIVERSITES
  // ----------------------------------------
  app.get("/api/universites", async (req, res) => {
    try {
      const { region, search } = req.query;
      
      // Récupérer tous les types d'établissements d'enseignement supérieur
      const [universities, colleges, researchInstitutes] = await Promise.all([
        overpassService.getPlaces({ placeType: "university" }),
        overpassService.getPlaces({ placeType: "college" }),
        overpassService.getPlaces({ placeType: "research_institute" })
      ]);
      
      let allPlaces = [
        ...(universities.places || []),
        ...(colleges.places || []),
        ...(researchInstitutes.places || [])
      ];
      
      let lastUpdated = universities.lastUpdated || colleges.lastUpdated || researchInstitutes.lastUpdated;

      // Si aucune donnée, lancer la synchronisation OSM
      if (allPlaces.length < 10) {
        console.log("[API] Peu d'universités trouvées, lancement de la synchronisation OSM...");
        try {
          await Promise.all([
            overpassService.syncPlaceType("university"),
            overpassService.syncPlaceType("college"),
            overpassService.syncPlaceType("research_institute")
          ]);
          
          // Re-fetch après sync
          const [retryUni, retryCollege, retryResearch] = await Promise.all([
            overpassService.getPlaces({ placeType: "university" }),
            overpassService.getPlaces({ placeType: "college" }),
            overpassService.getPlaces({ placeType: "research_institute" })
          ]);
          
          allPlaces = [
            ...(retryUni.places || []),
            ...(retryCollege.places || []),
            ...(retryResearch.places || [])
          ];
          lastUpdated = new Date();
          console.log(`[API] Synchronisation terminée: ${allPlaces.length} établissements trouvés`);
        } catch (syncError) {
          console.error("Erreur sync universités OSM:", syncError);
        }
      }
      
      // Transformer les données avec plus de détails
      let universites = allPlaces.map(transformOsmToUniversity);
      
      // Filtrer par région si spécifié
      if (region && region !== "all") {
        universites = universites.filter(u => u.region === region);
      }
      
      // Filtrer par recherche si spécifié
      if (search) {
        const query = (search as string).toLowerCase();
        universites = universites.filter(u => 
          u.name.toLowerCase().includes(query) ||
          u.ville.toLowerCase().includes(query) ||
          u.type.toLowerCase().includes(query)
        );
      }
      
      // Trier: universités d'abord, puis par nom
      universites.sort((a, b) => {
        if (a.type === "Université" && b.type !== "Université") return -1;
        if (a.type !== "Université" && b.type === "Université") return 1;
        return a.name.localeCompare(b.name, 'fr');
      });

      res.json({
        universites,
        total: universites.length,
        lastUpdated: lastUpdated?.toISOString() || new Date().toISOString()
      });
    } catch (error) {
      console.error("Erreur récupération universités:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des universités" });
    }
  });

  // ----------------------------------------
  // ROUTES BANQUES ET CAISSES POPULAIRES
  // ----------------------------------------
  app.get("/api/banques", async (req, res) => {
    try {
      const { BANQUES_DATA } = await import("../banquesData");
      const { region, type, categorie, search, hasGAB, importanceSystemique } = req.query;

      // Récupérer les données codées en dur
      let banques: any[] = [...BANQUES_DATA];

      // Ajouter les données OSM (banques, bureaux de change, transferts d'argent)
      try {
        const resultBanks = await overpassService.getPlaces({ placeType: "bank" });
        const resultBureauChange = await overpassService.getPlaces({ placeType: "bureau_de_change" });
        const resultMoneyTransfer = await overpassService.getPlaces({ placeType: "money_transfer" });
        
        const osmBanks = resultBanks.places || [];
        const osmBureauChange = resultBureauChange.places || [];
        const osmMoneyTransfer = resultMoneyTransfer.places || [];
        
        const allOsmPlaces = [...osmBanks, ...osmBureauChange, ...osmMoneyTransfer];
        const osmTransformed = allOsmPlaces.map(p => transformOsmToBanque(p));
        banques = [...banques, ...osmTransformed];
      } catch (osmError) {
        console.error("Erreur chargement OSM banques:", osmError);
      }

      if (search) {
        const query = (search as string).toLowerCase();
        banques = banques.filter(b =>
          b.nom.toLowerCase().includes(query) ||
          b.sigle?.toLowerCase().includes(query) ||
          b.ville?.toLowerCase().includes(query) ||
          b.quartier?.toLowerCase().includes(query) ||
          b.type?.toLowerCase().includes(query) ||
          (b.services && b.services.some((s: string) => s.toLowerCase().includes(query)))
        );
      }

      if (region && region !== "all") {
        banques = banques.filter(b => b.region === region);
      }

      if (type && type !== "all") {
        banques = banques.filter(b => b.type === type);
      }

      if (categorie && categorie !== "all") {
        banques = banques.filter(b => b.categorie === categorie);
      }

      if (hasGAB === "true") {
        banques = banques.filter(b => b.hasGAB || b.nombreGAB > 0);
      }

      if (importanceSystemique === "true") {
        banques = banques.filter(b => b.importanceSystemique);
      }

      res.set('Cache-Control', 'public, max-age=3600');
      res.json(banques);
    } catch (error) {
      console.error("Erreur récupération banques:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des banques" });
    }
  });

  app.get("/api/banques/stats", async (req, res) => {
    try {
      const { BANQUES_DATA } = await import("../banquesData");
      
      // Récupérer les données OSM
      let osmBanques: any[] = [];
      try {
        const resultBanks = await overpassService.getPlaces({ placeType: "bank" });
        const resultBureauChange = await overpassService.getPlaces({ placeType: "bureau_de_change" });
        const resultMoneyTransfer = await overpassService.getPlaces({ placeType: "money_transfer" });

        const osmBanks = resultBanks.places || [];
        const osmBureauChange = resultBureauChange.places || [];
        const osmMoneyTransfer = resultMoneyTransfer.places || [];

        osmBanques = [...osmBanks, ...osmBureauChange, ...osmMoneyTransfer].map(p => transformOsmToBanque(p));
      } catch (e) {}
      
      // Combiner les données locales et OSM
      const allBanques = [...BANQUES_DATA, ...osmBanques];
      
      // Calculer les statistiques attendues par le frontend
      const banques = allBanques.filter(b => b.type === "Banque").length;
      const caissesPopulaires = allBanques.filter(b => b.type === "Caisse Populaire").length;
      const microfinance = allBanques.filter(b => b.type === "Microfinance").length;
      const avecGAB = allBanques.filter(b => b.hasGAB || (b.nombreGAB && b.nombreGAB > 0)).length;
      const totalGAB = allBanques.reduce((sum, b) => sum + (b.nombreGAB || 0), 0);
      const importanceSystemique = allBanques.filter(b => b.importanceSystemique).length;
      
      // Répartitions
      const parType: Record<string, number> = {};
      const parCategorie: Record<string, number> = {};
      const parRegion: Record<string, number> = {};
      const villes = new Set<string>();
      
      allBanques.forEach(b => {
        if (b.type) parType[b.type] = (parType[b.type] || 0) + 1;
        if (b.categorie) parCategorie[b.categorie] = (parCategorie[b.categorie] || 0) + 1;
        if (b.region) parRegion[b.region] = (parRegion[b.region] || 0) + 1;
        if (b.ville) villes.add(b.ville);
      });
      
      res.json({
        total: allBanques.length,
        banques,
        caissesPopulaires,
        microfinance,
        avecGAB,
        totalGAB,
        totalAgences: allBanques.length,
        importanceSystemique,
        parType,
        parCategorie,
        parRegion,
        nombreVilles: villes.size,
        localCount: BANQUES_DATA.length,
        osmCount: osmBanques.length,
        source: "OSM + Local"
      });
    } catch (error) {
      console.error("Erreur stats banques:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des statistiques" });
    }
  });

  // ----------------------------------------
  // ROUTES PHARMACIES (nouvelle version avec données hardcodées)
  // ----------------------------------------
  app.get("/api/pharmacies/v2", async (req, res) => {
    try {
      const { PHARMACIES_DATA } = await import("../pharmaciesData");
      const { region, type, search, is24h, gardeNuit } = req.query;

      let pharmacies = [...PHARMACIES_DATA];

      if (search) {
        const query = (search as string).toLowerCase();
        pharmacies = pharmacies.filter(p =>
          p.nom.toLowerCase().includes(query) ||
          p.ville.toLowerCase().includes(query) ||
          p.quartier.toLowerCase().includes(query) ||
          p.type.toLowerCase().includes(query) ||
          p.services.some(s => s.toLowerCase().includes(query)) ||
          p.specialites.some(s => s.toLowerCase().includes(query))
        );
      }

      if (region && region !== "all") {
        pharmacies = pharmacies.filter(p => p.region === region);
      }

      if (type && type !== "all") {
        pharmacies = pharmacies.filter(p => p.type === type);
      }

      if (is24h === "true") {
        pharmacies = pharmacies.filter(p => p.is24h);
      }

      if (gardeNuit === "true") {
        pharmacies = pharmacies.filter(p => p.gardeNuit);
      }

      res.set('Cache-Control', 'public, max-age=3600');
      res.json(pharmacies);
    } catch (error) {
      console.error("Erreur récupération pharmacies v2:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des pharmacies" });
    }
  });

  app.get("/api/pharmacies/v2/stats", async (req, res) => {
    try {
      const { getPharmaciesStats } = await import("../pharmaciesData");
      const stats = getPharmaciesStats();
      res.json(stats);
    } catch (error) {
      console.error("Erreur stats pharmacies v2:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des statistiques" });
    }
  });

  // ----------------------------------------
  // ROUTES STATIONS-SERVICE
  // ----------------------------------------
  app.get("/api/stations", async (req, res) => {
    try {
      const { stationsService } = await import("../stationsService");
      const { region, marque, ville, search, is24h } = req.query;

      // Récupérer les données du service existant
      let stations: any[] = stationsService.getAllStations();

      // Ajouter les données OSM (fuel, car_wash)
      try {
        const resultFuel = await overpassService.getPlaces({ placeType: "fuel" });
        const resultCarWash = await overpassService.getPlaces({ placeType: "car_wash" });
        
        const osmFuel = resultFuel.places || [];
        const osmCarWash = resultCarWash.places || [];
        
        const allOsmPlaces = [...osmFuel, ...osmCarWash];
        const osmTransformed = allOsmPlaces.map(p => transformOsmToStation(p));
        stations = [...stations, ...osmTransformed];
      } catch (osmError) {
        console.error("Erreur chargement OSM stations:", osmError);
      }

      // Appliquer les filtres
      if (search) {
        const query = (search as string).toLowerCase();
        stations = stations.filter(s =>
          s.nom?.toLowerCase().includes(query) ||
          s.ville?.toLowerCase().includes(query) ||
          s.quartier?.toLowerCase().includes(query) ||
          s.marque?.toLowerCase().includes(query) ||
          s.adresse?.toLowerCase().includes(query)
        );
      }

      if (region && region !== "all") {
        stations = stations.filter(s => s.region === region);
      }

      if (marque && marque !== "all") {
        stations = stations.filter(s => s.marque === marque);
      }

      if (ville) {
        stations = stations.filter(s => s.ville?.toLowerCase().includes((ville as string).toLowerCase()));
      }

      if (is24h === "true") {
        stations = stations.filter(s => s.is24h);
      }

      res.set('Cache-Control', 'public, max-age=3600');
      res.json(stations);
    } catch (error) {
      console.error("Erreur récupération stations:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des stations" });
    }
  });

  app.get("/api/stations/stats", async (req, res) => {
    try {
      const { stationsService } = await import("../stationsService");
      const localStats = stationsService.getStats();
      
      // Compter les données OSM
      let osmCount = 0;
      try {
        const resultFuel = await overpassService.getPlaces({ placeType: "fuel" });
        const resultCarWash = await overpassService.getPlaces({ placeType: "car_wash" });
        const fuelPlaces = resultFuel.places || [];
        const carWashPlaces = resultCarWash.places || [];
        osmCount = fuelPlaces.length + carWashPlaces.length;
      } catch (e) {}
      
      res.json({
        ...localStats,
        total: localStats.total + osmCount,
        osmCount,
        source: "OSM + Local"
      });
    } catch (error) {
      console.error("Erreur stats stations:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des statistiques" });
    }
  });

  app.post("/api/stations/refresh", requireAdmin, async (req: any, res) => {
    try {
      const { stationsService } = await import("../stationsService");
      stationsService.markAsUpdated();
      const stats = stationsService.getStats();
      storage.logAudit({
        userId: getAuthenticatedUserId(req),
        action: "ADMIN_REFRESH_STATIONS",
        resourceType: "stations",
        details: { stats },
        ipAddress: req.ip,
        userAgent: req.get("user-agent"),
        severity: "info",
      }).catch((err) => console.error("[AUDIT] Erreur log stations refresh:", err));
      res.json({ 
        message: "Données des stations-service actualisées",
        ...stats
      });
    } catch (error) {
      console.error("Erreur actualisation stations:", error);
      res.status(500).json({ error: "Erreur lors de l'actualisation" });
    }
  });

  // ----------------------------------------
  // ROUTES LIEUX VÉRIFIÉS (OpenStreetMap)
  // ----------------------------------------
  app.post("/api/places/sync", requireAdmin, async (req: any, res) => {
    try {
      overpassService.syncAllPlaces().catch(err => console.error("Sync error:", err));

      storage.logAudit({
        userId: getAuthenticatedUserId(req),
        action: "ADMIN_SYNC_PLACES",
        resourceType: "places",
        ipAddress: req.ip,
        userAgent: req.get("user-agent"),
        severity: "info",
      }).catch((err) => console.error("[AUDIT] Erreur log places sync:", err));
      
      res.json({ message: "Synchronisation démarrée en arrière-plan" });
    } catch (error) {
      res.status(500).json({ error: "Erreur lors du démarrage de la synchronisation" });
    }
  });

  app.get("/api/places", async (req, res) => {
    try {
      const { placeType, region, ville, search, verificationStatus, limit, offset } = req.query;
      
      let response = await overpassService.getPlaces({
        placeType: placeType as string,
        region: region as string,
        ville: ville as string,
        search: search as string,
        verificationStatus: verificationStatus as string,
        limit: limit ? parseInt(limit as string) : undefined,
        offset: offset ? parseInt(offset as string) : undefined,
      });

      // Les catégories d'hébergement sont regroupées dans une seule page Web.
      // Le catalogue doit donc couvrir hôtels, auberges, hostels et motels.
      if (placeType === "hotel") {
        const accommodationTypes = ["hotel", "guest_house", "hostel", "motel"];
        let accommodationResults = await Promise.all(
          accommodationTypes.map((type) => overpassService.getPlaces({ placeType: type })),
        );
        let accommodationPlaces = accommodationResults.flatMap((result) => result.places || []);

        if (accommodationPlaces.length === 0) {
          try {
            await Promise.all(accommodationTypes.map((type) => overpassService.syncPlaceType(type)));
            accommodationResults = await Promise.all(
              accommodationTypes.map((type) => overpassService.getPlaces({ placeType: type })),
            );
            accommodationPlaces = accommodationResults.flatMap((result) => result.places || []);
          } catch (syncError) {
            console.error("Erreur sync hébergements OSM:", syncError);
          }
        }

        response = {
          places: accommodationPlaces,
          lastUpdated: accommodationResults
            .map((result) => result.lastUpdated)
            .find(Boolean) || null,
        };
      }

      // Ces pages ont un catalogue BurkinaWatch fiable. On l'expose aussi
      // via l'endpoint générique utilisé par Burkina Pratique afin d'éviter
      // qu'une table OSM vide masque des données déjà disponibles sur le site.
      if (response.places.length === 0 && placeType) {
        const localPlaces = getCatalogFallbackEntries(String(placeType));

        if (localPlaces.length > 0) {
          const placesFromCatalog = localPlaces
            .map((entry) => transformLocalToPlace(entry, String(placeType)))
            .filter((place) => {
              if (region && place.region !== region) return false;
              if (ville && place.ville !== ville) return false;
              if (search) {
                const query = String(search).toLocaleLowerCase("fr-FR");
                return [place.name, place.address, place.quartier, place.ville]
                  .filter(Boolean)
                  .join(" ")
                  .toLocaleLowerCase("fr-FR")
                  .includes(query);
              }
              return true;
            });
          const placesToServe = selectPlacesWithCatalogFallback(
            response.places,
            placesFromCatalog,
          );

          return res.json({
            places: placesToServe,
            total: placesToServe.length,
            lastUpdated: new Date(),
            source: "BurkinaWatch",
          });
        }
      }

      // Transformation spécifique pour les hôpitaux et cliniques
      if (placeType === "hospital" || placeType === "clinic") {
        const transformedPlaces = response.places.map((place) =>
          preservePlaceContributionData(place, transformOsmToHopital(place)),
        );
        return res.json({
          places: transformedPlaces,
          total: response.places.length,
          lastUpdated: response.lastUpdated,
          source: "PostgreSQL"
        });
      }

      // Transformation spécifique pour les universités
      if (placeType === "university" || placeType === "college") {
        const transformedPlaces = response.places.map((place) =>
          preservePlaceContributionData(place, transformOsmToUniversity(place)),
        );
        return res.json({
          places: transformedPlaces,
          total: response.places.length,
          lastUpdated: response.lastUpdated,
          source: "PostgreSQL"
        });
      }

      // Transformation spécifique pour les restaurants
      if (placeType === "restaurant" || placeType === "fast_food" || placeType === "cafe") {
        // Si aucun restaurant trouvé, synchroniser depuis OSM
        if (response.places.length === 0) {
          console.log(`[API] Aucun ${placeType} trouvé, lancement de la synchronisation OSM...`);
          try {
            await Promise.all([
              overpassService.syncPlaceType("restaurant"),
              overpassService.syncPlaceType("fast_food"),
              overpassService.syncPlaceType("cafe"),
              overpassService.syncPlaceType("bar")
            ]);
            
            // Re-fetch après synchronisation
            const [rest, fastFood, cafe, bar] = await Promise.all([
              overpassService.getPlaces({ placeType: "restaurant" }),
              overpassService.getPlaces({ placeType: "fast_food" }),
              overpassService.getPlaces({ placeType: "cafe" }),
              overpassService.getPlaces({ placeType: "bar" })
            ]);
            
            const allRestaurants = [
              ...rest.places,
              ...fastFood.places,
              ...cafe.places,
              ...bar.places
            ];
            
            const transformedPlaces = allRestaurants.map((place) =>
              preservePlaceContributionData(place, transformOsmToRestaurant(place)),
            );
            return res.json({
              places: transformedPlaces,
              total: transformedPlaces.length,
              lastUpdated: new Date().toISOString(),
              source: "OpenStreetMap"
            });
          } catch (syncError) {
            console.error("Erreur sync restaurants OSM:", syncError);
          }
        }
        
        const transformedPlaces = response.places.map((place) =>
          preservePlaceContributionData(place, transformOsmToRestaurant(place)),
        );
        return res.json({
          places: transformedPlaces,
          total: response.places.length,
          lastUpdated: response.lastUpdated,
          source: "PostgreSQL"
        });
      }

      // Transformation spécifique pour les pharmacies
      if (placeType === "pharmacy") {
        return res.json({
          places: response.places,
          total: response.places.length,
          lastUpdated: response.lastUpdated,
          source: "PostgreSQL"
        });
      }

      // Transformation spécifique pour les restaurants
      if (placeType === "restaurant" || placeType === "fast_food" || placeType === "cafe") {
        const transformedPlaces = response.places.map((place) =>
          preservePlaceContributionData(place, transformOsmToRestaurant(place)),
        );
        return res.json({
          places: transformedPlaces,
          total: response.places.length,
          lastUpdated: response.lastUpdated,
          source: "PostgreSQL"
        });
      }

      res.set('Cache-Control', 'public, max-age=300');
      res.json(response);
    } catch (error) {
      console.error("Erreur récupération places:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des lieux" });
    }
  });

  app.get("/api/places/stats", async (req, res) => {
    try {
      const stats = await overpassService.getStats();
      res.json(stats);
    } catch (error) {
      console.error("Erreur stats places:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des statistiques" });
    }
  });

  app.get("/api/places/:id", async (req, res) => {
    try {
      const place = await overpassService.getPlaceById(req.params.id);
      if (!place) {
        return res.status(404).json({ error: "Lieu non trouvé" });
      }
      res.json(place);
    } catch (error) {
      console.error("Erreur récupération place:", error);
      res.status(500).json({ error: "Erreur lors de la récupération du lieu" });
    }
  });

  app.get("/api/places/:id/verifications", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user?.claims?.sub;
      if (!userId) {
        return res.json({ confirmed: false, reported: false });
      }
      
      const verifications = await overpassService.getUserVerifications(req.params.id, userId);
      res.json(verifications);
    } catch (error) {
      console.error("Erreur récupération verifications:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des vérifications" });
    }
  });

  app.post("/api/places/:id/confirm", async (req: any, res) => {
    try {
      const userId = req.user?.claims?.sub || null;
      const ipAddress = req.ip || req.connection?.remoteAddress || "unknown";
      const placeId = req.params.id;

      try {
        const success = await overpassService.confirmPlace(placeId, userId, ipAddress);
        if (!success) {
          return res.status(400).json({ error: "Vous avez déjà confirmé ce lieu", success: false });
        }
        return res.json({ message: "Confirmation enregistrée", success: true });
      } catch (dbError: any) {
        if (dbError?.message === "PLACE_NOT_FOUND") {
          const key = `place-${placeId}`;
          if (!placeInteractions[key]) {
            placeInteractions[key] = { confirmations: 0, reports: 0, confirmedBy: new Set(), reportedBy: new Set() };
          }
          if (placeInteractions[key].confirmedBy.has(ipAddress)) {
            return res.status(400).json({ error: "Vous avez déjà confirmé ce lieu", success: false });
          }
          placeInteractions[key].confirmations++;
          placeInteractions[key].confirmedBy.add(ipAddress);
          return res.json({ success: true, confirmations: placeInteractions[key].confirmations, reports: placeInteractions[key].reports });
        }
        throw dbError;
      }
    } catch (error) {
      console.error("Erreur confirmation place:", error);
      res.status(500).json({ error: "Erreur lors de la confirmation", success: false });
    }
  });

  app.post("/api/places/:id/report", async (req: any, res) => {
    try {
      const userId = req.user?.claims?.sub || null;
      const ipAddress = req.ip || req.connection?.remoteAddress || "unknown";
      const { comment } = req.body;
      const placeId = req.params.id;

      try {
        const success = await overpassService.reportPlace(placeId, userId, comment, ipAddress);
        if (!success) {
          return res.status(400).json({ error: "Vous avez déjà signalé ce lieu", success: false });
        }
        return res.json({ message: "Signalement enregistré", success: true });
      } catch (dbError: any) {
        if (dbError?.message === "PLACE_NOT_FOUND") {
          const key = `place-${placeId}`;
          if (!placeInteractions[key]) {
            placeInteractions[key] = { confirmations: 0, reports: 0, confirmedBy: new Set(), reportedBy: new Set() };
          }
          if (placeInteractions[key].reportedBy.has(ipAddress)) {
            return res.status(400).json({ error: "Vous avez déjà signalé ce lieu", success: false });
          }
          placeInteractions[key].reports++;
          placeInteractions[key].reportedBy.add(ipAddress);
          return res.json({ success: true, confirmations: placeInteractions[key].confirmations, reports: placeInteractions[key].reports });
        }
        throw dbError;
      }
    } catch (error) {
      console.error("Erreur signalement place:", error);
      res.status(500).json({ error: "Erreur lors du signalement", success: false });
    }
  });

  app.post("/api/stations/sync-extended", requireAdmin, async (req: any, res) => {
    try {
      storage.logAudit({
        userId: getAuthenticatedUserId(req),
        action: "ADMIN_SYNC_STATIONS_EXTENDED",
        resourceType: "stations",
        ipAddress: req.ip,
        userAgent: req.get("user-agent"),
        severity: "info",
      }).catch((err) => console.error("[AUDIT] Erreur log sync stations:", err));

      res.json({ message: "Synchronisation étendue des stations-service lancée en arrière-plan" });
      
      overpassService.syncPlaceType("fuel").then(result => {
        console.log("Extended fuel sync result:", result);
      }).catch(console.error);
    } catch (error) {
      console.error("Erreur sync stations:", error);
      res.status(500).json({ error: "Erreur lors de la synchronisation" });
    }
  });

  // Migration routes for hardcoded data to OSM format
  app.post("/api/places/migrate", requireAdmin, async (req: any, res) => {
    try {
      const stats = await dataMigrationService.migrateAll();
      storage.logAudit({
        userId: getAuthenticatedUserId(req),
        action: "ADMIN_MIGRATE_PLACES",
        resourceType: "places",
        details: { stats },
        ipAddress: req.ip,
        userAgent: req.get("user-agent"),
        severity: "warning",
      }).catch((err) => console.error("[AUDIT] Erreur log migrate places:", err));
      res.json({ 
        message: "Migration des donnees hardcodees terminee",
        stats 
      });
    } catch (error) {
      console.error("Erreur migration:", error);
      res.status(500).json({ error: "Erreur lors de la migration" });
    }
  });

  app.get("/api/places/migration-status", requireAdmin, async (_req: any, res) => {
    try {
      const status = await dataMigrationService.getMigrationStatus();
      res.json(status);
    } catch (error) {
      console.error("Erreur status migration:", error);
      res.status(500).json({ error: "Erreur lors de la recuperation du status" });
    }
  });

  // ----------------------------------------
  // ROUTES BULLETIN CITOYEN (RSS)
  // ----------------------------------------
  app.get("/api/bulletin-citoyen", async (req, res) => {
    try {
      const bulletins = await fetchBulletins();
      res.json(bulletins);
    } catch (error) {
      console.error("Erreur bulletin citoyen:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des bulletins" });
    }
  });

  app.post("/api/bulletin-citoyen/refresh", requireAdmin, async (req: any, res) => {
    try {
      clearCache();
      const bulletins = await fetchBulletins();
      storage.logAudit({
        userId: getAuthenticatedUserId(req),
        action: "ADMIN_REFRESH_BULLETIN",
        resourceType: "bulletin",
        details: { count: bulletins.length },
        ipAddress: req.ip,
        userAgent: req.get("user-agent"),
        severity: "info",
      }).catch((err) => console.error("[AUDIT] Erreur log bulletin refresh:", err));
      res.json({ message: "Cache actualisé", count: bulletins.length });
    } catch (error) {
      console.error("Erreur actualisation bulletin:", error);
      res.status(500).json({ error: "Erreur lors de l'actualisation" });
    }
  });

  // ----------------------------------------
  // ROUTES BURKINA EVENTS
  // ----------------------------------------
  app.get("/api/events-burkina", async (req, res) => {
    try {
      const events = await fetchEvents();
      res.json(events);
    } catch (error) {
      console.error("Erreur events:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des événements" });
    }
  });

  app.post("/api/events-burkina/refresh", async (req, res) => {
    try {
      clearEventsCache();
      const events = await fetchEvents();
      res.json({ message: "Cache actualisé", count: events.length });
    } catch (error) {
      console.error("Erreur actualisation events:", error);
      res.status(500).json({ error: "Erreur lors de l'actualisation" });
    }
  });

  // ----------------------------------------
  // ROUTES URGENCES
  // ----------------------------------------
  app.get("/api/urgences", async (req, res) => {
    try {
      const { urgenciesService } = await import("../urgenciesService");
      const { type, city, region, search } = req.query;

      let services;

      if (search) {
        services = urgenciesService.searchEmergencies(search as string);
      } else if (type) {
        services = urgenciesService.getEmergenciesByType(type as any);
      } else if (city) {
        services = urgenciesService.getEmergenciesByCity(city as string);
      } else if (region) {
        services = urgenciesService.getEmergenciesByRegion(region as string);
      } else {
        services = urgenciesService.getAllEmergencies();
      }

      res.set('Cache-Control', 'public, max-age=3600'); // Cache 1 heure
      res.json(services);
    } catch (error) {
      console.error("Erreur récupération urgences:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des services d'urgence" });
    }
  });

  app.get("/api/urgences/stats", async (req, res) => {
    try {
      const { urgenciesService } = await import("../urgenciesService");
      const stats = urgenciesService.getStats();
      res.json(stats);
    } catch (error) {
      console.error("Erreur stats urgences:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des statistiques" });
    }
  });

  app.post("/api/urgences/refresh", async (req, res) => {
    try {
      const { urgenciesService } = await import("../urgenciesService");
      urgenciesService.markAsUpdated();
      const stats = urgenciesService.getStats();
      res.json({ 
        message: "Données des urgences actualisées",
        ...stats
      });
    } catch (error) {
      console.error("Erreur actualisation urgences:", error);
      res.status(500).json({ error: "Erreur lors de l'actualisation" });
    }
  });

  // Marquer un utilisateur comme en ligne
  app.post("/api/user/online", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      await storage.userConnected(userId);
      res.json({ success: true });
    } catch (error) {
      console.error("Error updating online status:", error);
      res.status(500).json({ error: "Erreur lors de la mise à jour du statut" });
    }
  });

  // Marquer un utilisateur comme hors ligne
  app.post("/api/user/offline", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      await storage.userDisconnected(userId);
      res.json({ success: true });
    } catch (error) {
      console.error("Error removing online status:", error);
      res.status(500).json({ error: "Erreur lors de la suppression du statut" });
    }
  });

  // ----------------------------------------
  // ROUTES STREETVIEW (lecture publique historique + contributions authentifiées)
  // ----------------------------------------

  app.get("/api/streetview/config", isAuthenticated, (_req, res) => {
    const storageInfo = getStreetviewStorageInfo();
    res.json({
      maxVideoBytes: streetviewConfig.maxVideoBytes,
      minDurationSeconds: streetviewConfig.minDurationSeconds,
      maxDurationSeconds: streetviewConfig.maxDurationSeconds,
      allowedMimeTypes: streetviewConfig.allowedMimeTypes,
      storage: storageInfo.provider,
      durableStorage: storageInfo.durable,
      uploadMode: storageInfo.uploadMode,
      multipartPartSizeBytes: storageInfo.uploadMode === "multipart"
        ? getStreetviewMultipartPartSizeBytes()
        : null,
    });
  });

  app.get("/api/streetview/scenes", isAuthenticated, async (_req, res) => {
    try {
      const tiles = await db
        .select()
        .from(ouaga3dSceneTiles)
        .orderBy(ouaga3dSceneTiles.updatedAt)
        .limit(200);
      res.json(
        tiles.filter((tile) => tile.status === "completed" && Boolean(tile.tileUrl)),
      );
    } catch (error) {
      console.error("Erreur récupération scènes StreetView:", error);
      res.status(500).json({ message: "Impossible de récupérer les scènes disponibles." });
    }
  });

  app.get("/api/streetview/reconstructed-scenes", isAuthenticated, async (_req, res) => {
    try {
      const scenes = await db
        .select()
        .from(streetviewScenes)
        .where(eq(streetviewScenes.publicationStatus, "PUBLISHED"))
        .orderBy(streetviewScenes.createdAt)
        .limit(200);
      res.json(scenes);
    } catch (error) {
      console.error("Erreur récupération scènes reconstruites StreetView:", error);
      res.status(500).json({ message: "Les scènes reconstruites ne sont pas encore disponibles." });
    }
  });

  app.get("/api/streetview/contributions", isAuthenticated, async (req: any, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      if (!userId) return res.status(401).json({ message: "Unauthorized" });
      const contributions = await storage.getStreetviewContributionsByUser(userId);
      res.json(contributions.map((contribution) => ({
        ...contribution,
        storageKey: undefined,
        thumbnailKey: contribution.thumbnailKey ? `/api/streetview/contributions/${contribution.id}/thumbnail` : null,
      })));
    } catch (error) {
      console.error("Erreur récupération contributions StreetView:", error);
      res.status(500).json({ message: "Impossible de récupérer vos contributions." });
    }
  });

  app.get("/api/streetview/contributions/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      if (!userId) return res.status(401).json({ message: "Unauthorized" });
      const contribution = await storage.getStreetviewContribution(req.params.id, userId);
      if (!contribution) return res.status(404).json({ message: "Contribution introuvable." });
      res.json({
        ...contribution,
        storageKey: undefined,
        thumbnailKey: contribution.thumbnailKey ? `/api/streetview/contributions/${contribution.id}/thumbnail` : null,
      });
    } catch (error) {
      console.error("Erreur récupération contribution StreetView:", error);
      res.status(500).json({ message: "Impossible de récupérer cette contribution." });
    }
  });

  app.get("/api/streetview/contributions/:id/thumbnail", isAuthenticated, async (req: any, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      if (!userId) return res.status(401).end();
      const contribution = await storage.getStreetviewContribution(req.params.id, userId);
      if (!contribution?.thumbnailKey) return res.status(404).end();
      const content = await readStreetviewObject(contribution.thumbnailKey);
      res.set("Content-Type", "image/jpeg");
      res.set("Cache-Control", "private, max-age=3600");
      res.send(content);
    } catch (error: any) {
      if (error?.code === "ENOENT") return res.status(404).end();
      console.error("Erreur lecture miniature StreetView:", error);
      res.status(500).end();
    }
  });

  app.get("/api/streetview/contributions/:id/video", isAuthenticated, async (req: any, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      if (!userId) return res.status(401).end();
      const contribution = await storage.getStreetviewContribution(req.params.id, userId);
      if (!contribution?.storageKey) return res.status(404).end();

      const signedUrl = await createStreetviewDownloadUrl(contribution.storageKey);
      if (signedUrl) {
        return res.redirect(302, signedUrl);
      }

      const content = await readStreetviewObject(contribution.storageKey);
      res.set("Content-Type", contribution.mediaType || "application/octet-stream");
      res.set("Content-Length", String(content.length));
      res.set("Cache-Control", "private, max-age=3600");
      return res.send(content);
    } catch (error: any) {
      if (error?.name === "NoSuchKey" || error?.code === "ENOENT") return res.status(404).end();
      console.error("Erreur lecture vidéo StreetView:", error);
      return res.status(500).end();
    }
  });

  app.post("/api/streetview/contributions", isAuthenticated, async (req: any, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      if (!userId) return res.status(401).json({ message: "Unauthorized" });
      const {
        title,
        description,
        city,
        quartier,
        latitude,
        longitude,
        originalFileName,
        mediaType,
        durationMs,
        width,
        height,
        orientation,
        capturedAt,
        locationAccuracyM,
        altitudeM,
        locationSource,
        locationCapturedAt,
        temporalVersion,
        thumbnailData,
      } = req.body || {};

      const lat = Number(latitude);
      const lng = Number(longitude);
      if (!title || typeof title !== "string" || title.trim().length < 2 || title.length > 160) {
        return res.status(400).json({ message: "Le titre est requis." });
      }
      if (!city || typeof city !== "string" || city.trim().length < 2 || city.length > 120) {
        return res.status(400).json({ message: "La ville est requise." });
      }
      if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
        return res.status(400).json({ message: "Les coordonnées GPS sont invalides." });
      }
      if (typeof mediaType !== "string" || !streetviewConfig.allowedMimeTypes.includes(mediaType as never)) {
        return res.status(400).json({ message: "Le format vidéo n'est pas pris en charge." });
      }
      if (durationMs !== undefined && (!Number.isFinite(Number(durationMs)) || Number(durationMs) <= 0)) {
        return res.status(400).json({ message: "La durée de la vidéo est invalide." });
      }
      if (thumbnailData !== undefined && typeof thumbnailData !== "string") {
        return res.status(400).json({ message: "La miniature est invalide." });
      }
      const captureDate = capturedAt ? new Date(String(capturedAt)) : null;
      const positionDate = locationCapturedAt ? new Date(String(locationCapturedAt)) : null;
      if ((captureDate && Number.isNaN(captureDate.getTime())) || (positionDate && Number.isNaN(positionDate.getTime()))) {
        return res.status(400).json({ message: "La date de capture ou de position est invalide." });
      }
      const accuracy = locationAccuracyM === undefined || locationAccuracyM === null || locationAccuracyM === ""
        ? null
        : Number(locationAccuracyM);
      const altitude = altitudeM === undefined || altitudeM === null || altitudeM === ""
        ? null
        : Number(altitudeM);
      if ((accuracy !== null && (!Number.isFinite(accuracy) || accuracy < 0)) ||
          (altitude !== null && !Number.isFinite(altitude))) {
        return res.status(400).json({ message: "Les métadonnées de position sont invalides." });
      }

      const contribution = await storage.createStreetviewContribution({
        userId,
        title: title.trim(),
        description: typeof description === "string" ? description.trim().slice(0, 2000) || null : null,
        city: city.trim(),
        quartier: typeof quartier === "string" ? quartier.trim().slice(0, 160) || null : null,
        latitude: lat.toFixed(7),
        longitude: lng.toFixed(7),
        originalFileName: typeof originalFileName === "string" ? originalFileName.slice(0, 255) : null,
        mediaType,
        durationMs: Number.isFinite(Number(durationMs)) ? Math.round(Number(durationMs)) : null,
        width: Number.isFinite(Number(width)) ? Math.round(Number(width)) : null,
        height: Number.isFinite(Number(height)) ? Math.round(Number(height)) : null,
        orientation: typeof orientation === "string" ? orientation.slice(0, 32) : null,
        capturedAt: captureDate,
        locationAccuracyM: accuracy === null ? null : accuracy.toFixed(2),
        altitudeM: altitude === null ? null : altitude.toFixed(2),
        locationSource: typeof locationSource === "string" ? locationSource.slice(0, 32) : null,
        locationCapturedAt: positionDate,
        temporalVersion: typeof temporalVersion === "string" ? temporalVersion.slice(0, 64) : null,
        clientMetadata: {
          durationMs,
          width,
          height,
          orientation,
          capturedAt: captureDate?.toISOString() || null,
          locationSource,
          locationCapturedAt: positionDate?.toISOString() || null,
        },
      });

      if (thumbnailData) {
        try {
          const thumbnailKey = streetviewThumbnailKey(contribution.id);
          await writeStreetviewDataUrl(
            thumbnailKey,
            thumbnailData,
            streetviewConfig.thumbnailMaxBytes,
          );
          await storage.updateStreetviewContribution(contribution.id, {
            thumbnailKey,
            updatedAt: new Date(),
          });
        } catch (thumbnailError) {
          console.warn("Miniature StreetView ignorée:", thumbnailError);
        }
      }

      res.status(201).json({
        id: contribution.id,
        status: contribution.status,
        message: "Contribution créée. Sélectionnez maintenant le fichier vidéo.",
      });
    } catch (error) {
      console.error("Erreur création contribution StreetView:", error);
      res.status(500).json({ message: "Impossible de créer la contribution." });
    }
  });

  app.post("/api/streetview/contributions/:id/upload-session", isAuthenticated, async (req: any, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      if (!userId) return res.status(401).json({ message: "Unauthorized" });
      const contribution = await storage.getStreetviewContribution(req.params.id, userId);
      if (!contribution) return res.status(404).json({ message: "Contribution introuvable." });
      if (getStreetviewStorageInfo().uploadMode !== "multipart") {
        return res.json({ provider: "filesystem", uploadMode: "proxy" });
      }

      const size = Number(req.body?.size);
      const mimeType = typeof req.body?.mimeType === "string"
        ? req.body.mimeType.toLowerCase()
        : contribution.mediaType || "";
      if (!Number.isInteger(size) || size <= 0) {
        return res.status(400).json({ message: "La taille de la vidéo est invalide." });
      }
      if (size > streetviewConfig.maxVideoBytes) {
        return res.status(413).json({ message: "Cette vidéo dépasse la taille maximale autorisée." });
      }
      if (!streetviewConfig.allowedMimeTypes.includes(mimeType as never)) {
        return res.status(400).json({ message: "Le format de cette vidéo n'est pas pris en charge." });
      }

      const storageKey = streetviewStorageKey(contribution.id, mimeType);
      const upload = await createStreetviewMultipartUpload(storageKey, mimeType);
      await storage.updateStreetviewContribution(contribution.id, {
        status: "UPLOADING",
        progress: 5,
        statusMessage: "Upload direct vers le stockage sécurisé",
        storageKey,
        mediaType: mimeType,
        fileSizeBytes: size,
        errorCode: null,
        updatedAt: new Date(),
      });
      const sessionToken = issueStreetviewUploadSession({
        contributionId: contribution.id,
        userId,
        storageKey,
        uploadId: upload.uploadId,
        size,
        mimeType,
        partSizeBytes: upload.partSizeBytes,
      });
      return res.json({
        provider: "s3",
        uploadMode: "multipart",
        sessionToken,
        partSizeBytes: upload.partSizeBytes,
        partCount: Math.ceil(size / upload.partSizeBytes),
      });
    } catch (error) {
      console.error("Erreur création session upload StreetView:", error);
      return res.status(500).json({ message: "Impossible de préparer l'upload." });
    }
  });

  app.post("/api/streetview/contributions/:id/upload-session/part-url", isAuthenticated, async (req: any, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      if (!userId) return res.status(401).json({ message: "Unauthorized" });
      const contribution = await storage.getStreetviewContribution(req.params.id, userId);
      if (!contribution) return res.status(404).json({ message: "Contribution introuvable." });
      const session = verifyStreetviewUploadSession(String(req.body?.sessionToken || ""));
      if (session.contributionId !== contribution.id || session.userId !== userId) {
        return res.status(403).json({ message: "Session d'upload non autorisée." });
      }
      const partNumber = Number(req.body?.partNumber);
      const partCount = Math.ceil(session.size / session.partSizeBytes);
      if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > partCount) {
        return res.status(400).json({ message: "Numéro de partie invalide." });
      }
      const url = await createStreetviewMultipartPartUrl(
        session.storageKey,
        session.uploadId,
        partNumber,
      );
      return res.json({ url, expiresInSeconds: 900 });
    } catch (error: any) {
      console.error("Erreur URL de partie StreetView:", error);
      return res.status(error?.message?.includes("expired") ? 410 : 400).json({
        message: "La session d'upload n'est plus valide.",
      });
    }
  });

  app.post("/api/streetview/contributions/:id/upload-session/complete", isAuthenticated, async (req: any, res) => {
    let session: StreetviewUploadSession | null = null;
    try {
      const userId = getAuthenticatedUserId(req);
      if (!userId) return res.status(401).json({ message: "Unauthorized" });
      const contribution = await storage.getStreetviewContribution(req.params.id, userId);
      if (!contribution) return res.status(404).json({ message: "Contribution introuvable." });
      session = verifyStreetviewUploadSession(String(req.body?.sessionToken || ""));
      if (session.contributionId !== contribution.id || session.userId !== userId) {
        return res.status(403).json({ message: "Session d'upload non autorisée." });
      }

      const partCount = Math.ceil(session.size / session.partSizeBytes);
      const parts = Array.isArray(req.body?.parts)
        ? req.body.parts.map((part: any) => ({
            partNumber: Number(part?.partNumber),
            etag: typeof part?.etag === "string" ? part.etag : "",
          }))
        : [];
      const uniqueParts = new Set(parts.map((part: { partNumber: number }) => part.partNumber));
      if (
        parts.length !== partCount ||
        uniqueParts.size !== partCount ||
        parts.some((part: { partNumber: number; etag: string }) =>
          !Number.isInteger(part.partNumber) ||
          part.partNumber < 1 ||
          part.partNumber > partCount ||
          !part.etag,
        )
      ) {
        return res.status(400).json({ message: "Les parties de l'upload sont incomplètes." });
      }

      await completeStreetviewMultipartUpload(session.storageKey, session.uploadId, parts);
      const head = await headStreetviewObject(session.storageKey);
      if (head.contentLength !== session.size) {
        await deleteStreetviewObject(session.storageKey);
        throw new Error("UPLOADED_SIZE_MISMATCH");
      }

      const existingMetadata = contribution.clientMetadata &&
        typeof contribution.clientMetadata === "object" &&
        !Array.isArray(contribution.clientMetadata)
        ? contribution.clientMetadata as Record<string, unknown>
        : {};
      const updated = await storage.updateStreetviewContribution(contribution.id, {
        status: "UPLOADED",
        progress: 35,
        statusMessage: "Vidéo reçue, validation en préparation",
        storageKey: session.storageKey,
        mediaType: session.mimeType,
        fileSizeBytes: head.contentLength,
        uploadedAt: new Date(),
        errorCode: null,
        clientMetadata: {
          ...existingMetadata,
          storageProvider: "s3",
          storageEtag: head.etag,
        },
        updatedAt: new Date(),
      });
      const job = await storage.createStreetviewProcessingJob({
        contributionId: contribution.id,
        type: "PREPARE_CONTRIBUTION",
      });
      return res.status(202).json({
        id: contribution.id,
        status: updated?.status || "UPLOADED",
        jobId: job.id,
        message: "Vidéo reçue. En attente de préparation CPU.",
      });
    } catch (error: any) {
      if (session) {
        await abortStreetviewMultipartUpload(session.storageKey, session.uploadId).catch(() => undefined);
        const userId = getAuthenticatedUserId(req);
        if (userId) {
          await storage.updateStreetviewContribution(req.params.id, {
            status: "UPLOAD_FAILED",
            progress: 100,
            statusMessage: "L'upload a échoué",
            errorCode: "UPLOAD_FAILED",
            updatedAt: new Date(),
          });
        }
      }
      console.error("Erreur finalisation upload StreetView:", error);
      return res.status(500).json({ message: "L'upload de la vidéo a échoué." });
    }
  });

  app.post("/api/streetview/contributions/:id/upload-session/abort", isAuthenticated, async (req: any, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      if (!userId) return res.status(401).json({ message: "Unauthorized" });
      const contribution = await storage.getStreetviewContribution(req.params.id, userId);
      if (!contribution) return res.status(404).json({ message: "Contribution introuvable." });
      const session = verifyStreetviewUploadSession(String(req.body?.sessionToken || ""));
      if (session.contributionId !== contribution.id || session.userId !== userId) {
        return res.status(403).json({ message: "Session d'upload non autorisée." });
      }
      await abortStreetviewMultipartUpload(session.storageKey, session.uploadId);
      await storage.updateStreetviewContribution(contribution.id, {
        status: "UPLOAD_FAILED",
        progress: 100,
        statusMessage: "L'upload a été annulé",
        errorCode: "UPLOAD_ABORTED",
        updatedAt: new Date(),
      });
      return res.status(204).end();
    } catch (error) {
      return res.status(400).json({ message: "Impossible d'annuler l'upload." });
    }
  });

  app.delete("/api/streetview/contributions/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      if (!userId) return res.status(401).json({ message: "Unauthorized" });
      const contribution = await storage.getStreetviewContribution(req.params.id, userId);
      if (!contribution) return res.status(404).json({ message: "Contribution introuvable." });

      const metadata = contribution.clientMetadata &&
        typeof contribution.clientMetadata === "object" &&
        !Array.isArray(contribution.clientMetadata)
        ? contribution.clientMetadata as Record<string, unknown>
        : {};
       const artifactKeys = getCpuPreparationArtifactKeys(metadata);
      for (const key of [contribution.storageKey, contribution.thumbnailKey, ...artifactKeys]) {
        if (key) await deleteStreetviewObject(key);
      }
      const deleted = await storage.deleteStreetviewContribution(contribution.id, userId);
      if (!deleted) return res.status(404).json({ message: "Contribution introuvable." });
      return res.status(204).end();
    } catch (error) {
      console.error("Erreur suppression contribution StreetView:", error);
      return res.status(500).json({ message: "Impossible de supprimer cette contribution." });
    }
  });

  app.put(
    "/api/streetview/contributions/:id/upload",
    isAuthenticated,
    express.raw({ type: ["video/*", "application/octet-stream"], limit: streetviewConfig.maxVideoBytes }),
    async (req: any, res) => {
      try {
        const userId = getAuthenticatedUserId(req);
        if (!userId) return res.status(401).json({ message: "Unauthorized" });
        if (getStreetviewStorageInfo().uploadMode !== "proxy") {
          return res.status(409).json({
            message: "Cette configuration utilise l'upload direct vers le stockage objet.",
          });
        }
        const contribution = await storage.getStreetviewContribution(req.params.id, userId);
        if (!contribution) return res.status(404).json({ message: "Contribution introuvable." });
        if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
          return res.status(400).json({ message: "Fichier vidéo manquant." });
        }
        if (req.body.length > streetviewConfig.maxVideoBytes) {
          return res.status(413).json({ message: "Cette vidéo dépasse la taille maximale autorisée." });
        }

        const mimeType = req.get("content-type")?.split(";")[0]?.toLowerCase() || contribution.mediaType || "";
        if (!streetviewConfig.allowedMimeTypes.includes(mimeType as never)) {
          return res.status(400).json({ message: "Le format de cette vidéo n'est pas pris en charge." });
        }

        const storageKey = streetviewStorageKey(contribution.id, mimeType);
        await writeStreetviewBuffer(storageKey, req.body);
        const updated = await storage.updateStreetviewContribution(contribution.id, {
          status: "UPLOADED",
          progress: 35,
          statusMessage: "Vidéo reçue, validation en préparation",
          storageKey,
          mediaType: mimeType,
          fileSizeBytes: req.body.length,
          uploadedAt: new Date(),
          errorCode: null,
          updatedAt: new Date(),
        });
        const job = await storage.createStreetviewProcessingJob({
          contributionId: contribution.id,
          type: "PREPARE_CONTRIBUTION",
        });
        res.status(202).json({
          id: contribution.id,
          status: updated?.status || "UPLOADED",
          jobId: job.id,
           message: "Vidéo reçue. En attente de préparation CPU.",
        });
      } catch (error: any) {
        console.error("Erreur upload contribution StreetView:", error);
        const userId = getAuthenticatedUserId(req);
        if (userId) {
          const failed = await storage.getStreetviewContribution(req.params.id, userId);
          if (failed) {
            await storage.updateStreetviewContribution(failed.id, {
              status: "UPLOAD_FAILED",
              progress: 100,
              statusMessage: "L'upload a échoué",
              errorCode: "UPLOAD_FAILED",
              updatedAt: new Date(),
            });
          }
        }
        res.status(error?.statusCode === 413 ? 413 : 500).json({
          message: error?.statusCode === 413
            ? "Cette vidéo dépasse la taille maximale autorisée."
            : "L'upload de la vidéo a échoué.",
        });
      }
    },
  );

  // Récupérer le token Mapillary pour le frontend
  app.get("/api/config/mapillary-token", (req, res) => {
    const token = process.env.MAPILLARY_ACCESS_TOKEN;
    if (!token) {
      return res.status(500).json({ error: "Token Mapillary non configuré" });
    }
    res.json({ token });
  });

  // Récupérer tous les points streetview pour la carte
  app.get("/api/streetview/map-points", async (req, res) => {
    try {
      const points = await storage.getStreetviewPoints();
      // Ne renvoyer que les données nécessaires (sans imageData complète pour performance)
      const mapPoints = points.map(p => ({
        id: p.id,
        latitude: p.latitude,
        longitude: p.longitude,
        thumbnailData: p.thumbnailData,
        imageData: p.imageData,
        heading: p.heading,
        pitch: p.pitch,
        capturedAt: p.capturedAt,
      }));
      res.json(mapPoints);
    } catch (error) {
      console.error("Erreur récupération points streetview:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des points" });
    }
  });

  // Upload d'une image streetview (anonyme - pas d'auth requise)
  app.post("/api/streetview/upload", async (req, res) => {
    try {
      const { imageData, thumbnailData, latitude, longitude, heading, pitch } = req.body;

      if (!imageData || !latitude || !longitude) {
        return res.status(400).json({ error: "Données manquantes (image, latitude, longitude)" });
      }

      // Validation des coordonnées
      const lat = parseFloat(latitude);
      const lng = parseFloat(longitude);
      if (isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        return res.status(400).json({ error: "Coordonnées invalides" });
      }

      // Limite taille image optimisée (max 2MB en base64 après compression)
      const imageSizeMB = imageData.length / (1024 * 1024);
      if (imageSizeMB > 2) {
        return res.status(400).json({ 
          error: `Image trop volumineuse (${imageSizeMB.toFixed(1)}MB). Maximum: 2MB. Utilisez la compression intégrée.` 
        });
      }

      // Vérifier que l'image est bien un JPEG compressé
      if (!imageData.startsWith('data:image/jpeg')) {
        return res.status(400).json({ error: "Format invalide. Utilisez JPEG uniquement." });
      }

      const point = await storage.createStreetviewPoint({
        imageData,
        thumbnailData: thumbnailData || null,
        latitude: latitude.toString(),
        longitude: longitude.toString(),
        heading: heading ? heading.toString() : null,
        pitch: pitch ? pitch.toString() : null,
        deviceInfo: null, // Aucune info device stockée pour anonymat
      });

      console.log(`✅ Photo streetview uploadée: ${point.id} (${imageSizeMB.toFixed(2)}MB)`);
      res.status(201).json({ success: true, id: point.id });
    } catch (error) {
      console.error("Erreur upload streetview:", error);
      res.status(500).json({ error: "Erreur lors de l'upload" });
    }
  });

  // ----------------------------------------
  // ROUTES VIRTUAL TOURS (Tours virtuels)
  // ----------------------------------------

  // Récupérer tous les tours virtuels
  app.get("/api/virtual-tours", async (req, res) => {
    try {
      const tours = await storage.getVirtualTours();
      res.json(tours);
    } catch (error) {
      console.error("Erreur récupération tours virtuels:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des tours" });
    }
  });

  // Récupérer un tour avec ses photos
  app.get("/api/virtual-tours/:id", async (req, res) => {
    try {
      const id = String(req.params.id);
      const tour = await storage.getVirtualTourWithPhotos(id);
      
      if (!tour) {
        return res.status(404).json({ error: "Tour non trouvé" });
      }

      // Incrémenter le compteur de vues
      await storage.incrementTourViewCount(id);
      
      res.json(tour);
    } catch (error) {
      console.error("Erreur récupération tour:", error);
      res.status(500).json({ error: "Erreur lors de la récupération du tour" });
    }
  });

  // Créer un nouveau tour virtuel avec ses photos (rate limited)
  app.post("/api/virtual-tours", signalementMutationLimiter, async (req, res) => {
    try {
      const { name, description, quartier, latitude, longitude, photos } = req.body;

      if (!name || !latitude || !longitude) {
        return res.status(400).json({ error: "Nom et coordonnées requis" });
      }

      const MIN_PHOTOS_REQUIRED = 5;
      if (!photos || !Array.isArray(photos) || photos.length < MIN_PHOTOS_REQUIRED) {
        return res.status(400).json({ error: `Minimum ${MIN_PHOTOS_REQUIRED} photos requises` });
      }

      // Limite du nombre de photos par tour
      const MAX_PHOTOS_PER_TOUR = 20;
      if (photos.length > MAX_PHOTOS_PER_TOUR) {
        return res.status(400).json({ 
          error: `Maximum ${MAX_PHOTOS_PER_TOUR} photos par tour` 
        });
      }

      // Vérifier la taille des images
      for (const photo of photos) {
        if (!photo.imageData || !photo.imageData.startsWith('data:image/')) {
          return res.status(400).json({ error: "Format d'image invalide" });
        }
        if (photo.imageData.length > streetviewConfig.photoMaxBytes) {
          const sizeMB = photo.imageData.length / (1024 * 1024);
          return res.status(400).json({ 
            error: `Une image est trop volumineuse (${sizeMB.toFixed(1)}MB). Maximum: ${(streetviewConfig.photoMaxBytes / (1024 * 1024)).toFixed(0)}MB`,
          });
        }
      }

      // Préparer les photos pour la création avec GPS par photo
      const photoData = photos.map((photo: { 
        imageData: string; 
        thumbnailData?: string;
        latitude?: number;
        longitude?: number;
        capturedAt?: string;
      }) => ({
        imageData: photo.imageData,
        thumbnailData: photo.thumbnailData || null,
        latitude: photo.latitude?.toString() || latitude.toString(),
        longitude: photo.longitude?.toString() || longitude.toString(),
        capturedAt: photo.capturedAt ? new Date(photo.capturedAt) : new Date(),
        heading: null,
        pitch: null,
        deviceInfo: null,
      }));

      const tour = await storage.createVirtualTour(
        {
          name: name.slice(0, 100), // Limiter le nom
          description: description ? description.slice(0, 500) : null,
          quartier: quartier ? quartier.slice(0, 100) : null,
          latitude: latitude.toString(),
          longitude: longitude.toString(),
          coverPhotoId: null,
          isPublished: true,
        },
        photoData
      );

      console.log(`✅ Tour virtuel créé: ${tour.id} - "${name}" (${photos.length} photos)`);
      res.status(201).json(tour);
    } catch (error) {
      console.error("Erreur création tour virtuel:", error);
      res.status(500).json({ error: "Erreur lors de la création du tour" });
    }
  });

  // Signaler un tour virtuel
  app.post("/api/virtual-tours/:id/report", signalementMutationLimiter, async (req, res) => {
    try {
      const id = String(req.params.id);
      
      const result = await storage.incrementTourReportCount(id);
      
      if (result.status === "signale") {
        console.log(`⚠️ Tour ${id} marqué comme signalé après ${result.reportCount} signalements`);
      }
      
      console.log(`📢 Signalement tour virtuel: ${id} (total: ${result.reportCount})`);
      res.json({ 
        success: true, 
        message: "Signalement enregistré",
        reportCount: result.reportCount,
        status: result.status
      });
    } catch (error: any) {
      if (error.message === "Tour not found") {
        return res.status(404).json({ error: "Tour non trouvé" });
      }
      console.error("Erreur signalement tour:", error);
      res.status(500).json({ error: "Erreur lors du signalement" });
    }
  });

  // ----------------------------------------
  // ROUTES OUAGA EN 3D
  // ----------------------------------------
  const { ouaga3dService } = await import("../services/ouaga3dService");

  app.get("/api/ouaga3d/stats", async (req, res) => {
    try {
      const stats = await ouaga3dService.getOuaga3dStats();
      res.json(stats);
    } catch (error) {
      console.error("Erreur stats Ouaga3D:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des statistiques" });
    }
  });

  app.get("/api/ouaga3d/assets", async (req, res) => {
    try {
      const { limit, offset, source } = req.query;
      const assets = await ouaga3dService.getImageAssets({
        limit: limit ? parseInt(limit as string) : 100,
        offset: offset ? parseInt(offset as string) : 0,
        source: source as string | undefined
      });
      res.json(assets);
    } catch (error) {
      console.error("Erreur assets Ouaga3D:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des assets" });
    }
  });

  app.get("/api/ouaga3d/coverage", async (req, res) => {
    try {
      const coverage = await ouaga3dService.getCoverageData();
      res.json(coverage);
    } catch (error) {
      console.error("Erreur coverage Ouaga3D:", error);
      res.status(500).json({ error: "Erreur lors de la récupération de la couverture" });
    }
  });

  app.get("/api/ouaga3d/jobs", async (req, res) => {
    try {
      const jobs = await ouaga3dService.getRecentJobs(10);
      res.json(jobs);
    } catch (error) {
      console.error("Erreur jobs Ouaga3D:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des jobs" });
    }
  });

  app.get("/api/ouaga3d/zones", (req, res) => {
    res.json({
      bounds: ouaga3dService.OUAGADOUGOU_BOUNDS,
      zones: ouaga3dService.OUAGADOUGOU_ZONES
    });
  });

  app.post("/api/ouaga3d/trigger-ingestion", requireAdmin, async (req: any, res) => {
    try {
      const result = await ouaga3dService.triggerManualIngestion();
      storage.logAudit({
        userId: getAuthenticatedUserId(req),
        action: "ADMIN_TRIGGER_OUAGA3D",
        resourceType: "ouaga3d",
        details: { result },
        ipAddress: req.ip,
        userAgent: req.get("user-agent"),
        severity: "info",
      }).catch((err) => console.error("[AUDIT] Erreur log ouaga3d ingestion:", err));
      res.json(result);
    } catch (error) {
      console.error("Erreur trigger ingestion:", error);
      res.status(500).json({ error: "Erreur lors du déclenchement de l'ingestion" });
    }
  });

  // ============================================
  // TRANSPORT - GARES ROUTIERES ET HORAIRES
  // ============================================
  app.get("/api/transport", async (req, res) => {
    try {
      const { getCompagnies, getGares, getTrajets, getStatistiquesTransport, GARES_DEPART } = await import("../transportData");
      const { getGaresWithOSM } = await import("../garesOSMService");
      
      const includeOSM = req.query.osm === "true";
      const hardcodedGares = getGares();
      const allGares = includeOSM ? await getGaresWithOSM(hardcodedGares) : hardcodedGares;
      
      // Enrichir les trajets avec les infos de gare de départ
      const trajetsWithGares = getTrajets().map(trajet => ({
        ...trajet,
        gareDepart: GARES_DEPART[trajet.depart] || null
      }));
      
      const baseStats = getStatistiquesTransport();
      const stats = {
        ...baseStats,
        totalGares: allGares.length,
        villesDesservies: Array.from(new Set(allGares.map(g => g.ville))).length
      };
      
      res.json({
        compagnies: getCompagnies(),
        gares: allGares,
        trajets: trajetsWithGares,
        stats
      });
    } catch (error) {
      console.error("Erreur transport:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des données de transport" });
    }
  });

  app.get("/api/transport/trajets", async (req, res) => {
    try {
      const { searchTrajets, getTrajets } = await import("../transportData");
      const { depart, arrivee } = req.query;
      
      if (depart && arrivee) {
        res.json(searchTrajets(String(depart), String(arrivee)));
      } else {
        res.json(getTrajets());
      }
    } catch (error) {
      console.error("Erreur trajets:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des trajets" });
    }
  });

  // ============================================
  // PHARMACIES DE GARDE - DONNÉES OFFICIELLES
  // Source: Orange Burkina Faso (https://www.orange.bf)
  // ============================================
  app.get("/api/pharmacies-de-garde", async (req, res) => {
    try {
      const { 
        getPharmaciesDeGarde, 
        getCurrentGardeGroup,
        getTotalGroupes,
        getAllVilles,
        GARDE_INFO,
        ALL_PHARMACIES_DE_GARDE
      } = await import("../pharmaciesDeGardeData");
      
      const ville = req.query.ville as string | undefined;
      const showAll = req.query.all === "true";
      
      const today = new Date();
      const villes = getAllVilles();
      
      const groupesParVille: Record<string, { groupe: number; totalGroupes: number }> = {};
      for (const v of villes) {
        groupesParVille[v] = {
          groupe: getCurrentGardeGroup(v, today),
          totalGroupes: getTotalGroupes(v),
        };
      }
      
      const pharmacies = showAll 
        ? ALL_PHARMACIES_DE_GARDE 
        : getPharmaciesDeGarde(ville as any, today);
      
      const dayOfWeek = today.getDay();
      const hour = today.getHours();
      const isSaturdayAfterNoon = dayOfWeek === 6 && hour >= 12;
      const isSaturdayBeforeNoon = dayOfWeek === 6 && hour < 12;
      let daysBack: number;
      if (isSaturdayAfterNoon) {
        daysBack = 0;
      } else if (isSaturdayBeforeNoon) {
        daysBack = 7;
      } else {
        daysBack = (dayOfWeek + 1) % 7;
        if (daysBack === 0) daysBack = 7;
      }
      const periodeDebut = new Date(today);
      periodeDebut.setDate(today.getDate() - daysBack);
      periodeDebut.setHours(12, 0, 0, 0);
      const periodeFin = new Date(periodeDebut);
      periodeFin.setDate(periodeDebut.getDate() + 7);
      
      res.json({
        date: today.toISOString().split('T')[0],
        groupeOuagadougou: groupesParVille["Ouagadougou"]?.groupe,
        groupeBobo: groupesParVille["Bobo-Dioulasso"]?.groupe,
        groupesParVille,
        periodeDebut: periodeDebut.toISOString().split('T')[0],
        periodeFin: periodeFin.toISOString().split('T')[0],
        pharmacies,
        total: pharmacies.length,
        info: GARDE_INFO
      });
    } catch (error) {
      console.error("Erreur pharmacies de garde:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des pharmacies de garde" });
    }
  });

  app.get("/api/pharmacies-de-garde/groups", async (req, res) => {
    try {
      const { 
        getPharmaciesByGroup, 
        getGardeDatesForGroup,
        getTotalGroupes
      } = await import("../pharmaciesDeGardeData");
      
      const ville = req.query.ville as string;
      const groupe = parseInt(req.query.groupe as string);
      
      if (!ville || !groupe || groupe < 1) {
        return res.status(400).json({ 
          error: "Paramètres invalides. Ville et groupe requis." 
        });
      }
      
      const pharmacies = getPharmaciesByGroup(ville as any, groupe);
      const prochaineDates = getGardeDatesForGroup(ville as any, groupe);
      
      res.json({
        ville,
        groupe,
        totalGroupes: getTotalGroupes(ville as any),
        pharmacies,
        total: pharmacies.length,
        prochaineDatesDeGarde: prochaineDates.map(d => d.toISOString().split('T')[0])
      });
    } catch (error) {
      console.error("Erreur groupes pharmacies:", error);
      res.status(500).json({ error: "Erreur lors de la récupération du groupe" });
    }
  });

  // ============================================
  // ALERTES MÉTÉO EN TEMPS RÉEL
  // ============================================
  
  app.get("/api/weather-alerts", async (req, res) => {
    try {
      const { getWeatherData, getActiveAlerts } = await import("../weatherAlertService");
      
      const activeOnly = req.query.active === "true";
      
      if (activeOnly) {
        const alerts = await getActiveAlerts();
        res.json({
          alerts,
          count: alerts.length,
          lastUpdate: new Date().toISOString(),
        });
      } else {
        const data = await getWeatherData();
        res.json({
          alerts: data.alerts,
          count: data.alerts.length,
          lastUpdate: data.lastUpdate,
          source: data.source,
        });
      }
    } catch (error) {
      console.error("Erreur alertes météo:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des alertes météo" });
    }
  });

  app.get("/api/cinema/info", async (req, res) => {
    try {
      res.set("Cache-Control", "public, max-age=86400");
      res.json({
        cinemas: CINEMAS_INFO,
        recentFilms: RECENT_FILMS,
      });
    } catch (error) {
      console.error("Erreur info cinéma:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des infos cinéma" });
    }
  });

  // Official news from government sources
  app.get("/api/news/official", async (req, res) => {
    try {
      const news = await getOfficialNews();
      res.set("Cache-Control", "public, max-age=900");
      res.json(news);
    } catch (error) {
      console.error("Error fetching official news:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des actualités" });
    }
  });

  app.get("/api/weather", async (req, res) => {
    try {
      const { getWeatherData, getCityWeather } = await import("../weatherAlertService");
      
      const cityName = req.query.city as string;
      
      if (cityName) {
        const cityWeather = await getCityWeather(cityName);
        if (!cityWeather) {
          return res.status(404).json({ error: `Ville '${cityName}' non trouvée` });
        }
        res.json(cityWeather);
      } else {
        const data = await getWeatherData();
        res.json(data);
      }
    } catch (error) {
      console.error("Erreur données météo:", error);
      res.status(500).json({ error: "Erreur lors de la récupération des données météo" });
    }
  });

  // ============================================
  // SURVEILLANCE — CONTROL PLANE + CONTROLLED LIVE
  // ============================================
  const agentEnrollmentSchema = z.object({
    name: z.string().trim().min(1).max(120),
    version: z.string().trim().min(1).max(64).optional(),
  }).strict();
  const agentClaimSchema = z.object({
    agentId: z.string().uuid(),
    enrollmentCode: z.string().min(32).max(128),
    version: z.string().trim().min(1).max(64).optional(),
  }).strict();
  const agentHeartbeatSchema = z.object({
    agentId: z.string().uuid(),
    version: z.string().trim().min(1).max(64).optional(),
  }).strict();
  const agentMediaSessionSchema = z.object({
    agentId: z.string().uuid(),
    cameraId: z.string().uuid(),
    streamId: z.string().trim().min(1).max(64).regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/),
  }).strict();

  const agentDto = (agent: Awaited<ReturnType<typeof storage.getCameraAgent>>) =>
    agent
      ? {
          id: agent.id,
          name: agent.name,
          status:
            agent.status === "revoked" || agent.status === "pending"
              ? agent.status
              : getAgentStatus(agent.lastSeenAt),
          version: agent.version,
          lastSeenAt: agent.lastSeenAt?.toISOString() ?? null,
          enrolledAt: agent.enrolledAt?.toISOString() ?? null,
          revokedAt: agent.revokedAt?.toISOString() ?? null,
          createdAt: agent.createdAt.toISOString(),
        }
      : null;

  const getAgentBearerToken = (req: Request): string | null => {
    const authorization = req.get("authorization") || "";
    return authorization.startsWith("Bearer ")
      ? authorization.slice("Bearer ".length).trim() || null
      : null;
  };
  const isUuid = (value: unknown): value is string =>
    typeof value === "string" && z.string().uuid().safeParse(value).success;

  app.post(
    "/api/surveillance/agents/enrollments",
    isAuthenticated,
    surveillanceAgentEnrollmentLimiter,
    async (req: any, res) => {
      const ownerId = getAuthenticatedUserId(req);
      if (!ownerId) return res.status(401).json({ error: "Authentification requise" });

      const parsed = agentEnrollmentSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Configuration d'agent invalide" });
      }

      const enrollmentCode = generateAgentSecret();
      const agentId = crypto.randomUUID();
      const expiresAt = new Date(
        Date.now() + CAMERA_AGENT_ENROLLMENT_TTL_SECONDS * 1000,
      );
      const agent = await storage.createCameraAgent({
        id: agentId,
        ownerId,
        name: parsed.data.name,
        version: parsed.data.version ?? null,
        status: "pending",
        enrollmentHash: hashAgentSecret(enrollmentCode),
        enrollmentExpiresAt: expiresAt,
      });

      storage.logAudit({
        userId: ownerId,
        action: "agent.created",
        resourceType: "camera_agent",
        resourceId: agent.id,
        details: { status: "pending", expiresAt: expiresAt.toISOString() },
        ipAddress: req.ip,
        userAgent: req.get("user-agent"),
        severity: "info",
      }).catch(() => undefined);

      res.set({ ...SURVEILLANCE_NO_STORE_HEADERS });
      return res.status(201).json({
        agentId: agent.id,
        enrollmentCode,
        expiresAt: expiresAt.toISOString(),
      });
    },
  );

  app.post(
    "/api/surveillance/agents/enroll",
    surveillanceAgentEnrollmentLimiter,
    async (req: any, res) => {
      const parsed = agentClaimSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Données d'enrôlement invalides" });
      }

      const credential = generateAgentSecret();
      const claimed = await storage.claimCameraAgent(
        parsed.data.agentId,
        hashAgentSecret(parsed.data.enrollmentCode),
        hashAgentSecret(credential),
        parsed.data.version,
      );
      if (!claimed) {
        return res.status(401).json({ error: "Enrôlement invalide ou expiré" });
      }

      storage.logAudit({
        userId: claimed.ownerId,
        action: "agent.enrolled",
        resourceType: "camera_agent",
        resourceId: claimed.id,
        details: { version: parsed.data.version ?? null },
        ipAddress: req.ip,
        userAgent: req.get("user-agent"),
        severity: "info",
      }).catch(() => undefined);

      res.set({ ...SURVEILLANCE_NO_STORE_HEADERS });
      return res.status(201).json({
        agentId: claimed.id,
        credential,
        heartbeatIntervalSeconds: 30,
      });
    },
  );

  app.post(
    "/api/surveillance/agents/heartbeat",
    surveillanceAgentHeartbeatLimiter,
    async (req: any, res) => {
      const parsed = agentHeartbeatSchema.safeParse(req.body);
      const credential = getAgentBearerToken(req);
      if (!parsed.success || !credential) {
        return res.status(401).json({ error: "Authentification agent requise" });
      }

      const now = new Date();
      const agent = await storage.authenticateCameraAgent(
        parsed.data.agentId,
        hashAgentSecret(credential),
        now,
      );
      if (!agent) {
        const candidate = await storage.getCameraAgentById(parsed.data.agentId);
        if (candidate) {
          storage.logAudit({
            userId: candidate.ownerId,
            action: "agent.authentication_failed",
            resourceType: "camera_agent",
            resourceId: candidate.id,
            details: {},
            ipAddress: req.ip,
            userAgent: req.get("user-agent"),
            severity: "warning",
          }).catch(() => undefined);
        }
        return res.status(401).json({ error: "Agent invalide ou révoqué" });
      }

      if (parsed.data.version && parsed.data.version !== agent.version) {
        await storage.updateCameraAgentVersion(agent.id, parsed.data.version);
      }
      return res.json({
        agentId: agent.id,
        status: "online",
        serverTime: now.toISOString(),
      });
    },
  );

  app.post(
    "/api/surveillance/agents/media-sessions",
    surveillanceAgentHeartbeatLimiter,
    async (req: any, res) => {
      const parsed = agentMediaSessionSchema.safeParse(req.body);
      const credential = getAgentBearerToken(req);
      if (!parsed.success || !credential) {
        return res.status(401).json({ error: "Authentification agent requise" });
      }
      if (
        !videoGatewayConfig.enabled ||
        !videoGatewayConfig.pathSecret ||
        (!videoGatewayConfig.realCameraEnabled &&
          !videoGatewayConfig.agentEnabled &&
          !videoGatewayConfig.testMode)
      ) {
        return res.status(503).json({
          error: "Les sessions de publication média ne sont pas activées",
        });
      }

      const now = new Date();
      const agent = await storage.authenticateCameraAgent(
        parsed.data.agentId,
        hashAgentSecret(credential),
        now,
      );
      if (!agent) {
        return res.status(401).json({ error: "Agent invalide ou révoqué" });
      }

      const binding = await storage.getActiveAgentCameraBinding(
        agent.id,
        parsed.data.cameraId,
      );
      const camera = await storage.getSurveillanceCamera(
        agent.ownerId,
        parsed.data.cameraId,
      );
      if (
        !binding ||
        !camera ||
        camera.status === "disabled" ||
        camera.status === "error"
      ) {
        return res.status(403).json({
          error: "Agent non autorisé à publier cette caméra",
        });
      }

      const streamId = assertStreamId(parsed.data.streamId);
      const pathName = deriveOpaqueStreamPath(
        agent.id,
        camera.id,
        streamId,
        videoGatewayConfig.pathSecret,
      );
      const mediaCredential = generateAgentSecret();
      const expiresAt = new Date(
        now.getTime() + CAMERA_AGENT_MEDIA_SESSION_TTL_SECONDS * 1000,
      );
      const session = await storage.createAgentMediaSession({
        ownerId: agent.ownerId,
        agentId: agent.id,
        cameraId: camera.id,
        streamId,
        pathName,
        credentialHash: hashAgentSecret(mediaCredential),
        expiresAt,
      });

      storage.logAudit({
        userId: agent.ownerId,
        action: "stream.publish_session_created",
        resourceType: "surveillance_camera",
        resourceId: camera.id,
        details: {
          agentId: agent.id,
          streamId,
          sessionId: session.id,
          expiresAt: expiresAt.toISOString(),
        },
        ipAddress: req.ip,
        userAgent: req.get("user-agent"),
        severity: "info",
      }).catch(() => undefined);

      res.set({ ...SURVEILLANCE_NO_STORE_HEADERS });
      return res.status(201).json({
        sessionId: session.id,
        agentId: agent.id,
        cameraId: camera.id,
        streamId,
        pathName,
        publishUsername: agent.id,
        publishCredential: mediaCredential,
        expiresAt: expiresAt.toISOString(),
      });
    },
  );

  app.get(
    "/api/surveillance/agents",
    isAuthenticated,
    async (req: any, res) => {
      const ownerId = getAuthenticatedUserId(req);
      if (!ownerId) return res.status(401).json({ error: "Authentification requise" });
      const agents = await storage.getCameraAgents(ownerId);
      res.set({ ...SURVEILLANCE_NO_STORE_HEADERS });
      return res.json(agents.map((agent) => agentDto(agent)));
    },
  );

  app.post(
    "/api/surveillance/agents/:id/revoke",
    isAuthenticated,
    surveillanceMutationLimiter,
    async (req: any, res) => {
      const ownerId = getAuthenticatedUserId(req);
      if (!ownerId) return res.status(401).json({ error: "Authentification requise" });
      if (!isUuid(req.params.id)) {
        return res.status(404).json({ error: "Agent non trouvé" });
      }
      const revoked = await storage.revokeCameraAgent(ownerId, req.params.id);
      if (!revoked) return res.status(404).json({ error: "Agent non trouvé" });
      await storage.revokeAgentMediaSessionsForAgent(revoked.id);

      storage.logAudit({
        userId: ownerId,
        action: "agent.revoked",
        resourceType: "camera_agent",
        resourceId: revoked.id,
        details: {},
        ipAddress: req.ip,
        userAgent: req.get("user-agent"),
        severity: "warning",
      }).catch(() => undefined);
      return res.json(agentDto(revoked));
    },
  );

  app.post(
    "/api/surveillance/agents/:id/bind-camera/:cameraId",
    isAuthenticated,
    surveillanceMutationLimiter,
    async (req: any, res) => {
      const ownerId = getAuthenticatedUserId(req);
      if (!ownerId) return res.status(401).json({ error: "Authentification requise" });
      if (!isUuid(req.params.id) || !isUuid(req.params.cameraId)) {
        return res.status(404).json({ error: "Agent ou caméra non trouvé" });
      }
      const agent = await storage.getCameraAgent(ownerId, req.params.id);
      const camera = await storage.getSurveillanceCameraForUpdate(
        ownerId,
        req.params.cameraId,
      );
      if (!agent || !camera || agent.status === "revoked" || agent.status === "pending") {
        return res.status(404).json({ error: "Agent ou caméra non trouvé" });
      }
      try {
        const binding = await storage.createAgentCameraBinding(
          ownerId,
          agent.id,
          camera.id,
        );
        storage.logAudit({
          userId: ownerId,
          action: "agent.camera_bound",
          resourceType: "camera_agent",
          resourceId: agent.id,
          details: { cameraId: camera.id },
          ipAddress: req.ip,
          userAgent: req.get("user-agent"),
          severity: "info",
        }).catch(() => undefined);
        return res.status(201).json({
          id: binding.id,
          agentId: binding.agentId,
          cameraId: binding.cameraId,
          status: binding.status,
        });
      } catch {
        return res.status(409).json({ error: "Cette caméra est déjà liée à cet agent" });
      }
    },
  );

  app.delete(
    "/api/surveillance/agents/:id/bind-camera/:cameraId",
    isAuthenticated,
    surveillanceMutationLimiter,
    async (req: any, res) => {
      const ownerId = getAuthenticatedUserId(req);
      if (!ownerId) return res.status(401).json({ error: "Authentification requise" });
      if (!isUuid(req.params.id) || !isUuid(req.params.cameraId)) {
        return res.status(404).json({ error: "Binding non trouvé" });
      }
      const deleted = await storage.deleteAgentCameraBinding(
        ownerId,
        req.params.id,
        req.params.cameraId,
      );
      if (!deleted) return res.status(404).json({ error: "Binding non trouvé" });
      await storage.revokeAgentMediaSessionsForBinding(
        req.params.id,
        req.params.cameraId,
      );
      storage.logAudit({
        userId: ownerId,
        action: "agent.camera_unbound",
        resourceType: "camera_agent",
        resourceId: req.params.id,
        details: { cameraId: req.params.cameraId },
        ipAddress: req.ip,
        userAgent: req.get("user-agent"),
        severity: "info",
      }).catch(() => undefined);
      return res.status(204).send();
    },
  );

  app.get(
    "/api/surveillance/test-camera",
    isAuthenticated,
    async (req: any, res) => {
      const userId = getAuthenticatedUserId(req);
      if (!userId) {
        return res.status(401).json({ error: "Authentification requise" });
      }

      res.set({ ...SURVEILLANCE_NO_STORE_HEADERS });
      if (!videoGatewayConfig.enabled || !videoGatewayConfig.testMode) {
        return res.json({ enabled: false });
      }

      return res.json({
        enabled: true,
        camera: getSurveillanceTestCamera(userId),
      });
    },
  );

  app.get(
    "/api/surveillance/cameras/:id/live",
    isAuthenticated,
    surveillanceMutationLimiter,
    async (req: any, res) => {
      const userId = getAuthenticatedUserId(req);
      if (!userId) {
        return res.status(401).json({ error: "Authentification requise" });
      }

      const cameraId = String(req.params.id);
      const isTestCamera = isSurveillanceTestCameraForUser(cameraId, userId);
      const camera = isTestCamera
        ? null
        : await storage.getSurveillanceCameraForUpdate(userId, cameraId);
      if (!isTestCamera && !camera) {
        storage.logAudit({
          userId,
          action: "unauthorized_camera_access",
          resourceType: "surveillance_camera",
          resourceId: cameraId,
          details: { operation: "stream_started" },
          ipAddress: req.ip,
          userAgent: req.get("user-agent"),
          severity: "warning",
        }).catch(() => undefined);
        return res.status(404).json({ error: "Caméra non trouvée" });
      }
      if (
        !videoGatewayConfig.enabled ||
        (!videoGatewayConfig.testMode &&
          !videoGatewayConfig.realCameraEnabled &&
          !videoGatewayConfig.agentEnabled)
      ) {
        return res.status(503).json({
          error: "Le live caméra n'est pas activé pour cet environnement",
          status: "offline" satisfies VideoGatewayStreamStatus,
        });
      }
      if (!isTestCamera && camera?.connectionType !== "rtsp") {
        return res.status(503).json({
          error: "Ce type de caméra n'est pas encore supporté pour le live",
          status: "offline" satisfies VideoGatewayStreamStatus,
        });
      }

      try {
        const nowSeconds = Math.floor(Date.now() / 1000);
        let sourceUrl = SURVEILLANCE_TEST_SOURCE_URL;
        let cameraStatus: "unknown" | "online" | "offline" | "disabled" | "error" =
          "unknown";
        if (
          !isTestCamera &&
          camera &&
          videoGatewayConfig.agentEnabled &&
          !videoGatewayConfig.testMode
        ) {
          const mediaSession = await storage.getActiveAgentMediaSessionForCamera(
            userId,
            camera.id,
            new Date(),
          );
          if (!mediaSession) {
            return res.status(503).json({
              error: "Aucun agent caméra autorisé ne publie actuellement ce flux",
              status: "offline" satisfies VideoGatewayStreamStatus,
              cameraStatus: camera.status,
              streamStatus: "offline" satisfies VideoGatewayStreamStatus,
            });
          }
          cameraStatus = camera.status as typeof cameraStatus;
          const registered = await videoGateway.registerStream({
            cameraId,
            pathName: mediaSession.pathName,
          });
          const streamStatus = await videoGateway.getStreamStatus(cameraId);
          if (streamStatus === "offline") {
            return res.status(503).json({
              error: "Le flux de l'agent caméra est hors ligne",
              status: streamStatus,
              cameraStatus,
              streamStatus,
            });
          }
          const tokenClaims = {
            userId,
            cameraId,
            scope: "surveillance:stream" as const,
            iat: nowSeconds,
            exp: nowSeconds + 60,
            jti: crypto.randomUUID(),
          };
          const access = await videoGateway.createViewerAccess({
            authenticatedUserId: userId,
            cameraId,
            cameraOwnerUserId: userId,
            cameraStatus,
            tokenClaims,
            nowSeconds,
          });
          return res.json({
            cameraId: access.cameraId,
            status: streamStatus === "unknown" ? registered.status : streamStatus,
            cameraStatus,
            streamStatus,
            pathName: access.pathName,
            whepUrl: access.whepUrl,
            viewerToken: access.viewerToken,
            expiresAt: access.expiresAt,
            sessionId: access.gatewaySessionId,
          });
        }
        if (!isTestCamera && camera) {
          const password = await decryptCameraPassword(camera.encryptedPassword);
          sourceUrl = buildCameraRtspUrl({
            host: camera.host,
            port: camera.port,
            streamPath: camera.streamPath,
            username: camera.username,
            password,
          });
          await validateOutboundUrl(sourceUrl, {
            allowedProtocols: ["rtsp"],
            allowCredentials: true,
            allowPrivateNetworks: videoGatewayConfig.allowPrivateCameraNetwork,
          });
          cameraStatus = camera.status as typeof cameraStatus;
        }
        const registered = await videoGateway.registerStream({
          cameraId,
          sourceUrl,
        });
        const streamStatus = await videoGateway.getStreamStatus(cameraId);
        if (streamStatus === "offline") {
          return res.status(503).json({
            error: "La caméra de test est hors ligne",
            status: streamStatus,
            cameraStatus,
            streamStatus,
          });
        }
        const tokenClaims = {
          userId,
          cameraId,
          scope: "surveillance:stream" as const,
          iat: nowSeconds,
          exp: nowSeconds + 60,
          jti: crypto.randomUUID(),
        };
        const access = await videoGateway.createViewerAccess({
          authenticatedUserId: userId,
          cameraId,
          cameraOwnerUserId: userId,
          cameraStatus,
          tokenClaims,
          nowSeconds,
        });

        storage.logAudit({
          userId,
          action: "stream_started",
          resourceType: "surveillance_camera",
          resourceId: cameraId,
          details: { mode: isTestCamera ? "local_test" : "rtsp" },
          ipAddress: req.ip,
          userAgent: req.get("user-agent"),
          severity: "info",
        }).catch((auditError) =>
          console.error(
            "[AUDIT] Erreur log démarrage live:",
            auditError instanceof Error ? auditError.message : "erreur inconnue",
          ),
        );
        storage.logAudit({
          userId,
          action: "viewer_session_created",
          resourceType: "surveillance_camera",
          resourceId: cameraId,
          details: { sessionId: access.gatewaySessionId },
          ipAddress: req.ip,
          userAgent: req.get("user-agent"),
          severity: "info",
        }).catch(() => undefined);

        res.set({ ...SURVEILLANCE_NO_STORE_HEADERS });
        return res.json({
          cameraId: access.cameraId,
          status: streamStatus === "unknown" ? registered.status : streamStatus,
          cameraStatus,
          streamStatus,
          pathName: access.pathName,
          whepUrl: access.whepUrl,
          viewerToken: access.viewerToken,
          expiresAt: access.expiresAt,
          sessionId: access.gatewaySessionId,
        });
      } catch (error) {
        if (error instanceof VideoGatewayAuthorizationError) {
          return res.status(403).json({ error: error.message });
        }
        if (error instanceof VideoGatewayCapacityError) {
          return res.status(429).json({
            error: error.message,
            status: "error" satisfies VideoGatewayStreamStatus,
          });
        }
        if (error instanceof VideoGatewayUnavailableError) {
          return res.status(503).json({
            error: error.message,
            status: "offline" satisfies VideoGatewayStreamStatus,
          });
        }
        console.error(
          "[SURVEILLANCE] Erreur ouverture live:",
          error instanceof Error ? error.message : "erreur inconnue",
        );
        return res.status(500).json({ error: "Erreur lors de l'ouverture du live" });
      }
    },
  );

  app.get(
    "/api/surveillance/cameras/:id/status",
    isAuthenticated,
    async (req: any, res) => {
      const userId = getAuthenticatedUserId(req);
      if (!userId) {
        return res.status(401).json({ error: "Authentification requise" });
      }

      const camera = await storage.getSurveillanceCamera(userId, req.params.id);
      if (!camera) {
        storage.logAudit({
          userId,
          action: "unauthorized_camera_access",
          resourceType: "surveillance_camera",
          resourceId: String(req.params.id),
          details: { operation: "status_read" },
          ipAddress: req.ip,
          userAgent: req.get("user-agent"),
          severity: "warning",
        }).catch(() => undefined);
        return res.status(404).json({ error: "Caméra non trouvée" });
      }

      let streamStatus: VideoGatewayStreamStatus = "offline";
      if (videoGatewayConfig.enabled) {
        try {
          streamStatus = await videoGateway.getStreamStatus(camera.id);
        } catch {
          streamStatus = "error";
        }
      }

      res.set({ ...SURVEILLANCE_NO_STORE_HEADERS });
      return res.json({
        cameraStatus: camera.status,
        streamStatus,
        viewerStatus: "idle",
        lastCheckedAt: camera.lastSeenAt?.toISOString() ?? null,
      });
    },
  );

  app.post(
    "/api/surveillance/cameras/:id/test-connection",
    isAuthenticated,
    surveillanceConnectionTestLimiter,
    async (req: any, res) => {
      const userId = getAuthenticatedUserId(req);
      if (!userId) {
        return res.status(401).json({ error: "Authentification requise" });
      }

      const camera = await storage.getSurveillanceCameraForUpdate(
        userId,
        req.params.id,
      );
      if (!camera) {
        return res.status(404).json({ error: "Caméra non trouvée" });
      }
      if (camera.connectionType !== "rtsp") {
        return res.status(400).json({
          success: false,
          status: "error",
          error: "Le test de connexion ONVIF n'est pas encore disponible",
        });
      }
      if (!videoGatewayConfig.realCameraEnabled) {
        return res.status(503).json({
          success: false,
          status: "offline",
          error: "Les connexions caméra réelles sont désactivées pour cet environnement",
        });
      }

      try {
        const password = await decryptCameraPassword(camera.encryptedPassword);
        const sourceUrl = buildCameraRtspUrl({
          host: camera.host,
          port: camera.port,
          streamPath: camera.streamPath,
          username: camera.username,
          password,
        });
        await validateOutboundUrl(sourceUrl, {
          allowedProtocols: ["rtsp"],
          allowCredentials: true,
          allowPrivateNetworks: videoGatewayConfig.allowPrivateCameraNetwork,
        });
        const result = await probeRtspConnection({
          host: camera.host,
          port: camera.port,
          streamPath: camera.streamPath,
          username: camera.username,
          password,
        });
        await storage.updateSurveillanceCamera(userId, camera.id, {
          status: result.status,
          lastSeenAt: result.success ? new Date() : camera.lastSeenAt,
        });
        storage.logAudit({
          userId,
          action: "camera_connection_tested",
          resourceType: "surveillance_camera",
          resourceId: camera.id,
          details: { status: result.status },
          ipAddress: req.ip,
          userAgent: req.get("user-agent"),
          severity: result.success ? "info" : "warning",
        }).catch((error) =>
          console.error(
            "[AUDIT] Erreur log caméra:",
            error instanceof Error ? error.message : "erreur inconnue",
          ),
        );
        res.set({ ...SURVEILLANCE_NO_STORE_HEADERS });
        return res.json(result);
      } catch (error) {
        const safeStatus =
          error instanceof SurveillanceValidationError ||
          (error && typeof error === "object" && "name" in error)
            ? "error"
            : "offline";
        await storage.updateSurveillanceCamera(userId, camera.id, {
          status: safeStatus,
        });
        storage.logAudit({
          userId,
          action: "camera_connection_tested",
          resourceType: "surveillance_camera",
          resourceId: camera.id,
          details: { status: safeStatus },
          ipAddress: req.ip,
          userAgent: req.get("user-agent"),
          severity: "warning",
        }).catch((auditError) =>
          console.error(
            "[AUDIT] Erreur log caméra:",
            auditError instanceof Error ? auditError.message : "erreur inconnue",
          ),
        );
        console.error(
          "[SURVEILLANCE] Test de connexion échoué:",
          error instanceof Error ? error.message : "erreur inconnue",
        );
        res.set({ ...SURVEILLANCE_NO_STORE_HEADERS });
        return res.json({
          success: false,
          status: safeStatus,
        });
      }
    },
  );

  app.post(
    "/api/surveillance/live/:sessionId/revoke",
    isAuthenticated,
    surveillanceMutationLimiter,
    async (req: any, res) => {
      const userId = getAuthenticatedUserId(req);
      if (!userId) {
        return res.status(401).json({ error: "Authentification requise" });
      }

      const sessionId = String(req.params.sessionId);
      const grant = getViewerAccessGrant(sessionId);
      if (!grant || grant.userId !== userId) {
        return res.status(404).json({ error: "Session live non trouvée" });
      }

      try {
        await videoGateway.revokeViewerAccess(sessionId);
        storage.logAudit({
          userId,
          action: "stream_stopped",
          resourceType: "surveillance_camera",
          resourceId: grant.cameraId,
          details: { sessionId },
          ipAddress: req.ip,
          userAgent: req.get("user-agent"),
          severity: "info",
        }).catch((auditError) =>
          console.error(
            "[AUDIT] Erreur log arrêt live:",
            auditError instanceof Error ? auditError.message : "erreur inconnue",
          ),
        );
        storage.logAudit({
          userId,
          action: "viewer_session_revoked",
          resourceType: "surveillance_camera",
          resourceId: grant.cameraId,
          details: { sessionId },
          ipAddress: req.ip,
          userAgent: req.get("user-agent"),
          severity: "info",
        }).catch(() => undefined);
        res.set({ ...SURVEILLANCE_NO_STORE_HEADERS });
        return res.status(204).send();
      } catch (error) {
        if (error instanceof VideoGatewayUnavailableError) {
          return res.status(503).json({ error: error.message });
        }
        console.error(
          "[SURVEILLANCE] Erreur révocation live:",
          error instanceof Error ? error.message : "erreur inconnue",
        );
        return res.status(500).json({ error: "Erreur lors de la révocation du live" });
      }
    },
  );

  // MediaMTX calls this endpoint for WebRTC reads. It is intentionally
  // available without a browser session because the gateway has no session
  // cookie; authorization comes from the short-lived viewer grant instead.
  app.post("/api/surveillance/media-auth", async (req: any, res) => {
    if (
      !videoGatewayConfig.enabled ||
      (!videoGatewayConfig.testMode &&
        !videoGatewayConfig.realCameraEnabled &&
        !videoGatewayConfig.agentEnabled)
    ) {
      return res.status(404).send();
    }

    const authorization = req.get("authorization") || "";

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const pathName = typeof body.path === "string" ? body.path : "";
    if (
      body.action === "publish" &&
      isUuid(body.user) &&
      typeof body.password === "string"
    ) {
      const mediaSession = await storage.getActiveAgentMediaSession(
        body.user,
        pathName,
        hashAgentSecret(body.password),
        new Date(),
      );
      if (mediaSession) {
        await storage.touchAgentMediaSession(mediaSession.id, new Date());
        return res.status(204).send();
      }
      return res.status(401).send();
    }
    const publisherUsername = process.env.VIDEO_GATEWAY_PUBLISHER_USERNAME;
    const publisherPassword = process.env.VIDEO_GATEWAY_PUBLISHER_PASSWORD;
    const isLocalAgentPublishPath =
      pathName === SURVEILLANCE_TEST_PATH_NAME ||
      pathName === SURVEILLANCE_AGENT_TEST_SOURCE_PATH_NAME;
    const hasDedicatedPublisherCredential =
      Boolean(publisherUsername && publisherPassword) &&
      body.user === publisherUsername &&
      typeof body.password === "string" &&
      Buffer.byteLength(body.password) === Buffer.byteLength(publisherPassword!) &&
      crypto.timingSafeEqual(
        Buffer.from(body.password),
        Buffer.from(publisherPassword!),
      );
    if (
      body.action === "publish" &&
      isLocalAgentPublishPath &&
      hasDedicatedPublisherCredential
    ) {
      return res.status(204).send();
    }
    if (
      body.action === "read" &&
      (pathName === SURVEILLANCE_AGENT_TEST_SOURCE_PATH_NAME ||
        pathName === SURVEILLANCE_TEST_PATH_NAME) &&
      hasDedicatedPublisherCredential
    ) {
      return res.status(204).send();
    }
    if (
      body.action === "publish" &&
      pathName === SURVEILLANCE_TEST_PATH_NAME
    ) {
      return res.status(204).send();
    }
    if (!isSurveillanceGatewayPathName(pathName)) {
      return res.status(401).send();
    }

    const bearerToken =
      authorization.startsWith("Bearer ") &&
      authorization.slice("Bearer ".length).trim();
    const query =
      typeof body.query === "string" ? new URLSearchParams(body.query) : null;
    const candidateToken =
      bearerToken ||
      (typeof body.token === "string" ? body.token : undefined) ||
      (typeof body.password === "string" ? body.password : undefined) ||
      query?.get("token") ||
      "";

    const grant = validateViewerAccess(candidateToken, pathName);
    if (!grant) {
      return res.status(401).send();
    }
    return res.status(204).send();
  });

  app.get("/api/surveillance/cameras", isAuthenticated, async (req: any, res) => {
    const userId = getAuthenticatedUserId(req);
    if (!userId) {
      return res.status(401).json({ error: "Authentification requise" });
    }

    try {
      const cameras = await storage.getSurveillanceCameras(userId);
      res.set({ ...SURVEILLANCE_NO_STORE_HEADERS });
      return res.json(cameras.map(toSurveillanceCameraDto));
    } catch (error) {
      console.error("[SURVEILLANCE] Erreur liste caméras:", error instanceof Error ? error.message : "erreur inconnue");
      return res.status(500).json({ error: "Erreur lors de la récupération des caméras" });
    }
  });

  app.post(
    "/api/surveillance/cameras",
    isAuthenticated,
    surveillanceMutationLimiter,
    async (req: any, res) => {
      const userId = getAuthenticatedUserId(req);
      if (!userId) {
        return res.status(401).json({ error: "Authentification requise" });
      }

      try {
        const input = parseCreateSurveillanceCamera(req.body);
        const encryptedPassword = await encryptCameraPassword(input.password);
        const camera = await storage.createSurveillanceCamera({
          ownerId: userId,
          name: input.name,
          description: input.description ?? null,
          connectionType: input.connectionType,
          host: input.host,
          port: input.port,
          username: input.username ?? null,
          encryptedPassword,
          streamPath: input.streamPath ?? null,
          status: "unknown",
        });

        storage.logAudit({
          userId,
          action: "camera_created",
          resourceType: "surveillance_camera",
          resourceId: camera.id,
          details: { connectionType: camera.connectionType },
          ipAddress: req.ip,
          userAgent: req.get("user-agent"),
          severity: "info",
        }).catch((error) => console.error("[AUDIT] Erreur log caméra:", error instanceof Error ? error.message : "erreur inconnue"));

        res.set({ ...SURVEILLANCE_NO_STORE_HEADERS });
        return res.status(201).json(toSurveillanceCameraDto(camera));
      } catch (error) {
        if (error instanceof SurveillanceValidationError) {
          return res.status(400).json({ error: error.message });
        }
        console.error("[SURVEILLANCE] Erreur création caméra:", error instanceof Error ? error.message : "erreur inconnue");
        return res.status(500).json({ error: "Erreur lors de la création de la caméra" });
      }
    },
  );

  app.get("/api/surveillance/cameras/:id", isAuthenticated, async (req: any, res) => {
    const userId = getAuthenticatedUserId(req);
    if (!userId) {
      return res.status(401).json({ error: "Authentification requise" });
    }

    try {
      const camera = await storage.getSurveillanceCamera(userId, req.params.id);
      res.set({ ...SURVEILLANCE_NO_STORE_HEADERS });
      if (!camera) {
        return res.status(404).json({ error: "Caméra non trouvée" });
      }
      return res.json(toSurveillanceCameraDto(camera));
    } catch (error) {
      console.error("[SURVEILLANCE] Erreur détail caméra:", error instanceof Error ? error.message : "erreur inconnue");
      return res.status(500).json({ error: "Erreur lors de la récupération de la caméra" });
    }
  });

  app.patch(
    "/api/surveillance/cameras/:id",
    isAuthenticated,
    surveillanceMutationLimiter,
    async (req: any, res) => {
      const userId = getAuthenticatedUserId(req);
      if (!userId) {
        return res.status(401).json({ error: "Authentification requise" });
      }

      try {
        const input = parseUpdateSurveillanceCamera(req.body);
        const updates: Record<string, unknown> = {};
        const currentCamera = await storage.getSurveillanceCameraForUpdate(
          userId,
          req.params.id,
        );
        if (!currentCamera) {
          storage.logAudit({
            userId,
            action: "unauthorized_camera_access",
            resourceType: "surveillance_camera",
            resourceId: String(req.params.id),
            details: { operation: "camera_update" },
            ipAddress: req.ip,
            userAgent: req.get("user-agent"),
            severity: "warning",
          }).catch(() => undefined);
          return res.status(404).json({ error: "Caméra non trouvée" });
        }

        for (const field of [
          "name",
          "description",
          "connectionType",
          "host",
          "port",
          "username",
          "streamPath",
          "status",
        ] as const) {
          if (input[field] !== undefined) {
            updates[field] = input[field];
          }
        }

        if (input.password) {
          updates.encryptedPassword = await encryptCameraPassword(input.password);
        }

        if (Object.keys(updates).length === 0) {
          return res.status(400).json({ error: "Aucune modification fournie" });
        }

        const gatewayNeedsCleanup =
          videoGatewayConfig.enabled &&
          videoGatewayConfig.realCameraEnabled &&
          (input.status === "disabled" ||
            ["connectionType", "host", "port", "username", "streamPath"].some(
              (field) => input[field as keyof typeof input] !== undefined,
            ) ||
            input.password !== undefined);
        if (gatewayNeedsCleanup) {
          revokeViewerAccessForCamera(currentCamera.id);
          try {
            await videoGateway.removeStream(currentCamera.id);
          } catch (error) {
            console.error(
              "[SURVEILLANCE] Nettoyage gateway avant modification échoué:",
              error instanceof Error ? error.message : "erreur inconnue",
            );
            return res.status(503).json({
              error: "Impossible de mettre à jour la configuration du flux",
            });
          }
        }

        const camera = await storage.updateSurveillanceCamera(
          userId,
          req.params.id,
          updates,
        );
        if (!camera) {
          return res.status(404).json({ error: "Caméra non trouvée" });
        }
        if (input.status === "disabled") {
          revokeViewerAccessForCamera(camera.id);
        }

        const action =
          input.status === "disabled"
            ? "camera_disabled"
            : input.status === "unknown"
              ? "camera_enabled"
              : "camera_updated";
        storage.logAudit({
          userId,
          action,
          resourceType: "surveillance_camera",
          resourceId: camera.id,
          details: { connectionType: camera.connectionType, status: camera.status },
          ipAddress: req.ip,
          userAgent: req.get("user-agent"),
          severity: "info",
        }).catch((error) => console.error("[AUDIT] Erreur log caméra:", error instanceof Error ? error.message : "erreur inconnue"));

        res.set({ ...SURVEILLANCE_NO_STORE_HEADERS });
        return res.json(toSurveillanceCameraDto(camera));
      } catch (error) {
        if (error instanceof SurveillanceValidationError) {
          return res.status(400).json({ error: error.message });
        }
        console.error("[SURVEILLANCE] Erreur modification caméra:", error instanceof Error ? error.message : "erreur inconnue");
        return res.status(500).json({ error: "Erreur lors de la modification de la caméra" });
      }
    },
  );

  app.delete(
    "/api/surveillance/cameras/:id",
    isAuthenticated,
    surveillanceMutationLimiter,
    async (req: any, res) => {
      const userId = getAuthenticatedUserId(req);
      if (!userId) {
        return res.status(401).json({ error: "Authentification requise" });
      }

      try {
        const camera = await storage.getSurveillanceCameraForUpdate(
          userId,
          req.params.id,
        );
        if (!camera) {
          storage.logAudit({
            userId,
            action: "unauthorized_camera_access",
            resourceType: "surveillance_camera",
            resourceId: String(req.params.id),
            details: { operation: "camera_delete" },
            ipAddress: req.ip,
            userAgent: req.get("user-agent"),
            severity: "warning",
          }).catch(() => undefined);
          return res.status(404).json({ error: "Caméra non trouvée" });
        }

        revokeViewerAccessForCamera(camera.id);
        if (
          videoGatewayConfig.enabled &&
          videoGatewayConfig.realCameraEnabled
        ) {
          try {
            await videoGateway.removeStream(req.params.id);
          } catch (error) {
            console.error(
              "[SURVEILLANCE] Nettoyage gateway après suppression échoué:",
              error instanceof Error ? error.message : "erreur inconnue",
            );
            return res.status(503).json({
              error: "Impossible de supprimer la caméra tant que son flux est actif",
            });
          }
        }
        const deleted = await storage.deleteSurveillanceCamera(userId, camera.id);
        if (!deleted) {
          return res.status(404).json({ error: "Caméra non trouvée" });
        }

        storage.logAudit({
          userId,
          action: "camera_deleted",
          resourceType: "surveillance_camera",
          resourceId: req.params.id,
          ipAddress: req.ip,
          userAgent: req.get("user-agent"),
          severity: "warning",
        }).catch((error) => console.error("[AUDIT] Erreur log caméra:", error instanceof Error ? error.message : "erreur inconnue"));

        res.set({ ...SURVEILLANCE_NO_STORE_HEADERS });
        return res.status(204).send();
      } catch (error) {
        console.error("[SURVEILLANCE] Erreur suppression caméra:", error instanceof Error ? error.message : "erreur inconnue");
        return res.status(500).json({ error: "Erreur lors de la suppression de la caméra" });
      }
    },
  );

  registerAdminRoutes(app);

  const httpServer = createServer(app);

  // Initial sync on startup if needed
  const overpassService = OverpassService.getInstance();
  const importantTypes = ["pharmacy", "restaurant", "fuel", "shop", "marketplace"];
  
  // Start background sync for critical data
  setTimeout(async () => {
    console.log("🚀 Starting initial data sync check...");
    for (const type of importantTypes) {
      try {
        // Check if we have data for this type
        const existing = await overpassService.getPlaces({ placeType: type, limit: 5 });
        if (existing.places.length < 5) {
          console.log(`📥 Syncing ${type} from OSM (only ${existing.places.length} entries found)...`);
          const result = await overpassService.syncPlaceType(type);
          console.log(`✅ Sync completed for ${type}: ${result.added} added, ${result.updated} updated`);
        } else {
          console.log(`✅ Sync check completed for ${type} (${existing.places.length}+ entries found)`);
        }
        // Add a small delay between initial syncs to avoid rate limiting
        await new Promise(resolve => setTimeout(resolve, 5000));
      } catch (err) {
        console.error(`❌ Sync error for ${type}:`, err);
      }
    }
    console.log("🏁 All initial data sync checks completed");
  }, 2000);

  return httpServer;
}