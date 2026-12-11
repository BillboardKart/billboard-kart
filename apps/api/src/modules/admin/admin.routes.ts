// api/src/modules/admin/admin.routes.ts
import { Elysia, t } from "elysia";
import {
  authPlugin,
  authorizeBusinessOperation,
} from "@/src/plugins/auth.plugin";
import {
  AdminReviewError,
  AdminReviewService,
  AdminStatsService,
} from "@/src/modules/admin/admin.service";
import {
  StorageError,
  StorageValidationError,
} from "@/src/lib/storage";
import type { EditBillboardInput } from "@/src/modules/admin/admin.types";

/**
 * Admin-only endpoints.
 * GET  /api/v1/admin/stats?range=7d|30d|90d                 — dashboard metrics
 * GET  /api/v1/admin/billboards/review-queue               — Listing Review Queue (Figma 291:441)
 * GET  /api/v1/admin/billboards/:id                        — detail across all statuses
 * POST /api/v1/admin/billboards/:id/approve                — pending_review -> active (+ notification)
 * POST /api/v1/admin/billboards/:id/reject { reason? }     — pending_review -> rejected (+ notification)
 */
const complianceChecklistSchema = t.Object({
  documentsVerified: t.Optional(t.Boolean()),
  dimensionsMatch: t.Optional(t.Boolean()),
  mapPinConfirmed: t.Optional(t.Boolean()),
});

export const adminRoutes = new Elysia({ prefix: "/admin" })
  .use(authPlugin)
  .get(
    "/stats",
    async ({ authUser, token, query, set }) => {
      const authorization = await authorizeBusinessOperation(
        authUser,
        token,
        "admin",
      );
      if (!authorization.allowed) {
        set.status = authorization.status;
        return { success: false, error: authorization.error };
      }

      const stats = await AdminStatsService.getDashboardStats(
        query.range ?? "7d",
      );
      return { success: true, data: stats };
    },
    {
      query: t.Object({
        range: t.Optional(
          t.Union([
            t.Literal("7d"),
            t.Literal("30d"),
            t.Literal("90d"),
          ]),
        ),
      }),
    },
  )
  .get(
    "/billboards/review-queue",
    async ({ authUser, token, query, set }) => {
      const authorization = await authorizeBusinessOperation(
        authUser,
        token,
        "admin",
      );
      if (!authorization.allowed) {
        set.status = authorization.status;
        return { success: false, error: authorization.error };
      }

      const data = await AdminReviewService.listReviewQueue({
        tab: query.tab ?? "queue",
        search: query.search,
        page: Math.max(1, Number.parseInt(query.page ?? "1", 10) || 1),
        limit: Math.min(
          100,
          Math.max(1, Number.parseInt(query.limit ?? "10", 10) || 10),
        ),
        sort: query.sort ?? "newest",
      });
      return { success: true, data };
    },
    {
      query: t.Object({
        tab: t.Optional(
          t.Union([
            t.Literal("queue"),
            t.Literal("approved"),
            t.Literal("rejected"),
          ]),
        ),
        search: t.Optional(t.String({ minLength: 1, maxLength: 100 })),
        page: t.Optional(
          t.RegExp(/^[1-9]\d*$/, { error: "page must be a positive integer" }),
        ),
        limit: t.Optional(
          t.RegExp(/^[1-9]\d*$/, { error: "limit must be a positive integer" }),
        ),
        sort: t.Optional(t.Union([t.Literal("newest"), t.Literal("oldest")])),
      }),
    },
  )
  .get(
    "/billboards/:id",
    async ({ authUser, token, params, set }) => {
      const authorization = await authorizeBusinessOperation(
        authUser,
        token,
        "admin",
      );
      if (!authorization.allowed) {
        set.status = authorization.status;
        return { success: false, error: authorization.error };
      }

      try {
        const data = await AdminReviewService.getAdminBillboard(params.id);
        return { success: true, data };
      } catch (error) {
        if (error instanceof AdminReviewError) {
          set.status = error.status;
          return { success: false, error: error.message };
        }
        throw error;
      }
    },
    {
      params: t.Object({
        id: t.String({ minLength: 1, maxLength: 120 }),
      }),
    },
  )
  .patch(
    "/billboards/:id",
    async ({ authUser, token, request, params, set }) => {
      const authorization = await authorizeBusinessOperation(
        authUser,
        token,
        "admin",
      );
      if (!authorization.allowed) {
        set.status = authorization.status;
        return { success: false, error: authorization.error };
      }

      // Multipart: `data` (JSON patch) + optional `photos` files +
      // replacement document files + `removedMediaIds` (JSON array).
      const formData = await request.formData().catch(() => null);
      if (!formData) {
        set.status = 400;
        return { success: false, error: "Expected multipart/form-data." };
      }

      const field = (key: string): string | undefined => {
        const v = formData.get(key);
        return typeof v === "string" ? v : undefined;
      };
      const file = (key: string): File | undefined => {
        const v = formData.get(key);
        return v instanceof File ? v : undefined;
      };

      let patch: EditBillboardInput = {};
      const rawData = field("data");
      if (rawData) {
        try {
          patch = JSON.parse(rawData) as EditBillboardInput;
        } catch {
          set.status = 400;
          return { success: false, error: "Invalid `data` JSON." };
        }
      }

      let removedMediaIds: string[] = [];
      const rawRemoved = field("removedMediaIds");
      if (rawRemoved) {
        try {
          const parsed: unknown = JSON.parse(rawRemoved);
          if (Array.isArray(parsed)) {
            removedMediaIds = parsed.filter(
              (v): v is string => typeof v === "string",
            );
          }
        } catch {
          set.status = 400;
          return { success: false, error: "Invalid `removedMediaIds` JSON." };
        }
      }

      const photos: File[] = [];
      for (const v of formData.getAll("photos")) {
        if (v instanceof File) photos.push(v);
      }

      try {
        const data = await AdminReviewService.editBillboard(
          authorization.authUser.id,
          authorization.token,
          params.id,
          patch,
          photos,
          removedMediaIds,
          {
            municipalLicense: file("municipalLicense"),
            proofOfOwnership: file("proofOfOwnership"),
            nocCertificate: file("nocCertificate"),
            structuralCertificate: file("structuralCertificate"),
            gstCertificate: file("gstCertificate"),
          },
        );
        return { success: true, data };
      } catch (error) {
        if (error instanceof AdminReviewError) {
          set.status = error.status;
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
        throw error;
      }
    },
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      // No body schema — FormData is parsed manually (file uploads).
    },
  )
  .post(
    "/billboards/:id/approve",
    async ({ authUser, token, params, body, set }) => {
      const authorization = await authorizeBusinessOperation(
        authUser,
        token,
        "admin",
      );
      if (!authorization.allowed) {
        set.status = authorization.status;
        return { success: false, error: authorization.error };
      }

      try {
        const data = await AdminReviewService.reviewBillboard(
          authorization.authUser.id,
          params.id,
          "approved",
          undefined,
          {
            complianceNotes: body?.complianceNotes,
            checklist: body?.checklist,
          },
        );
        return { success: true, data };
      } catch (error) {
        if (error instanceof AdminReviewError) {
          set.status = error.status;
          return { success: false, error: error.message };
        }
        throw error;
      }
    },
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      body: t.Object({
        complianceNotes: t.Optional(t.String({ maxLength: 2000 })),
        checklist: t.Optional(complianceChecklistSchema),
      }),
    },
  )
  .post(
    "/billboards/:id/reject",
    async ({ authUser, token, params, body, set }) => {
      const authorization = await authorizeBusinessOperation(
        authUser,
        token,
        "admin",
      );
      if (!authorization.allowed) {
        set.status = authorization.status;
        return { success: false, error: authorization.error };
      }

      try {
        const data = await AdminReviewService.reviewBillboard(
          authorization.authUser.id,
          params.id,
          "rejected",
          body?.reason,
          {
            complianceNotes: body?.complianceNotes,
            checklist: body?.checklist,
          },
        );
        return { success: true, data };
      } catch (error) {
        if (error instanceof AdminReviewError) {
          set.status = error.status;
          return { success: false, error: error.message };
        }
        throw error;
      }
    },
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      body: t.Object({
        reason: t.Optional(t.String({ maxLength: 1000 })),
        complianceNotes: t.Optional(t.String({ maxLength: 2000 })),
        checklist: t.Optional(complianceChecklistSchema),
      }),
    },
  );
