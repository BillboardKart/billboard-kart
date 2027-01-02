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

/** Listing Review Queue tabs (Figma 291:441): Queue | Approved | Rejected. */
export type ReviewQueueTab = "queue" | "approved" | "rejected";

export type ReviewQueueSort = "newest" | "oldest";

export interface ReviewQueueItem {
  id: string;
  name: string;
  lifecycleStatus: string;
  owner: { id: string; displayName: string; email: string };
  city: string;
  mediaType: string;
  submittedAt: string;
  /** Derived display state: Pending review | Approved | Rejected. */
  verification: "Pending review" | "Approved" | "Rejected";
  /** Derived from verification documents: Complete | In progress | Missing. */
  documents: "Complete" | "In progress" | "Missing";
  rejectionReason: string | null;
}

/**
 * Partial edit payload for PATCH /admin/billboards/:id (sent as the
 * `data` JSON field of a multipart form alongside photo/document files).
 * Only provided fields are updated; the billboard's lifecycle status is
 * never changed by an edit.
 */
export interface EditBillboardInput {
  name?: string;
  description?: string;
  billboardTypeCode?: string;
  cityId?: string;
  area?: string;
  landmark?: string;
  mapsLink?: string;
  latitude?: string;
  longitude?: string;
  widthFt?: string;
  heightFt?: string;
  illumination?: boolean;
  trafficSide?: string;
  facingDirection?: string;
  roadType?: string;
  peakHours?: string;
  vehiclePedestrianMix?: string;
  dailyReach?: string;
  monthlyRate?: string;
  minBookingDuration?: string;
  printingCost?: string;
  isAvailable?: boolean;
  propertyOwnerDetails?: string;
  formatType?: string;
  resolution?: string;
  aspectRatio?: string;
  maxFileSizeMb?: string;
  allowedFileTypes?: string;
  designGuidelineNotes?: string;
  licenseNumber?: string;
  licenseExpiryDate?: string;
  structuralCertificateExpiry?: string;
  /** Days-notice lead time; persisted in billboard attributes (no column). */
  leadTimeDays?: string;
}

/**
 * Admin compliance checklist from the Listing Decision screen
 * (Figma 291:828, Compliance notes card). Attested by the reviewing
 * admin; persisted on the review AuditLog entry (internal only).
 */
export interface ComplianceChecklist {
  documentsVerified?: boolean;
  dimensionsMatch?: boolean;
  mapPinConfirmed?: boolean;
}

export interface ReviewQueueResponse {
  tab: ReviewQueueTab;
  pendingCount: number;
  data: ReviewQueueItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
}
