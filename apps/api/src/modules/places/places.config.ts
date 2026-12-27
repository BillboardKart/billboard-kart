// api/src/modules/places/places.config.ts
//
// Supported cities for Google Places autocomplete. The billboard city scope
// (CityService.getBillboardCities) currently returns only Pune and Mumbai;
// adding a city here plus allowing it in that scope is all it takes to
// support it in the owner wizard — no component changes.
//
// Bounds are deliberately generous (whole metro incl. PCMC / Thane / Navi
// Mumbai edges) and are the hard geographic gate: a selected place whose
// coordinates fall outside its city's bounds is rejected. The bias circle
// is only a soft ranking hint for the autocomplete request. Keep in sync
// with apps/web/lib/places.ts (mirrored for client-side validation).

export interface SupportedCityBounds {
  south: number;
  north: number;
  west: number;
  east: number;
}

export interface SupportedCity {
  key: "pune" | "mumbai";
  /** Normalized (lower-case) DB city names / aliases that map to this city. */
  aliases: string[];
  bounds: SupportedCityBounds;
  /** Soft location bias for autocomplete, centred on the city. */
  bias: { latitude: number; longitude: number; radiusMeters: number };
}

export const SUPPORTED_PLACES_CITIES: Record<
  SupportedCity["key"],
  SupportedCity
> = {
  pune: {
    key: "pune",
    aliases: ["pune"],
    bounds: { south: 18.35, north: 18.75, west: 73.5, east: 74.15 },
    bias: { latitude: 18.5204, longitude: 73.8567, radiusMeters: 45000 },
  },
  mumbai: {
    key: "mumbai",
    aliases: ["mumbai", "bombay"],
    bounds: { south: 18.8, north: 19.4, west: 72.7, east: 73.05 },
    bias: { latitude: 19.076, longitude: 72.8777, radiusMeters: 45000 },
  },
};

export function resolveSupportedCity(
  cityName: string | null | undefined,
): SupportedCity | null {
  if (!cityName?.trim()) return null;
  const normalized = cityName.trim().toLowerCase();
  for (const city of Object.values(SUPPORTED_PLACES_CITIES)) {
    if (city.aliases.includes(normalized)) return city;
  }
  return null;
}

export function isWithinCityBounds(
  city: SupportedCity,
  latitude: number,
  longitude: number,
): boolean {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= city.bounds.south &&
    latitude <= city.bounds.north &&
    longitude >= city.bounds.west &&
    longitude <= city.bounds.east
  );
}
