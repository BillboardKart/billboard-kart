// api/src/modules/notification/notification.service.ts
import { prisma } from "@repo/database";

export interface NotificationListItem {
  id: string;
  type: string;
  title: string;
  body: string | null;
  payload: unknown;
  isRead: boolean;
  createdAt: string;
}

export class NotificationService {
  static async listNotifications(
    userId: string,
    limit = 20,
  ): Promise<NotificationListItem[]> {
    const take = Math.min(100, Math.max(1, limit));
    const rows = await prisma.notification.findMany({
      where: { userId },
      select: {
        id: true,
        type: true,
        title: true,
        body: true,
        payload: true,
        isRead: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take,
    });
    return rows.map((row) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  static async getUnreadCount(userId: string): Promise<number> {
    return prisma.notification.count({
      where: { userId, isRead: false },
    });
  }

  /** Marks one of the caller's own notifications read. Returns false when not found/owned. */
  static async markRead(userId: string, id: string): Promise<boolean> {
    const result = await prisma.notification.updateMany({
      where: { id, userId },
      data: { isRead: true },
    });
    return result.count > 0;
  }

  static async markAllRead(userId: string): Promise<number> {
    const result = await prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
    return result.count;
  }
}
