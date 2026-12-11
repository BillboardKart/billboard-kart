// api/src/modules/admin/admin.service.ts
import {
  prisma,
  BillboardLifecycleStatus,
  BookingStatus,
  DocumentStatus,
  PaymentStatus,
  PayoutStatus,
  TransactionType,
} from "@repo/database";
import {
  ADMIN_STATS_RANGE_DAYS,
  type AdminDashboardStats,
  type AdminStatsRange,
} from "@/src/modules/admin/admin.types";

/**
 * Dashboard metric definitions (291:201). Every metric is filtered to
 * records created in the selected range — commission uses paidAt, since
 * that is when the fee was actually earned:
 * - pendingListings:  billboards in pending_review
 * - activeListings:   billboards in active
 * - bookingRequests:  booking items excluding cancelled/rejected
 * - disputedBookings: booking items in disputed
 * - pendingPayouts:   payouts scheduled or processing
 * - commissionEarned: sum of platformFeeAmount on paid payouts
 * - refundVolume:     sum of refund transactions (captured/refunded)
 * - contentIssues:    rejected verification documents (closest real
 *                     source; there is no SEO/content flag field)
 * Money is summed as stored (rows carry their own currencyCode); the
 * web client formats the totals as ₹ per product decision.
 */
export class AdminStatsService {
  static async getDashboardStats(
    range: AdminStatsRange,
  ): Promise<AdminDashboardStats> {
    const days = ADMIN_STATS_RANGE_DAYS[range];
    const since = new Date(Date.now() - days * 86_400_000);
    const createdInRange = { gte: since };

    const [
      pendingListings,
      activeListings,
      bookingRequests,
      disputedBookings,
      pendingPayouts,
      commission,
      refunds,
      contentIssues,
    ] = await Promise.all([
      prisma.billboard.count({
        where: {
          deletedAt: null,
          lifecycleStatus: BillboardLifecycleStatus.pending_review,
          createdAt: createdInRange,
        },
      }),
      prisma.billboard.count({
        where: {
          deletedAt: null,
          lifecycleStatus: BillboardLifecycleStatus.active,
          createdAt: createdInRange,
        },
      }),
      prisma.bookingItem.count({
        where: {
          createdAt: createdInRange,
          status: {
            notIn: [BookingStatus.cancelled, BookingStatus.rejected],
          },
        },
      }),
      prisma.bookingItem.count({
        where: {
          status: BookingStatus.disputed,
          createdAt: createdInRange,
        },
      }),
      prisma.payout.count({
        where: {
          status: {
            in: [PayoutStatus.scheduled, PayoutStatus.processing],
          },
          createdAt: createdInRange,
        },
      }),
      prisma.payout.aggregate({
        _sum: { platformFeeAmount: true },
        where: {
          status: PayoutStatus.paid,
          paidAt: createdInRange,
        },
      }),
      prisma.transaction.aggregate({
        _sum: { amount: true },
        where: {
          type: TransactionType.refund,
          status: {
            in: [
              PaymentStatus.captured,
              PaymentStatus.refunded,
              PaymentStatus.partially_refunded,
            ],
          },
          createdAt: createdInRange,
        },
      }),
      prisma.verificationDocument.count({
        where: {
          status: DocumentStatus.rejected,
          createdAt: createdInRange,
        },
      }),
    ]);

    return {
      range,
      since: since.toISOString(),
      pendingListings,
      activeListings,
      bookingRequests,
      disputedBookings,
      pendingPayouts,
      commissionEarned: Number(commission._sum.platformFeeAmount ?? 0),
      refundVolume: Number(refunds._sum.amount ?? 0),
      contentIssues,
    };
  }
}
