// lib/places.test.ts
import { describe, expect, test } from "bun:test";

import {
  deriveAreaLabel,
  deriveLandmarkCandidate,
  isWithinSupportedCity,
  newPlaceSessionToken,
  type PlaceDetails,
} from "./places";

const place = (patch: Partial<PlaceDetails>): PlaceDetails => ({
  placeId: "ChIJ-test",
  formattedAddress: "NIBM, Pune, Maharashtra 411048, India",
  latitude: 18.5047,
  longitude: 73.8797,
  addressComponents: [
    { longText: "NIBM", shortText: "NIBM", types: ["sublocality_level_1"] },
    {
      longText: "Pune",
      shortText: "Pune",
      types: ["locality", "administrative_area_level_3"],
    },
  ],
  ...patch,
});

describe("deriveAreaLabel", () => {
  test("prefers the sublocality over the city locality", () => {
    expect(deriveAreaLabel(place({}))).toBe("NIBM");
  });

  test("falls back to locality, then the first formatted-address segment", () => {
    const localityOnly = place({
      addressComponents: [
        { longText: "Pune", shortText: "Pune", types: ["locality"] },
      ],
    });
    expect(deriveAreaLabel(localityOnly)).toBe("Pune");

    const premiseOnly = place({
      formattedAddress: "Elina Living Society, NIBM, Pune, India",
      addressComponents: [
        { longText: "Elina Living", shortText: "EL", types: ["premise"] },
      ],
    });
    expect(deriveAreaLabel(premiseOnly)).toBe("Elina Living Society");
  });
});

describe("deriveLandmarkCandidate", () => {
  test("uses a premise component when present", () => {
    const withPremise = place({
      addressComponents: [
        { longText: "Elina Living", shortText: "EL", types: ["premise"] },
        { longText: "Pune", shortText: "Pune", types: ["locality"] },
      ],
    });
    expect(deriveLandmarkCandidate(withPremise)).toBe("Elina Living");
  });

  test("returns null instead of fabricating a landmark", () => {
    expect(deriveLandmarkCandidate(place({}))).toBeNull();
  });
});

describe("isWithinSupportedCity", () => {
  test("accepts real Pune and Mumbai localities", () => {
    expect(isWithinSupportedCity("Pune", 18.5047, 73.8797)).toBe(true); // NIBM
    expect(isWithinSupportedCity("Pune", 18.5913, 73.7389)).toBe(true); // Hinjewadi
    expect(isWithinSupportedCity("Mumbai", 19.1136, 72.8697)).toBe(true); // Andheri
    expect(isWithinSupportedCity("Bombay", 19.0596, 72.8295)).toBe(true); // Bandra W
  });

  test("rejects other cities and cross-city coordinates", () => {
    expect(isWithinSupportedCity("Pune", 19.1136, 72.8697)).toBe(false);
    expect(isWithinSupportedCity("Mumbai", 18.5047, 73.8797)).toBe(false);
    expect(isWithinSupportedCity("Pune", 28.6139, 77.209)).toBe(false); // Delhi
    expect(isWithinSupportedCity("Delhi", 28.6139, 77.209)).toBe(false);
  });
});

describe("newPlaceSessionToken", () => {
  test("returns distinct non-empty tokens", () => {
    const first = newPlaceSessionToken();
    const second = newPlaceSessionToken();
    expect(first.length).toBeGreaterThanOrEqual(10);
    expect(first).not.toBe(second);
  });
});
