"use client";

import { motion, AnimatePresence } from "framer-motion";
import { DAY_LABELS } from "./types";
import {
  daysInMonth,
  firstDayOfMonth,
  dateKey,
  todayKey,
} from "./calendar-utils";
import type { BlackoutRange } from "./types";

export type CalendarRange = { start: string; end: string | null };

/**
 * Month grid for blackout selection (Figma "Pricing & Availability").
 * `ranges` are the pending selections plus an optional in-progress draft
 * (end: null, previewed against hoverDay). Past, booked, and already
 * blocked days are disabled and never selectable.
 */
export default function Calendar({
  year,
  month,
  ranges,
  hoverDay,
  blackouts,
  bookedRanges = [],
  today,
  onDayClick,
  onDayHover,
}: {
  year: number;
  month: number;
  ranges: CalendarRange[];
  hoverDay: string | null;
  blackouts: BlackoutRange[];
  /** Existing booking windows — shown disabled, not selectable for blocking. */
  bookedRanges?: Array<{ start: string; end: string }>;
  /** YYYY-MM-DD; defaults to today (local). Days before this are disabled. */
  today?: string;
  onDayClick: (key: string) => void;
  onDayHover: (key: string | null) => void;
}) {
  const todayStr = today ?? todayKey();
  const total = daysInMonth(year, month);
  const startDow = firstDayOfMonth(year, month);

  const effectiveRange = (r: CalendarRange) => {
    if (r.end !== null) return { start: r.start, end: r.end };
    if (hoverDay && hoverDay < r.start)
      return { start: hoverDay, end: r.start };
    return {
      start: r.start,
      end: hoverDay && hoverDay >= r.start ? hoverDay : r.start,
    };
  };
  const inAnyRange = (key: string) =>
    ranges.some((r) => {
      const { start, end } = effectiveRange(r);
      return key >= start && key <= end;
    });
  const isEndpoint = (key: string) =>
    ranges.some((r) => key === r.start || key === r.end);
  const isSingle = (key: string) =>
    ranges.some(
      (r) => key === r.start && (r.end === null || r.end === r.start),
    );
  const isBlackout = (key: string) =>
    blackouts.some((b) => key >= b.start && key <= b.end);
  const isBooked = (key: string) =>
    bookedRanges.some((b) => key >= b.start && key <= b.end);
  const isPast = (key: string) => key < todayStr;

  const cells: (number | null)[] = [];
  for (let i = 0; i < startDow; i++) cells.push(null);
  for (let d = 1; d <= total; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  const rows: (number | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));

  return (
    <div style={{ fontFamily: "Inter, sans-serif" }} className="w-full">
      {/* Day-of-week header */}
      <div className="grid grid-cols-7 mb-2">
        {DAY_LABELS.map((l, i) => (
          <div key={i} className="flex items-center justify-center h-8">
            <span className="text-[11px] font-medium text-[#737373] uppercase tracking-wider">
              {l}
            </span>
          </div>
        ))}
      </div>

      {/* Day grid — full-width 36px cells per Figma */}
      <AnimatePresence mode="popLayout">
        <motion.div
          key={`${year}-${month}`}
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -20 }}
          transition={{ duration: 0.2 }}
          className="grid grid-cols-7"
        >
          {rows.map((row, ri) =>
            row.map((day, ci) => {
              if (!day) return <div key={`${ri}-${ci}`} className="h-9" />;
              const key = dateKey(year, month, day);
              const bo = isBlackout(key);
              const booked = !bo && isBooked(key);
              const past = isPast(key);
              const disabled = bo || booked || past;
              const endpoint = !disabled && isEndpoint(key);
              const single = !disabled && isSingle(key);
              const mid = !disabled && !endpoint && inAnyRange(key);

              let cellClass = "text-[#0a0a0a] hover:bg-[#f5f5f5] rounded-lg";
              if (booked) {
                cellClass =
                  "bg-[#d4d4d8] text-[#52525b] line-through rounded-lg";
              } else if (bo) {
                cellClass =
                  "bg-[#efefef] text-[#b0b0b0] line-through rounded-lg";
              } else if (past) {
                cellClass = "text-[#b0b0b0] rounded-lg";
              } else if (endpoint) {
                cellClass = single
                  ? "bg-[#f54900] text-white rounded-lg"
                  : "bg-[#f54900] text-white";
              } else if (mid) {
                cellClass =
                  "bg-[rgba(245,73,0,0.15)] text-[#f54900] font-medium";
              }

              return (
                <motion.button
                  key={`${ri}-${ci}`}
                  whileHover={!disabled ? { scale: 1.05 } : undefined}
                  whileTap={!disabled ? { scale: 0.95 } : undefined}
                  disabled={disabled}
                  aria-label={
                    booked
                      ? `${day} (booked)`
                      : bo
                        ? `${day} (blocked)`
                        : past
                          ? `${day} (past)`
                          : undefined
                  }
                  className={`flex h-9 items-center justify-center text-[13px] transition-all duration-100 select-none ${cellClass} ${
                    disabled ? "cursor-default" : "cursor-pointer"
                  }`}
                  onClick={() => !disabled && onDayClick(key)}
                  onMouseEnter={() => !disabled && onDayHover(key)}
                  onMouseLeave={() => onDayHover(null)}
                >
                  {day}
                </motion.button>
              );
            }),
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
