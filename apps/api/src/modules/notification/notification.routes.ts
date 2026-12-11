// api/src/modules/notification/notification.routes.ts
import { Elysia, t } from "elysia";
import { authPlugin } from "@/src/plugins/auth.plugin";
import { NotificationService } from "@/src/modules/notification/notification.service";

/**
 * In-app notifications for the signed-in user.
 * GET   /api/v1/notifications             — latest notifications
 * GET   /api/v1/notifications/unread-count — unread total for the bell dot
 * PATCH /api/v1/notifications/read-all    — mark all read (bell opened)
 * PATCH /api/v1/notifications/:id/read    — mark one read
 */
export const notificationRoutes = new Elysia({ prefix: "/notifications" })
  .use(authPlugin)
  .get(
    "/",
    async ({ authUser, set }) => {
      if (!authUser?.id) {
        set.status = 401;
        return { success: false, error: "Authentication required" };
      }
      const data = await NotificationService.listNotifications(authUser.id);
      return { success: true, data };
    },
  )
  .get(
    "/unread-count",
    async ({ authUser, set }) => {
      if (!authUser?.id) {
        set.status = 401;
        return { success: false, error: "Authentication required" };
      }
      const unreadCount = await NotificationService.getUnreadCount(
        authUser.id,
      );
      return { success: true, data: { unreadCount } };
    },
  )
  .patch(
    "/read-all",
    async ({ authUser, set }) => {
      if (!authUser?.id) {
        set.status = 401;
        return { success: false, error: "Authentication required" };
      }
      const updated = await NotificationService.markAllRead(authUser.id);
      return { success: true, data: { updated } };
    },
  )
  .patch(
    "/:id/read",
    async ({ authUser, params, set }) => {
      if (!authUser?.id) {
        set.status = 401;
        return { success: false, error: "Authentication required" };
      }
      const ok = await NotificationService.markRead(authUser.id, params.id);
      if (!ok) {
        set.status = 404;
        return { success: false, error: "Notification not found" };
      }
      return { success: true, data: { id: params.id, isRead: true } };
    },
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
    },
  );
