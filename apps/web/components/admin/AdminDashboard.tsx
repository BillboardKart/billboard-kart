"use client";

import {
  ArrowRight,
  CalendarCheck2,
  CreditCard,
  ListChecks,
  Lock,
  Scale,
  Search,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { LucideIcon } from "lucide-react";

import {
  fetchAdminStats,
  type AdminDashboardStats,
  type AdminStatsRange,
} from "@/lib/admin-api";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const RANGES: Array<{ value: AdminStatsRange; label: string }> = [
  { value: "7d", label: "Last 7 Days" },
  { value: "30d", label: "Last 30 Days" },
  { value: "90d", label: "Last 90 Days" },
];

const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

const formatCount = (value: number) => value.toLocaleString("en-IN");
const formatMoney = (value: number) => inr.format(value);

type OperationCardData = {
  title: string;
  description: string;
  badgeLabel: string;
  badgeClassName: string;
  icon: LucideIcon;
  href: string;
  linkLabel: string;
  linkClassName?: string;
};

export function AdminDashboard() {
  const [range, setRange] = useState<AdminStatsRange>("7d");
  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setHasError(false);

    fetchAdminStats(range, controller.signal)
      .then((data) => {
        setStats(data);
        setIsLoading(false);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        // Nil state: no API data — stats stay empty and cells render "—".
        console.error("Failed to load admin stats:", error);
        setHasError(true);
        setIsLoading(false);
      });

    return () => controller.abort();
  }, [range]);

  const value = (formatted: string) =>
    isLoading && !stats ? (
      <Skeleton className="h-9 w-20 rounded-md" aria-hidden="true" />
    ) : stats ? (
      formatted
    ) : (
      "—"
    );

  const statCells: Array<{ label: string; display: string }> = [
    {
      label: "Pending listings",
      display: stats ? formatCount(stats.pendingListings) : "",
    },
    {
      label: "Active listings",
      display: stats ? formatCount(stats.activeListings) : "",
    },
    {
      label: "Booking requests",
      display: stats ? formatCount(stats.bookingRequests) : "",
    },
    {
      label: "Disputed bookings",
      display: stats ? formatCount(stats.disputedBookings) : "",
    },
    {
      label: "Pending payouts",
      display: stats ? formatCount(stats.pendingPayouts) : "",
    },
    {
      label: "Commission earned",
      display: stats ? formatMoney(stats.commissionEarned) : "",
    },
    {
      label: "Refund volume",
      display: stats ? formatMoney(stats.refundVolume) : "",
    },
    {
      label: "Content issues",
      display: stats ? formatCount(stats.contentIssues) : "",
    },
  ];

  const badge = (count: number | undefined, suffix: string) =>
    count === undefined ? `— ${suffix}` : `${formatCount(count)} ${suffix}`;

  const operationCards: OperationCardData[] = [
    {
      title: "Listing review queue",
      description: "Approve or reject newly submitted billboard listings.",
      badgeLabel: badge(stats?.pendingListings, "pending"),
      badgeClassName: "bg-[#fff1d7] text-[#754712]",
      icon: ListChecks,
      href: "/admin/listings",
      linkLabel: "Open queue",
      linkClassName: "text-[#dc3000]",
    },
    {
      title: "Booking operations",
      description:
        "Monitor booking requests, confirmations and campaign status.",
      badgeLabel: badge(stats?.bookingRequests, "active"),
      badgeClassName: "bg-[#f5f5f5] text-[#525252]",
      icon: CalendarCheck2,
      href: "/admin/bookings",
      linkLabel: "Manage bookings",
    },
    {
      title: "Payments and commissions",
      description:
        "Process payouts and track platform commission earnings.",
      badgeLabel: badge(stats?.pendingPayouts, "pending"),
      badgeClassName: "bg-[#fff1d7] text-[#754712]",
      icon: CreditCard,
      href: "/admin/payments",
      linkLabel: "View payments",
    },
    {
      title: "Disputes and Refunds",
      description:
        "Resolve disputed bookings and manage refund requests.",
      badgeLabel: badge(stats?.disputedBookings, "open"),
      badgeClassName: "bg-[#fce8e8] text-[#8d2530]",
      icon: Scale,
      href: "/admin/disputes",
      linkLabel: "Resolve disputes",
    },
    {
      title: "Content and SEO",
      description:
        "Review flagged content and optimize marketplace pages.",
      badgeLabel: badge(stats?.contentIssues, "flagged"),
      badgeClassName: "bg-[#f5f5f5] text-[#525252]",
      icon: Search,
      href: "/admin/content",
      linkLabel: "Manage content",
    },
  ];

  return (
    <div className="flex flex-col gap-8" aria-busy={isLoading}>
      {/* Header + range toggle (291:201) */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl leading-8 text-foreground">
            Admin Dashboard
          </h1>
          <p className="text-sm leading-5 text-muted-foreground">
            Marketplace health overview
          </p>
        </div>

        <div
          className="flex shrink-0 items-center justify-center rounded-[12px] bg-[#f5f5f5] px-2 py-1"
          role="group"
          aria-label="Date range"
        >
          <div className="flex items-start gap-2">
            {RANGES.map(({ value: rangeValue, label }) => {
              const active = range === rangeValue;
              return (
                <button
                  key={rangeValue}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setRange(rangeValue)}
                  className={cn(
                    "flex h-[29px] items-center justify-center rounded-[8px] border px-3 py-1.5 text-sm whitespace-nowrap text-foreground transition",
                    active
                      ? "border-[#f54900] bg-[#fff0ea] font-bold"
                      : "border-[#e5e5e5] bg-card font-medium hover:bg-[#f5f5f5]",
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {hasError && !stats && (
        <p className="text-sm text-muted-foreground">
          Stats are unavailable right now. Showing an empty state — try
          selecting a different range.
        </p>
      )}

      {/* Stats grid (291:201): 1px neutral gaps, white cells, padding 16 */}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[8px] bg-[#e5e5e5] p-px lg:grid-cols-4">
        {statCells.map((cell) => (
          <div key={cell.label} className="bg-card p-4">
            <div className="flex flex-col gap-1">
              <p className="text-sm leading-5 font-medium text-muted-foreground">
                {cell.label}
              </p>
              <p className="text-[30px] leading-9 font-semibold tracking-[-0.55px] text-foreground">
                {value(cell.display)}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* Operations (291:201) */}
      <div className="flex flex-col gap-3">
        <h2 className="text-xl leading-6 font-semibold tracking-[-0.2px] text-foreground">
          Operations
        </h2>

        <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          {operationCards.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.title}
                href={card.href}
                className="group flex h-full min-h-[162px] flex-col gap-2 rounded-[8px] border border-[#f5f5f5] bg-card p-[17px] transition hover:shadow-sm"
              >
                {/* Figma nests [icon row + title] in one gap-1 block. */}
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between">
                    <span className="grid size-7 place-items-center rounded-[6px] bg-[#f5f5f5] text-[#737373]">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span
                      className={cn(
                        "inline-flex items-center justify-center rounded-full px-2 py-[2px] text-xs leading-4 font-semibold",
                        card.badgeClassName,
                      )}
                    >
                      {isLoading && !stats ? "—" : card.badgeLabel}
                    </span>
                  </div>
                  <h3 className="text-base leading-5 font-semibold tracking-[-0.15px] text-foreground">
                    {card.title}
                  </h3>
                </div>
                <p className="min-h-10 text-sm leading-5 text-muted-foreground">
                  {card.description}
                </p>
                <span
                  className={cn(
                    "mt-auto flex items-center gap-1 text-sm leading-5 font-semibold text-foreground",
                    card.linkClassName,
                  )}
                >
                  {card.linkLabel}
                  <ArrowRight
                    className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </span>
              </Link>
            );
          })}

          {/* Preview access-error state — static tile per Figma */}
          <div className="flex min-h-[164px] flex-col items-center justify-center gap-2 rounded-[8px] border border-[#f5f5f5] bg-[#f5f5f5] p-4">
            <Lock
              className="h-5 w-5 text-[#737373]"
              aria-hidden="true"
            />
            <p className="text-center text-sm leading-5 font-medium text-foreground">
              Preview access-error state
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
