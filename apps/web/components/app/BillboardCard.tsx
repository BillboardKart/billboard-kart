import { Calendar, CheckCircle2, MapPin, Star } from "lucide-react";
import type { Billboard } from "@/lib/billboards";
import { cn } from "@/lib/utils";
import Image from "next/image";

interface BillboardCardProps {
  billboard: Billboard;
  active?: boolean;
  onClick?: () => void;
}

const statusStyle: Record<Billboard["status"], string> = {
  available: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  booked: "bg-secondary text-muted-foreground ring-border",
  maintenance: "bg-amber-50 text-amber-700 ring-amber-200",
};

const statusLabel: Record<Billboard["status"], string> = {
  available: "Available",
  booked: "Booked",
  maintenance: "Maintenance",
};

// Availability window used to determine Limited / Fully Booked badges.
const AVAILABILITY_WINDOW_DAYS = 90;

function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * Determines the availability badge for a billboard based on its upcoming
 * inventory-blocking bookings within the next 90 days from today.
 * - "none": no upcoming bookings -> no badge (existing status badge applies)
 * - "limited": bookings exist but bookable dates remain
 * - "fully_booked": every date in the window is covered by a booking
 */
function computeAvailability(bookings: Billboard["bookings"]): "none" | "limited" | "fully_booked" {
  if (!bookings || bookings.length === 0) return "none";

  const today = startOfDay(new Date());
  const windowEnd = startOfDay(new Date(today));
  windowEnd.setDate(today.getDate() + AVAILABILITY_WINDOW_DAYS);

  const relevant = bookings.filter((b) => {
    const start = startOfDay(new Date(b.startDate));
    const end = startOfDay(new Date(b.endDate));
    return end >= today && start <= windowEnd;
  });
  if (relevant.length === 0) return "none";

  // Clip booking windows to the availability window and merge to detect full coverage.
  const ONE_DAY = 86400000;
  const intervals = relevant
    .map((b) => ({
      start: Math.max(startOfDay(new Date(b.startDate)).getTime(), today.getTime()),
      end: Math.min(startOfDay(new Date(b.endDate)).getTime(), windowEnd.getTime()),
    }))
    .sort((a, b) => a.start - b.start);

  // `cursor` is the first date still needing coverage (inclusive).
  let cursor = today.getTime();
  for (const iv of intervals) {
    if (iv.end < cursor) continue; // already covered
    if (iv.start > cursor) return "limited"; // a date before this interval is uncovered
    cursor = iv.end + ONE_DAY;
    if (cursor > windowEnd.getTime()) return "fully_booked";
  }
  return "limited";
}

export function BillboardCard({
  billboard,
  active,
  onClick,
}: BillboardCardProps) {
  const availability = computeAvailability(billboard.bookings);

  // Mutually exclusive availability badge. Booking-based availability takes
  // priority over the lifecycle status badge. When there are no upcoming
  // bookings, fall back to the billboard's lifecycle status badge (including
  // "Available").
  let badgeLabel: string | null = null;
  let badgeStyle = "";

  if (availability === "limited") {
    badgeLabel = "Limited Availability";
    badgeStyle = "bg-amber-50 text-amber-700 ring-amber-200";
  } else if (availability === "fully_booked") {
    badgeLabel = "Fully Booked";
    badgeStyle = "bg-gray-50 text-gray-700 ring-gray-200";
  } else {
    badgeLabel = statusLabel[billboard.status];
    badgeStyle = statusStyle[billboard.status];
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "group grid w-full grid-cols-[112px_minmax(0,1fr)] gap-3 rounded-2xl border bg-card p-3 text-left transition sm:gap-4",
        active
          ? "border-red-600 shadow-[0_0_0_1px_var(--primary)]"
          : "border-border hover:border-foreground/20 hover:shadow-sm",
      )}
    >
      <div className="relative h-full min-h-24 overflow-hidden rounded-xl bg-secondary">
        <Image
          src={billboard.image}
          alt={billboard.name}
          fill
          unoptimized
          className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
        />
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex items-start justify-between gap-2">
          <h3 className="min-w-0 text-[15px] font-semibold leading-tight">
            {billboard.name}
          </h3>
          {badgeLabel && (
            <span
              className={cn(
                "inline-flex shrink-0 items-center gap-1 rounded-xs px-2 py-0.5 text-[11px] font-medium ring-1",
                badgeStyle,
              )}
            >
              {badgeLabel === "Limited Availability" && (
                <Calendar className="h-3 w-3" />
              )}
              {badgeLabel === "Available" && (
                <CheckCircle2 className="h-3 w-3" />
              )}
              {badgeLabel}
            </span>
          )}
        </div>
        <div className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
          <MapPin className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">
            {billboard.address}, {billboard.neighborhood}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <span className="rounded-md border border-gray-300 bg-gray-100 px-2 py-0.5 text-[11px] font-medium">
            {billboard.size}
          </span>
          <span className="rounded-md border border-gray-300 bg-gray-100 px-2 py-0.5 text-[11px] font-medium">
            {billboard.type}
          </span>
        </div>
        <div className="mt-1 flex items-center justify-between gap-2">
          <div className="text-[15px] font-bold text-red-600">
            ₹{billboard.monthlyPrice.toLocaleString("en-IN")}
            <span className="text-xs font-medium text-muted-foreground">
              /month
            </span>
          </div>
          <div className="flex items-center gap-1 text-xs font-medium">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
            {billboard.rating}
          </div>
        </div>
      </div>
    </button>
  );
}
