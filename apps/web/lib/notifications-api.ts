// lib/notifications-api.ts
import { createClient } from "@/lib/supabase/client";

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(
  /\/$/,
  "",
);

const FETCH_TIMEOUT_MS = 8000;

export class NotificationsApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "NotificationsApiError";
  }
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string | null;
  payload: unknown;
  isRead: boolean;
  createdAt: string;
}

interface NotificationsResponse {
  success: boolean;
  data?: NotificationItem[];
  error?: string;
}

interface UnreadCountResponse {
  success: boolean;
  data?: { unreadCount: number };
  error?: string;
}

async function getAccessToken(): Promise<string> {
  const supabase = createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  const token = session?.access_token;
  if (!token) {
    throw new NotificationsApiError("Authentication required", 401);
  }
  return token;
}

async function notificationFetch(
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
        ...(init?.headers ?? {}),
      },
      signal: combinedSignal,
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function fetchNotifications(
  signal?: AbortSignal,
): Promise<NotificationItem[]> {
  const response = await notificationFetch("/notifications", undefined, signal);
  if (!response.ok) {
    throw new NotificationsApiError(
      `Notifications API responded with ${response.status}`,
      response.status,
    );
  }
  const payload = (await response.json()) as NotificationsResponse;
  if (!payload.success || !Array.isArray(payload.data)) {
    throw new NotificationsApiError(
      "Notifications API returned an unexpected payload",
      response.status,
    );
  }
  return payload.data;
}

export async function fetchUnreadCount(
  signal?: AbortSignal,
): Promise<number> {
  const response = await notificationFetch(
    "/notifications/unread-count",
    undefined,
    signal,
  );
  if (!response.ok) {
    throw new NotificationsApiError(
      `Notifications API responded with ${response.status}`,
      response.status,
    );
  }
  const payload = (await response.json()) as UnreadCountResponse;
  if (!payload.success || typeof payload.data?.unreadCount !== "number") {
    throw new NotificationsApiError(
      "Notifications API returned an unexpected payload",
      response.status,
    );
  }
  return payload.data.unreadCount;
}

export async function markAllNotificationsRead(
  signal?: AbortSignal,
): Promise<void> {
  const response = await notificationFetch(
    "/notifications/read-all",
    { method: "PATCH" },
    signal,
  );
  if (!response.ok) {
    throw new NotificationsApiError(
      `Notifications API responded with ${response.status}`,
      response.status,
    );
  }
}

export async function markNotificationRead(
  id: string,
  signal?: AbortSignal,
): Promise<void> {
  const response = await notificationFetch(
    `/notifications/${encodeURIComponent(id)}/read`,
    { method: "PATCH" },
    signal,
  );
  if (!response.ok) {
    throw new NotificationsApiError(
      `Notifications API responded with ${response.status}`,
      response.status,
    );
  }
}
