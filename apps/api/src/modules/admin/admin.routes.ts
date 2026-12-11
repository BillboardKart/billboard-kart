// api/src/modules/admin/admin.routes.ts
import { Elysia, t } from "elysia";
import {
  authPlugin,
  authorizeBusinessOperation,
} from "@/src/plugins/auth.plugin";
import { AdminStatsService } from "@/src/modules/admin/admin.service";

/**
 * Admin-only endpoints.
 * GET /api/v1/admin/stats?range=7d|30d|90d
 */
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
  );
