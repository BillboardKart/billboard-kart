"use client";

import {
  BadgeCheck,
  Building2,
  CalendarOff,
  Check,
  CheckCircle2,
  Clock3,
  IndianRupee,
  Lightbulb,
  Mail,
  MapPin,
  MessageSquare,
  Monitor,
  Navigation,
  Phone,
  Ruler,
  TriangleAlert,
  User,
  Wrench,
  X,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { AdminBackButton } from "@/components/admin/AdminBackButton";
import { AdminBillboardLocationMap } from "@/components/admin/AdminBillboardLocationMap";
import { AdminGate } from "@/components/admin/AdminGate";
import { AdminTopNav } from "@/components/admin/AdminTopNav";
import { EditBillboardDrawer } from "@/components/admin/EditBillboardDrawer";
import { FigmaEditIcon } from "@/components/admin/FigmaActionIcons";
import { RejectBillboardDialog } from "@/components/admin/RejectBillboardDialog";
import { BillboardGallery } from "@/components/billboard/BillboardGallery";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  approveBillboard,
  fetchAdminBillboard,
  rejectBillboard,
  type AdminBillboardDetail,
  type ComplianceChecklist,
} from "@/lib/admin-api";
import { cn } from "@/lib/utils";

const STATUS_LABEL: Record<string, string> = {
  pending_review: "Pending review",
  active: "Approved",
  rejected: "Rejected",
  draft: "Draft",
  inactive: "Inactive",
  suspended: "Suspended",
  archived: "Archived",
};

/** Title-bar status pill (Figma 291:1146 pending palette; same family as the queue pills). */
const STATUS_PILL: Record<string, string> = {
  pending_review: "bg-[#fef3c6] text-[#bb4d00]",
  active: "bg-[#dcfce7] text-[#008236]",
  rejected: "bg-[#ffe2e2] text-[#c10007]",
};

/** 291:828 cards: radius 16, padding 25, 1px border, soft shadow, 16px inner gap. */
const CARD_CLASS =
  "rounded-[16px] border border-border bg-card p-[25px] shadow-[0_1px_3px_rgba(0,0,0,0.1),0_1px_2px_-1px_rgba(0,0,0,0.1)]";

const REQUIRED_DOCUMENTS: Array<{ type: string; label: string }> = [
  { type: "municipal_license", label: "Municipal License" },
  { type: "noc", label: "NOC Certificate" },
  { type: "ownership_proof", label: "Ownership Proof" },
  { type: "structural_certificate", label: "Structural Certificate" },
];

type DocRow = {
  key: string;
  label: string;
  doc: AdminBillboardDetail["verificationDocuments"][number] | undefined;
};

function initialsFor(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "?"
  );
}

const AVATAR_COLORS = [
  "#f54900",
  "#0f766e",
  "#ca8a04",
  "#1e3a5f",
  "#7c2d12",
  "#365314",
];

function avatarColorFor(name: string): string {
  let hash = 0;
  for (const char of name) hash += char.charCodeAt(0);
  return AVATAR_COLORS[hash % AVATAR_COLORS.length] ?? "#f54900";
}

function formatMoney(value: number, currencyCode: string): string {
  const symbol = currencyCode === "INR" ? "₹" : `${currencyCode} `;
  return `${symbol}${value.toLocaleString("en-IN")}`;
}

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** YYYY-MM-DD -> "10 Mar 2999" (parts-based; no timezone shift). */
function formatDateOnly(iso: string): string {
  const [y = "", m = 1, d = 1] = iso.split("-").map(Number);
  return `${d} ${SHORT_MONTHS[m - 1] ?? ""} ${y}`.trim();
}

function isValidCoord(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    !(lat === 0 && lng === 0) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
  );
}

function formatCoordinates(lat: number, lng: number): string {
  const la = `${Math.abs(lat).toFixed(4)}° ${lat >= 0 ? "N" : "S"}`;
  const lo = `${Math.abs(lng).toFixed(4)}° ${lng >= 0 ? "E" : "W"}`;
  return `${la}, ${lo}`;
}

function SpecRow({
  icon: Icon,
  label,
  value,
  unavailable = false,
}: {
  icon?: LucideIcon;
  label: string;
  value: string;
  unavailable?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="flex min-w-0 items-center gap-2 text-sm leading-5 text-muted-foreground">
        {Icon && (
          <Icon
            className="size-4 shrink-0"
            aria-hidden="true"
            strokeWidth={1.75}
          />
        )}
        <span className="truncate">{label}</span>
      </span>
      <span
        className={cn(
          "shrink-0 text-sm leading-5",
          unavailable ? "text-muted-foreground" : "text-foreground",
        )}
      >
        {value}
      </span>
    </div>
  );
}

function CardHeading({
  title,
  subtitle,
}: {
  title: string;
  subtitle?: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <h2 className="text-base leading-6 text-foreground">{title}</h2>
      {subtitle && (
        <p className="text-sm leading-5 text-muted-foreground">{subtitle}</p>
      )}
    </div>
  );
}

function ChecklistItem({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label
      className={cn(
        "flex items-center gap-2 text-sm leading-5 text-foreground select-none",
        disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer",
      )}
    >
      <input
        type="checkbox"
        className="peer sr-only"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span
        aria-hidden="true"
        className={cn(
          "grid size-4 shrink-0 place-items-center rounded-[4px] border shadow-[0_1px_2px_rgba(0,0,0,0.05)] transition peer-focus-visible:ring-2 peer-focus-visible:ring-ring/40",
          checked
            ? "border-[#171717] bg-[#171717] text-white"
            : "border-border bg-background text-transparent",
        )}
      >
        <Check className="size-3.5" strokeWidth={3} />
      </span>
      {label}
    </label>
  );
}

export default function AdminBillboardClient({
  billboardId,
}: {
  billboardId: string;
}) {
  const router = useRouter();
  const [detail, setDetail] = useState<AdminBillboardDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [complianceNotes, setComplianceNotes] = useState("");
  const [checklist, setChecklist] = useState<ComplianceChecklist>({
    documentsVerified: false,
    dimensionsMatch: false,
    mapPinConfirmed: false,
  });

  // Load via the admin endpoint (all statuses) — the public resolver is
  // active-only and would 404 pending submissions.
  useEffect(() => {
    let cancelled = false;
    fetchAdminBillboard(billboardId)
      .then((data) => {
        if (!cancelled) setDetail(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoadError(
            err instanceof Error
              ? err.message
              : "Could not load this billboard.",
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [billboardId, refreshNonce]);

  const billboard = detail?.billboard ?? null;
  const owner = detail?.owner ?? null;
  const location = detail?.location ?? null;

  const photoCount = useMemo(() => {
    if (!billboard) return 0;
    const source =
      billboard.images && billboard.images.length > 0
        ? billboard.images
        : billboard.image?.trim()
          ? [{ url: billboard.image }]
          : [];
    return new Set(
      source.filter((img) => img.url?.trim()).map((img) => img.url),
    ).size;
  }, [billboard]);

  const lifecycleStatus = detail?.lifecycleStatus ?? "";
  const isPending = lifecycleStatus === "pending_review";
  const isEditable = isPending || lifecycleStatus === "active";
  const statusLabel = STATUS_LABEL[lifecycleStatus] ?? lifecycleStatus;

  const latitude = location?.latitude ?? billboard?.lat ?? 0;
  const longitude = location?.longitude ?? billboard?.lng ?? 0;
  const hasPin = isValidCoord(latitude, longitude);

  const cityState = location
    ? [location.cityName, location.stateRegion].filter(Boolean).join(", ")
    : (billboard?.city ?? "");
  const sublineParts = [
    cityState,
    location?.neighborhood ?? billboard?.neighborhood,
  ].filter(Boolean);
  const subline = sublineParts.join(" · ");

  const addressSubtitle = location
    ? [location.line1?.trim(), location.landmark?.trim(), location.cityName]
        .filter(Boolean)
        .join(", ")
    : "";

  const dimensions =
    billboard?.size?.trim() ||
    (detail?.edit.widthFt != null && detail.edit.heightFt != null
      ? `${detail.edit.widthFt} × ${detail.edit.heightFt} ft`
      : "");
  const formatTypeRaw =
    detail?.edit.attributes &&
    typeof detail.edit.attributes === "object" &&
    typeof (detail.edit.attributes as Record<string, unknown>).formatType ===
      "string"
      ? String((detail.edit.attributes as Record<string, unknown>).formatType)
      : "";
  const formatType = formatTypeRaw
    ? formatTypeRaw.charAt(0).toUpperCase() + formatTypeRaw.slice(1)
    : "";
  const leadTimeRaw =
    detail?.edit.attributes && typeof detail.edit.attributes === "object"
      ? Number((detail.edit.attributes as Record<string, unknown>).leadTimeDays)
      : NaN;
  const leadTimeDays =
    Number.isFinite(leadTimeRaw) && leadTimeRaw > 0
      ? Math.trunc(leadTimeRaw)
      : null;
  const allowedFileTypes = billboard?.designGuidelines?.allowedFileTypes ?? [];

  const documentRows: DocRow[] = useMemo(() => {
    if (!detail) return [];
    const byType = new Map<string, DocRow["doc"]>();
    for (const doc of detail.verificationDocuments) {
      if (!byType.has(doc.documentType)) byType.set(doc.documentType, doc);
    }
    const rows: DocRow[] = REQUIRED_DOCUMENTS.map(({ type, label }) => ({
      key: type,
      label,
      doc: byType.get(type),
    }));
    // Anything else the owner submitted (e.g. GST certificate) still shows.
    for (const doc of detail.verificationDocuments) {
      if (
        REQUIRED_DOCUMENTS.some(
          (required) => required.type === doc.documentType,
        )
      ) {
        continue;
      }
      rows.push({
        key: doc.id,
        label: doc.documentType
          .replace(/_/g, " ")
          .replace(/\b\w/g, (c) => c.toUpperCase()),
        doc,
      });
    }
    return rows;
  }, [detail]);

  const ownerName =
    owner?.fullName?.trim() || owner?.businessName?.trim() || "Owner";
  const ownerPhone =
    owner?.phone?.trim() || owner?.businessContactPhone?.trim() || "";

  function reviewNotesInput() {
    return {
      complianceNotes: complianceNotes.trim() || undefined,
      checklist,
    };
  }

  async function handleApprove() {
    if (!billboard) return;
    setBusy(true);
    setActionError(null);
    try {
      await approveBillboard(billboard.id, reviewNotesInput());
      router.push("/admin/listings");
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : "Could not approve this billboard.",
      );
      setBusy(false);
    }
  }

  async function handleReject(reason: string) {
    if (!billboard) return;
    setBusy(true);
    setActionError(null);
    try {
      await rejectBillboard(billboard.id, reason, reviewNotesInput());
      setRejectOpen(false);
      router.push("/admin/listings");
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Could not reject this billboard.",
      );
      setBusy(false);
    }
  }

  // Locked decision: there is no changes_requested state — "needs
  // changes" is a rejection with a reason via the reject endpoint.
  function handleRequestChanges() {
    setActionError(null);
    setRejectOpen(true);
  }

  const reviewedLine = detail?.reviewedAt
    ? `Reviewed by ${detail.reviewedByName?.trim() || "Admin"} · Admin`
    : isPending
      ? "Not reviewed yet"
      : statusLabel;

  const workflowButtonClass =
    "rounded-lg px-3 py-1.5 text-xs leading-4 text-foreground transition hover:bg-secondary";

  let footerActions: ReactNode = null;
  if (billboard) {
    footerActions = (
      <div className="flex flex-wrap items-center gap-3">
        {isEditable && (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => setEditOpen(true)}
            className="h-9 gap-2 rounded-md px-3 text-sm shadow-[0_1px_1px_rgba(0,0,0,0.05)]"
          >
            <FigmaEditIcon className="size-4" />
            Edit
          </Button>
        )}
        {isPending && (
          <>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={handleRequestChanges}
              className="h-9 gap-2 rounded-md px-3 text-sm shadow-[0_1px_1px_rgba(0,0,0,0.05)]"
            >
              <MessageSquare className="size-4" aria-hidden="true" />
              Request changes
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => setRejectOpen(true)}
              className="h-9 gap-2 rounded-md px-3 text-sm text-[#e7000b] shadow-[0_1px_1px_rgba(0,0,0,0.05)] hover:bg-[#ffe2e2] hover:text-[#e7000b]"
            >
              <X className="size-4" aria-hidden="true" />
              Reject
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={() => void handleApprove()}
              className="h-9 gap-2 rounded-md bg-[#f54900] px-3 text-sm text-white shadow-[0_1px_1px_rgba(0,0,0,0.05)] hover:bg-[#f54900]/90"
            >
              <Check className="size-4" aria-hidden="true" strokeWidth={2.5} />
              Approve
            </Button>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <AdminTopNav />

      <AdminGate>
        {/* Title bar (291:1137): border-b, px48, py16/17. */}
        <div className="border-b border-border bg-card">
          <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-4 sm:px-6 lg:px-12">
            <div className="flex min-w-0 items-center gap-4">
              <AdminBackButton />
              <div className="flex min-w-0 flex-col gap-1">
                <div className="flex items-center gap-3">
                  <h1 className="truncate text-sm leading-5 text-foreground">
                    {billboard?.name ?? "Billboard"}
                  </h1>
                  {billboard && (
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2 py-0.5 text-xs leading-4",
                        STATUS_PILL[lifecycleStatus] ??
                          "bg-[#f5f5f5] text-[#404040]",
                      )}
                    >
                      {statusLabel}
                    </span>
                  )}
                </div>
                {subline && (
                  <p className="flex items-center gap-1 text-sm leading-5 text-muted-foreground">
                    <MapPin
                      className="size-[14px] shrink-0"
                      aria-hidden="true"
                    />
                    <span className="truncate">{subline}</span>
                  </p>
                )}
              </div>
            </div>

            {billboard && (
              <nav
                aria-label="Review workflow"
                className="flex items-center gap-2"
              >
                <Link
                  href="/admin/listings?tab=queue"
                  aria-current={isPending ? "page" : undefined}
                  className={cn(
                    workflowButtonClass,
                    isPending && "bg-secondary font-medium",
                  )}
                >
                  Pending
                </Link>
                <button
                  type="button"
                  disabled={!isPending}
                  onClick={handleRequestChanges}
                  aria-current={
                    lifecycleStatus === "rejected" ? "page" : undefined
                  }
                  className={cn(
                    workflowButtonClass,
                    lifecycleStatus === "rejected" &&
                      "bg-secondary font-medium",
                    !isPending && "cursor-not-allowed opacity-50",
                  )}
                >
                  Changes
                </button>
                <Link
                  href="/admin/listings?tab=approved"
                  aria-current={
                    lifecycleStatus === "active" ? "page" : undefined
                  }
                  className={cn(
                    workflowButtonClass,
                    lifecycleStatus === "active" && "bg-secondary font-medium",
                  )}
                >
                  Approved
                </Link>
              </nav>
            )}
          </div>
        </div>

        <main className="mx-auto w-full max-w-[1440px] px-4 pt-8 pb-32 sm:px-6 lg:px-12">
          {loadError ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              <span className="flex items-center gap-2">
                <TriangleAlert
                  className="h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                {loadError}
              </span>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-lg border border-red-300 bg-background px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100"
              >
                Retry
              </button>
            </div>
          ) : !billboard || !detail ? (
            <p className="py-16 text-center text-sm text-muted-foreground">
              Loading billboard…
            </p>
          ) : (
            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              {/* Left column (291:900): gallery, location, specs + pricing. */}
              <div className="flex min-w-0 flex-col gap-6">
                <section aria-label="Photo gallery" className={CARD_CLASS}>
                  <div className="flex flex-col gap-4">
                    <CardHeading
                      title="Photo gallery"
                      subtitle={
                        photoCount === 1
                          ? "1 photo submitted by owner"
                          : `${photoCount} photos submitted by owner`
                      }
                    />
                    <BillboardGallery
                      variant="admin"
                      images={billboard.images}
                      fallbackUrl={billboard.image}
                      name={billboard.name}
                    />
                  </div>
                </section>

                <section aria-label="Location" className={CARD_CLASS}>
                  <div className="flex flex-col gap-4">
                    <CardHeading
                      title="Location"
                      subtitle={addressSubtitle || "Address not provided"}
                    />
                    {hasPin ? (
                      <div className="h-56 overflow-hidden rounded-[12px] bg-[#f5f5f5]">
                        <AdminBillboardLocationMap
                          latitude={latitude}
                          longitude={longitude}
                        />
                      </div>
                    ) : (
                      <div className="grid h-56 place-items-center rounded-[12px] bg-[#f5f5f5] text-sm text-muted-foreground">
                        <span className="flex flex-col items-center gap-2">
                          <MapPin className="size-8" aria-hidden="true" />
                          Map pin not provided for this listing.
                        </span>
                      </div>
                    )}
                    <p className="flex items-center gap-2 text-sm leading-5 text-muted-foreground">
                      <Navigation
                        className="size-4 shrink-0"
                        aria-hidden="true"
                      />
                      {hasPin ? (
                        location?.mapsLink ? (
                          <a
                            href={location.mapsLink}
                            target="_blank"
                            rel="noreferrer"
                            className="truncate hover:text-foreground hover:underline"
                          >
                            {formatCoordinates(latitude, longitude)}
                            {location.landmark
                              ? ` · Near ${location.landmark}`
                              : ""}
                          </a>
                        ) : (
                          <span className="truncate">
                            {formatCoordinates(latitude, longitude)}
                            {location?.landmark
                              ? ` · Near ${location.landmark}`
                              : ""}
                          </span>
                        )
                      ) : (
                        <span>Coordinates not provided</span>
                      )}
                    </p>
                  </div>
                </section>

                <div className="grid gap-6 sm:grid-cols-2">
                  <section aria-label="Specifications" className={CARD_CLASS}>
                    <div className="flex flex-col gap-4">
                      <CardHeading title="Specifications" />
                      <div className="flex flex-col gap-[11.5px]">
                        <SpecRow
                          icon={Ruler}
                          label="Dimensions"
                          value={dimensions || "Not provided"}
                          unavailable={!dimensions}
                        />
                        <SpecRow
                          icon={Monitor}
                          label="Type"
                          value={billboard.type || "Not provided"}
                          unavailable={!billboard.type}
                        />
                        <SpecRow
                          icon={Lightbulb}
                          label="Illumination"
                          value={
                            detail.edit.illumination
                              ? "Illuminated"
                              : "Not illuminated"
                          }
                        />
                      </div>
                    </div>
                  </section>

                  <section
                    aria-label="Pricing and availability"
                    className={CARD_CLASS}
                  >
                    <div className="flex flex-col gap-4">
                      <CardHeading title="Pricing & Availability" />
                      <div className="flex flex-col gap-[11.5px]">
                        <SpecRow
                          icon={IndianRupee}
                          label="Monthly price"
                          value={
                            billboard.monthlyPrice > 0
                              ? `${formatMoney(billboard.monthlyPrice, detail.currencyCode)}/mo`
                              : "Not provided"
                          }
                          unavailable={billboard.monthlyPrice <= 0}
                        />
                        <SpecRow
                          icon={Wrench}
                          label="Mounting fee"
                          value={
                            detail.edit.printingCost != null
                              ? formatMoney(
                                  detail.edit.printingCost,
                                  detail.currencyCode,
                                )
                              : "Not provided"
                          }
                          unavailable={detail.edit.printingCost == null}
                        />
                        <SpecRow
                          icon={Clock3}
                          label="Lead time"
                          value={
                            leadTimeDays != null
                              ? `${leadTimeDays} day${leadTimeDays === 1 ? "" : "s"} notice`
                              : "Not provided"
                          }
                          unavailable={leadTimeDays == null}
                        />
                        <SpecRow
                          icon={CalendarOff}
                          label="Blocked dates"
                          value={
                            detail.blackouts.length > 0
                              ? detail.blackouts
                                  .map(
                                    (b) =>
                                      `${formatDateOnly(b.startDate)} – ${formatDateOnly(b.endDate)}`,
                                  )
                                  .join(", ")
                              : "None"
                          }
                          unavailable={detail.blackouts.length === 0}
                        />
                      </div>
                    </div>
                  </section>
                </div>
              </div>

              {/* Right column (291:1006): owner, documents, media specs,
                  compliance notes, listing decision. */}
              <div className="flex min-w-0 flex-col gap-6">
                <section aria-label="Owner details" className={CARD_CLASS}>
                  <div className="flex flex-col gap-4">
                    <CardHeading title="Owner details" />
                    {owner ? (
                      <div className="flex flex-col gap-4">
                        <div className="flex items-center gap-3">
                          <Avatar className="size-12">
                            {owner.avatarUrl && (
                              <AvatarImage src={owner.avatarUrl} alt="" />
                            )}
                            <AvatarFallback
                              className="text-sm font-medium text-white"
                              style={{
                                backgroundColor: avatarColorFor(ownerName),
                              }}
                            >
                              {initialsFor(ownerName)}
                            </AvatarFallback>
                          </Avatar>
                          <div className="flex min-w-0 flex-col gap-[3.5px]">
                            <p className="truncate text-sm leading-5 text-foreground">
                              {ownerName}
                            </p>
                            {owner.status === "active" && (
                              <p className="flex items-center gap-1 text-xs leading-4 text-[#008236]">
                                <BadgeCheck
                                  className="size-[14px] shrink-0"
                                  aria-hidden="true"
                                />
                                Verified Owner
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="flex w-full flex-col gap-[7.5px] border-t border-border pt-[17px]">
                          {owner.businessName?.trim() && (
                            <p className="flex items-center gap-2 text-sm leading-5 text-muted-foreground">
                              <Building2
                                className="size-4 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="truncate">
                                {owner.businessName.trim()}
                              </span>
                            </p>
                          )}
                          <p className="flex items-center gap-2 text-sm leading-5 text-muted-foreground">
                            <Mail
                              className="size-4 shrink-0"
                              aria-hidden="true"
                            />
                            <a
                              href={`mailto:${owner.email}`}
                              className="truncate hover:text-foreground hover:underline"
                            >
                              {owner.email}
                            </a>
                          </p>
                          {ownerPhone && (
                            <p className="flex items-center gap-2 text-sm leading-5 text-muted-foreground">
                              <Phone
                                className="size-4 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="truncate">{ownerPhone}</span>
                            </p>
                          )}
                        </div>
                      </div>
                    ) : (
                      <p className="text-sm leading-5 text-muted-foreground">
                        Owner details unavailable.
                      </p>
                    )}
                  </div>
                </section>

                <section
                  aria-label="Verification documents"
                  className={CARD_CLASS}
                >
                  <div className="flex flex-col gap-4">
                    <CardHeading title="Verification documents" />
                    <ul className="flex flex-col gap-3">
                      {documentRows.map(({ key, label, doc }) => {
                        const hasFile = Boolean(doc?.fileUrl?.trim());
                        const status = doc?.status ?? "missing";
                        return (
                          <li
                            key={key}
                            className="flex items-center justify-between gap-3"
                          >
                            <span className="flex min-w-0 items-center gap-2 text-sm leading-5 text-foreground">
                              {hasFile && status === "approved" ? (
                                <CheckCircle2
                                  className="size-5 shrink-0 text-[#008236]"
                                  aria-hidden="true"
                                />
                              ) : hasFile && status === "pending" ? (
                                <Clock3
                                  className="size-5 shrink-0 text-[#b54708]"
                                  aria-hidden="true"
                                />
                              ) : (
                                <XCircle
                                  className="size-5 shrink-0 text-[#e7000b]"
                                  aria-hidden="true"
                                />
                              )}
                              <span className="truncate">
                                {label}
                                <span className="sr-only"> ({status})</span>
                              </span>
                            </span>
                            {hasFile ? (
                              <a
                                href={doc!.fileUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="shrink-0 text-xs leading-4 text-[#f54900] hover:underline"
                              >
                                View
                              </a>
                            ) : (
                              <span className="shrink-0 text-xs leading-4 text-[#e7000b]">
                                Missing
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </section>

                <section aria-label="Media specs" className={CARD_CLASS}>
                  <div className="flex flex-col gap-4">
                    <CardHeading title="Media specs" />
                    <div className="flex flex-col gap-3">
                      <SpecRow
                        label="Format type"
                        value={formatType || "Not provided"}
                        unavailable={!formatType}
                      />
                      <SpecRow
                        label="Size"
                        value={dimensions || "Not provided"}
                        unavailable={!dimensions}
                      />
                      {allowedFileTypes.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {allowedFileTypes.map((fileType) => (
                            <span
                              key={fileType}
                              className="rounded-full bg-[#f5f5f5] px-2 py-0.5 text-xs leading-4 text-foreground uppercase"
                            >
                              {fileType}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </section>

                <section aria-label="Compliance notes" className={CARD_CLASS}>
                  <div className="flex flex-col gap-4">
                    <CardHeading
                      title="Compliance notes"
                      subtitle="Internal remarks for the review team"
                    />
                    <div className="flex flex-col gap-3">
                      <Textarea
                        id="compliance-notes"
                        value={complianceNotes}
                        disabled={!isPending}
                        onChange={(event) =>
                          setComplianceNotes(event.target.value)
                        }
                        placeholder="Add remarks about compliance, document quality, or location accuracy..."
                        maxLength={2000}
                        aria-label="Compliance notes (internal remarks for the review team)"
                        className="h-24 min-h-24 field-sizing-fixed resize-none rounded-[6px] border-border bg-background px-3 py-2 text-sm leading-5 shadow-[0_1px_2px_rgba(0,0,0,0.05)]"
                      />
                      <div className="flex flex-col gap-2">
                        <ChecklistItem
                          label="All required documents verified"
                          checked={checklist.documentsVerified}
                          disabled={!isPending}
                          onChange={(value) =>
                            setChecklist((prev) => ({
                              ...prev,
                              documentsVerified: value,
                            }))
                          }
                        />
                        <ChecklistItem
                          label="Dimensions match submitted specs"
                          checked={checklist.dimensionsMatch}
                          disabled={!isPending}
                          onChange={(value) =>
                            setChecklist((prev) => ({
                              ...prev,
                              dimensionsMatch: value,
                            }))
                          }
                        />
                        <ChecklistItem
                          label="Map pin location confirmed"
                          checked={checklist.mapPinConfirmed}
                          disabled={!isPending}
                          onChange={(value) =>
                            setChecklist((prev) => ({
                              ...prev,
                              mapPinConfirmed: value,
                            }))
                          }
                        />
                      </div>
                    </div>
                  </div>
                </section>

                <section aria-label="Listing decision" className={CARD_CLASS}>
                  <div className="flex flex-col gap-4">
                    <div className="flex flex-col gap-1">
                      <h2 className="text-sm leading-6 font-semibold text-foreground">
                        Listing decision
                      </h2>
                      <p className="text-sm leading-5 text-muted-foreground">
                        {isPending
                          ? "Review the documents and compliance notes first."
                          : lifecycleStatus === "rejected" &&
                              detail.rejectionReason
                            ? `Rejected: ${detail.rejectionReason}`
                            : `Status: ${statusLabel}`}
                      </p>
                    </div>
                    {isPending && (
                      <div className="flex gap-3">
                        <Button
                          type="button"
                          variant="outline"
                          disabled={busy}
                          onClick={() => setRejectOpen(true)}
                          className="h-10 w-[185px] max-w-[45%] flex-none rounded-lg text-sm"
                        >
                          Decline
                        </Button>
                        <Button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleApprove()}
                          className="h-10 flex-1 rounded-lg bg-[#f54900] text-sm text-white hover:bg-[#f54900]/90"
                        >
                          Approve
                        </Button>
                      </div>
                    )}
                    {actionError && (
                      <p className="flex items-center gap-2 text-sm text-[#c10007]">
                        <TriangleAlert
                          className="h-4 w-4 shrink-0"
                          aria-hidden="true"
                        />
                        {actionError}
                      </p>
                    )}
                  </div>
                </section>
              </div>
            </div>
          )}

          {billboard && (
            <>
              <RejectBillboardDialog
                open={rejectOpen}
                onOpenChange={setRejectOpen}
                billboardName={billboard.name}
                pending={busy}
                onConfirm={handleReject}
              />
              <EditBillboardDrawer
                billboardId={billboard.id}
                open={editOpen}
                onOpenChange={setEditOpen}
                onSaved={() => setRefreshNonce((value) => value + 1)}
              />
            </>
          )}
        </main>

        {/* Sticky action bar (291:829): reviewer line + decision actions. */}
        {billboard && footerActions && (
          <footer className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card">
            <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-4 sm:px-6 lg:px-12">
              <p className="flex items-center gap-2 text-xs leading-4 text-muted-foreground">
                <User className="size-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{reviewedLine}</span>
              </p>
              {footerActions}
            </div>
          </footer>
        )}
      </AdminGate>
    </div>
  );
}
