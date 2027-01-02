"use client";

import { useCallback, useEffect, useState } from "react";
import { motion, type Variants } from "framer-motion";
import { SettingsIcon } from "lucide-react";
import { weeklyPriceFromMonthly } from "@repo/pricing";
import { Button } from "@/components/ui/button";
import { EditBillboardDrawer } from "@/components/admin/EditBillboardDrawer";
import LoadingSpinner from "@/components/owner/inventory/LoadingSpinner";
import {
  createOwnerBlackouts,
  deleteOwnerBlackout,
  fetchOwnerBillboard,
  updateOwnerBillboard,
  type OwnerBillboardDetail,
} from "@/lib/owner-api";
import { rangesOverlap, todayKey } from "./calendar-utils";
import PricingHeader from "./PricingHeader";
import PricingCard from "./PricingCard";
import AvailabilityCard from "./AvailabilityCard";
import BookingRulesCard from "./BookingRulesCard";
import type { BlackoutRange } from "./types";

const cardVariants: Variants = {
  hidden: { opacity: 0, y: 20 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { delay: i * 0.1, duration: 0.4, ease: "easeOut" },
  }),
};

const inr = (value: number | null | undefined) =>
  value != null && Number.isFinite(value)
    ? Math.round(value).toLocaleString("en-IN")
    : "";

const cleanNumber = (value: string) => Number(value.replace(/[₹,\s]/g, ""));

function statusLabel(detail: OwnerBillboardDetail): string {
  switch (detail.lifecycleStatus) {
    case "draft":
      return "Draft";
    case "pending_review":
      return "Pending review";
    case "rejected":
      return "Rejected";
    case "active":
      return detail.billboard.status === "maintenance"
        ? "Unavailable"
        : detail.billboard.status === "booked"
          ? "Booked"
          : "Live";
    default:
      return "Unavailable";
  }
}

/**
 * Owner billboard detail / management view (Figma "Pricing & Availability",
 * Owner V2 section): pricing, availability blackouts, booking rules, and
 * Advanced Settings (shared edit drawer). All state is the selected
 * billboard's saved data — nothing is hardcoded.
 */
export default function PricingAndAvailability({
  billboardId,
}: {
  billboardId: string;
}) {
  const [detail, setDetail] = useState<OwnerBillboardDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [blackoutBusy, setBlackoutBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  // Pricing state
  const [monthlyPrice, setMonthlyPrice] = useState("");
  const [weeklyEnabled, setWeeklyEnabled] = useState(true);
  const [mountingFee, setMountingFee] = useState("");

  // Calendar state
  const today = new Date();
  const [calYear, setCalYear] = useState(today.getFullYear());
  const [calMonth, setCalMonth] = useState(today.getMonth());
  // Multi-range selection: completed pending ranges + one in-progress draft.
  const [pendingRanges, setPendingRanges] = useState<
    Array<{ start: string; end: string }>
  >([]);
  const [draftStart, setDraftStart] = useState<string | null>(null);
  const [hoverDay, setHoverDay] = useState<string | null>(null);
  const todayStr = todayKey();

  // Blackout dates (persisted server-side as billboard_blackouts rows)
  const [blackouts, setBlackouts] = useState<BlackoutRange[]>([]);

  // Booking duration / lead time
  const [minDuration, setMinDuration] = useState("1 Month");
  const [leadDays, setLeadDays] = useState(0);

  const applyDetail = useCallback((data: OwnerBillboardDetail) => {
    setDetail(data);
    setMonthlyPrice(inr(data.billboard.monthlyPrice));
    setMountingFee(inr(data.edit.printingCost));
    const storedDuration = data.billboard.minBookingDuration?.trim();
    if (storedDuration) {
      const known = ["1 Week", "2 Weeks", "1 Month", "3 Months"];
      const match = known.find(
        (k) => k.toLowerCase() === storedDuration.toLowerCase(),
      );
      setMinDuration(match ?? storedDuration);
    }
    const attributes =
      data.edit.attributes && typeof data.edit.attributes === "object"
        ? (data.edit.attributes as Record<string, unknown>)
        : {};
    const lead = Number(attributes.leadTimeDays ?? 0);
    setLeadDays(Number.isFinite(lead) && lead > 0 ? Math.trunc(lead) : 0);
    setBlackouts(
      data.blackouts.map((b) => ({
        id: b.id,
        start: b.startDate,
        end: b.endDate,
      })),
    );
    setPendingRanges([]);
    setDraftStart(null);
    setHoverDay(null);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      applyDetail(await fetchOwnerBillboard(billboardId));
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Failed to load this billboard",
      );
    } finally {
      setLoading(false);
    }
  }, [billboardId, applyDetail]);

  useEffect(() => {
    void load();
  }, [load]);

  // Existing bookings (server merges blackouts in with status "blocked";
  // everything else is a real booking window).
  const bookedRanges = (detail?.billboard.bookings ?? [])
    .filter((b) => b.status !== "blocked")
    .map((b) => ({
      start: b.startDate.slice(0, 10),
      end: b.endDate.slice(0, 10),
    }));

  const selectionRanges = [
    ...pendingRanges,
    ...(draftStart ? [{ start: draftStart, end: null }] : []),
  ];

  const handleDayClick = (key: string) => {
    setSavedMessage(null);
    // Calendar already disables these; guard anyway so state can't drift.
    if (key < todayStr) return;
    if (
      bookedRanges.some((b) => rangesOverlap(key, key, b.start, b.end)) ||
      blackouts.some((b) => rangesOverlap(key, key, b.start, b.end))
    ) {
      return;
    }

    // Clicking a day inside a pending range removes that pending range
    // (keeps calendar and Blackout dates chips in sync).
    if (!draftStart) {
      const pendingIndex = pendingRanges.findIndex(
        (r) => key >= r.start && key <= r.end,
      );
      if (pendingIndex >= 0) {
        setPendingRanges((prev) => prev.filter((_, i) => i !== pendingIndex));
        setActionError(null);
        return;
      }
      setDraftStart(key);
      setActionError(null);
      return;
    }

    const start = key < draftStart ? key : draftStart;
    const end = key < draftStart ? draftStart : key;
    const overlapsExisting =
      bookedRanges.some((b) => rangesOverlap(start, end, b.start, b.end)) ||
      blackouts.some((b) => rangesOverlap(start, end, b.start, b.end)) ||
      pendingRanges.some((r) => rangesOverlap(start, end, r.start, r.end));
    if (overlapsExisting) {
      setActionError(
        "This selection overlaps booked, blocked, or already-selected dates. Pick dates outside them.",
      );
      return;
    }
    setPendingRanges((prev) => [...prev, { start, end }]);
    setDraftStart(null);
    setActionError(null);
  };

  const removePendingRange = (index: number) => {
    setPendingRanges((prev) => prev.filter((_, i) => i !== index));
    setSavedMessage(null);
  };

  // Pending ranges waiting to be persisted, including a lone draft day
  // (single click with no second click yet) as a one-day range.
  const rangesToPersist = [
    ...pendingRanges,
    ...(draftStart ? [{ start: draftStart, end: draftStart }] : []),
  ];

  /** Refetch detail from the backend so calendar state is server truth. */
  const refreshFromServer = useCallback(async () => {
    applyDetail(await fetchOwnerBillboard(billboardId));
  }, [applyDetail, billboardId]);

  const handleMarkBlackout = async () => {
    if (rangesToPersist.length === 0) return;
    setBlackoutBusy(true);
    setActionError(null);
    setSavedMessage(null);
    try {
      const created = await createOwnerBlackouts(
        billboardId,
        rangesToPersist.map((r) => ({ startDate: r.start, endDate: r.end })),
      );
      await refreshFromServer();
      setSavedMessage(
        created.length === 1
          ? "Dates blocked successfully."
          : `${created.length} date ranges blocked successfully.`,
      );
    } catch (err) {
      // Pending ranges stay selected so the owner can fix/remove them.
      setActionError(
        err instanceof Error ? err.message : "Could not block these dates.",
      );
    } finally {
      setBlackoutBusy(false);
    }
  };

  const removeBlackout = async (id: string | number) => {
    setBlackoutBusy(true);
    setActionError(null);
    try {
      await deleteOwnerBlackout(billboardId, String(id));
      // Refresh from the backend (keeping any pending selections) rather
      // than trusting a local filter over the server-confirmed delete.
      const fresh = await fetchOwnerBillboard(billboardId);
      setDetail(fresh);
      setBlackouts(
        fresh.blackouts.map((b) => ({
          id: b.id,
          start: b.startDate,
          end: b.endDate,
        })),
      );
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : "Could not remove this blocked range.",
      );
    } finally {
      setBlackoutBusy(false);
    }
  };

  const handleSave = async () => {
    const monthly = cleanNumber(monthlyPrice);
    if (!Number.isFinite(monthly) || monthly <= 0) {
      setActionError("Enter a valid monthly price.");
      return;
    }
    const printing = mountingFee.trim() ? cleanNumber(mountingFee) : NaN;
    if (mountingFee.trim() && (!Number.isFinite(printing) || printing < 0)) {
      setActionError("Printing / mounting charges must be zero or greater.");
      return;
    }
    setSaving(true);
    setActionError(null);
    setSavedMessage(null);
    try {
      // Flush pending blocked dates FIRST — the page Save must persist
      // them too, not just pricing. Success is only reported once both
      // the blackout batch and the pricing patch have completed; on any
      // failure the pending ranges stay selected for retry.
      if (rangesToPersist.length > 0) {
        const created = await createOwnerBlackouts(
          billboardId,
          rangesToPersist.map((r) => ({ startDate: r.start, endDate: r.end })),
        );
        // Reflect the persisted rows immediately and clear the pending
        // selection so a pricing failure below can't re-submit them.
        setBlackouts((prev) => [
          ...prev,
          ...created.map((c) => ({
            id: c.id,
            start: c.startDate,
            end: c.endDate,
          })),
        ]);
        setPendingRanges([]);
        setDraftStart(null);
      }
      const formData = new FormData();
      formData.append(
        "data",
        JSON.stringify({
          monthlyRate: String(monthly),
          printingCost: mountingFee.trim() ? String(printing) : "",
          minBookingDuration: minDuration,
          leadTimeDays: String(leadDays),
        }),
      );
      await updateOwnerBillboard(billboardId, formData);
      setSavedMessage("Changes saved.");
      await load();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Could not save these changes.",
      );
    } finally {
      setSaving(false);
    }
  };

  const prevMonth = () => {
    if (calMonth === 0) {
      setCalMonth(11);
      setCalYear((y) => y - 1);
    } else setCalMonth((m) => m - 1);
  };
  const nextMonth = () => {
    if (calMonth === 11) {
      setCalMonth(0);
      setCalYear((y) => y + 1);
    } else setCalMonth((m) => m + 1);
  };

  const subtitle = detail
    ? [
        detail.location?.line1?.trim() ||
          detail.billboard.neighborhood ||
          detail.billboard.address,
        detail.location?.cityName || detail.billboard.city,
      ]
        .filter(Boolean)
        .join(", ")
    : undefined;

  const weeklyPrice = inr(weeklyPriceFromMonthly(cleanNumber(monthlyPrice)));

  return (
    <div
      className="bg-white min-h-screen w-full"
      style={{ fontFamily: "Inter, sans-serif" }}
    >
      <PricingHeader
        name={detail?.billboard.name}
        subtitle={subtitle}
        imageSrc={detail?.billboard.image || undefined}
        statusLabel={detail ? statusLabel(detail) : undefined}
      />

      {loading ? (
        <div className="grid min-h-[50vh] place-items-center">
          <LoadingSpinner />
        </div>
      ) : loadError || !detail ? (
        <div className="mx-auto flex max-w-250 flex-col items-center gap-3 px-8 py-16 text-center">
          <p className="text-sm text-[#c10007]">
            {loadError ?? "Billboard not found."}
          </p>
          <Button
            variant="outline"
            className="h-10"
            onClick={() => void load()}
          >
            Retry
          </Button>
        </div>
      ) : (
        <div className="max-w-250 mx-auto px-8 py-8 flex flex-col gap-8">
          {actionError && (
            <p role="alert" className="text-sm text-[#c10007]">
              {actionError}
            </p>
          )}
          {savedMessage && (
            <p role="status" className="text-sm text-[#008236]">
              {savedMessage}
            </p>
          )}

          <motion.div
            custom={0}
            variants={cardVariants}
            initial="hidden"
            animate="visible"
          >
            <PricingCard
              monthlyPrice={monthlyPrice}
              onMonthlyPriceChangeAction={setMonthlyPrice}
              weeklyEnabled={weeklyEnabled}
              onWeeklyToggleAction={() => setWeeklyEnabled(!weeklyEnabled)}
              weeklyPrice={weeklyPrice || undefined}
              mountingFee={mountingFee}
              onMountingFeeChangeAction={setMountingFee}
            />
          </motion.div>

          <motion.div
            custom={1}
            variants={cardVariants}
            initial="hidden"
            animate="visible"
          >
            <AvailabilityCard
              calYear={calYear}
              calMonth={calMonth}
              onPrevMonthAction={prevMonth}
              onNextMonthAction={nextMonth}
              ranges={selectionRanges}
              pendingRanges={pendingRanges}
              hoverDay={hoverDay}
              blackouts={blackouts}
              bookedRanges={bookedRanges}
              busy={blackoutBusy}
              onDayClickAction={handleDayClick}
              onDayHoverAction={setHoverDay}
              onMarkBlackoutAction={() => void handleMarkBlackout()}
              onRemoveBlackoutAction={(id) => void removeBlackout(id)}
              onRemovePendingAction={removePendingRange}
            />
          </motion.div>

          <motion.div
            custom={2}
            variants={cardVariants}
            initial="hidden"
            animate="visible"
          >
            <BookingRulesCard
              minDuration={minDuration}
              onMinDurationChangeAction={setMinDuration}
              leadDays={leadDays}
              onLeadDaysChangeAction={setLeadDays}
            />
          </motion.div>

          {/* Bottom actions */}
          <motion.div
            custom={3}
            variants={cardVariants}
            initial="hidden"
            animate="visible"
            className="flex items-center justify-between pb-8"
          >
            <Button
              variant="outline"
              className="gap-2 rounded-sm h-10"
              onClick={() => setAdvancedOpen(true)}
            >
              <SettingsIcon size={18} />
              Go To Advance Setting
            </Button>
            <Button
              className="rounded-sm h-10 px-4 bg-[#f54900] hover:bg-[#d93e00] text-white"
              disabled={saving}
              onClick={() => void handleSave()}
            >
              {saving ? "Saving…" : "Save"}
            </Button>
          </motion.div>

          <EditBillboardDrawer
            billboardId={billboardId}
            open={advancedOpen}
            onOpenChange={setAdvancedOpen}
            onSaved={() => void load()}
            loadBillboard={fetchOwnerBillboard}
            saveBillboard={updateOwnerBillboard}
            title="Advanced settings"
            description="Edit this billboard's name, location, photos and documents. Changes save immediately without changing the review status."
          />
        </div>
      )}
    </div>
  );
}
