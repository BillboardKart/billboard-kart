// api/src/modules/billboard/billboard.routes.ts
import { Elysia, t } from "elysia";
import {
  authPlugin,
  authorizeBusinessOperation,
} from "@/src/plugins/auth.plugin";
import {
  BillboardService,
  ValidationError,
  NotFoundError,
} from "@/src/modules/billboard/billboard.service";
import { StorageError, StorageValidationError } from "@/src/lib/storage";

/**
 * Public listing endpoints — no auth overhead.
 * GET /api/v1/billboards
 * GET /api/v1/billboards/:idOrSlug (uuid or slug)
 */
export const billboardPublicRoutes = new Elysia({ prefix: "/billboards" })
  .get("/types", async () => {
    return await BillboardService.getBillboardTypes();
  })
  .get(
    "/",
    async ({ query }) => {
      return await BillboardService.listBillboards(query);
    },
    {
      query: t.Object({
        page: t.Optional(
          t.RegExp(/^[1-9]\d*$/, { error: "page must be a positive integer" }),
        ),
        limit: t.Optional(
          t.RegExp(/^[1-9]\d*$/, { error: "limit must be a positive integer" }),
        ),
        cityId: t.Optional(t.String({ format: "uuid" })),
        quickStatus: t.Optional(
          t.Union([
            t.Literal("available"),
            t.Literal("booked"),
            t.Literal("maintenance"),
          ]),
        ),
        search: t.Optional(t.String({ minLength: 1, maxLength: 100 })),
      }),
    },
  )
  .get(
    "/:idOrSlug",
    async ({ params, set }) => {
      try {
        return await BillboardService.getBillboard(params.idOrSlug);
      } catch (error) {
        if (error instanceof NotFoundError) {
          set.status = 404;
          return { success: false, error: error.message };
        }
        throw error;
      }
    },
    {
      params: t.Object({
        idOrSlug: t.String({ minLength: 1, maxLength: 120 }),
      }),
    },
  );

/**
 * POST /api/v1/billboards
 *
 * Creates a complete billboard listing from the 3-step form.
 * Accepts multipart/form-data with text fields + file uploads.
 *
 * Body is parsed manually from FormData because Elysia's static type
 * system does not natively support File fields in t.Object schemas.
 */
export const billboardRoutes = new Elysia({ prefix: "/billboards" })
  .use(authPlugin)
  .get("/mine", async ({ authUser, token, set }) => {
    const authorization = await authorizeBusinessOperation(
      authUser,
      token,
      "owner",
    );
    if (!authorization.allowed) {
      set.status = authorization.status;
      return { success: false, error: authorization.error };
    }
    return await BillboardService.listOwnerBillboards(
      authorization.authUser.id,
    );
  })
  .post(
    "/",
    async ({ authUser, token, request, set }) => {
      // Owners submit for review; admins may also create via /admin/upload
      // (their submissions enter the same pending_review queue).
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

      // Parse FormData
      const formData = await request.formData();

      // Extract text fields (FormData.get returns string | File | null)
      const field = (key: string): string | undefined => {
        const v = formData.get(key);
        return typeof v === "string" ? v : undefined;
      };

      // Extract file fields
      const file = (key: string): File | undefined => {
        const v = formData.get(key);
        return v instanceof File ? v : undefined;
      };

      // Extract multiple files (photos[])
      const files = (key: string): File[] => {
        const result: File[] = [];
        // FormData.getAll returns all values for a key
        const values = formData.getAll(key);
        for (const v of values) {
          if (v instanceof File) result.push(v);
        }
        return result;
      };

      // Build request body
      const body = {
        billboardName: field("billboardName") ?? "",
        billboardTypeCode: field("billboardTypeCode") ?? "",
        cityId: field("cityId") ?? "",
        area: field("area") ?? "",
        landmark: field("landmark") ?? "",
        mapsLink: field("mapsLink"),
        latitude: field("latitude"),
        longitude: field("longitude"),
        googlePlaceId: field("googlePlaceId"),
        formattedAddress: field("formattedAddress"),
        widthFt: field("widthFt") ?? "",
        heightFt: field("heightFt") ?? "",
        illumination: field("illumination"),
        trafficSide: field("trafficSide"),
        facingDirection: field("facingDirection"),
        roadType: field("roadType"),
        dailyReach: field("dailyReach"),
        peakHours: field("peakHours"),
        vehiclePedestrianMix: field("vehiclePedestrianMix"),
        visibilityNotes: field("visibilityNotes"),
        monthlyRate: field("monthlyRate") ?? "",
        minBookingDuration: field("minBookingDuration"),
        printingCost: field("printingCost"),
        isAvailable: field("isAvailable"),
        formatType: field("formatType"),
        mediaSpecs: field("mediaSpecs"),
        propertyOwnerDetails: field("propertyOwnerDetails"),
        licenseNumber: field("licenseNumber"),
        licenseExpiryDate: field("licenseExpiryDate"),
        structuralCertificateExpiry: field("structuralCertificateExpiry"),
        gstNumber: field("gstNumber"),
        businessAddress: field("businessAddress"),
        contactPersonName: field("contactPersonName"),
        contactPhone: field("contactPhone"),
        contactEmail: field("contactEmail"),
      };

      const photos = files("photos");
      if (photos.length < 3) {
        set.status = 400;
        return {
          success: false,
          error: "At least 3 photos are required",
        };
      }
      if (photos.length > 10) {
        set.status = 400;
        return {
          success: false,
          error: "At most 10 photos are allowed",
        };
      }

      // Create billboard
      try {
        const result = await BillboardService.createBillboard(
          authorization.authUser,
          authorization.token,
          body,
          photos,
          {
            municipalLicense: file("municipalLicense"),
            proofOfOwnership: file("proofOfOwnership"),
            nocCertificate: file("nocCertificate"),
            structuralCertificate: file("structuralCertificate"),
            gstCertificate: file("gstCertificate"),
          },
        );

        set.status = 201;
        return result;
      } catch (error) {
        if (error instanceof ValidationError) {
          set.status = 400;
          return {
            success: false,
            error: error.message,
            details: error.details,
          };
        }
        if (error instanceof NotFoundError) {
          set.status = 404;
          return { success: false, error: error.message };
        }
        if (error instanceof StorageValidationError) {
          set.status = 400;
          return { success: false, error: error.message };
        }
        if (error instanceof StorageError) {
          set.status = 502;
          return { success: false, error: error.message };
        }
        throw error; // Let global error handler deal with unexpected errors
      }
    },
    // No body schema — we parse FormData manually for file upload support
  );
