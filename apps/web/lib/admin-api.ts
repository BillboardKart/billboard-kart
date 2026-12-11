// lib/admin-api.ts
import { createClient } from "@/lib/supabase/client";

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
