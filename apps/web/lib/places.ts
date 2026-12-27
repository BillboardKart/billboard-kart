// lib/places.ts
//
// Client for the API's Google Places proxy (apps/api/modules/places).
// The browser never talks to Google directly and never sees an API key:
// requests carry the owner's Supabase bearer token like every other
// wizard/API call, and the server holds GOOGLE_MAPS_API_KEY.
//
// The pure helpers below (city bounds, area/landmark derivation) are
// unit-tested in places.test.ts. Bounds mirror
// apps/api/src/modules/places/places.config.ts — keep them in sync.

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/$/, "");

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

export interface PlaceDetails {
  placeId: string;
  formattedAddress: string;
  latitude: number;
  longitude: number;
  addressComponents: PlaceAddressComponent[];
}

export class PlaceSearchError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = "PlaceSearchError";
  }
}

/** One Google autocomplete session: tokens must stay stable across the
 *  autocomplete calls and the terminating Place Details call, then rotate. */
export function newPlaceSessionToken(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `session-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

const FALLBACK_MESSAGE =
  "Location search is temporarily unavailable. Please try again.";

async function postPlaceRequest<T>(
  path: string,
  body: Record<string, string>,
  accessToken: string,
  signal?: AbortSignal,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/api/v1/places${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(body),
      signal,
    });
  } catch {
    throw new PlaceSearchError("PLACES_NETWORK_ERROR", FALLBACK_MESSAGE, 0);
  }
  const payload = (await response.json().catch(() => null)) as {
    success?: boolean;
    code?: string;
    error?: string;
  } | null;
  if (!response.ok || !payload?.success) {
    throw new PlaceSearchError(
      payload?.code ?? "PLACES_UPSTREAM_ERROR",
      payload?.error ?? FALLBACK_MESSAGE,
      response.status,
    );
  }
  return payload as T;
}

export async function fetchPlaceSuggestions(
  input: string,
  cityId: string,
  sessionToken: string,
  accessToken: string,
  signal?: AbortSignal,
): Promise<PlaceSuggestion[]> {
  const payload = await postPlaceRequest<{ suggestions: PlaceSuggestion[] }>(
    "/autocomplete",
    { input, sessionToken, cityId },
    accessToken,
    signal,
  );
  return Array.isArray(payload.suggestions) ? payload.suggestions : [];
}

export async function fetchPlaceDetails(
  placeId: string,
  cityId: string,
  sessionToken: string,
  accessToken: string,
): Promise<PlaceDetails> {
  const payload = await postPlaceRequest<{ place: PlaceDetails }>(
    "/details",
    { placeId, sessionToken, cityId },
    accessToken,
  );
  return payload.place;
}

// --- Supported-city bounds (mirrors the API config) -----------------------

export interface SupportedCityBounds {
  south: number;
  north: number;
  west: number;
  east: number;
}

const SUPPORTED_CITY_BOUNDS: Record<string, SupportedCityBounds> = {
  pune: { south: 18.35, north: 18.75, west: 73.5, east: 74.15 },
  mumbai: { south: 18.8, north: 19.4, west: 72.7, east: 73.05 },
};

function normalizeCityKey(cityName: string): string {
  const normalized = cityName.trim().toLowerCase();
  return normalized === "bombay" ? "mumbai" : normalized;
}

/** True when the coordinates fall inside a supported city's bounds. */
export function isWithinSupportedCity(
  cityName: string,
  latitude: number,
  longitude: number,
): boolean {
  const bounds = SUPPORTED_CITY_BOUNDS[normalizeCityKey(cityName)];
  if (!bounds) return false;
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= bounds.south &&
    latitude <= bounds.north &&
    longitude >= bounds.west &&
    longitude <= bounds.east
  );
}

// --- Deriving form values from Place Details ------------------------------

// Most specific locality-ish component first; Google reports city localities
// under sublocality/neighborhood in metros and locality elsewhere.
const AREA_COMPONENT_TYPES = [
  "sublocality_level_1",
  "sublocality",
  "neighborhood",
  "locality",
  "administrative_area_level_3",
] as const;

/**
 * Short locality label for the Area / Locality field, derived only from
 * what Google returned — never invented. Falls back to the first segment
 * of the formatted address (usually the building/society/locality name).
 */
export function deriveAreaLabel(place: PlaceDetails): string {
  for (const type of AREA_COMPONENT_TYPES) {
    const component = place.addressComponents.find((c) =>
      c.types.includes(type),
    );
    if (component?.longText.trim()) return component.longText.trim();
  }
  const firstSegment = place.formattedAddress.split(",")[0]?.trim();
  return firstSegment ?? "";
}

/**
 * Best available landmark candidate: a premise/subpremise component
 * (building or society name). Returns null when Google gave us none —
 * the field then stays blank for the owner to fill in manually.
 */
export function deriveLandmarkCandidate(place: PlaceDetails): string | null {
  for (const type of ["premise", "subpremise"] as const) {
    const component = place.addressComponents.find((c) =>
      c.types.includes(type),
    );
    if (component?.longText.trim()) return component.longText.trim();
  }
  return null;
}
