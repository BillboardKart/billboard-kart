// api/src/modules/places/places.service.test.ts
import { afterEach, describe, expect, test } from "bun:test";
import { resolveSupportedCity } from "@/src/modules/places/places.config";
import {
  PlacesError,
  PlacesService,
  assertPlacesRateLimit,
  parseAutocompleteResponse,
  parsePlaceDetailsResponse,
  validatePlaceForCity,
  type PlaceDetailsResult,
} from "@/src/modules/places/places.service";

const pune = resolveSupportedCity("Pune")!;
const mumbai = resolveSupportedCity("Bombay")!;

const place = (patch: Partial<PlaceDetailsResult>): PlaceDetailsResult => ({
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
    {
      longText: "Maharashtra",
      shortText: "MH",
      types: ["administrative_area_level_1"],
    },
  ],
  ...patch,
});

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

describe("resolveSupportedCity", () => {
  test("maps DB names and the Bombay alias", () => {
    expect(resolveSupportedCity("Pune")?.key).toBe("pune");
    expect(resolveSupportedCity("Mumbai")?.key).toBe("mumbai");
    expect(resolveSupportedCity("bombay")?.key).toBe("mumbai");
    expect(resolveSupportedCity("Delhi")).toBeNull();
    expect(resolveSupportedCity("")).toBeNull();
  });
});

describe("validatePlaceForCity", () => {
  test("accepts a Pune place for Pune", () => {
    expect(validatePlaceForCity(place({}), pune)).toEqual({ ok: true });
  });

  test("rejects Mumbai coordinates for Pune even with a Pune locality label", () => {
    // Geography wins over text: a forged/mismatched locality must not pass.
    const result = validatePlaceForCity(
      place({ latitude: 19.1136, longitude: 72.8697 }),
      pune,
    );
    expect(result).toEqual({ ok: false, reason: "outside_bounds" });
  });

  test("accepts Andheri for Mumbai (Bombay alias)", () => {
    const andheri = place({
      latitude: 19.1136,
      longitude: 72.8697,
      addressComponents: [
        {
          longText: "Andheri",
          shortText: "Andheri",
          types: ["sublocality_level_1"],
        },
        { longText: "Mumbai", shortText: "Mumbai", types: ["locality"] },
      ],
    });
    expect(validatePlaceForCity(andheri, mumbai)).toEqual({ ok: true });
  });

  test("rejects a locality mismatch inside the bounds", () => {
    const result = validatePlaceForCity(
      place({
        addressComponents: [
          { longText: "Mumbai", shortText: "Mumbai", types: ["locality"] },
        ],
      }),
      pune,
    );
    expect(result).toEqual({ ok: false, reason: "locality_mismatch" });
  });

  test("accepts a premise without a locality component on geography alone", () => {
    const result = validatePlaceForCity(
      place({
        addressComponents: [
          {
            longText: "Elina Living",
            shortText: "Elina Living",
            types: ["premise"],
          },
        ],
      }),
      pune,
    );
    expect(result).toEqual({ ok: true });
  });
});

describe("response parsing", () => {
  test("parses autocomplete suggestions and drops malformed rows", () => {
    const parsed = parseAutocompleteResponse({
      suggestions: [
        {
          placePrediction: {
            placeId: "ChIJ-nibm",
            text: { text: "NIBM, Pune, Maharashtra, India" },
            structuredFormat: {
              mainText: { text: "NIBM" },
              secondaryText: { text: "Pune, Maharashtra, India" },
            },
          },
        },
        { placePrediction: { text: { text: "no id" } } },
        null,
      ],
    });
    expect(parsed).toEqual([
      {
        placeId: "ChIJ-nibm",
        text: "NIBM, Pune, Maharashtra, India",
        mainText: "NIBM",
        secondaryText: "Pune, Maharashtra, India",
      },
    ]);
    expect(parseAutocompleteResponse({})).toEqual([]);
    expect(parseAutocompleteResponse(null)).toEqual([]);
  });

  test("parses place details into coordinates and components", () => {
    const parsed = parsePlaceDetailsResponse({
      id: "ChIJ-nibm",
      formattedAddress: "NIBM, Pune, Maharashtra 411048, India",
      location: { latitude: 18.5047, longitude: 73.8797 },
      addressComponents: [
        { longText: "Pune", shortText: "Pune", types: ["locality"] },
      ],
    });
    expect(parsed.placeId).toBe("ChIJ-nibm");
    expect(parsed.latitude).toBeCloseTo(18.5047);
    expect(parsed.addressComponents).toHaveLength(1);
  });

  test("details without coordinates are an upstream error, not a silent NaN", () => {
    expect(() => parsePlaceDetailsResponse({ id: "x", location: {} })).toThrow(
      PlacesError,
    );
  });
});

describe("Google API calls (fake fetch)", () => {
  const originalKey = process.env.GOOGLE_MAPS_API_KEY;
  afterEach(() => {
    if (originalKey === undefined) delete process.env.GOOGLE_MAPS_API_KEY;
    else process.env.GOOGLE_MAPS_API_KEY = originalKey;
  });

  test("missing API key fails closed with PLACES_NOT_CONFIGURED", async () => {
    delete process.env.GOOGLE_MAPS_API_KEY;
    await expect(
      PlacesService.autocomplete("NIBM", "token-123456", pune),
    ).rejects.toMatchObject({ code: "PLACES_NOT_CONFIGURED", status: 503 });
  });

  test("autocomplete sends a city-biased session request with the Essentials mask", async () => {
    process.env.GOOGLE_MAPS_API_KEY = "test-key";
    let seenUrl = "";
    let seenInit: RequestInit | undefined;
    const fakeFetch = (async (url: string | URL, init?: RequestInit) => {
      seenUrl = String(url);
      seenInit = init;
      return jsonResponse({ suggestions: [] });
    }) as typeof fetch;

    await PlacesService.autocomplete(
      "NIBM",
      "session-token-1",
      pune,
      fakeFetch,
    );

    expect(seenUrl).toBe(
      "https://places.googleapis.com/v1/places:autocomplete",
    );
    const headers = seenInit?.headers as Record<string, string> | undefined;
    expect(headers?.["X-Goog-Api-Key"]).toBe("test-key");
    expect(headers?.["X-Goog-FieldMask"]).toContain(
      "suggestions.placePrediction.placeId",
    );
    const body = JSON.parse(String(seenInit?.body));
    expect(body.sessionToken).toBe("session-token-1");
    expect(body.regionCode).toBe("IN");
    expect(body.locationBias.circle.center.latitude).toBe(pune.bias.latitude);
    expect(body.locationBias.circle.radius).toBe(pune.bias.radiusMeters);
  });

  test("details mask stays within Essentials fields (no Pro-SKU fields)", async () => {
    process.env.GOOGLE_MAPS_API_KEY = "test-key";
    let seenUrl = "";
    let seenMask = "";
    const fakeFetch = (async (url: string | URL, init?: RequestInit) => {
      seenUrl = String(url);
      seenMask =
        (init?.headers as Record<string, string> | undefined)?.[
          "X-Goog-FieldMask"
        ] ?? "";
      return jsonResponse({
        id: "ChIJ-nibm",
        formattedAddress: "NIBM, Pune, India",
        location: { latitude: 18.5047, longitude: 73.8797 },
        addressComponents: [],
      });
    }) as typeof fetch;

    await PlacesService.getPlaceDetails(
      "ChIJ-nibm",
      "session-token-1",
      fakeFetch,
    );

    expect(seenUrl).toContain("/places/ChIJ-nibm?sessionToken=session-token-1");
    // displayName/googleMapsUri are Pro-tier fields ($17/1k); the mask must
    // not grow them without a deliberate pricing decision.
    expect(seenMask).toBe("id,location,formattedAddress,addressComponents");
  });

  test("quota responses map to a generic 429 without leaking Google details", async () => {
    process.env.GOOGLE_MAPS_API_KEY = "test-key";
    const fakeFetch = (async () =>
      jsonResponse(
        {
          error: {
            status: "RESOURCE_EXHAUSTED",
            message: "secret quota detail",
          },
        },
        429,
      )) as unknown as typeof fetch;
    const error = await PlacesService.autocomplete(
      "NIBM",
      "session-token-1",
      pune,
      fakeFetch,
    ).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(PlacesError);
    expect(error).toMatchObject({ code: "PLACES_QUOTA_EXCEEDED", status: 429 });
    expect((error as Error).message).not.toContain("secret");
  });
});

describe("assertPlacesRateLimit", () => {
  test("allows normal use and trips after the per-minute budget", () => {
    const userId = `rate-limit-test-${crypto.randomUUID()}`;
    for (let i = 0; i < 60; i += 1) assertPlacesRateLimit(userId);
    expect(() => assertPlacesRateLimit(userId)).toThrow(PlacesError);
  });
});
