"use client";

import { useEffect, useState } from "react";
import { TriangleAlert, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  fetchAdminBillboard,
  updateBillboard,
  type AdminBillboardDetail,
} from "@/lib/admin-api";
import { cn } from "@/lib/utils";
import {
  FILE_SIZE_ERROR_MESSAGE,
  getFileSizeError,
} from "@/lib/file-validation";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "";

const DOC_FIELDS = [
  {
    key: "municipalLicense",
    label: "Municipal license",
    docType: "municipal_license",
  },
  {
    key: "proofOfOwnership",
    label: "Proof of ownership",
    docType: "ownership_proof",
  },
  { key: "nocCertificate", label: "NOC certificate", docType: "noc" },
  {
    key: "structuralCertificate",
    label: "Structural certificate",
    docType: "structural_certificate",
  },
  {
    key: "gstCertificate",
    label: "GST certificate",
    docType: "gst_certificate",
  },
] as const;

type DocFieldKey = (typeof DOC_FIELDS)[number]["key"];

const CITY_LABELS: Record<string, string> = {
  pune: "Pune",
  mumbai: "Bombay",
  bombay: "Bombay",
};

type CityOption = { id: string; label: string };
type TypeOption = { id: string; name: string; code: string };

const selectClass =
  "h-9 w-full appearance-none rounded-lg border border-[#e5e5e5] bg-white px-3 text-sm text-[#0a0a0a] outline-none focus:border-[#f54900]";

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="border-t border-border pt-5 first:border-t-0 first:pt-0">
      <h3 className="mb-3 text-sm font-semibold text-foreground">{title}</h3>
      {children}
    </section>
  );
}

/**
 * Admin edit drawer (PATCH /admin/billboards/:id). Prefilled from the
 * admin detail endpoint; covers details, location, pricing/availability,
 * photos (remove/add), media specs, and verification documents
 * (replace). Status is unchanged by a save — the API enforces that.
 */
export function EditBillboardDrawer({
  billboardId,
  open,
  onOpenChange,
  onSaved,
  loadBillboard = fetchAdminBillboard,
  saveBillboard = updateBillboard,
  title = "Edit billboard",
  description = "Changes save immediately without changing the review status. Meaningful edits to a live billboard notify the owner.",
}: {
  billboardId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: () => void;
  /** Injected for owner reuse; defaults to the admin endpoints. */
  loadBillboard?: (id: string) => Promise<AdminBillboardDetail>;
  saveBillboard?: (id: string, formData: FormData) => Promise<void>;
  title?: string;
  description?: string;
}) {
  const [detail, setDetail] = useState<AdminBillboardDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [cities, setCities] = useState<CityOption[]>([]);
  const [types, setTypes] = useState<TypeOption[]>([]);

  const [fields, setFields] = useState<Record<string, string>>({});
  const [illumination, setIllumination] = useState("Yes");
  const [isAvailable, setIsAvailable] = useState(true);
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const [newPhotos, setNewPhotos] = useState<File[]>([]);
  const [docFiles, setDocFiles] = useState<Partial<Record<DocFieldKey, File>>>(
    {},
  );
  const [photoSizeError, setPhotoSizeError] = useState("");
  const [docSizeError, setDocSizeError] = useState("");

  const setField = (key: string, value: string) =>
    setFields((prev) => ({ ...prev, [key]: value }));

  useEffect(() => {
    if (!open || !billboardId) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setError(null);
    setRemovedIds([]);
    setNewPhotos([]);
    setDocFiles({});
    setPhotoSizeError("");
    setDocSizeError("");

    loadBillboard(billboardId)
      .then((data) => {
        if (cancelled) return;
        setDetail(data);
        const { billboard, edit } = data;
        const municipal = data.verificationDocuments.find(
          (d) => d.documentType === "municipal_license",
        );
        const structural = data.verificationDocuments.find(
          (d) => d.documentType === "structural_certificate",
        );
        const attributes =
          edit.attributes && typeof edit.attributes === "object"
            ? (edit.attributes as Record<string, unknown>)
            : {};
        setFields({
          name: billboard.name,
          description: billboard.visibilityLabel ?? "",
          billboardTypeCode: edit.billboardTypeCode,
          cityId: edit.cityId,
          area: edit.area,
          landmark: edit.landmark,
          mapsLink: edit.mapsLink,
          latitude: edit.latitude ? String(edit.latitude) : "",
          longitude: edit.longitude ? String(edit.longitude) : "",
          widthFt: edit.widthFt != null ? String(edit.widthFt) : "",
          heightFt: edit.heightFt != null ? String(edit.heightFt) : "",
          trafficSide: edit.trafficSide,
          facingDirection: edit.facingDirection,
          roadType: edit.roadType,
          peakHours: edit.peakHours,
          vehiclePedestrianMix: edit.vehiclePedestrianMix,
          dailyReach: edit.dailyReach != null ? String(edit.dailyReach) : "",
          monthlyRate: billboard.monthlyPrice
            ? String(billboard.monthlyPrice)
            : "",
          minBookingDuration: edit.minBookingDuration,
          printingCost:
            edit.printingCost != null ? String(edit.printingCost) : "",
          propertyOwnerDetails: edit.propertyOwnerDetails,
          formatType:
            typeof attributes.formatType === "string"
              ? attributes.formatType
              : "static",
          resolution: edit.designGuidelines?.resolution ?? "",
          aspectRatio: edit.designGuidelines?.aspectRatio ?? "",
          maxFileSizeMb: edit.designGuidelines
            ? String(edit.designGuidelines.maxFileSizeMb)
            : "50",
          allowedFileTypes:
            edit.designGuidelines?.allowedFileTypes.join(", ") ?? "",
          designGuidelineNotes: edit.designGuidelines?.notes ?? "",
          licenseNumber: municipal?.documentNumber ?? "",
          licenseExpiryDate: municipal?.expiresAt?.slice(0, 10) ?? "",
          structuralCertificateExpiry:
            structural?.expiresAt?.slice(0, 10) ?? "",
        });
        setIllumination(edit.illumination ? "Yes" : "No");
        setIsAvailable(edit.isAvailable);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoadError(
            err instanceof Error
              ? err.message
              : "Could not load this billboard.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    // Lookup options (same public endpoints the owner wizard uses).
    fetch(`${API_URL}/api/v1/billboards/types`, { credentials: "include" })
      .then((r) => r.json())
      .then((rows: TypeOption[]) => {
        if (!cancelled) setTypes(rows);
      })
      .catch(() => undefined);
    fetch(`${API_URL}/api/v1/cities?scope=billboard`, {
      credentials: "include",
    })
      .then((r) => r.json())
      .then((rows: Array<{ id: string; name: string }>) => {
        if (!cancelled) {
          setCities(
            rows.map((city) => ({
              id: city.id,
              label: CITY_LABELS[city.name.toLowerCase()] ?? city.name,
            })),
          );
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [open, billboardId, loadBillboard]);

  const toggleRemoved = (id: string) =>
    setRemovedIds((prev) =>
      prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id],
    );

  async function handleSubmit() {
    if (!detail || !billboardId) return;
    if (!fields.name?.trim()) return setError("Billboard name is required.");
    if (!fields.widthFt?.trim() || !fields.heightFt?.trim())
      return setError("Width and height are required.");
    if (!fields.monthlyRate?.trim())
      return setError("Monthly rate is required.");

    const data = {
      name: fields.name,
      description: fields.description ?? "",
      billboardTypeCode: fields.billboardTypeCode ?? "",
      cityId: fields.cityId ?? "",
      area: fields.area ?? "",
      landmark: fields.landmark ?? "",
      mapsLink: fields.mapsLink ?? "",
      latitude: fields.latitude ?? "",
      longitude: fields.longitude ?? "",
      widthFt: fields.widthFt,
      heightFt: fields.heightFt,
      illumination: illumination === "Yes",
      trafficSide: fields.trafficSide ?? "",
      facingDirection: fields.facingDirection ?? "",
      roadType: fields.roadType ?? "",
      peakHours: fields.peakHours ?? "",
      vehiclePedestrianMix: fields.vehiclePedestrianMix ?? "",
      dailyReach: fields.dailyReach ?? "",
      monthlyRate: fields.monthlyRate,
      minBookingDuration: fields.minBookingDuration ?? "",
      printingCost: fields.printingCost ?? "",
      isAvailable,
      propertyOwnerDetails: fields.propertyOwnerDetails ?? "",
      formatType: fields.formatType ?? "static",
      resolution: fields.resolution ?? "",
      aspectRatio: fields.aspectRatio ?? "",
      maxFileSizeMb: fields.maxFileSizeMb ?? "",
      allowedFileTypes: fields.allowedFileTypes ?? "",
      designGuidelineNotes: fields.designGuidelineNotes ?? "",
      licenseNumber: fields.licenseNumber ?? "",
      licenseExpiryDate: fields.licenseExpiryDate ?? "",
      structuralCertificateExpiry: fields.structuralCertificateExpiry ?? "",
    };

    const formData = new FormData();
    formData.append("data", JSON.stringify(data));
    formData.append("removedMediaIds", JSON.stringify(removedIds));
    for (const photo of newPhotos) formData.append("photos", photo);
    for (const docField of DOC_FIELDS) {
      const file = docFiles[docField.key];
      if (file) formData.append(docField.key, file);
    }

    setBusy(true);
    setError(null);
    try {
      await saveBillboard(billboardId, formData);
      onOpenChange(false);
      onSaved?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not save these changes.",
      );
    } finally {
      setBusy(false);
    }
  }

  const images = detail?.billboard.images ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        {loading ? (
          <p className="py-10 text-sm text-muted-foreground">Loading…</p>
        ) : loadError ? (
          <p className="flex items-center gap-2 py-6 text-sm text-[#c10007]">
            <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
            {loadError}
          </p>
        ) : detail ? (
          <div className="flex flex-col gap-6">
            <Section title="Billboard details">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <Label htmlFor="edit-name">Billboard name</Label>
                  <Input
                    id="edit-name"
                    value={fields.name ?? ""}
                    onChange={(e) => setField("name", e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <Label htmlFor="edit-description">
                    Description / visibility notes
                  </Label>
                  <Textarea
                    id="edit-description"
                    rows={3}
                    value={fields.description ?? ""}
                    onChange={(e) => setField("description", e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-type">Billboard type</Label>
                  <select
                    id="edit-type"
                    className={selectClass}
                    value={fields.billboardTypeCode ?? ""}
                    onChange={(e) =>
                      setField("billboardTypeCode", e.target.value)
                    }
                  >
                    {types.map((type) => (
                      <option key={type.id} value={type.code}>
                        {type.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-illumination">Illumination</Label>
                  <select
                    id="edit-illumination"
                    className={selectClass}
                    value={illumination}
                    onChange={(e) => setIllumination(e.target.value)}
                  >
                    <option value="Yes">Yes</option>
                    <option value="No">No</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-width">Width (ft)</Label>
                  <Input
                    id="edit-width"
                    inputMode="decimal"
                    value={fields.widthFt ?? ""}
                    onChange={(e) => setField("widthFt", e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-height">Height (ft)</Label>
                  <Input
                    id="edit-height"
                    inputMode="decimal"
                    value={fields.heightFt ?? ""}
                    onChange={(e) => setField("heightFt", e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-traffic-side">Traffic side</Label>
                  <select
                    id="edit-traffic-side"
                    className={selectClass}
                    value={fields.trafficSide ?? ""}
                    onChange={(e) => setField("trafficSide", e.target.value)}
                  >
                    <option value="">Select</option>
                    <option value="Left">Left</option>
                    <option value="Right">Right</option>
                    <option value="Not Applicable">Not Applicable</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-facing">Facing direction</Label>
                  <Input
                    id="edit-facing"
                    value={fields.facingDirection ?? ""}
                    onChange={(e) =>
                      setField("facingDirection", e.target.value)
                    }
                    placeholder="e.g. North"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-road-type">Road type</Label>
                  <Input
                    id="edit-road-type"
                    value={fields.roadType ?? ""}
                    onChange={(e) => setField("roadType", e.target.value)}
                    placeholder="e.g. Highway"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-peak">Peak hours</Label>
                  <Input
                    id="edit-peak"
                    value={fields.peakHours ?? ""}
                    onChange={(e) => setField("peakHours", e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-daily">Daily reach</Label>
                  <Input
                    id="edit-daily"
                    inputMode="numeric"
                    value={fields.dailyReach ?? ""}
                    onChange={(e) => setField("dailyReach", e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-mix">Vehicle / pedestrian mix</Label>
                  <Input
                    id="edit-mix"
                    value={fields.vehiclePedestrianMix ?? ""}
                    onChange={(e) =>
                      setField("vehiclePedestrianMix", e.target.value)
                    }
                  />
                </div>
              </div>
            </Section>

            <Section title="Location">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-city">City</Label>
                  <select
                    id="edit-city"
                    className={selectClass}
                    value={fields.cityId ?? ""}
                    onChange={(e) => setField("cityId", e.target.value)}
                  >
                    {cities.map((city) => (
                      <option key={city.id} value={city.id}>
                        {city.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-area">Area / locality</Label>
                  <Input
                    id="edit-area"
                    value={fields.area ?? ""}
                    onChange={(e) => setField("area", e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <Label htmlFor="edit-landmark">Landmark</Label>
                  <Input
                    id="edit-landmark"
                    value={fields.landmark ?? ""}
                    onChange={(e) => setField("landmark", e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <Label htmlFor="edit-maps">Google Maps link</Label>
                  <Input
                    id="edit-maps"
                    value={fields.mapsLink ?? ""}
                    onChange={(e) => setField("mapsLink", e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-lat">Latitude</Label>
                  <Input
                    id="edit-lat"
                    inputMode="decimal"
                    value={fields.latitude ?? ""}
                    onChange={(e) => setField("latitude", e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-lng">Longitude</Label>
                  <Input
                    id="edit-lng"
                    inputMode="decimal"
                    value={fields.longitude ?? ""}
                    onChange={(e) => setField("longitude", e.target.value)}
                  />
                </div>
              </div>
            </Section>

            <Section title="Pricing and availability">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-rate">Monthly rate (₹)</Label>
                  <Input
                    id="edit-rate"
                    inputMode="decimal"
                    value={fields.monthlyRate ?? ""}
                    onChange={(e) => setField("monthlyRate", e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-printing">Printing cost (₹)</Label>
                  <Input
                    id="edit-printing"
                    inputMode="decimal"
                    value={fields.printingCost ?? ""}
                    onChange={(e) => setField("printingCost", e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-duration">
                    Minimum booking duration
                  </Label>
                  <Input
                    id="edit-duration"
                    value={fields.minBookingDuration ?? ""}
                    onChange={(e) =>
                      setField("minBookingDuration", e.target.value)
                    }
                  />
                </div>
                <div className="flex items-end gap-2 pb-1">
                  <input
                    id="edit-available"
                    type="checkbox"
                    checked={isAvailable}
                    onChange={(e) => setIsAvailable(e.target.checked)}
                    className="h-4 w-4 accent-[#f54900]"
                  />
                  <Label htmlFor="edit-available">Available for booking</Label>
                </div>
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <Label htmlFor="edit-property-owner">
                    Property owner details
                  </Label>
                  <Textarea
                    id="edit-property-owner"
                    rows={2}
                    value={fields.propertyOwnerDetails ?? ""}
                    onChange={(e) =>
                      setField("propertyOwnerDetails", e.target.value)
                    }
                  />
                </div>
              </div>
            </Section>

            <Section title="Photos">
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                {images.map((image) => {
                  const removed = image.id
                    ? removedIds.includes(image.id)
                    : false;
                  return (
                    <figure key={image.id ?? image.url} className="relative">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={image.url}
                        alt="Billboard photo"
                        className={cn(
                          "aspect-[4/3] w-full rounded-lg border border-border object-cover",
                          removed && "opacity-35 ring-2 ring-red-500",
                        )}
                      />
                      {image.id && (
                        <button
                          type="button"
                          onClick={() => toggleRemoved(image.id as string)}
                          aria-label={
                            removed ? "Restore photo" : "Remove photo"
                          }
                          className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-full bg-black/60 text-white transition hover:bg-black/80"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                      <figcaption className="mt-1 text-center text-xs text-muted-foreground">
                        {removed
                          ? "Will be removed"
                          : image.isPrimary
                            ? "Primary"
                            : ""}
                      </figcaption>
                    </figure>
                  );
                })}
              </div>
              <div className="mt-3 flex flex-col gap-1.5">
                <Label htmlFor="edit-new-photos">Add photos</Label>
                <Input
                  id="edit-new-photos"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={(e) => {
                    const selected = Array.from(e.target.files ?? []);
                    const valid = selected.filter(
                      (file) => !getFileSizeError(file),
                    );
                    setPhotoSizeError(
                      valid.length < selected.length
                        ? FILE_SIZE_ERROR_MESSAGE
                        : "",
                    );
                    setNewPhotos(valid);
                    e.currentTarget.value = "";
                  }}
                />
                {photoSizeError && (
                  <p role="alert" className="text-xs text-red-600">
                    {photoSizeError}
                  </p>
                )}
                {newPhotos.length > 0 && (
                  <p className="text-xs text-muted-foreground">
                    {newPhotos.length} new photo
                    {newPhotos.length === 1 ? "" : "s"} selected
                  </p>
                )}
              </div>
            </Section>

            <Section title="Media specs">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-format">Format type</Label>
                  <select
                    id="edit-format"
                    className={selectClass}
                    value={fields.formatType ?? "static"}
                    onChange={(e) => setField("formatType", e.target.value)}
                  >
                    <option value="static">Static</option>
                    <option value="digital">Digital</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-resolution">Resolution</Label>
                  <Input
                    id="edit-resolution"
                    value={fields.resolution ?? ""}
                    onChange={(e) => setField("resolution", e.target.value)}
                    placeholder="e.g. 300 DPI or 1920×1080"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-aspect">Aspect ratio</Label>
                  <Input
                    id="edit-aspect"
                    value={fields.aspectRatio ?? ""}
                    onChange={(e) => setField("aspectRatio", e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-max-size">Max file size (MB)</Label>
                  <Input
                    id="edit-max-size"
                    inputMode="numeric"
                    value={fields.maxFileSizeMb ?? ""}
                    onChange={(e) => setField("maxFileSizeMb", e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <Label htmlFor="edit-allowed">
                    Allowed file types (comma separated)
                  </Label>
                  <Input
                    id="edit-allowed"
                    value={fields.allowedFileTypes ?? ""}
                    onChange={(e) =>
                      setField("allowedFileTypes", e.target.value)
                    }
                  />
                </div>
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <Label htmlFor="edit-notes">Guideline notes</Label>
                  <Textarea
                    id="edit-notes"
                    rows={2}
                    value={fields.designGuidelineNotes ?? ""}
                    onChange={(e) =>
                      setField("designGuidelineNotes", e.target.value)
                    }
                  />
                </div>
              </div>
            </Section>

            <Section title="Verification documents">
              {detail.verificationDocuments.length > 0 && (
                <ul className="mb-4 divide-y divide-border rounded-lg border border-border">
                  {detail.verificationDocuments.map((doc) => (
                    <li
                      key={doc.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
                    >
                      <span className="text-foreground">
                        {doc.documentType}
                      </span>
                      <span className="text-muted-foreground capitalize">
                        {doc.status}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-license-number">License number</Label>
                  <Input
                    id="edit-license-number"
                    value={fields.licenseNumber ?? ""}
                    onChange={(e) => setField("licenseNumber", e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-license-expiry">License expiry</Label>
                  <Input
                    id="edit-license-expiry"
                    type="date"
                    value={fields.licenseExpiryDate ?? ""}
                    onChange={(e) =>
                      setField("licenseExpiryDate", e.target.value)
                    }
                  />
                </div>
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <Label htmlFor="edit-structural-expiry">
                    Structural certificate expiry
                  </Label>
                  <Input
                    id="edit-structural-expiry"
                    type="date"
                    value={fields.structuralCertificateExpiry ?? ""}
                    onChange={(e) =>
                      setField("structuralCertificateExpiry", e.target.value)
                    }
                  />
                </div>
                {DOC_FIELDS.map((docField) => (
                  <div key={docField.key} className="flex flex-col gap-1.5">
                    <Label htmlFor={`edit-doc-${docField.key}`}>
                      Replace {docField.label.toLowerCase()}
                    </Label>
                    <Input
                      id={`edit-doc-${docField.key}`}
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.currentTarget.value = "";
                        if (!file) return;
                        if (getFileSizeError(file)) {
                          setDocSizeError(FILE_SIZE_ERROR_MESSAGE);
                          return;
                        }
                        setDocSizeError("");
                        setDocFiles((prev) => ({
                          ...prev,
                          [docField.key]: file,
                        }));
                      }}
                    />
                  </div>
                ))}
              </div>
              {docSizeError && (
                <p role="alert" className="mt-2 text-xs text-red-600">
                  {docSizeError}
                </p>
              )}
              <p className="mt-2 text-xs text-muted-foreground">
                Replacing a document resets it to pending verification.
              </p>
            </Section>

            {error && (
              <p className="flex items-center gap-2 text-sm text-[#c10007]">
                <TriangleAlert
                  className="h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                {error}
              </p>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={busy}
                onClick={() => void handleSubmit()}
                className="bg-[#f54900] text-white hover:bg-[#dc4200]"
              >
                {busy ? "Saving…" : "Save changes"}
              </Button>
            </DialogFooter>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
