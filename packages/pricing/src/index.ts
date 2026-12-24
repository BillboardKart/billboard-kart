/**
 * Shared pricing rules for billboard rentals (pure TypeScript, no I/O).
 *
 * This is the single source of truth used by both the web UI previews
 * (advertiser detail / upload / review) and the API order creation:
 *   monthly (stored on BillboardPricing)
 *     -> weekly = round(monthly * 12 / 52)
 *     -> line   = round(weekly / 7 * inclusiveDays)
 *     -> order  = subtotal + round(subtotal * 8.5%) tax + ₹120 service fee
 *
 * Day counts are INCLUSIVE of both start and end dates, matching the
 * booking_items date_range ('[]') exclusion constraint. Dates are
 * handled date-only (no timezone shifts): strings use their leading
 * YYYY-MM-DD, Date objects use local calendar components.
 */

export const TAX_RATE = 0.085;
export const SERVICE_FEE_AMOUNT = 120;

/** Owner monthly price -> weekly price (the existing derivation, kept). */
export function weeklyPriceFromMonthly(monthlyPrice: number): number {
  if (!Number.isFinite(monthlyPrice) || monthlyPrice <= 0) return 0;
  return Math.round((monthlyPrice * 12) / 52);
}

export type DateInput = string | Date;

function toDayNumber(value: DateInput): number | null {
  let year: number;
  let month: number;
  let day: number;

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    year = value.getFullYear();
    month = value.getMonth() + 1;
    day = value.getDate();
  } else {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
    if (!match) return null;
    year = Number(match[1]);
    month = Number(match[2]);
    day = Number(match[3]);
  }

  const utc = Date.UTC(year, month - 1, day);
  const check = new Date(utc);
  // Reject overflow dates (e.g. Feb 30) that Date.UTC silently rolls over.
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return utc / 86_400_000;
}

/**
 * Inclusive rental days between start and end (same day = 1).
 * Returns 0 for invalid or inverted ranges.
 */
export function rentalDays(start: DateInput, end: DateInput): number {
  const startDay = toDayNumber(start);
  const endDay = toDayNumber(end);
  if (startDay === null || endDay === null || endDay < startDay) return 0;
  return endDay - startDay + 1;
}

/** Exact daily proration of a weekly rate: round((weeklyPrice / 7) * days). */
export function proratedSubtotal(weeklyPrice: number, days: number): number {
  if (!Number.isFinite(weeklyPrice) || weeklyPrice <= 0 || days <= 0) return 0;
  return Math.round((weeklyPrice / 7) * days);
}

/** Subtotal for one billboard line from its weekly rate and date range. */
export function rentalLineSubtotal(
  weeklyPrice: number,
  start: DateInput,
  end: DateInput,
): number {
  return proratedSubtotal(weeklyPrice, rentalDays(start, end));
}

export interface OrderTotals {
  subtotalAmount: number;
  taxAmount: number;
  serviceFeeAmount: number;
  totalAmount: number;
}

/**
 * Order-level totals from per-line weekly rates + day counts.
 * Tax is 8.5% of the subtotal (rounded to whole rupees); the ₹120
 * service fee is charged once per order, not per line.
 */
export function calculateOrderTotals(
  lines: ReadonlyArray<{ weeklyPrice: number; days: number }>,
): OrderTotals {
  const subtotalAmount = lines.reduce(
    (sum, line) => sum + proratedSubtotal(line.weeklyPrice, line.days),
    0,
  );
  const taxAmount = Math.round(subtotalAmount * TAX_RATE);
  const serviceFeeAmount = lines.length > 0 ? SERVICE_FEE_AMOUNT : 0;
  return {
    subtotalAmount,
    taxAmount,
    serviceFeeAmount,
    totalAmount: subtotalAmount + taxAmount + serviceFeeAmount,
  };
}

/**
 * Parse a stored minimum-booking-duration label into days.
 * Convention: 1 week = 7, 1 month = 30 days.
 * ("1 week" | "1 month" | "3 months" | "6 months" | "12 months" | "30 days")
 * Returns null for anything unrecognized (treated as no minimum).
 */
export function parseMinBookingDays(
  value: string | null | undefined,
): number | null {
  if (!value) return null;
  const match = /^(\d+)\s+(week|weeks|day|days|month|months)$/i.exec(
    value.trim(),
  );
  if (!match) return null;
  const amount = Number(match[1]);
  const unit = match[2]?.toLowerCase();
  if (!Number.isFinite(amount) || amount <= 0 || !unit) return null;
  if (unit.startsWith("week")) return amount * 7;
  if (unit.startsWith("month")) return amount * 30;
  return amount;
}
