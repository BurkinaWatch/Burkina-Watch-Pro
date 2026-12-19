import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateDuplicateScore,
  communityPlaceSubmissionInputSchema,
  placeNameSimilarity,
} from "./communityPlaceRules";

test("accepts an establishment proposal without GPS coordinates", () => {
  const result = communityPlaceSubmissionInputSchema.safeParse({
    name: "Boutique du Centre",
    placeType: "shop",
    ville: "Ouagadougou",
  });
  assert.equal(result.success, true);
});

test("requires latitude and longitude together and within Burkina Faso", () => {
  assert.equal(
    communityPlaceSubmissionInputSchema.safeParse({
      name: "Boutique du Centre",
      placeType: "shop",
      latitude: 12.36,
    }).success,
    false,
  );
  assert.equal(
    communityPlaceSubmissionInputSchema.safeParse({
      name: "Boutique du Centre",
      placeType: "shop",
      latitude: 0,
      longitude: 0,
    }).success,
    false,
  );
});

test("accepts only supported categories and secure external URLs", () => {
  const validPlace = { name: "Boutique du Centre", placeType: "shop" };
  assert.equal(
    communityPlaceSubmissionInputSchema.safeParse({ ...validPlace, website: "http://example.bf" }).success,
    false,
  );
  assert.equal(
    communityPlaceSubmissionInputSchema.safeParse({ ...validPlace, website: "https://example.bf" }).success,
    true,
  );
  assert.equal(
    communityPlaceSubmissionInputSchema.safeParse({ ...validPlace, placeType: "unknown_category" }).success,
    false,
  );
});

test("ranks close matches using names, city, phone, and location", () => {
  assert.ok(placeNameSimilarity("Épicerie du Marché", "Epicerie du marche") > 0.8);
  assert.ok(calculateDuplicateScore(
    { name: "Boutique Awa", ville: "Ouagadougou", telephone: "+226 70 00 00 00", latitude: 12.36, longitude: -1.52 },
    { name: "Boutique Awa", ville: "Ouagadougou", telephone: "70 00 00 00", latitude: "12.3601", longitude: "-1.5201" },
  ) > 0.9);
});
