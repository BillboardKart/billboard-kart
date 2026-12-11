// lib/admin-api.ts
import { createClient } from "@/lib/supabase/client";
import {
  apiBillboardToBillboard,
  type BillboardApiListResponse,
} from "@/lib/billboard-api";
import type { Billboard } from "@/lib/billboards";

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(
  /\/$/,
  "",
);

const FETCH_TIMEOUT_MS = 8000;

export class AdminApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "AdminApiError";
  }
}

export type AdminStatsRange = "7d" | "30d" | "90d";

export interface AdminDashboardStats {
  range: AdminStatsRange;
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

interface AdminStatsResponse {
  success: boolean;
  data?: AdminDashboardStats;
  error?: string;
}

async function getAccessToken(): Promise<string> {
  const supabase = createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  const token = session?.access_token;
  if (!token) {
    throw new AdminApiError("Authentication required", 401);
  }
  return token;
}

/**
 * Fetches the admin dashboard stats for the selected range.
 * Admin-gated server-side (primaryRole = admin, status = active).
 */
export async function fetchAdminStats(
  range: AdminStatsRange,
  signal?: AbortSignal,
): Promise<AdminDashboardStats> {
  const token = await getAccessToken();

  const timeoutController = new AbortController();
  const timeoutId = setTimeout(
    () => timeoutController.abort(),
    FETCH_TIMEOUT_MS,
  );
  const combinedSignal = signal
    ? AbortSignal.any([signal, timeoutController.signal])
    : timeoutController.signal;

  let response: Response;
  try {
    response = await fetch(
      `${API_BASE_URL}/api/v1/admin/stats?range=${range}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        signal: combinedSignal,
      },
    );
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok) {
    throw new AdminApiError(
      `Admin stats API responded with ${response.status}`,
      response.status,
    );
  }

  const payload = (await response.json()) as AdminStatsResponse;

  if (!payload.success || !payload.data) {
    throw new AdminApiError(
      "Admin stats API returned an unexpected payload",
      response.status,
    );
  }

  return payload.data;
}

// ---------------------------------------------------------------------------
// Listing Review Queue (Figma 291:441) + admin billboard detail/review
// ---------------------------------------------------------------------------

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
  verification: "Pending review" | "Approved" | "Rejected";
  documents: "Complete" | "In progress" | "Missing";
  rejectionReason: string | null;
}

export interface ReviewQueueResult {
  tab: ReviewQueueTab;
  pendingCount: number;
  items: ReviewQueueItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
}

interface ReviewQueueResponse {
  success: boolean;
  data?: {
    tab: ReviewQueueTab;
    pendingCount: number;
    data: ReviewQueueItem[];
    pagination: ReviewQueueResult["pagination"];
  };
  error?: string;
}

export interface AdminBillboardEditData {
  billboardTypeCode: string;
  billboardTypeId: string;
  addressId: string;
  cityId: string;
  area: string;
  landmark: string;
  mapsLink: string;
  latitude: number;
  longitude: number;
  widthFt: number | null;
  heightFt: number | null;
  illumination: boolean;
  isAvailable: boolean;
  minBookingDuration: string;
  dailyReach: number | null;
  trafficSide: string;
  facingDirection: string;
  roadType: string;
  peakHours: string;
  vehiclePedestrianMix: string;
  printingCost: number | null;
  propertyOwnerDetails: string;
  attributes: unknown;
  designGuidelines: BillboardApiListResponse["designGuidelines"];
}

export interface ComplianceChecklist {
  documentsVerified: boolean;
  dimensionsMatch: boolean;
  mapPinConfirmed: boolean;
}

export interface AdminBillboardDetail {
  billboard: Billboard;
  edit: AdminBillboardEditData;
  lifecycleStatus: string;
  rejectionReason: string | null;
  reviewedAt: string | null;
  reviewedByName: string | null;
  /** Pricing currency of the live rate row (INR when absent). */
  currencyCode: string;
  location: {
    line1: string;
    neighborhood: string | null;
    landmark: string | null;
    latitude: number;
    longitude: number;
    mapsLink: string | null;
    cityName: string;
    stateRegion: string | null;
  } | null;
  owner: {
    id: string;
    fullName: string;
    businessName: string | null;
    email: string;
    phone: string | null;
    businessContactPhone: string | null;
    avatarUrl: string | null;
    status: string;
    emailVerifiedAt: string | null;
  } | null;
  verificationDocuments: Array<{
    id: string;
    documentType: string;
    documentNumber: string | null;
    status: string;
    fileUrl: string;
    expiresAt: string | null;
    reviewedAt: string | null;
    rejectionReason: string | null;
  }>;
}

interface AdminBillboardDetailResponse {
  success: boolean;
  data?: BillboardApiListResponse & {
    edit: AdminBillboardEditData;
    rejectionReason: string | null;
    reviewedBy: string | null;
    reviewedByName: string | null;
    reviewedAt: string | null;
    location: AdminBillboardDetail["location"];
    owner: AdminBillboardDetail["owner"];
    verificationDocuments: AdminBillboardDetail["verificationDocuments"];
  };
  error?: string;
}

async function adminFetch(
  path: string,
  init?: RequestInit,
  signal?: AbortSignal,
): Promise<Response> {
  const token = await getAccessToken();
  const timeoutController = new AbortController();
  const timeoutId = setTimeout(
    () => timeoutController.abort(),
    FETCH_TIMEOUT_MS,
  );
  const combinedSignal = signal
    ? AbortSignal.any([signal, timeoutController.signal])
    : timeoutController.signal;

  try {
    return await fetch(`${API_BASE_URL}/api/v1${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
      signal: combinedSignal,
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

async function readError(response: Response, fallback: string): Promise<never> {
  let message = fallback;
  try {
    const payload = (await response.json()) as { error?: string };
    if (payload.error) message = payload.error;
  } catch {
    // keep fallback message
  }
  throw new AdminApiError(message, response.status);
}

export async function fetchReviewQueue(
  tab: ReviewQueueTab,
  options: {
    search?: string;
    page?: number;
    limit?: number;
    sort?: ReviewQueueSort;
    signal?: AbortSignal;
  } = {},
): Promise<ReviewQueueResult> {
  const params = new URLSearchParams({ tab, limit: String(options.limit ?? 10) });
  if (options.search?.trim()) params.set("search", options.search.trim());
  if (options.page) params.set("page", String(options.page));
  if (options.sort) params.set("sort", options.sort);

  const response = await adminFetch(
    `/admin/billboards/review-queue?${params.toString()}`,
    undefined,
    options.signal,
  );
  if (!response.ok) {
    await readError(response, "Could not load the review queue.");
  }
  const payload = (await response.json()) as ReviewQueueResponse;
  if (!payload.success || !payload.data) {
    throw new AdminApiError(
      "Review queue API returned an unexpected payload",
      response.status,
    );
  }
  return {
    tab: payload.data.tab,
    pendingCount: payload.data.pendingCount,
    items: payload.data.data,
    pagination: payload.data.pagination,
  };
}

/** Admin detail across all lifecycle statuses (public GET is active-only). */
export async function fetchAdminBillboard(
  idOrSlug: string,
  signal?: AbortSignal,
): Promise<AdminBillboardDetail> {
  const response = await adminFetch(
    `/admin/billboards/${encodeURIComponent(idOrSlug)}`,
    undefined,
    signal,
  );
  if (!response.ok) {
    await readError(response, "Could not load this billboard.");
  }
  const payload = (await response.json()) as AdminBillboardDetailResponse;
  if (!payload.success || !payload.data) {
    throw new AdminApiError(
      "Admin billboard API returned an unexpected payload",
      response.status,
    );
  }
  const {
    edit,
    rejectionReason,
    reviewedAt,
    reviewedByName,
    location,
    owner,
    verificationDocuments,
    ...listItem
  } = payload.data;
  return {
    billboard: apiBillboardToBillboard(listItem),
    edit,
    lifecycleStatus: payload.data.lifecycleStatus,
    rejectionReason,
    reviewedAt,
    reviewedByName,
    currencyCode: payload.data.pricing?.[0]?.currencyCode ?? "INR",
    location,
    owner,
    verificationDocuments,
  };
}

export interface ReviewNotesInput {
  complianceNotes?: string;
  checklist?: ComplianceChecklist;
}

function reviewNotesBody(notes?: ReviewNotesInput) {
  return {
    complianceNotes: notes?.complianceNotes?.trim() || undefined,
    checklist: notes?.checklist,
  };
}

export async function approveBillboard(
  id: string,
  notes?: ReviewNotesInput,
): Promise<void> {
  const response = await adminFetch(`/admin/billboards/${id}/approve`, {
    method: "POST",
    body: JSON.stringify(reviewNotesBody(notes)),
  });
  if (!response.ok) {
    await readError(response, "Could not approve this billboard.");
  }
}

/**
 * Request changes: the billboard stays pending_review; the owner is
 * notified with the admin's notes (audit-logged server-side).
 */
export async function requestBillboardChanges(
  id: string,
  notes: string,
  checklist?: ComplianceChecklist,
): Promise<void> {
  const response = await adminFetch(
    `/admin/billboards/${id}/request-changes`,
    {
      method: "POST",
      body: JSON.stringify({ notes: notes.trim(), checklist }),
    },
  );
  if (!response.ok) {
    await readError(response, "Could not request changes for this billboard.");
  }
}

export async function rejectBillboard(
  id: string,
  reason?: string,
  notes?: ReviewNotesInput,
): Promise<void> {
  const response = await adminFetch(`/admin/billboards/${id}/reject`, {
    method: "POST",
    body: JSON.stringify({
      reason: reason?.trim() || undefined,
      ...reviewNotesBody(notes),
    }),
  });
  if (!response.ok) {
    await readError(response, "Could not reject this billboard.");
  }
}

/**
 * PATCH /admin/billboards/:id — multipart edit (JSON `data` field +
 * photo/document files). Lifecycle status is never changed by an edit.
 */
export async function updateBillboard(
  id: string,
  formData: FormData,
): Promise<void> {
  const token = await getAccessToken();
  const timeoutController = new AbortController();
  const timeoutId = setTimeout(
    () => timeoutController.abort(),
    FETCH_TIMEOUT_MS,
  );
  try {
    const response = await fetch(`${API_BASE_URL}/api/v1/admin/billboards/${id}`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
      signal: timeoutController.signal,
    });
    if (!response.ok) {
      await readError(response, "Could not save changes to this billboard.");
    }
  } finally {
    clearTimeout(timeoutId);
  }
}
