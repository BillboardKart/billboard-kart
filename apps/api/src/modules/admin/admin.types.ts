// api/src/modules/admin/admin.types.ts

export type AdminStatsRange = "7d" | "30d" | "90d";

export const ADMIN_STATS_RANGE_DAYS: Record<AdminStatsRange, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
};

export interface AdminDashboardStats {
  range: AdminStatsRange;
  /** ISO timestamp of the inclusive range start used for filtering. */
  since: string;
  pendingListings: number;
  activeListings: number;
  bookingRequests: number;
  disputedBookings: number;
  pendingPayouts: number;
  commissionEarned: number;
  refundVolume: number;
  contentIssues: number;
}
