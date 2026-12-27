// api/src/modules/places/places.routes.ts
import { Elysia, t } from "elysia";
import {
  authPlugin,
  authorizeBusinessOperation,
} from "@/src/plugins/auth.plugin";
import { prisma } from "@repo/database";
import { resolveSupportedCity } from "@/src/modules/places/places.config";
import {
  PlacesError,
  PlacesService,
  assertPlacesRateLimit,
  validatePlaceForCity,
} from "@/src/modules/places/places.service";

/**
 * Google Places proxy for the owner wizard (Area / Locality autocomplete).
 * POST /api/v1/places/autocomplete — suggestions biased to the selected city.
 * POST /api/v1/places/details — full place + server-side city validation.
 * Owner or admin bearer token required (the upload wizard serves both).
 */

async function resolveCityForRequest(
  cityId: string,
  set: { status?: number | string },
) {
  const city = await prisma.city.findUnique({
    where: { id: cityId },
    select: { id: true, name: true },
  });
  const supported = city ? resolveSupportedCity(city.name) : null;
  if (!city || !supported) {
    set.status = 422;
    return null;
  }
  return supported;
}

function placesErrorResponse(
  error: PlacesError,
  set: { status?: number | string },
) {
  set.status = error.status;
  return { success: false as const, code: error.code, error: error.message };
}

export const placesRoutes = new Elysia({ prefix: "/places" })
  .use(authPlugin)
  .post(
    "/autocomplete",
    async ({ authUser, token, body, set }) => {
      const ownerAuthorization = await authorizeBusinessOperation(
        authUser,
        token,
        "owner",
      );
      const authorization = ownerAuthorization.allowed
        ? ownerAuthorization
        : await authorizeBusinessOperation(authUser, token, "admin");
      if (!authorization.allowed) {
        set.status = authorization.status;
        return { success: false, error: authorization.error };
      }

      try {
        const city = await resolveCityForRequest(body.cityId, set);
        if (!city) {
          return {
            success: false,
            code: "UNSUPPORTED_CITY",
            error:
              "Location search is only available for the supported cities.",
          };
        }
        assertPlacesRateLimit(authorization.authUser.id);
        const suggestions = await PlacesService.autocomplete(
          body.input.trim(),
          body.sessionToken,
          city,
        );
        return { success: true as const, suggestions };
      } catch (error) {
        if (error instanceof PlacesError)
          return placesErrorResponse(error, set);
        throw error;
      }
    },
    {
      body: t.Object({
        input: t.String({ minLength: 3, maxLength: 200 }),
        sessionToken: t.String({ minLength: 10, maxLength: 100 }),
        cityId: t.String({ format: "uuid" }),
      }),
    },
  )
  .post(
    "/details",
    async ({ authUser, token, body, set }) => {
      const ownerAuthorization = await authorizeBusinessOperation(
        authUser,
        token,
        "owner",
      );
      const authorization = ownerAuthorization.allowed
        ? ownerAuthorization
        : await authorizeBusinessOperation(authUser, token, "admin");
      if (!authorization.allowed) {
        set.status = authorization.status;
        return { success: false, error: authorization.error };
      }

      try {
        const city = await resolveCityForRequest(body.cityId, set);
        if (!city) {
          return {
            success: false,
            code: "UNSUPPORTED_CITY",
            error:
              "Location search is only available for the supported cities.",
          };
        }
        assertPlacesRateLimit(authorization.authUser.id);
        const place = await PlacesService.getPlaceDetails(
          body.placeId,
          body.sessionToken,
        );
        const validation = validatePlaceForCity(place, city);
        if (!validation.ok) {
          set.status = 422;
          return {
            success: false,
            code: "LOCATION_OUTSIDE_CITY",
            error:
              "That location is outside the selected city. Please pick a suggestion within the city you chose.",
          };
        }
        return { success: true as const, place };
      } catch (error) {
        if (error instanceof PlacesError)
          return placesErrorResponse(error, set);
        throw error;
      }
    },
    {
      body: t.Object({
        placeId: t.String({ minLength: 1, maxLength: 512 }),
        sessionToken: t.String({ minLength: 10, maxLength: 100 }),
        cityId: t.String({ format: "uuid" }),
      }),
    },
  );
