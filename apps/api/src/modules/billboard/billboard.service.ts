// api/src/modules/billboard/billboard.service.ts
import {
  prisma,
  Prisma,
  BillboardLifecycleStatus,
  BillboardQuickStatus,
  BookingStatus,
  DocumentStatus,
  MediaFileType,
} from "@repo/database";
import type { User } from "@supabase/supabase-js";
import type {
  CreateBillboardRequest,
  CreateBillboardResponse,
  GetBillboardResponse,
  ListBillboardsQuery,
  BillboardListResponse,
  BillboardListItem,
  MediaSpecsData,
} from "@/src/modules/billboard/billboard.types";
import {
  uploadBillboardPhoto,
  uploadVerificationDoc,
  deleteStorageFiles,
} from "@/src/lib/storage";
import { deriveEffectiveStatus } from "@/src/modules/billboard/billboard.status";
import {
  isWithinCityBounds,
  resolveSupportedCity,
} from "@/src/modules/places/places.config";

// Helpers

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function generateUniqueSuffix(): string {
  return crypto.randomUUID().slice(0, 8);
}

function parseDecimal(value: string | undefined): Prisma.Decimal | undefined {
  if (!value?.trim()) return undefined;
  const cleaned = value.replace(/[₹,\s]/g, "");
  const num = Number.parseFloat(cleaned);
  return Number.isFinite(num) ? new Prisma.Decimal(num) : undefined;
}

function parseIntSafe(value: string | undefined): number | undefined {
  if (!value?.trim()) return undefined;
  const digits = value.replace(/[^0-9]/g, "");
  return digits.length > 0 ? Number.parseInt(digits, 10) : undefined;
}

function parseBool(value: string | undefined, fallback: boolean): boolean {
  if (!value) return fallback;
  return value.toLowerCase() === "true";
}

function toValidCoord(
  lat: number,
  lng: number,
): { lat: number; lng: number } | null {
  return Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
    ? { lat, lng }
    : null;
}

/**
 * Extracts coordinates from a Google Maps URL. Supports the common formats:
 *  - place URLs with data params: ...!3d<lat>!4d<lng>...
 *  - viewport center: .../@<lat>,<lng>,<zoom>...
 *  - coordinate query params: ?q=<lat>,<lng> / ?ll=<lat>,<lng> / ?query=<lat>,<lng>
 * Short links (goo.gl/maps, maps.app.goo.gl) cannot be resolved without a
 * redirect, so they return null and the city-centroid fallback applies.
 */
function parseMapsLinkCoords(
  mapsLink: string | undefined,
): { lat: number; lng: number } | null {
  const raw = mapsLink?.trim();
  if (!raw) return null;

  let url: URL | null = null;
  try {
    url = new URL(raw.startsWith("http") ? raw : `https://${raw}`);
  } catch {
    url = null;
  }

  // !3d<lat>!4d<lng> — exact place coordinates in Maps data params
  const dataMatch = raw.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (dataMatch) {
    const coord = toValidCoord(
      Number.parseFloat(dataMatch[1] ?? ""),
      Number.parseFloat(dataMatch[2] ?? ""),
    );
    if (coord) return coord;
  }

  // ?q= / ?ll= / ?query= / ?destination= carrying "lat,lng"
  if (url) {
    for (const key of ["q", "ll", "query", "destination"]) {
      const value = url.searchParams.get(key);
      if (!value) continue;
      const coordMatch = value.match(
        /^(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)$/,
      );
      if (!coordMatch) continue;
      const coord = toValidCoord(
        Number.parseFloat(coordMatch[1] ?? ""),
        Number.parseFloat(coordMatch[2] ?? ""),
      );
      if (coord) return coord;
    }
  }

  // @<lat>,<lng> — viewport center present in most place URLs
  const atMatch = raw.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  if (atMatch) {
    return toValidCoord(
      Number.parseFloat(atMatch[1] ?? ""),
      Number.parseFloat(atMatch[2] ?? ""),
    );
  }

  return null;
}

// Validation

interface ValidationResult {
  valid: true;
  billboardName: string;
  cityId: string;
  area: string;
  landmark: string;
  widthFt: Prisma.Decimal;
  heightFt: Prisma.Decimal;
  monthlyRate: Prisma.Decimal;
  latitude: number;
  longitude: number;
  googlePlaceId: string | null;
  formattedAddress: string | null;
  illumination: boolean;
  isAvailable: boolean;
  minBookingDuration: string;
  printingCost: Prisma.Decimal | undefined;
  dailyReach: number | undefined;
}

function validate(body: CreateBillboardRequest): ValidationResult {
  const errors: Record<string, string> = {};

  if (!body.billboardName?.trim()) errors.billboardName = "Required";
  if (!body.billboardTypeCode?.trim()) errors.billboardTypeCode = "Required";
  if (!body.cityId?.trim()) errors.cityId = "Required";
  if (!body.area?.trim()) errors.area = "Required";
  if (!body.landmark?.trim()) errors.landmark = "Required";

  const width = parseDecimal(body.widthFt);
  const height = parseDecimal(body.heightFt);
  const monthlyRate = parseDecimal(body.monthlyRate);
  const latitude = body.latitude?.trim()
    ? Number.parseFloat(body.latitude)
    : Number.NaN;
  const longitude = body.longitude?.trim()
    ? Number.parseFloat(body.longitude)
    : Number.NaN;

  if (!width) errors.widthFt = "Required and must be a valid number";
  if (!height) errors.heightFt = "Required and must be a valid number";
  if (!monthlyRate) errors.monthlyRate = "Required and must be a valid number";
  if (
    body.latitude?.trim() &&
    (!Number.isFinite(latitude) || latitude < -90 || latitude > 90)
  ) {
    errors.latitude = "Enter a valid latitude.";
  }
  if (
    body.longitude?.trim() &&
    (!Number.isFinite(longitude) || longitude < -180 || longitude > 180)
  ) {
    errors.longitude = "Enter a valid longitude.";
  }

  if (Object.keys(errors).length > 0) {
    throw new ValidationError(errors);
  }

  return {
    valid: true,
    billboardName: body.billboardName.trim(),
    cityId: body.cityId.trim(),
    area: body.area.trim(),
    landmark: body.landmark.trim(),
    widthFt: width!,
    heightFt: height!,
    monthlyRate: monthlyRate!,
    latitude,
    longitude,
    googlePlaceId: body.googlePlaceId?.trim()
      ? body.googlePlaceId.trim().slice(0, 512)
      : null,
    formattedAddress: body.formattedAddress?.trim()
      ? body.formattedAddress.trim().slice(0, 500)
      : null,
    illumination: parseBool(body.illumination, false),
    isAvailable: parseBool(body.isAvailable, true),
    minBookingDuration: body.minBookingDuration?.trim() || "1 month",
    printingCost: parseDecimal(body.printingCost),
    dailyReach: parseIntSafe(body.dailyReach),
  };
}

// Error Classes

export class ValidationError extends Error {
  constructor(public details: Record<string, string>) {
    super("Validation failed");
    this.name = "ValidationError";
  }
}

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}

export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConflictError";
  }
}

/** Booking statuses that hold inventory (mirror the booking_no_overlap constraint). */
export const ACTIVE_BOOKING_STATUSES = [
  BookingStatus.pending_payment,
  BookingStatus.pending_owner_approval,
  BookingStatus.confirmed,
  BookingStatus.live,
] as const;

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** Strict date-only parse: rejects malformed and overflow dates (Feb 30). */
function parseDateOnly(value: string): Date | null {
  if (!DATE_ONLY.test(value)) return null;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y!, m! - 1, d!));
  const valid =
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m! - 1 &&
    date.getUTCDate() === d;
  return valid ? date : null;
}

function dateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

// Service

export const billboardListSelect = {
  id: true,
  slug: true,
  name: true,
  description: true,
  sizeDisplay: true,
  widthFt: true,
  heightFt: true,
  lifecycleStatus: true,
  quickStatus: true,
  illumination: true,
  dailyReach: true,
  ratingAvg: true,
  ratingCount: true,
  minBookingDuration: true,
  visibilityLabel: true,
  createdAt: true,
  billboardType: {
    select: {
      id: true,
      name: true,
      code: true,
      category: { select: { name: true } },
    },
  },
  address: {
    select: {
      neighborhood: true,
      landmark: true,
      lat: true,
      lng: true,
      googlePlaceId: true,
      city: { select: { id: true, name: true } },
    },
  },
  media: {
    select: {
      id: true,
      fileUrl: true,
      isPrimary: true,
      sortOrder: true,
    },
    orderBy: { sortOrder: "asc" },
  },
  pricing: {
    where: { effectiveTo: null },
    select: { pricePerMonth: true, currencyCode: true },
  },
  bookingItems: {
    where: {
      status: { in: [...ACTIVE_BOOKING_STATUSES] },
    },
    select: {
      startDate: true,
      endDate: true,
      status: true,
    },
    orderBy: { startDate: "asc" },
  },
  // Owner-blocked ranges block inventory exactly like bookings: they are
  // merged into `bookings` below so availability + effectiveStatus treat
  // them uniformly (single server-side derivation point).
  blackouts: {
    select: {
      startDate: true,
      endDate: true,
    },
    orderBy: { startDate: "asc" },
  },
  billboardTags: {
    select: { tag: { select: { slug: true, label: true } } },
  },
  designGuidelines: {
    select: {
      resolution: true,
      aspectRatio: true,
      maxFileSizeMb: true,
      allowedFileTypes: true,
      notes: true,
    },
  },
} satisfies Prisma.BillboardSelect;

type BillboardRow = Prisma.BillboardGetPayload<{
  select: typeof billboardListSelect;
}>;

export function mapBillboardListItem(item: BillboardRow): BillboardListItem {
  return {
    id: item.id,
    slug: item.slug,
    name: item.name,
    description: item.description,
    sizeDisplay: item.sizeDisplay,
    widthFt: item.widthFt,
    heightFt: item.heightFt,
    lifecycleStatus: item.lifecycleStatus,
    quickStatus: item.quickStatus,
    effectiveStatus: deriveEffectiveStatus(item.quickStatus, [
      ...item.bookingItems,
      ...item.blackouts,
    ]),
    illumination: item.illumination,
    dailyReach: item.dailyReach,
    ratingAvg: item.ratingAvg,
    ratingCount: item.ratingCount,
    minBookingDuration: item.minBookingDuration,
    visibilityLabel: item.visibilityLabel,
    designGuidelines: item.designGuidelines
      ? {
          resolution: item.designGuidelines.resolution,
          aspectRatio: item.designGuidelines.aspectRatio,
          maxFileSizeMb: item.designGuidelines.maxFileSizeMb,
          allowedFileTypes: item.designGuidelines.allowedFileTypes,
          notes: item.designGuidelines.notes,
        }
      : null,
    billboardType: {
      id: item.billboardType.id,
      name: item.billboardType.name,
      code: item.billboardType.code,
      category: { name: item.billboardType.category.name },
    },
    address: {
      neighborhood: item.address.neighborhood,
      landmark: item.address.landmark,
      lat: item.address.lat,
      lng: item.address.lng,
      googlePlaceId: item.address.googlePlaceId,
      city: {
        id: item.address.city.id,
        name: item.address.city.name,
      },
    },
    media: item.media.map((m) => ({
      id: m.id,
      fileUrl: m.fileUrl,
      isPrimary: m.isPrimary,
      sortOrder: m.sortOrder,
    })),
    pricing: item.pricing.map((p) => ({
      pricePerMonth: p.pricePerMonth,
      currencyCode: p.currencyCode,
    })),
    tags: item.billboardTags.map((entry) => entry.tag),
    bookings: [
      ...item.bookingItems.map((b) => ({
        startDate: b.startDate.toISOString(),
        endDate: b.endDate.toISOString(),
        status: b.status as string,
      })),
      ...item.blackouts.map((b) => ({
        startDate: b.startDate.toISOString(),
        endDate: b.endDate.toISOString(),
        status: "blocked",
      })),
    ].sort((a, b) => a.startDate.localeCompare(b.startDate)),
    createdAt: item.createdAt.toISOString(),
  };
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class BillboardService {
  static async getBillboardTypes() {
    return prisma.billboardType.findMany({
      where: { isActive: true },
      select: { id: true, name: true, code: true },
      orderBy: { name: "asc" },
    });
  }

  /**
   * Creates a complete billboard listing in a single transaction.
   *
   * Strategy for efficiency and safety:
   * 1. Validate and lookup foreign keys BEFORE the transaction (fast-fail)
   * 2. Upload files to Supabase Storage BEFORE the transaction (external I/O)
   * 3. All DB writes in a single prisma.$transaction (atomic)
   * 4. Batch inserts via createMany (single query per table)
   * 5. If any DB step fails, cleanup uploaded files (best-effort)
   */
  static async createBillboard(
    authUser: User,
    token: string,
    body: CreateBillboardRequest,
    photos: File[],
    files: {
      municipalLicense?: File;
      proofOfOwnership?: File;
      nocCertificate?: File;
      structuralCertificate?: File;
      gstCertificate?: File;
    },
  ): Promise<CreateBillboardResponse> {
    //Validate
    const v = validate(body);

    // 2. Look up BillboardType (before transaction — fast fail)
    const billboardType = await prisma.billboardType.findFirst({
      where: {
        code: body.billboardTypeCode.trim(),
        isActive: true,
      },
      select: { id: true, name: true, code: true },
    });

    if (!billboardType) {
      throw new NotFoundError(
        `Billboard type "${body.billboardTypeCode}" not found or inactive.`,
      );
    }

    const cityRows = await prisma.$queryRaw<
      Array<{
        id: string;
        name: string;
        latitude: number | null;
        longitude: number | null;
      }>
    >`
      SELECT
        id::text AS id,
        name,
        ST_Y(centroid::geometry) AS latitude,
        ST_X(centroid::geometry) AS longitude
      FROM cities
      WHERE id = ${v.cityId}::uuid
        AND country_code = 'IN'
        AND lower(name) IN ('pune', 'mumbai', 'bombay')
      LIMIT 1;
    `;
    const city = cityRows[0];
    if (!city) {
      throw new ValidationError({ cityId: "Choose Pune or Bombay." });
    }
    // Place-linked submissions (wizard autocomplete) must carry real
    // Google coordinates inside the selected city — the legacy centroid /
    // maps-link fallbacks below must not silently substitute for them.
    // The selection itself was already city-validated by
    // POST /places/details; this bounds-checks the final coordinates
    // (which the owner may have refined by dragging the map pin).
    if (v.googlePlaceId) {
      if (!Number.isFinite(v.latitude) || !Number.isFinite(v.longitude)) {
        throw new ValidationError({
          latitude: "Select a location from the suggestions.",
        });
      }
      const supportedCity = resolveSupportedCity(city.name);
      if (
        supportedCity &&
        !isWithinCityBounds(supportedCity, v.latitude, v.longitude)
      ) {
        throw new ValidationError({
          area: "Selected location is outside the chosen city.",
        });
      }
    }
    // When the owner did not pin an exact location, prefer the coordinates
    // embedded in the Google Maps link they provided over the city centroid.
    const linkCoords = parseMapsLinkCoords(body.mapsLink);
    if (linkCoords) {
      if (!Number.isFinite(v.latitude)) v.latitude = linkCoords.lat;
      if (!Number.isFinite(v.longitude)) v.longitude = linkCoords.lng;
    }

    if (!Number.isFinite(v.latitude)) {
      if (city.latitude === null) {
        throw new ValidationError({
          latitude: "Pin the billboard location on the map.",
        });
      }
      v.latitude = city.latitude;
    }
    if (!Number.isFinite(v.longitude)) {
      if (city.longitude === null) {
        throw new ValidationError({
          longitude: "Pin the billboard location on the map.",
        });
      }
      v.longitude = city.longitude;
    }

    // Allocate the id before storage uploads so files can use their final owner path.
    const billboardId = crypto.randomUUID();

    // Upload photos to storage (before transaction — external I/O)
    const photoUploads: Array<{ url: string; path: string }> = [];

    try {
      for (const photo of photos) {
        const uploaded = await uploadBillboardPhoto(token, billboardId, photo);
        photoUploads.push(uploaded);
      }
    } catch (error) {
      // If any photo upload fails, clean up already-uploaded ones
      await deleteStorageFiles(
        token,
        photoUploads.map((p) => p.path),
      );
      throw error;
    }

    // Upload verification documents (before transaction)
    const docUploads: Array<{
      docType: string;
      url: string;
      path: string;
      file: File;
    }> = [];

    const docEntries: Array<[string, File | undefined]> = [
      ["municipal_license", files.municipalLicense],
      ["ownership_proof", files.proofOfOwnership],
      ["noc", files.nocCertificate],
      ["structural_certificate", files.structuralCertificate],
      ["gst_certificate", files.gstCertificate],
    ];

    try {
      for (const [docType, file] of docEntries) {
        if (!file) continue;
        const uploaded = await uploadVerificationDoc(
          token,
          authUser.id,
          docType,
          file,
        );
        docUploads.push({ docType, ...uploaded, file });
      }
    } catch (error) {
      // Clean up all uploaded files (photos + docs)
      const allPaths = [
        ...photoUploads.map((p) => p.path),
        ...docUploads.map((d) => d.path),
      ];
      await deleteStorageFiles(token, allPaths);
      throw error;
    }

    // Parse media specs
    let mediaSpecs: MediaSpecsData = {};
    if (body.mediaSpecs) {
      try {
        mediaSpecs = JSON.parse(body.mediaSpecs) as MediaSpecsData;
      } catch {
        // Ignore malformed JSON — media specs are optional
      }
    }

    //Single transaction: all DB writes
    try {
      const result = await prisma.$transaction(async (tx) => {
        // 6a. Create Address
        const address = await tx.address.create({
          data: {
            // line1 keeps the full Google formatted address when the
            // wizard autocomplete supplied one; neighborhood stays the
            // short locality label used by browse/search.
            line1: v.formattedAddress || v.area,
            neighborhood: v.area,
            landmark: v.landmark,
            cityId: v.cityId,
            lat: v.latitude,
            lng: v.longitude,
            mapsLink: body.mapsLink?.trim() || null,
            googlePlaceId: v.googlePlaceId,
          },
        });

        // Create Billboard
        const slug = `${slugify(v.billboardName)}-${generateUniqueSuffix()}`;
        // size_display is a GENERATED ALWAYS column in Postgres
        // (width_ft || '×' || height_ft || ' ft') — do not insert it.

        const billboard = await tx.billboard.create({
          data: {
            id: billboardId,
            ownerId: authUser.id,
            billboardTypeId: billboardType.id,
            addressId: address.id,
            name: v.billboardName,
            slug,
            description: body.visibilityNotes?.trim() || null,
            widthFt: v.widthFt,
            heightFt: v.heightFt,
            visibilityLabel: body.visibilityNotes?.trim() || null,
            dailyReach: v.dailyReach,
            // New submissions enter the admin review queue; they only
            // become advertiser-visible once an admin approves them.
            lifecycleStatus: BillboardLifecycleStatus.pending_review,
            quickStatus: v.isAvailable
              ? BillboardQuickStatus.available
              : BillboardQuickStatus.maintenance,
            attributes: mediaSpecs as Prisma.InputJsonValue,
            illumination: v.illumination,
            trafficSide: body.trafficSide?.trim() || null,
            facingDirection: body.facingDirection?.trim() || null,
            roadType: body.roadType?.trim() || null,
            peakHours: body.peakHours?.trim() || null,
            vehiclePedestrianMix: body.vehiclePedestrianMix?.trim() || null,
            minBookingDuration: v.minBookingDuration,
            printingCost: v.printingCost ?? null,
            propertyOwnerDetails: body.propertyOwnerDetails?.trim() || null,
          },
        });

        await tx.billboardPricing.create({
          data: {
            billboardId: billboard.id,
            currencyCode: "INR",
            pricePerMonth: v.monthlyRate,
          },
        });

        // Create BillboardMedia (batch — single query)
        if (photoUploads.length > 0) {
          await tx.billboardMedia.createMany({
            data: photoUploads.map((p, i) => ({
              billboardId: billboard.id,
              fileUrl: p.url,
              fileType: MediaFileType.image,
              isPrimary: i === 0,
              sortOrder: i,
            })),
          });
        }

        // Create BillboardDesignGuideline (if media specs provided)
        if (body.formatType || body.mediaSpecs) {
          const formatType =
            mediaSpecs.formatType ?? body.formatType ?? "static";
          const isDigital = formatType === "digital";

          const allowedFileTypes = isDigital
            ? (mediaSpecs.acceptedCreativeFormats ?? ["mp4", "jpeg", "png"])
            : (mediaSpecs.acceptedArtworkFormats ?? [
                "cdr",
                "jpeg",
                "png",
                "pdf",
              ]);

          const resolution = isDigital
            ? mediaSpecs.pixelWidth && mediaSpecs.pixelHeight
              ? `${mediaSpecs.pixelWidth}×${mediaSpecs.pixelHeight}`
              : null
            : mediaSpecs.minimumResolutionDpi
              ? `${mediaSpecs.minimumResolutionDpi} DPI`
              : null;

          const notes = [
            mediaSpecs.safeMarginBleed,
            isDigital
              ? `Connectivity: ${mediaSpecs.connectivityType ?? "N/A"}`
              : `Material: ${mediaSpecs.printMaterial ?? "N/A"}`,
          ]
            .filter(Boolean)
            .join(" | ");

          await tx.billboardDesignGuideline.create({
            data: {
              billboardId: billboard.id,
              resolution,
              aspectRatio: mediaSpecs.aspectRatio ?? null,
              maxFileSizeMb: Number.parseInt(
                mediaSpecs.maxFileSizeMb ?? "50",
                10,
              ),
              allowedFileTypes,
              notes: notes || null,
            },
          });
        }

        // Create VerificationDocuments (batch — single query)
        if (
          docUploads.length > 0 ||
          body.licenseNumber ||
          body.licenseExpiryDate
        ) {
          const docRecords: Prisma.VerificationDocumentCreateManyInput[] = [];

          // Municipal license (uploaded or has metadata)
          if (
            docUploads.find((d) => d.docType === "municipal_license") ||
            body.licenseNumber
          ) {
            const doc = docUploads.find(
              (d) => d.docType === "municipal_license",
            );
            docRecords.push({
              ownerId: authUser.id,
              billboardId: billboard.id,
              documentType: "municipal_license",
              documentNumber: body.licenseNumber?.trim() || null,
              fileUrl: doc?.url ?? "",
              status: doc ? DocumentStatus.pending : DocumentStatus.pending,
              expiresAt: body.licenseExpiryDate
                ? new Date(body.licenseExpiryDate)
                : null,
            });
          }

          // Other uploaded documents
          for (const doc of docUploads) {
            if (doc.docType === "municipal_license") continue; // already handled
            docRecords.push({
              ownerId: authUser.id,
              billboardId: billboard.id,
              documentType: doc.docType,
              fileUrl: doc.url,
              status: DocumentStatus.pending,
              expiresAt:
                doc.docType === "structural_certificate" &&
                body.structuralCertificateExpiry
                  ? new Date(body.structuralCertificateExpiry)
                  : null,
            });
          }

          if (docRecords.length > 0) {
            await tx.verificationDocument.createMany({ data: docRecords });
          }
        }

        // Update User with GST / business info (if provided)
        if (
          body.gstNumber ||
          body.businessAddress ||
          body.contactPersonName ||
          body.contactPhone ||
          body.contactEmail
        ) {
          await tx.user.update({
            where: { id: authUser.id },
            data: {
              gstNumber: body.gstNumber?.trim() || undefined,
              businessAddress: body.businessAddress?.trim() || undefined,
              businessContactName: body.contactPersonName?.trim() || undefined,
              businessContactPhone: body.contactPhone?.trim() || undefined,
              businessContactEmail: body.contactEmail?.trim() || undefined,
            },
          });
        }

        // Transaction returns only the id; the full read happens AFTER
        // (see below) so the tx connection never gets its parallel
        // multi-SELECT plan for relational queries
        return billboard.id;
      });

      // Fetch the complete billboard with relations — outside the
      // transaction (committed state). Inside a transaction, Prisma v7
      // dispatches the per-table sub-SELECTs of this relational read
      // concurrently on the single tx connection, overlapping
      // client.query() calls (deprecated in pg@9). The pooled
      // (non-transaction) path is the safe flow-control mechanism here.
      const complete = await prisma.billboard.findUniqueOrThrow({
        where: { id: result },
        select: {
          id: true,
          name: true,
          slug: true,
          lifecycleStatus: true,
          quickStatus: true,
          widthFt: true,
          heightFt: true,
          illumination: true,
          trafficSide: true,
          facingDirection: true,
          roadType: true,
          minBookingDuration: true,
          printingCost: true,
          address: {
            select: {
              id: true,
              neighborhood: true,
              landmark: true,
              lat: true,
              lng: true,
              googlePlaceId: true,
              city: { select: { id: true, name: true } },
            },
          },
          billboardType: { select: { id: true, name: true, code: true } },
          media: {
            select: {
              id: true,
              fileUrl: true,
              isPrimary: true,
              sortOrder: true,
            },
            orderBy: { sortOrder: "asc" },
          },
          pricing: {
            select: {
              id: true,
              pricePerMonth: true,
              currencyCode: true,
            },
          },
          verificationDocuments: {
            select: {
              id: true,
              documentType: true,
              documentNumber: true,
              status: true,
            },
          },
        },
      });

      return { success: true, billboard: complete };
    } catch (error) {
      // If transaction fails, clean up all uploaded files
      const allPaths = [
        ...photoUploads.map((p) => p.path),
        ...docUploads.map((d) => d.path),
      ];
      await deleteStorageFiles(token, allPaths);
      throw error;
    }
  }

  /**
   * Lists active billboards with offset pagination.
   *
   * Strategy for efficiency and scale:
   * 1. Single findMany query — Prisma eager-loads all relations (no N+1)
   * 2. findMany + count run as sequential plain awaits (no transaction):
   *    Prisma v7 splits relational queries into one SELECT per table and
   *    dispatches the sub-queries CONCURRENTLY when inside a transaction,
   *    which overlaps calls on pg's single transaction connection
   *    (deprecated in pg@9 and slow). Out here the pg Pool is the async
   *    flow-control mechanism — each query gets its own connection.
   *    A tiny read-after-read drift between findMany and count is
   *    acceptable for a public listing; we also save BEGIN/COMMIT
   *    round-trips on every request.
   * 3. Sorted by createdAt DESC — backed by the existing
   *    @@index([createdAt, id]) composite index on billboards
   * 4. Relations eagerly filtered server-side (active pricing only)
   * 5. Page size capped (<= 100) to bound payload size and query cost
   */
  static async listBillboards(
    query: ListBillboardsQuery,
  ): Promise<BillboardListResponse> {
    const page = Math.max(1, Number.parseInt(query.page ?? "1", 10) || 1);
    const limit = Math.min(
      100,
      Math.max(1, Number.parseInt(query.limit ?? "20", 10) || 20),
    );

    const where: Prisma.BillboardWhereInput = {
      deletedAt: null,
      lifecycleStatus: BillboardLifecycleStatus.active,
    };

    if (query.cityId) {
      where.address = { cityId: query.cityId };
    }

    if (
      query.quickStatus &&
      (
        Object.values(
          BillboardQuickStatus as Record<string, string>,
        ) as string[]
      ).includes(query.quickStatus)
    ) {
      where.quickStatus = query.quickStatus as BillboardQuickStatus;
    }

    if (query.search?.trim()) {
      const search = query.search.trim();
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        {
          address: { neighborhood: { contains: search, mode: "insensitive" } },
        },
      ];
    }

    const items = await prisma.billboard.findMany({
      where,
      select: billboardListSelect,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    });
    const total = await prisma.billboard.count({ where });

    const totalPages = Math.ceil(total / limit);

    return {
      success: true,
      data: items.map(mapBillboardListItem),
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNext: page < totalPages,
        hasPrev: page > 1,
      },
    };
  }

  /**
   * Lists all billboards owned by a user for the Owner Inventory page.
   * Unlike listBillboards, this includes every lifecycle status
   * (draft, pending_review, active, etc.) — owners must see their
   * full inventory, not just advertiser-visible listings.
   */
  static async listOwnerBillboards(ownerId: string) {
    const items = await prisma.billboard.findMany({
      where: { ownerId, deletedAt: null },
      select: {
        id: true,
        name: true,
        slug: true,
        lifecycleStatus: true,
        quickStatus: true,
        sizeDisplay: true,
        address: {
          select: {
            neighborhood: true,
            landmark: true,
            city: { select: { name: true, stateRegion: true } },
          },
        },
        media: {
          select: { fileUrl: true, isPrimary: true, sortOrder: true },
          orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
          take: 1,
        },
        pricing: {
          where: { effectiveTo: null },
          select: { pricePerMonth: true, currencyCode: true },
          take: 1,
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return {
      success: true,
      data: items.map((item) => ({
        id: item.id,
        name: item.name,
        slug: item.slug,
        lifecycleStatus: item.lifecycleStatus,
        quickStatus: item.quickStatus,
        sizeDisplay: item.sizeDisplay,
        city: item.address.city.name,
        stateRegion: item.address.city.stateRegion,
        area: item.address.neighborhood ?? item.address.landmark,
        imageUrl: item.media[0]?.fileUrl ?? null,
        pricePerMonth: item.pricing[0]?.pricePerMonth ?? null,
        currencyCode: item.pricing[0]?.currencyCode ?? "INR",
      })),
    };
  }

  /**
   * Fetches a single active billboard by its UUID or slug.
   * Non-uuid identifiers are matched against the slug column only
   * (Prisma would reject malformed input for the id column).
   */
  static async getBillboard(idOrSlug: string): Promise<GetBillboardResponse> {
    const value = idOrSlug.trim();

    const row = await prisma.billboard.findFirst({
      where: {
        deletedAt: null,
        lifecycleStatus: BillboardLifecycleStatus.active,
        OR: UUID_REGEX.test(value)
          ? [{ id: value }, { slug: { equals: value, mode: "insensitive" } }]
          : [{ slug: { equals: value, mode: "insensitive" } }],
      },
      select: billboardListSelect,
    });

    if (!row) {
      throw new NotFoundError("Billboard not found");
    }

    return {
      success: true,
      data: mapBillboardListItem(row),
    };
  }

  /** Throws NotFound unless the billboard exists and belongs to the owner. */
  static async assertOwnedBillboard(ownerId: string, billboardId: string) {
    const row = await prisma.billboard.findFirst({
      where: { id: billboardId, ownerId, deletedAt: null },
      select: { id: true },
    });
    if (!row) {
      throw new NotFoundError("Billboard not found");
    }
    return row;
  }

  static async listBlackouts(billboardId: string) {
    const rows = await prisma.billboardBlackout.findMany({
      where: { billboardId },
      select: { id: true, startDate: true, endDate: true, reason: true },
      orderBy: { startDate: "asc" },
    });
    return rows.map((r) => ({
      id: r.id,
      startDate: dateOnly(r.startDate),
      endDate: dateOnly(r.endDate),
      reason: r.reason,
    }));
  }

  /**
   * Blocks date ranges for one of the owner's billboards (direct/off-
   * platform booking), all-or-nothing in one transaction. Rejects past
   * ranges and ranges that overlap each other, an active booking, or an
   * existing blackout — existing bookings are never disturbed. The
   * billboard_blackout_no_overlap exclusion constraint is the backstop
   * for the blackout-vs-blackout race; new orders are checked against
   * blackouts in OrderService.createOrder.
   */
  static async createBlackouts(
    ownerId: string,
    billboardId: string,
    ranges: Array<{ startDate: string; endDate: string; reason?: string }>,
  ) {
    if (!ranges?.length) {
      throw new ValidationError({
        date: "At least one blocked date range is required.",
      });
    }

    const parsed = ranges.map((r) => {
      const start = parseDateOnly(r.startDate?.trim() ?? "");
      const end = parseDateOnly(r.endDate?.trim() ?? "");
      if (!start || !end) {
        throw new ValidationError({
          date: "Dates must be valid YYYY-MM-DD dates.",
        });
      }
      if (end < start) {
        throw new ValidationError({
          date: "End date must be on or after the start date.",
        });
      }
      return { start, end, reason: r.reason?.trim() || null };
    });

    // Past dates carry no information and can't be blocked (IST today,
    // matching the calendar-month derivation in billboard.status.ts).
    const istNow = new Date(Date.now() + 5.5 * 60 * 60_000);
    const todayIst = istNow.toISOString().slice(0, 10);
    if (parsed.some((r) => dateOnly(r.start) < todayIst)) {
      throw new ValidationError({
        date: "Cannot block dates in the past.",
      });
    }

    const sorted = [...parsed].sort(
      (a, b) => a.start.getTime() - b.start.getTime(),
    );
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i]!.start <= sorted[i - 1]!.end) {
        throw new ConflictError(
          "Blocked date ranges cannot overlap each other.",
        );
      }
    }

    await this.assertOwnedBillboard(ownerId, billboardId);

    const windowStart = sorted[0]!.start;
    const windowEnd = sorted[sorted.length - 1]!.end;
    const overlaps = (existing: Array<{ startDate: Date; endDate: Date }>) =>
      existing.some((b) =>
        parsed.some((r) => r.start <= b.endDate && b.startDate <= r.end),
      );

    const bookings = await prisma.bookingItem.findMany({
      where: {
        billboardId,
        status: { in: [...ACTIVE_BOOKING_STATUSES] },
        startDate: { lte: windowEnd },
        endDate: { gte: windowStart },
      },
      select: { startDate: true, endDate: true },
    });
    if (overlaps(bookings)) {
      throw new ConflictError(
        "These dates overlap an existing booking for this billboard.",
      );
    }

    const blackouts = await prisma.billboardBlackout.findMany({
      where: {
        billboardId,
        startDate: { lte: windowEnd },
        endDate: { gte: windowStart },
      },
      select: { startDate: true, endDate: true },
    });
    if (overlaps(blackouts)) {
      throw new ConflictError("These dates overlap an existing blocked range.");
    }

    try {
      const created = await prisma.$transaction((tx) =>
        tx.billboardBlackout.createManyAndReturn({
          data: parsed.map((r) => ({
            billboardId,
            startDate: r.start,
            endDate: r.end,
            reason: r.reason,
          })),
          select: { id: true, startDate: true, endDate: true, reason: true },
        }),
      );
      return created.map((c) => ({
        id: c.id,
        startDate: dateOnly(c.startDate),
        endDate: dateOnly(c.endDate),
        reason: c.reason,
      }));
    } catch (error) {
      const code =
        error instanceof Error && "code" in error
          ? (error as { code?: unknown }).code
          : undefined;
      if (
        code === "23P01" ||
        (error instanceof Error &&
          error.message.includes("billboard_blackout_no_overlap"))
      ) {
        throw new ConflictError(
          "These dates overlap an existing blocked range.",
        );
      }
      throw error;
    }
  }

  static async createBlackout(
    ownerId: string,
    billboardId: string,
    startDate: string,
    endDate: string,
    reason?: string,
  ) {
    const [created] = await this.createBlackouts(ownerId, billboardId, [
      { startDate, endDate, reason },
    ]);
    return created!;
  }

  static async deleteBlackout(
    ownerId: string,
    billboardId: string,
    blackoutId: string,
  ) {
    await this.assertOwnedBillboard(ownerId, billboardId);
    const deleted = await prisma.billboardBlackout.deleteMany({
      where: { id: blackoutId, billboardId },
    });
    if (deleted.count === 0) {
      throw new NotFoundError("Blocked dates not found");
    }
    return { id: blackoutId, deleted: true };
  }
}
