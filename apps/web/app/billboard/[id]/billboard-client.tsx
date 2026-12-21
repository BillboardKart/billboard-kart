"use client";

import {
  ArrowRight,
  BookOpen,
  ChevronRight,
  Eye,
  Maximize2,
  Monitor,
  Sparkles,
  Star,
  Users,
  CalendarDaysIcon,
  ChevronLeft,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  parseMinBookingDays,
  proratedSubtotal,
  rentalDays,
} from "@repo/pricing";

import { TopNav } from "@/components/app/TopNav";
import { BillboardGallery } from "@/components/billboard/BillboardGallery";
import { Button } from "@/components/ui/button";
import type { Billboard } from "@/lib/billboards";
import { BackButton } from "@/components/app/BackButton";
import { useSelection } from "@/lib/selection";
import { cn } from "@/lib/utils";

interface DateBoxProps {
  label: string;
  day: string;
}

interface AvailabilityCalendarProps {
  viewMonth: Date;
  setViewMonth: (month: Date) => void;
  startDate: Date | null;
  endDate: Date | null;
  onDaySelect: (day: Date) => void;
  bookings: Array<{ startDate: string; endDate: string; status: string }>;
}

function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function formatDate(date: Date): string {
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export default function BillboardClient({
  billboard,
}: {
  billboard: Billboard;
}) {
  const router = useRouter();
  const selection = useSelection();

  const [startDate, setStartDate] = useState<Date | null>(null);
  const [endDate, setEndDate] = useState<Date | null>(null);
  const [viewMonth, setViewMonth] = useState(new Date());
  const [rangeError, setRangeError] = useState<string | null>(null);
  const minBookingDays = parseMinBookingDays(billboard.minBookingDuration);
  const daysSelected =
    startDate && endDate ? rentalDays(startDate, endDate) : 0;
  const total =
    startDate && endDate
      ? proratedSubtotal(billboard.weeklyPrice, daysSelected)
      : 0;

  const dg = billboard.designGuidelines;
  const guidelines = [
    { t: "Resolution", d: dg?.resolution ?? "Minimum 300 DPI at full size" },
    {
      t: "Aspect Ratio",
      d: dg?.aspectRatio ?? "Match billboard ratio (e.g. 7:24 for 14×48 ft)",
    },
    {
      t: "File Size",
      d: dg
        ? `Max ${dg.maxFileSizeMb}MB per file — RGB color mode`
        : "Max 50MB per file — RGB color mode",
    },
  ];

  const today = startOfDay(new Date());

  // Date-only (YYYY-MM-DD) in local time — toISOString() would shift
  // the calendar day backwards for positive UTC offsets.
  const toISO = (date: Date) => {
    const d = startOfDay(date);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };

  const isBooked = (date: Date) => {
    const d = startOfDay(date);
    return billboard.bookings?.some((b) => {
      const s = startOfDay(new Date(b.startDate));
      const e = startOfDay(new Date(b.endDate));
      return d >= s && d <= e;
    });
  };

  const rangeOverlapsBooking = (start: Date, end: Date) => {
    return billboard.bookings?.some((b) => {
      const s = startOfDay(new Date(b.startDate));
      const e = startOfDay(new Date(b.endDate));
      return start <= e && end >= s;
    });
  };

  const validateRange = (start: Date, end: Date): string | null => {
    if (start < today || end < today) {
      return "You cannot select past dates.";
    }
    if (billboard.status === "maintenance") {
      return "This billboard is currently under maintenance and cannot be booked.";
    }
    if (minBookingDays !== null && rentalDays(start, end) < minBookingDays) {
      return `Minimum booking duration is ${billboard.minBookingDuration} (${minBookingDays} days).`;
    }
    if (rangeOverlapsBooking(start, end)) {
      return "These dates overlap an existing booking. Please choose different dates.";
    }
    return null;
  };

  const addToSelection = (): boolean => {
    if (!startDate || !endDate) {
      setRangeError(
        "Please choose a start and end date before adding to selection.",
      );
      return false;
    }
    const error = validateRange(startDate, endDate);
    if (error) {
      setRangeError(error);
      return false;
    }
    setRangeError(null);
    selection.add({
      id: billboard.id,
      startDate: toISO(startDate),
      endDate: toISO(endDate),
    });
    return true;
  };

  const bookNow = () => {
    if (!addToSelection()) return;
    router.push(`/billboard/${billboard.id}/upload`);
  };

  const handleDaySelect = (day: Date) => {
    const d = startOfDay(day);
    if (d < today) return; // past dates are not selectable
    if (isBooked(d)) return; // booked dates are not selectable

    if (!startDate || (endDate && d < startOfDay(startDate))) {
      // Pick a new start date (or restart selection when a day before start is clicked)
      setStartDate(d);
      setEndDate(null);
      setRangeError(null);
      return;
    }

    const start = startOfDay(startDate!);
    const candidateEnd = d;
    if (candidateEnd < start) return;

    const error = validateRange(start, candidateEnd);
    if (error) {
      setRangeError(error);
      return;
    }
    setRangeError(null);
    setEndDate(candidateEnd);
  };

  return (
    <div className="min-h-screen bg-background">
      <TopNav />

      <main className="mx-auto grid w-full max-w-350 gap-8 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:px-10">
        <div className="min-w-0">
          {/* Back + breadcrumb */}
          <div className="mb-4 flex items-center gap-2 sm:gap-3">
            <BackButton fallback="/browse" label="Back to browse" />
            <nav
              aria-label="Breadcrumb"
              className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground"
            >
              {/* Replaced 'to' with 'href' */}
              <Link href="/browse" className="hover:text-foreground">
                Browse
              </Link>
              <ChevronRight className="h-3.5 w-3.5 shrink-0" />
              <span>{billboard.category}</span>
              <ChevronRight className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate text-foreground">{billboard.name}</span>
            </nav>
          </div>

          {/* Photo gallery: stage + filmstrip + lightbox (replaces single hero) */}
          <BillboardGallery
            images={billboard.images}
            fallbackUrl={billboard.image}
            name={billboard.name}
            isMaintenance={billboard.status === "maintenance"}
          />

          {/* Title */}
          <div className="mt-6 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
            <div className="min-w-0">
              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
                {billboard.name}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {billboard.address}, {billboard.city} · {billboard.neighborhood}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1 text-sm font-medium">
              <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
              {billboard.rating}
              <span className="text-muted-foreground">
                ({billboard.reviews} reviews)
              </span>
            </div>
          </div>

          {/* Tags */}
          <div className="mt-4 flex flex-wrap gap-2">
            {billboard.tags.map((t: string) => (
              <span
                key={t}
                className="rounded-full border border-border bg-card px-3 py-1 text-xs font-medium"
              >
                {t}
              </span>
            ))}
          </div>

          {/* Specs */}
          <div className="mt-6 grid gap-3 rounded-2xl bg-surface p-4 sm:grid-cols-2 sm:p-6">
            <Spec
              icon={<Maximize2 className="h-4 w-4" />}
              label="Size"
              value={billboard.size}
            />
            <Spec
              icon={<Monitor className="h-4 w-4" />}
              label="Type"
              value={billboard.type}
            />
            <Spec
              icon={<Eye className="h-4 w-4" />}
              label="Visibility"
              value={billboard.visibility}
            />
            <Spec
              icon={<Users className="h-4 w-4" />}
              label="Daily Reach"
              value={`~${(billboard.dailyReach / 1000).toFixed(0)}K`}
            />
          </div>

          {/* Pricing */}
          <div className="mt-8">
            <h2 className="text-xl font-bold">Pricing</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-border bg-card p-5">
                <div className="text-sm text-muted-foreground">Weekly</div>
                <div className="mt-2 text-3xl font-bold">
                  ₹{billboard.weeklyPrice.toLocaleString("en-IN")}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">/ week</div>
              </div>
              <div className="relative rounded-2xl border border-border bg-card p-5">
                <span className="absolute right-4 top-4 rounded-full bg-foreground px-2 py-0.5 text-[10px] font-semibold text-background">
                  −15%
                </span>
                <div className="text-sm text-muted-foreground">Monthly</div>
                <div className="mt-2 text-3xl font-bold">
                  ₹{billboard.monthlyPrice.toLocaleString("en-IN")}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  / month
                </div>
              </div>
            </div>
          </div>

          {/* Guidelines */}
          <div className="mt-8 rounded-2xl border border-border bg-card p-5">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-secondary">
                <BookOpen className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-semibold">Design Guidelines</h3>
                <p className="text-xs text-muted-foreground">
                  Specs for best quality artwork
                </p>
              </div>
            </div>
            <ul className="mt-5 space-y-3">
              {guidelines.map((g) => (
                <li key={g.t} className="flex items-start gap-3">
                  <span className="mt-1 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                    ✓
                  </span>
                  <div>
                    <div className="text-sm font-semibold">{g.t}</div>
                    <div className="text-xs text-muted-foreground">{g.d}</div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Rental sidebar */}
        <aside className="lg:sticky lg:top-32 lg:self-start">
          <div className="rounded-3xl border border-gray-300 bg-amber-50/20 p-5 shadow-sm">
            <h2 className="text-xl font-bold">Select Rental Period</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Choose your campaign dates
            </p>

            {rangeError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                {rangeError}
              </div>
            )}
            <div className="mt-5 grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-2xl bg-surface p-2.5">
              <DateBox
                label="Start Date"
                day={startDate ? formatDate(startDate) : "—"}
              />
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <DateBox
                label="End Date"
                day={endDate ? formatDate(endDate) : "—"}
              />
            </div>

            <AvailabilityCalendar
              viewMonth={viewMonth}
              setViewMonth={setViewMonth}
              startDate={startDate}
              endDate={endDate}
              onDaySelect={handleDaySelect}
              bookings={billboard.bookings ?? []}
            />

            <div className="mt-4 flex items-end justify-between gap-3">
              <div>
                {startDate && endDate ? (
                  <>
                    <div className="text-sm font-semibold">
                      {daysSelected} days selected
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {formatDate(startDate)} — {formatDate(endDate)}
                    </div>
                  </>
                ) : (
                  <div className="text-sm font-semibold text-muted-foreground">
                    Select your campaign dates
                  </div>
                )}
              </div>
              <div className="text-right">
                <div className="text-lg font-bold text-red-600">
                  ₹{total.toLocaleString("en-IN")}
                </div>
                <div className="text-xs text-muted-foreground">total</div>
              </div>
            </div>

            {billboard.status === "maintenance" ? (
              <p className="mt-2 text-xs text-red-600">
                This billboard is currently under maintenance and cannot be
                booked.
              </p>
            ) : (
              minBookingDays !== null && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Minimum booking duration: {billboard.minBookingDuration} (
                  {minBookingDays} days)
                </p>
              )
            )}

            <div className="mt-5 grid gap-2">
              <Button
                type="button"
                onClick={addToSelection}
                className="inline-flex w-full items-center justify-center gap-2 rounded-sm bg-foreground px-4 py-3 text-sm font-semibold text-background transition hover:bg-foreground/90 h-11 sm:h-12 md:h-12"
              >
                + Add to Selection
              </Button>
              <Button
                type="button"
                onClick={bookNow}
                className="w-full gap-2 rounded-sm bg-red-600 hover:bg-red-600/80 text-sm font-semibold text-white transition h-11 sm:h-12 md:h-12"
              >
                <Sparkles className="h-4 w-4" /> Book Now
              </Button>
            </div>
          </div>
          <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
            <span className="grid h-4 w-4 place-items-center rounded-full bg-secondary">
              ✓
            </span>
            Secure booking · Cancel within 24h
          </p>
        </aside>
      </main>
    </div>
  );
}

// -----------------------------------------------------
// Internal Components (Spec, DateBox, MiniCalendar)
// -----------------------------------------------------
function Spec({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-card p-3">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-secondary text-muted-foreground">
        {icon}
      </span>
      <div className="min-w-0">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="truncate text-sm font-semibold">{value}</div>
      </div>
    </div>
  );
}

function DateBox({ label, day }: DateBoxProps) {
  return (
    <div className="min-w-0 rounded-xl bg-background p-2 sm:p-2.5">
      <div className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground/80">
        {label}
      </div>
      {/* Side-by-side flex container for layout alignment */}
      <div className="mt-0.5 flex items-center gap-1.5 min-w-0">
        <CalendarDaysIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <span className="truncate text-xs font-semibold tracking-tight text-foreground">
          {day}
        </span>
      </div>
    </div>
  );
}

function AvailabilityCalendar({
  viewMonth,
  setViewMonth,
  startDate,
  endDate,
  onDaySelect,
  bookings,
}: AvailabilityCalendarProps) {
  const year = viewMonth.getFullYear();
  const month = viewMonth.getMonth();
  const today = startOfDay(new Date());

  const firstOfMonth = new Date(year, month, 1);

  // Monday-first grid of 42 date objects (6 weeks x 7 days), padded with
  // adjacent months so the calendar grid is always rectangular.
  const grid: Date[] = [];
  const start = new Date(firstOfMonth);
  const offset = (firstOfMonth.getDay() + 6) % 7; // days to roll back to Monday
  start.setDate(start.getDate() - offset);
  for (let i = 0; i < 42; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    grid.push(startOfDay(d));
  }

  const isCurrentMonth = (d: Date) =>
    d.getFullYear() === year && d.getMonth() === month;

  const isBooked = (d: Date) =>
    bookings.some((b) => {
      const s = startOfDay(new Date(b.startDate));
      const e = startOfDay(new Date(b.endDate));
      return d >= s && d <= e;
    });

  const isSelectedRange = (d: Date) => {
    if (!startDate || !endDate) return false;
    const s = startOfDay(startDate);
    const e = startOfDay(endDate);
    return d >= s && d <= e;
  };

  const isAnchor = (d: Date) => {
    if (startDate && d.getTime() === startOfDay(startDate).getTime())
      return true;
    if (endDate && d.getTime() === startOfDay(endDate).getTime()) return true;
    return false;
  };

  const isCurrentMonthView =
    viewMonth.getFullYear() === today.getFullYear() &&
    viewMonth.getMonth() === today.getMonth();

  return (
    <div className="mt-5 rounded-2xl border border-border p-3 bg-card">
      <div className="flex items-center justify-between mb-2">
        <button
          type="button"
          disabled={isCurrentMonthView}
          onClick={() => {
            const prev = new Date(viewMonth);
            prev.setMonth(prev.getMonth() - 1);
            setViewMonth(startOfDay(prev));
          }}
          className="inline-flex items-center justify-center w-8 h-8 rounded-md text-sm font-medium transition disabled:opacity-50 disabled:pointer-events-none hover:bg-secondary/50"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <h3 className="text-sm font-semibold text-foreground">
          {viewMonth.toLocaleDateString("en-US", {
            month: "long",
            year: "numeric",
          })}
        </h3>
        <button
          type="button"
          onClick={() => {
            const next = new Date(viewMonth);
            next.setMonth(next.getMonth() + 1);
            setViewMonth(startOfDay(next));
          }}
          className="inline-flex items-center justify-center w-8 h-8 rounded-md text-sm font-medium transition hover:bg-secondary/50"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-7 text-center text-[10px] font-medium text-muted-foreground mb-1">
        {["M", "T", "W", "T", "F", "S", "S"].map((d) => (
          <div key={d} className="py-1.5">
            {d}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-0.5">
        {grid.map((d) => {
          const past = d < today;
          const booked = isBooked(d);
          const disabled = past || booked;
          const inMonth = isCurrentMonth(d);
          const inRange = isSelectedRange(d);
          const anchor = isAnchor(d);

          return (
            <Button
              key={d.getTime()}
              type="button"
              variant="ghost"
              onClick={() => !disabled && onDaySelect(d)}
              disabled={disabled}
              className={cn(
                "grid h-8 w-full place-items-center rounded-md text-xs transition-all duration-150 p-0",
                // Booked dates: visually distinct, disabled
                booked &&
                  "bg-gray-100 text-gray-400 ring-1 ring-gray-200 cursor-not-allowed",
                // Past dates: muted, disabled
                past && !booked && "text-gray-400 cursor-not-allowed",
                // Selected start / end anchors
                anchor &&
                  !booked &&
                  !past &&
                  "bg-foreground text-background font-semibold shadow-sm",
                // Mid-range selection
                inRange && !anchor && !booked && !past
                  ? "bg-secondary text-foreground rounded-none first-of-type:rounded-l-md last-of-type:rounded-r-md"
                  : "",
                // Default interactive states
                !disabled && !anchor && !inRange
                  ? inMonth
                    ? "text-foreground/90 hover:bg-secondary/60"
                    : "text-gray-400 hover:bg-secondary/40"
                  : "",
              )}
            >
              {d.getDate()}
            </Button>
          );
        })}
      </div>

      <p className="mt-2 flex items-center justify-center gap-1 text-[10px] text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <span className="h-1.5 w-1.5 rounded-full bg-gray-100 ring-1 ring-gray-200" />
          Booked
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-1.5 w-1.5 rounded-full text-gray-400" />
          Past
        </span>
      </p>
    </div>
  );
}
