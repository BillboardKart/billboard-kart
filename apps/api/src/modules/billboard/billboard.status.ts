// Pure display-status derivation for billboard listings (no I/O).

export type EffectiveBillboardStatus = "available" | "booked" | "maintenance";

export interface BookingWindow {
  startDate: Date;
  endDate: Date;
}

const DAY_MS = 86_400_000;
// Asia/Kolkata is UTC+5:30 with no DST, so the IST calendar day can be
// read from UTC components after a fixed shift, regardless of server TZ.
const IST_OFFSET_MS = (5 * 60 + 30) * 60_000;

function dayNumber(date: Date): number {
  return (
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) /
    DAY_MS
  );
}

export function currentCalendarMonthWindow(now: Date = new Date()): {
  start: Date;
  end: Date;
} {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const year = ist.getUTCFullYear();
  const month = ist.getUTCMonth();
  return {
    start: new Date(Date.UTC(year, month, 1)),
    end: new Date(Date.UTC(year, month + 1, 0)),
  };
}

/**
 * True when the bookings together cover every day of [start, end]
 * (inclusive, date-only). Partial coverage is not enough — this mirrors
 * computeAvailability in web lib/billboards, where only full coverage
 * of the window counts as fully booked.
 */
function coversWindow(
  bookings: readonly BookingWindow[],
  start: Date,
  end: Date,
): boolean {
  const windowStart = dayNumber(start);
  const windowEnd = dayNumber(end);

  const intervals = bookings
    .map((b) => ({
      start: Math.max(dayNumber(b.startDate), windowStart),
      end: Math.min(dayNumber(b.endDate), windowEnd),
    }))
    .filter((iv) => iv.end >= iv.start)
    .sort((a, b) => a.start - b.start);

  let cursor = windowStart;
  for (const iv of intervals) {
    if (iv.end < cursor) continue;
    if (iv.start > cursor) return false;
    cursor = iv.end + 1;
    if (cursor > windowEnd) return true;
  }
  return cursor > windowEnd;
}

/**
 * Map status shown on browse pins/cards:
 * - maintenance: stored quickStatus is "maintenance" (wins over bookings)
 * - booked: inventory-blocking bookings fully cover the current
 *   calendar month (1st through last day, Asia/Kolkata)
 * - available: everything else
 */
export function deriveEffectiveStatus(
  quickStatus: string,
  bookings: readonly BookingWindow[],
  now: Date = new Date(),
): EffectiveBillboardStatus {
  if (quickStatus === "maintenance") return "maintenance";

  const { start, end } = currentCalendarMonthWindow(now);
  return coversWindow(bookings, start, end) ? "booked" : "available";
}
