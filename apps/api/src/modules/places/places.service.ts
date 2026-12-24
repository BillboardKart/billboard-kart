// api/src/modules/places/places.service.ts
import {
  isWithinCityBounds,
  type SupportedCity,
} from "@/src/modules/places/places.config";

// Server-side proxy for Google Places API (New). The API key
// (GOOGLE_MAPS_API_KEY) never leaves the server: the web app calls these
// endpoints with the owner's Supabase bearer token and this module talks
// to Google. No browser-restricted key or Maps JS API is needed, and the
// existing Leaflet map keeps handling all rendering.
//
// Billing discipline (verified against Google's pricing page, Dec 2026):
// - Autocomplete Requests: 10,000 free/month, then $2.83/1k.
// - Autocomplete Session Usage: unlimited/free when the session is
//   terminated by a Place Details request sharing the session token.
// - Place Details Essentials: 10,000 free/month, then $5.00/1k.
// The details field mask below requests Essentials fields only
// (id, location, formattedAddress, addressComponents). Adding fields such
// as displayName or googleMapsUri would re-price every details call into
// the Pro SKU ($17/1k, 5,000 free) — do not extend the mask casually.

const GOOGLE_PLACES_BASE = "https://places.googleapis.com/v1";
const REQUEST_TIMEOUT_MS = 8000;

const AUTOCOMPLETE_FIELD_MASK = [
  "suggestions.placePrediction.placeId",
  "suggestions.placePrediction.text",
  "suggestions.placePrediction.structuredFormat.mainText",
  "suggestions.placePrediction.structuredFormat.secondaryText",
  "suggestions.placePrediction.types",
].join(",");

const DETAILS_FIELD_MASK = [
  "id",
  "location",
  "formattedAddress",
  "addressComponents",
].join(",");

export interface PlaceSuggestion {
  placeId: string;
  text: string;
  mainText: string | null;
  secondaryText: string | null;
}

export interface PlaceAddressComponent {
  longText: string;
  shortText: string;
  types: string[];
}

export interface PlaceDetailsResult {
  placeId: string;
  formattedAddress: string;
  latitude: number;
  longitude: number;
  addressComponents: PlaceAddressComponent[];
}

export class PlacesError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = "PlacesError";
  }
}

function requireApiKey(): string {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY?.trim();
  if (!apiKey) {
    throw new PlacesError(
      503,
      "PLACES_NOT_CONFIGURED",
      "Location search is not configured on the server.",
    );
  }
  return apiKey;
}

// Coarse per-user rate limit so a single account cannot burn the monthly
// free allowance. shortcut: in-memory per process — the API clusters per
// CPU (src/index.ts), so the effective limit is per-process; a shared
// store would be needed for a hard global cap.
const RATE_LIMIT_PER_MINUTE = 60;
const rateWindows = new Map<string, { windowStart: number; count: number }>();

export function assertPlacesRateLimit(userId: string): void {
  const now = Date.now();
  const windowStart = Math.floor(now / 60_000) * 60_000;
  const current = rateWindows.get(userId);
  if (!current || current.windowStart !== windowStart) {
    rateWindows.set(userId, { windowStart, count: 1 });
    return;
  }
  current.count += 1;
  if (current.count > RATE_LIMIT_PER_MINUTE) {
    throw new PlacesError(
      429,
      "PLACES_RATE_LIMITED",
      "Location search is busy right now. Please wait a moment and try again.",
    );
  }
}

type FetchFn = typeof fetch;

async function callGoogle(
  path: string,
  fieldMask: string,
  init: { method: "GET" | "POST"; body?: unknown },
  fetchImpl: FetchFn,
): Promise<unknown> {
  const apiKey = requireApiKey();
  let response: Response;
  try {
    response = await fetchImpl(`${GOOGLE_PLACES_BASE}${path}`, {
      method: init.method,
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": fieldMask,
      },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new PlacesError(
      502,
      "PLACES_UPSTREAM_ERROR",
      "Location search is temporarily unavailable. Please try again.",
    );
  }

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const googleStatus = readGoogleErrorStatus(payload);
    if (googleStatus === "RESOURCE_EXHAUSTED") {
      throw new PlacesError(
        429,
        "PLACES_QUOTA_EXCEEDED",
        "Location search is busy right now. Please try again later.",
      );
    }
    if (googleStatus === "INVALID_ARGUMENT") {
      throw new PlacesError(
        400,
        "PLACES_INVALID_REQUEST",
        "That location search was not valid. Please try again.",
      );
    }
    // REQUEST_DENIED (bad key / API not enabled), NOT_FOUND, upstream 5xx:
    // never leak Google's message or key details to the client.
    throw new PlacesError(
      502,
      "PLACES_UPSTREAM_ERROR",
      "Location search is temporarily unavailable. Please try again.",
    );
  }
  return payload;
}

function readGoogleErrorStatus(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null) return null;
  const error = (payload as { error?: { status?: unknown } }).error;
  return typeof error?.status === "string" ? error.status : null;
}

export function parseAutocompleteResponse(payload: unknown): PlaceSuggestion[] {
  if (typeof payload !== "object" || payload === null) return [];
  const rows = (payload as { suggestions?: unknown }).suggestions;
  if (!Array.isArray(rows)) return [];

  const suggestions: PlaceSuggestion[] = [];
  for (const row of rows) {
    if (typeof row !== "object" || row === null) continue;
    const prediction = (row as { placePrediction?: Record<string, unknown> })
      .placePrediction;
    if (!prediction || typeof prediction.placeId !== "string") continue;
    const text = prediction.text as { text?: unknown } | undefined;
    const structured = prediction.structuredFormat as
      | { mainText?: { text?: unknown }; secondaryText?: { text?: unknown } }
      | undefined;
    const asText = (value: unknown) =>
      typeof value === "string" && value.trim() ? value.trim() : null;
    suggestions.push({
      placeId: prediction.placeId,
      text: asText(text?.text) ?? asText(structured?.mainText?.text) ?? "",
      mainText: asText(structured?.mainText?.text),
      secondaryText: asText(structured?.secondaryText?.text),
    });
  }
  return suggestions.filter((suggestion) => suggestion.text.length > 0);
}

export function parsePlaceDetailsResponse(
  payload: unknown,
): PlaceDetailsResult {
  if (typeof payload !== "object" || payload === null) {
    throw new PlacesError(
      502,
      "PLACES_UPSTREAM_ERROR",
      "Location search is temporarily unavailable. Please try again.",
    );
  }
  const data = payload as {
    id?: unknown;
    formattedAddress?: unknown;
    location?: { latitude?: unknown; longitude?: unknown };
    addressComponents?: unknown;
  };
  const latitude = Number(data.location?.latitude);
  const longitude = Number(data.location?.longitude);
  if (
    typeof data.id !== "string" ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude)
  ) {
    throw new PlacesError(
      502,
      "PLACES_UPSTREAM_ERROR",
      "That place did not return a usable location. Please pick another suggestion.",
    );
  }

  const components: PlaceAddressComponent[] = [];
  if (Array.isArray(data.addressComponents)) {
    for (const raw of data.addressComponents) {
      if (typeof raw !== "object" || raw === null) continue;
      const component = raw as {
        longText?: unknown;
        shortText?: unknown;
        types?: unknown;
      };
      if (typeof component.longText !== "string") continue;
      components.push({
        longText: component.longText,
        shortText:
          typeof component.shortText === "string"
            ? component.shortText
            : component.longText,
        types: Array.isArray(component.types)
          ? component.types.filter(
              (type): type is string => typeof type === "string",
            )
          : [],
      });
    }
  }

  return {
    placeId: data.id,
    formattedAddress:
      typeof data.formattedAddress === "string" ? data.formattedAddress : "",
    latitude,
    longitude,
    addressComponents: components,
  };
}

// Address-component types Google uses for the city-level locality. In India
// the city is usually reported as locality and/or
// administrative_area_level_3.
const LOCALITY_COMPONENT_TYPES = [
  "locality",
  "administrative_area_level_3",
] as const;

export type PlaceCityValidation =
  { ok: true } | { ok: false; reason: "outside_bounds" | "locality_mismatch" };

/**
 * Geographic + address-component check of a fetched place against the
 * selected city. Coordinates inside the city bounds are required; when
 * Google reports a locality component it must also agree with the city.
 * A place with no locality component (some premises) passes on geography
 * alone. Text matching of the user's query is never trusted.
 */
export function validatePlaceForCity(
  place: PlaceDetailsResult,
  city: SupportedCity,
): PlaceCityValidation {
  if (!isWithinCityBounds(city, place.latitude, place.longitude)) {
    return { ok: false, reason: "outside_bounds" };
  }
  const localityNames = place.addressComponents
    .filter((component) =>
      component.types.some((type) =>
        (LOCALITY_COMPONENT_TYPES as readonly string[]).includes(type),
      ),
    )
    .map((component) => component.longText.trim().toLowerCase());
  if (
    localityNames.length > 0 &&
    !localityNames.some((name) => city.aliases.includes(name))
  ) {
    return { ok: false, reason: "locality_mismatch" };
  }
  return { ok: true };
}

export class PlacesService {
  static async autocomplete(
    input: string,
    sessionToken: string,
    city: SupportedCity,
    fetchImpl: FetchFn = fetch,
  ): Promise<PlaceSuggestion[]> {
    const payload = await callGoogle(
      "/places:autocomplete",
      AUTOCOMPLETE_FIELD_MASK,
      {
        method: "POST",
        body: {
          input,
          sessionToken,
          languageCode: "en",
          regionCode: "IN",
          locationBias: {
            circle: {
              center: {
                latitude: city.bias.latitude,
                longitude: city.bias.longitude,
              },
              radius: city.bias.radiusMeters,
            },
          },
        },
      },
      fetchImpl,
    );
    return parseAutocompleteResponse(payload);
  }

  static async getPlaceDetails(
    placeId: string,
    sessionToken: string,
    fetchImpl: FetchFn = fetch,
  ): Promise<PlaceDetailsResult> {
    const query = new URLSearchParams({ sessionToken });
    const payload = await callGoogle(
      `/places/${encodeURIComponent(placeId)}?${query.toString()}`,
      DETAILS_FIELD_MASK,
      { method: "GET" },
      fetchImpl,
    );
    return parsePlaceDetailsResponse(payload);
  }
}
