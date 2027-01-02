// lib/owner-api.ts
import { createClient } from "@/lib/supabase/client";
import {
  apiBillboardToBillboard,
  type BillboardApiListResponse,
} from "@/lib/billboard-api";
import type { AdminBillboardDetail } from "@/lib/admin-api";

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/$/, "");

const FETCH_TIMEOUT_MS = 8000;

export class OwnerApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "OwnerApiError";
  }
}

export interface OwnerBillboardItem {
  id: string;
  name: string;
  slug: string;
  lifecycleStatus: string;
  quickStatus: string;
  sizeDisplay: string | null;
  city: string;
  stateRegion: string | null;
  area: string | null;
  imageUrl: string | null;
  pricePerMonth: string | number | null;
  currencyCode: string;
}

interface OwnerBillboardsResponse {
  success: boolean;
  data?: OwnerBillboardItem[];
  error?: string;
}

async function getAccessToken(): Promise<string> {
  const supabase = createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  const token = session?.access_token;
  if (!token) {
    throw new OwnerApiError("Authentication required", 401);
  }
  return token;
}

/**
 * Fetches the authenticated owner's full billboard inventory
 * (all lifecycle statuses — not just advertiser-visible ones).
 */
export async function fetchOwnerBillboards(
  signal?: AbortSignal,
): Promise<OwnerBillboardItem[]> {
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
    response = await fetch(`${API_BASE_URL}/api/v1/billboards/mine`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: combinedSignal,
    });
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok) {
    throw new OwnerApiError(
      `Owner billboards API responded with ${response.status}`,
      response.status,
    );
  }

  const payload = (await response.json()) as OwnerBillboardsResponse;

  if (!payload.success || !Array.isArray(payload.data)) {
    throw new OwnerApiError(
      "Owner billboards API returned an unexpected payload",
      response.status,
    );
  }

  return payload.data;
}

// ---------------------------------------------------------------------------
// Owner billboard detail / management (My Inventory -> detail view)
// ---------------------------------------------------------------------------

export interface OwnerBlackout {
  id: string;
  startDate: string;
  endDate: string;
  reason: string | null;
}

/** Admin-shaped detail (shared edit drawer) plus this billboard's blackouts. */
export type OwnerBillboardDetail = AdminBillboardDetail & {
  blackouts: OwnerBlackout[];
};

interface OwnerBillboardDetailResponse {
  success: boolean;
  data?: BillboardApiListResponse & {
    edit: AdminBillboardDetail["edit"];
    blackouts?: OwnerBlackout[];
    location?: AdminBillboardDetail["location"];
    owner?: AdminBillboardDetail["owner"];
    verificationDocuments?: AdminBillboardDetail["verificationDocuments"];
  };
  error?: string;
}

async function ownerFetch(
  path: string,
  init?: RequestInit,
  options: { timeoutMs?: number; json?: boolean } = {},
): Promise<Response> {
  const token = await getAccessToken();
  const timeoutController = new AbortController();
  const timeoutId = setTimeout(
    () => timeoutController.abort(),
    options.timeoutMs ?? FETCH_TIMEOUT_MS,
  );
  try {
    return await fetch(`${API_BASE_URL}/api/v1${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.json !== false && init?.body
          ? { "Content-Type": "application/json" }
          : {}),
        ...(init?.headers ?? {}),
      },
      signal: timeoutController.signal,
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

async function readOwnerError(
  response: Response,
  fallback: string,
): Promise<never> {
  let message = fallback;
  try {
    const payload = (await response.json()) as {
      error?: string;
      details?: Record<string, string>;
    };
    if (payload.error) message = payload.error;
    const detailText = payload.details
      ? Object.values(payload.details).join(" ")
      : "";
    if (detailText && detailText !== message) {
      message = detailText;
    }
  } catch {
    // keep fallback message
  }
  throw new OwnerApiError(message, response.status);
}

/** GET /billboards/mine/:id — owner-scoped detail across all statuses. */
export async function fetchOwnerBillboard(
  id: string,
  signal?: AbortSignal,
): Promise<OwnerBillboardDetail> {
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
    response = await fetch(`${API_BASE_URL}/api/v1/billboards/mine/${id}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: combinedSignal,
    });
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok) {
    await readOwnerError(response, "Could not load this billboard.");
  }
  const payload = (await response.json()) as OwnerBillboardDetailResponse;
  if (!payload.success || !payload.data) {
    throw new OwnerApiError(
      "Owner billboard API returned an unexpected payload",
      response.status,
    );
  }
  const {
    edit,
    blackouts,
    location,
    owner,
    verificationDocuments,
    ...listItem
  } = payload.data;
  return {
    billboard: apiBillboardToBillboard(listItem),
    edit,
    lifecycleStatus: payload.data.lifecycleStatus,
    rejectionReason: null,
    reviewedAt: null,
    reviewedByName: null,
    currencyCode: payload.data.pricing?.[0]?.currencyCode ?? "INR",
    location: location ?? null,
    owner: owner ?? null,
    verificationDocuments: verificationDocuments ?? [],
    blackouts: blackouts ?? [],
  };
}

/**
 * PATCH /billboards/mine/:id — same multipart shape as the admin edit
 * (`data` JSON patch + photo/document files). Used for pricing saves and
 * the Advanced Settings drawer.
 */
export async function updateOwnerBillboard(
  id: string,
  formData: FormData,
): Promise<void> {
  const response = await ownerFetch(
    `/billboards/mine/${id}`,
    {
      method: "PATCH",
      body: formData,
    },
    { json: false, timeoutMs: 30_000 },
  );
  if (!response.ok) {
    await readOwnerError(response, "Could not save this billboard.");
  }
}

/**
 * POST /billboards/mine/:id/blackouts with `{ranges}` — blocks several
 * ranges in one transactional request (all-or-nothing server-side).
 */
export async function createOwnerBlackouts(
  billboardId: string,
  ranges: Array<{ startDate: string; endDate: string }>,
): Promise<OwnerBlackout[]> {
  const response = await ownerFetch(
    `/billboards/mine/${billboardId}/blackouts`,
    {
      method: "POST",
      body: JSON.stringify({
        ranges: ranges.map((r) => ({
          startDate: r.startDate,
          endDate: r.endDate,
        })),
      }),
    },
  );
  if (!response.ok) {
    await readOwnerError(response, "Could not block these dates.");
  }
  const payload = (await response.json()) as {
    success: boolean;
    data?: OwnerBlackout[];
  };
  if (!payload.success || !Array.isArray(payload.data)) {
    throw new OwnerApiError(
      "Owner billboard API returned an unexpected payload",
      response.status,
    );
  }
  return payload.data;
}

/** POST /billboards/mine/:id/blackouts — block one range (off-platform booking). */
export async function createOwnerBlackout(
  billboardId: string,
  startDate: string,
  endDate: string,
): Promise<OwnerBlackout> {
  const [created] = await createOwnerBlackouts(billboardId, [
    { startDate, endDate },
  ]);
  return created!;
}

/** DELETE /billboards/mine/:id/blackouts/:blackoutId */
export async function deleteOwnerBlackout(
  billboardId: string,
  blackoutId: string,
): Promise<void> {
  const response = await ownerFetch(
    `/billboards/mine/${billboardId}/blackouts/${blackoutId}`,
    { method: "DELETE" },
  );
  if (!response.ok) {
    await readOwnerError(response, "Could not remove this blocked range.");
  }
}
