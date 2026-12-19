import { z } from "zod/v4";

export const communityPlaceTypes = [
  "shop",
  "restaurant",
  "pharmacy",
  "fuel",
  "marketplace",
  "hotel",
  "bank",
  "hospital",
  "clinic",
  "university",
  "college",
  "cinema",
  "place_of_worship",
  "bus_station",
  "cemetery",
  "mobile_phone",
  "beauty",
  "professional_service",
  "other",
] as const;

const optionalText = (max: number) => z.string().trim().max(max).optional().or(z.literal(""));
const optionalHttpsUrl = z.string().trim().url().max(2000).refine(
  (value) => new URL(value).protocol === "https:",
  "Le lien doit utiliser HTTPS.",
).optional().or(z.literal(""));

export const communityPlaceSubmissionInputSchema = z.object({
  isOwner: z.boolean().optional().default(false),
  placeType: z.enum(communityPlaceTypes),
  name: z.string().trim().min(2).max(160),
  description: optionalText(2000),
  address: optionalText(300),
  ville: optionalText(120),
  quartier: optionalText(120),
  region: optionalText(120),
  latitude: z.number().finite().min(9.4).max(15.1).nullable().optional(),
  longitude: z.number().finite().min(-5.5).max(2.4).nullable().optional(),
  telephone: optionalText(40),
  whatsapp: optionalText(40),
  facebookUrl: optionalHttpsUrl,
  website: optionalHttpsUrl,
  email: z.string().trim().email().max(254).optional().or(z.literal("")),
  imageUrl: optionalHttpsUrl,
  horaires: optionalText(500),
  services: optionalText(1000),
  practicalInfo: optionalText(1000),
}).superRefine((value, context) => {
  const hasLatitude = value.latitude != null;
  const hasLongitude = value.longitude != null;
  if (hasLatitude !== hasLongitude) {
    context.addIssue({
      code: "custom",
      message: "La latitude et la longitude doivent être renseignées ensemble.",
      path: [hasLatitude ? "longitude" : "latitude"],
    });
  }
});

export type CommunityPlaceSubmissionInput = z.infer<typeof communityPlaceSubmissionInputSchema>;

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("fr-FR")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function bigrams(value: string): Set<string> {
  const normalized = ` ${normalizeText(value)} `;
  const result = new Set<string>();
  for (let index = 0; index < normalized.length - 1; index += 1) {
    result.add(normalized.slice(index, index + 2));
  }
  return result;
}

export function placeNameSimilarity(left: string, right: string): number {
  const leftPairs = bigrams(left);
  const rightPairs = bigrams(right);
  if (leftPairs.size === 0 || rightPairs.size === 0) return 0;

  let overlap = 0;
  for (const pair of leftPairs) {
    if (rightPairs.has(pair)) overlap += 1;
  }
  const dice = (2 * overlap) / (leftPairs.size + rightPairs.size);
  const leftWords = new Set(normalizeText(left).split(/\s+/).filter(Boolean));
  const rightWords = new Set(normalizeText(right).split(/\s+/).filter(Boolean));
  const wordOverlap = [...leftWords].filter((word) => rightWords.has(word)).length;
  const wordScore = wordOverlap / Math.max(leftWords.size, rightWords.size, 1);
  return dice * 0.7 + wordScore * 0.3;
}

export function calculateDuplicateScore(input: {
  name: string;
  ville?: string | null;
  telephone?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}, candidate: {
  name: string;
  ville?: string | null;
  telephone?: string | null;
  latitude?: number | string | null;
  longitude?: number | string | null;
}): number {
  let score = placeNameSimilarity(input.name, candidate.name) * 0.72;

  if (input.ville && candidate.ville && normalizeText(input.ville) === normalizeText(candidate.ville)) {
    score += 0.12;
  }

  const inputPhone = input.telephone?.replace(/\D/g, "");
  const candidatePhone = candidate.telephone?.replace(/\D/g, "");
  if (inputPhone && candidatePhone && inputPhone === candidatePhone) {
    score = Math.max(score, 0.96);
  }

  const candidateLat = candidate.latitude == null ? null : Number(candidate.latitude);
  const candidateLng = candidate.longitude == null ? null : Number(candidate.longitude);
  if (
    input.latitude != null &&
    input.longitude != null &&
    candidateLat != null &&
    candidateLng != null &&
    Number.isFinite(candidateLat) &&
    Number.isFinite(candidateLng)
  ) {
    const lat1 = (input.latitude * Math.PI) / 180;
    const lat2 = (candidateLat * Math.PI) / 180;
    const dLat = lat2 - lat1;
    const dLng = ((candidateLng - input.longitude) * Math.PI) / 180;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
    const distanceMeters = 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    if (distanceMeters <= 500) score += 0.16;
  }

  return Math.min(score, 1);
}
