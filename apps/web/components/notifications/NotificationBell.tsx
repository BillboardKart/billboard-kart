"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell } from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  fetchNotifications,
  fetchUnreadCount,
  markAllNotificationsRead,
  type NotificationItem,
} from "@/lib/notifications-api";
import { cn } from "@/lib/utils";

const POLL_INTERVAL_MS = 30_000;

function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * Header bell with a real unread dot: polls the unread count on mount,
 * window focus, and an interval; opening the panel loads the list and
 * marks everything read, clearing the dot.
 */
export function NotificationBell({
  variant = "boxed",
}: {
  variant?: "boxed" | "bare";
}) {
  const [unreadCount, setUnreadCount] = useState(0);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const refreshCount = useCallback(async () => {
    try {
      setUnreadCount(await fetchUnreadCount());
    } catch {
      // Signed out / API unreachable — keep the dot hidden.
      setUnreadCount(0);
    }
  }, []);

  useEffect(() => {
    void refreshCount();
    const onFocus = () => void refreshCount();
    window.addEventListener("focus", onFocus);
    const interval = window.setInterval(
      () => void refreshCount(),
      POLL_INTERVAL_MS,
    );
    return () => {
      window.removeEventListener("focus", onFocus);
      window.clearInterval(interval);
    };
  }, [refreshCount]);

  const handleOpenChange = useCallback(async (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) return;
    setLoading(true);
    try {
      const latest = await fetchNotifications();
      setItems(latest);
      // Viewing the panel marks everything read and clears the dot.
      await markAllNotificationsRead().catch(() => undefined);
      setUnreadCount(0);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const hasUnread = unreadCount > 0;

  return (
    <DropdownMenu
      open={open}
      onOpenChange={(next) => void handleOpenChange(next)}
    >
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={
            hasUnread ? `Notifications, ${unreadCount} unread` : "Notifications"
          }
          className={
            variant === "boxed"
              ? "relative grid h-10 w-10 cursor-pointer place-items-center rounded-xl border border-gray-300 bg-background text-muted-foreground transition hover:text-foreground"
              : "relative grid cursor-pointer place-items-center text-[#737373] transition hover:text-foreground"
          }
        >
          <Bell
            className={variant === "boxed" ? "h-4 w-4" : "h-5 w-5"}
            aria-hidden="true"
          />
          {hasUnread && (
            <span
              aria-hidden="true"
              className={cn(
                "absolute h-2 w-2 rounded-full bg-primary ring-2 ring-background",
                variant === "boxed"
                  ? "right-2.5 top-2.5"
                  : "-right-0.5 -top-0.5",
              )}
            />
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-[min(340px,calc(100vw-2rem))] p-0"
      >
        <div className="border-b border-border px-4 py-3">
          <p className="text-sm font-semibold text-foreground">Notifications</p>
        </div>
        <div className="max-h-96 overflow-y-auto">
          {loading ? (
            <p className="px-4 py-6 text-sm text-muted-foreground">Loading…</p>
          ) : items.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted-foreground">
              No notifications yet.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {items.map((item) => (
                <li key={item.id} className="px-4 py-3">
                  <p
                    className={cn(
                      "text-sm text-foreground",
                      !item.isRead && "font-semibold",
                    )}
                  >
                    {item.title}
                  </p>
                  {item.body && (
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {item.body}
                    </p>
                  )}
                  <p className="mt-1 text-xs text-muted-foreground">
                    {formatWhen(item.createdAt)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
