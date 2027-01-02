"use client";

import {
  CalendarArrowDownIcon,
  CalendarPlusIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  X,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import Calendar, { type CalendarRange } from "./Calendar";
import { MONTH_NAMES } from "./types";
import { formatRange, formatBlackoutLabel } from "./calendar-utils";
import type { BlackoutRange } from "./types";

export default function AvailabilityCard({
  calYear,
  calMonth,
  onPrevMonthAction,
  onNextMonthAction,
  ranges,
  pendingRanges,
  hoverDay,
  blackouts,
  bookedRanges = [],
  busy = false,
  onDayClickAction,
  onDayHoverAction,
  onMarkBlackoutAction,
  onRemoveBlackoutAction,
  onRemovePendingAction,
}: {
  calYear: number;
  calMonth: number;
  onPrevMonthAction: () => void;
  onNextMonthAction: () => void;
  /** Pending selections + optional in-progress draft (end: null). */
  ranges: CalendarRange[];
  /** Completed pending ranges not yet blocked — mirrored as chips below. */
  pendingRanges: Array<{ start: string; end: string }>;
  hoverDay: string | null;
  blackouts: BlackoutRange[];
  bookedRanges?: Array<{ start: string; end: string }>;
  busy?: boolean;
  onDayClickAction: (key: string) => void;
  onDayHoverAction: (key: string | null) => void;
  onMarkBlackoutAction: () => void;
  onRemoveBlackoutAction: (id: string | number) => void;
  onRemovePendingAction: (index: number) => void;
}) {
  const draft = ranges.find((r) => r.end === null) ?? null;
  const selectedSummary = pendingRanges.length
    ? pendingRanges.length === 1
      ? formatRange(pendingRanges[0]!.start, pendingRanges[0]!.end)
      : `${pendingRanges.length} ranges selected`
    : draft
      ? formatRange(draft.start, null)
      : null;
  return (
    <Card className="overflow-hidden rounded-md">
      <CardContent className="p-0">
        {/* Card header */}
        <div className="flex items-center gap-2 px-6 pt-6 pb-5">
          <div className="flex items-center justify-center size-8 rounded-xl bg-[rgba(245,73,0,0.12)]">
            <CalendarPlusIcon size={16} color="#F54900" />
          </div>
          <span className="text-[18px] text-[#0a0a0a] leading-7">
            Availability
          </span>
        </div>

        <Separator className="mx-6" />

        {/* Calendar section */}
        <div className="px-6 pt-5 pb-4">
          {/* Month nav */}
          <div className="flex items-center justify-between mb-4">
            <div>
              <span className="text-[15px] font-medium text-[#0a0a0a]">
                {MONTH_NAMES[calMonth]}
              </span>
              <span className="text-[15px] text-[#767676] ml-1.5">
                {calYear}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon-sm"
                className="rounded-lg"
                onClick={onPrevMonthAction}
                aria-label="Previous month"
              >
                <ChevronLeftIcon size={16} />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                className="rounded-lg"
                onClick={onNextMonthAction}
                aria-label="Next month"
              >
                <ChevronRightIcon size={16} />
              </Button>
            </div>
          </div>

          <Calendar
            year={calYear}
            month={calMonth}
            ranges={ranges}
            hoverDay={hoverDay}
            blackouts={blackouts}
            bookedRanges={bookedRanges}
            onDayClick={onDayClickAction}
            onDayHover={onDayHoverAction}
          />
        </div>

        {/* Selected range action bar */}
        <div className="mx-6 mb-5 mt-1 rounded-2xl border border-[#f0f0f0] bg-[#fafafa] flex items-center gap-3 px-4 py-2.5">
          <div className="flex items-center gap-1.5 flex-1 min-w-0">
            <div className="size-1.5 rounded-full bg-[#f54900] shrink-0" />
            <span className="text-[13px] text-[#737373]">
              {pendingRanges.length > 1 ? "Selected ranges" : "Selected range"}
            </span>
            {selectedSummary && (
              <span className="text-[13px] font-medium text-[#0a0a0a] ml-1 truncate">
                {selectedSummary}
                {draft && pendingRanges.length > 0 ? " · picking next…" : ""}
              </span>
            )}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={onMarkBlackoutAction}
            disabled={pendingRanges.length === 0 || busy}
            className="rounded-xl h-9 text-[12px]"
          >
            {busy
              ? "Saving…"
              : pendingRanges.length > 1
                ? `Mark As Blackout (${pendingRanges.length})`
                : "Mark As Blackout"}
          </Button>
        </div>

        <Separator className="mx-6" />

        {/* Blackout dates */}
        <div className="px-6 pt-5 pb-6 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <CalendarArrowDownIcon size={15} color="#737373" />
            <span className="text-[13px] font-medium text-[#737373] uppercase tracking-wide">
              Blackout dates
            </span>
          </div>
          <div className="flex flex-wrap gap-2 items-center">
            <AnimatePresence mode="popLayout">
              {blackouts.map((b) => (
                <motion.div
                  key={b.id}
                  layout
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.8 }}
                  transition={{ duration: 0.2 }}
                  className="bg-[#fafafa] border border-[#ebebeb] rounded-full h-8 flex items-center gap-1.5 pl-3 pr-1.5 group hover:border-[#d5d5d5] transition-colors"
                >
                  <span className="text-[13px] text-[#0a0a0a] leading-5">
                    {formatBlackoutLabel(b)}
                  </span>
                  <button
                    disabled={busy}
                    onClick={() => onRemoveBlackoutAction(b.id)}
                    aria-label={`Remove blackout ${formatBlackoutLabel(b)}`}
                    className="flex items-center justify-center size-6 rounded-full hover:bg-[#e5e5e5] transition-colors focus-visible:outline-2 focus-visible:outline-[#f54900]"
                  >
                    <X size={12} />
                  </button>
                </motion.div>
              ))}
            </AnimatePresence>
            {/* Pending selections — appear as soon as dates are picked on
                the calendar; removing a chip clears it from the calendar. */}
            {pendingRanges.map((p, i) => (
              <motion.div
                key={`pending-${p.start}-${p.end}`}
                layout
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                transition={{ duration: 0.2 }}
                className="bg-[rgba(245,73,0,0.08)] border border-dashed border-[#f54900] rounded-full h-8 flex items-center gap-1.5 pl-3 pr-1.5"
              >
                <span className="text-[13px] text-[#0a0a0a] leading-5">
                  {formatBlackoutLabel(p)}
                </span>
                <button
                  disabled={busy}
                  onClick={() => onRemovePendingAction(i)}
                  aria-label={`Remove selected range ${formatBlackoutLabel(p)}`}
                  className="flex items-center justify-center size-6 rounded-full hover:bg-[#f54900]/15 transition-colors focus-visible:outline-2 focus-visible:outline-[#f54900]"
                >
                  <X size={12} />
                </button>
              </motion.div>
            ))}
          </div>

          {/* Legend */}
          <div className="flex items-center gap-4 mt-1">
            <div className="flex items-center gap-1.5">
              <div className="size-3 rounded-full bg-[#f54900]" />
              <span className="text-[11px] text-[#767676]">Selected</span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="size-3 rounded-full bg-[rgba(245,73,0,0.15)]" />
              <span className="text-[11px] text-[#767676]">In range</span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="size-3 rounded-full bg-[#efefef]" />
              <span className="text-[11px] text-[#767676]">Blacked out</span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="size-3 rounded-full bg-[#d4d4d8]" />
              <span className="text-[11px] text-[#767676]">Booked</span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="size-3 rounded-full border border-[#d4d4d8] bg-white" />
              <span className="text-[11px] text-[#b0b0b0]">Past</span>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
