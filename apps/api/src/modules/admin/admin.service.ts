// api/src/modules/admin/admin.service.ts
import {
  prisma,
  Prisma,
  BillboardLifecycleStatus,
  BillboardQuickStatus,
  MediaFileType,
  BookingStatus,
  DocumentStatus,
  PaymentStatus,
  PayoutStatus,
  TransactionType,
} from "@repo/database";
import {
  billboardListSelect,
  mapBillboardListItem,
} from "@/src/modules/billboard/billboard.service";
import {
  deleteStorageFiles,
  uploadBillboardPhoto,
  uploadVerificationDoc,
} from "@/src/lib/storage";
import {
  ADMIN_STATS_RANGE_DAYS,
  type AdminDashboardStats,
  type AdminStatsRange,
  type ReviewQueueItem,
  type ReviewQueueResponse,
  type ReviewQueueSort,
  type ReviewQueueTab,
  type EditBillboardInput,
  type ComplianceChecklist,
} from "@/src/modules/admin/admin.types";

/**
 * Dashboard metric definitions (291:201). Every metric is filtered to
 * records created in the selected range — commission uses paidAt, since
 * that is when the fee was actually earned:
 * - pendingListings:  billboards in pending_review
 * - activeListings:   billboards in active
 * - bookingRequests:  booking items excluding cancelled/rejected
 * - disputedBookings: booking items in disputed
 * - pendingPayouts:   payouts scheduled or processing
 * - commissionEarned: sum of platformFeeAmount on paid payouts
 * - refundVolume:     sum of refund transactions (captured/refunded)
 * - contentIssues:    rejected verification documents (closest real
 *                     source; there is no SEO/content flag field)
 * Money is summed as stored (rows carry their own currencyCode); the
 * web client formats the totals as ₹ per product decision.
 */
export class AdminStatsService {
  static async getDashboardStats(
    range: AdminStatsRange,
  ): Promise<AdminDashboardStats> {
    const days = ADMIN_STATS_RANGE_DAYS[range];
    const since = new Date(Date.now() - days * 86_400_000);
    const createdInRange = { gte: since };

    const [
      pendingListings,
      activeListings,
      bookingRequests,
      disputedBookings,
      pendingPayouts,
      commission,
      refunds,
      contentIssues,
    ] = await Promise.all([
      prisma.billboard.count({
        where: {
          deletedAt: null,
          lifecycleStatus: BillboardLifecycleStatus.pending_review,
          createdAt: createdInRange,
        },
      }),
      prisma.billboard.count({
        where: {
          deletedAt: null,
          lifecycleStatus: BillboardLifecycleStatus.active,
          createdAt: createdInRange,
        },
      }),
      prisma.bookingItem.count({
        where: {
          createdAt: createdInRange,
          status: {
            notIn: [BookingStatus.cancelled, BookingStatus.rejected],
          },
        },
      }),
      prisma.bookingItem.count({
        where: {
          status: BookingStatus.disputed,
          createdAt: createdInRange,
        },
      }),
      prisma.payout.count({
        where: {
          status: {
            in: [PayoutStatus.scheduled, PayoutStatus.processing],
          },
          createdAt: createdInRange,
        },
      }),
      prisma.payout.aggregate({
        _sum: { platformFeeAmount: true },
        where: {
          status: PayoutStatus.paid,
          paidAt: createdInRange,
        },
      }),
      prisma.transaction.aggregate({
        _sum: { amount: true },
        where: {
          type: TransactionType.refund,
          status: {
            in: [
              PaymentStatus.captured,
              PaymentStatus.refunded,
              PaymentStatus.partially_refunded,
            ],
          },
          createdAt: createdInRange,
        },
      }),
      prisma.verificationDocument.count({
        where: {
          status: DocumentStatus.rejected,
          createdAt: createdInRange,
        },
      }),
    ]);

    return {
      range,
      since: since.toISOString(),
      pendingListings,
      activeListings,
      bookingRequests,
      disputedBookings,
      pendingPayouts,
      commissionEarned: Number(commission._sum.platformFeeAmount ?? 0),
      refundVolume: Number(refunds._sum.amount ?? 0),
      contentIssues,
    };
  }
}

export class AdminReviewError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "AdminReviewError";
  }
}

const ADMIN_REVIEW_UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const QUEUE_STATUS: Record<ReviewQueueTab, BillboardLifecycleStatus> = {
  queue: BillboardLifecycleStatus.pending_review,
  approved: BillboardLifecycleStatus.active,
  rejected: BillboardLifecycleStatus.rejected,
};

function documentsState(
  statuses: DocumentStatus[],
): ReviewQueueItem["documents"] {
  if (statuses.length === 0) return "Missing";
  if (statuses.every((s) => s === DocumentStatus.approved)) return "Complete";
  return "In progress";
}

function verificationState(
  status: BillboardLifecycleStatus,
): ReviewQueueItem["verification"] {
  if (status === BillboardLifecycleStatus.active) return "Approved";
  if (status === BillboardLifecycleStatus.rejected) return "Rejected";
  return "Pending review";
}

/**
 * Listing Review Queue (Figma 291:441): submissions start in
 * pending_review; admins approve (-> active) or reject (-> rejected
 * with an owner notification) from here. The owner notification and
 * audit-log entry are written in the same transaction as the status
 * change so the three can never drift apart.
 */
export class AdminReviewService {
  static async listReviewQueue(input: {
    tab: ReviewQueueTab;
    search?: string;
    page: number;
    limit: number;
    sort: ReviewQueueSort;
  }): Promise<ReviewQueueResponse> {
    const where: Prisma.BillboardWhereInput = {
      deletedAt: null,
      lifecycleStatus: QUEUE_STATUS[input.tab],
    };

    const search = input.search?.trim();
    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        {
          owner: {
            OR: [
              { fullName: { contains: search, mode: "insensitive" } },
              { businessName: { contains: search, mode: "insensitive" } },
              { email: { contains: search, mode: "insensitive" } },
            ],
          },
        },
        {
          address: {
            OR: [
              { neighborhood: { contains: search, mode: "insensitive" } },
              { landmark: { contains: search, mode: "insensitive" } },
              { city: { name: { contains: search, mode: "insensitive" } } },
            ],
          },
        },
      ];
    }

    const [rows, total, pendingCount] = await Promise.all([
      prisma.billboard.findMany({
        where,
        select: {
          id: true,
          name: true,
          lifecycleStatus: true,
          createdAt: true,
          rejectionReason: true,
          owner: {
            select: {
              id: true,
              fullName: true,
              businessName: true,
              email: true,
            },
          },
          address: {
            select: {
              neighborhood: true,
              landmark: true,
              city: { select: { name: true } },
            },
          },
          billboardType: { select: { name: true, code: true } },
          verificationDocuments: { select: { status: true } },
        },
        orderBy: { createdAt: input.sort === "oldest" ? "asc" : "desc" },
        skip: (input.page - 1) * input.limit,
        take: input.limit,
      }),
      prisma.billboard.count({ where }),
      prisma.billboard.count({
        where: {
          deletedAt: null,
          lifecycleStatus: BillboardLifecycleStatus.pending_review,
        },
      }),
    ]);

    const totalPages = Math.max(1, Math.ceil(total / input.limit));
    return {
      tab: input.tab,
      pendingCount,
      data: rows.map((row): ReviewQueueItem => ({
        id: row.id,
        name: row.name,
        lifecycleStatus: row.lifecycleStatus,
        owner: {
          id: row.owner.id,
          // Show the owner's real name; business name only as fallback.
          displayName: row.owner.fullName?.trim() || row.owner.businessName,
          email: row.owner.email,
        },
        city: row.address.city.name,
        mediaType: row.billboardType.name,
        submittedAt: row.createdAt.toISOString(),
        verification: verificationState(row.lifecycleStatus),
        documents: documentsState(
          row.verificationDocuments.map((d) => d.status),
        ),
        rejectionReason: row.rejectionReason,
      })),
      pagination: {
        page: input.page,
        limit: input.limit,
        total,
        totalPages,
        hasNext: input.page < totalPages,
        hasPrev: input.page > 1,
      },
    };
  }

  /**
   * Admin detail lookup across ALL lifecycle statuses (the public
   * GET /billboards/:idOrSlug is active-only, so pending submissions
   * would 404 for admins without this endpoint).
   */
  static async getAdminBillboard(idOrSlug: string) {
    const value = idOrSlug.trim();
    const row = await prisma.billboard.findFirst({
      where: {
        deletedAt: null,
        OR: ADMIN_REVIEW_UUID_REGEX.test(value)
          ? [{ id: value }, { slug: { equals: value, mode: "insensitive" } }]
          : [{ slug: { equals: value, mode: "insensitive" } }],
      },
      select: {
        ...billboardListSelect,
        // Expanded address for the edit form (list select is display-only).
        address: {
          select: {
            id: true,
            line1: true,
            neighborhood: true,
            landmark: true,
            lat: true,
            lng: true,
            googlePlaceId: true,
            mapsLink: true,
            cityId: true,
            city: { select: { id: true, name: true, stateRegion: true } },
          },
        },
        trafficSide: true,
        facingDirection: true,
        roadType: true,
        peakHours: true,
        vehiclePedestrianMix: true,
        printingCost: true,
        propertyOwnerDetails: true,
        attributes: true,
        rejectionReason: true,
        reviewedBy: true,
        reviewedAt: true,
        owner: {
          select: {
            id: true,
            fullName: true,
            businessName: true,
            email: true,
            phone: true,
            businessContactPhone: true,
            avatarUrl: true,
            status: true,
            emailVerifiedAt: true,
          },
        },
        reviewer: { select: { fullName: true } },
        // Explicit blackouts (id/reason) for the admin availability view;
        // the list select above only feeds the merged `bookings` windows.
        blackouts: {
          select: { id: true, startDate: true, endDate: true, reason: true },
          orderBy: { startDate: "asc" },
        },
        verificationDocuments: {
          select: {
            id: true,
            documentType: true,
            documentNumber: true,
            status: true,
            fileUrl: true,
            expiresAt: true,
            reviewedAt: true,
            rejectionReason: true,
          },
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!row) {
      throw new AdminReviewError(404, "Billboard not found");
    }

    const { verificationDocuments, ...listFields } = row;
    const mapped = mapBillboardListItem(listFields);
    return {
      ...mapped,
      edit: {
        billboardTypeCode: row.billboardType.code,
        billboardTypeId: row.billboardType.id,
        addressId: row.address.id,
        cityId: row.address.cityId,
        area: row.address.neighborhood ?? row.address.line1,
        landmark: row.address.landmark ?? "",
        mapsLink: row.address.mapsLink ?? "",
        latitude: row.address.lat,
        longitude: row.address.lng,
        widthFt: row.widthFt ? Number(row.widthFt) : null,
        heightFt: row.heightFt ? Number(row.heightFt) : null,
        illumination: row.illumination,
        isAvailable: row.quickStatus === BillboardQuickStatus.available,
        minBookingDuration: row.minBookingDuration,
        dailyReach: row.dailyReach,
        trafficSide: row.trafficSide ?? "",
        roadType: row.roadType ?? "",
        peakHours: row.peakHours ?? "",
        vehiclePedestrianMix: row.vehiclePedestrianMix ?? "",
        printingCost: row.printingCost ? Number(row.printingCost) : null,
        propertyOwnerDetails: row.propertyOwnerDetails ?? "",
        attributes: row.attributes,
        designGuidelines: mapped.designGuidelines,
      },
      rejectionReason: row.rejectionReason,
      reviewedBy: row.reviewedBy,
      reviewedByName: row.reviewer?.fullName ?? null,
      reviewedAt: row.reviewedAt?.toISOString() ?? null,
      location: {
        line1: row.address.line1,
        neighborhood: row.address.neighborhood,
        landmark: row.address.landmark,
        latitude: row.address.lat,
        longitude: row.address.lng,
        mapsLink: row.address.mapsLink,
        cityName: row.address.city.name,
        stateRegion: row.address.city.stateRegion,
      },
      owner: {
        ...row.owner,
        emailVerifiedAt: row.owner.emailVerifiedAt?.toISOString() ?? null,
      },
      blackouts: row.blackouts.map((b) => ({
        id: b.id,
        startDate: b.startDate.toISOString().slice(0, 10),
        endDate: b.endDate.toISOString().slice(0, 10),
        reason: b.reason,
      })),
      verificationDocuments: verificationDocuments.map((doc) => ({
        ...doc,
        expiresAt: doc.expiresAt?.toISOString() ?? null,
        reviewedAt: doc.reviewedAt?.toISOString() ?? null,
      })),
    };
  }

  static async reviewBillboard(
    adminId: string,
    billboardId: string,
    decision: "approved" | "rejected",
    reason?: string,
    reviewNotes?: {
      complianceNotes?: string;
      checklist?: ComplianceChecklist;
    },
  ) {
    const billboard = await prisma.billboard.findFirst({
      where: { id: billboardId, deletedAt: null },
      select: { id: true, name: true, ownerId: true, lifecycleStatus: true },
    });

    if (!billboard) {
      throw new AdminReviewError(404, "Billboard not found");
    }
    if (billboard.lifecycleStatus !== BillboardLifecycleStatus.pending_review) {
      throw new AdminReviewError(
        409,
        `Billboard is not pending review (current: ${billboard.lifecycleStatus})`,
      );
    }

    const nextStatus =
      decision === "approved"
        ? BillboardLifecycleStatus.active
        : BillboardLifecycleStatus.rejected;
    const cleanReason = reason?.trim() || null;
    // Compliance remarks are internal ("for the review team", Figma
    // 291:828): they are written to the AuditLog only, never into the
    // owner-facing notification body/payload.
    const complianceNotes = reviewNotes?.complianceNotes?.trim() || null;
    const checklist = reviewNotes?.checklist ?? null;

    const result = await prisma.$transaction(async (tx) => {
      const updated = await tx.billboard.update({
        where: { id: billboard.id },
        data: {
          lifecycleStatus: nextStatus,
          reviewedBy: adminId,
          reviewedAt: new Date(),
          rejectionReason: decision === "rejected" ? cleanReason : null,
        },
        select: { id: true, name: true, lifecycleStatus: true },
      });

      await tx.notification.create({
        data: {
          userId: billboard.ownerId,
          type:
            decision === "approved"
              ? "billboard.approved"
              : "billboard.rejected",
          title:
            decision === "approved"
              ? "Billboard approved"
              : "Billboard rejected",
          body:
            decision === "approved"
              ? `${billboard.name} has been approved and is now live for advertisers.`
              : cleanReason
                ? `${billboard.name} was rejected: ${cleanReason} Please try again by following policies.`
                : `${billboard.name} was rejected — try again by following policies.`,
          payload: {
            billboardId: billboard.id,
            billboardName: billboard.name,
            lifecycleStatus: nextStatus,
            reason: cleanReason,
          } as Prisma.InputJsonValue,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: adminId,
          action: `billboard.${decision}`,
          entityType: "Billboard",
          entityId: billboard.id,
          beforeState: {
            lifecycleStatus: billboard.lifecycleStatus,
          } as Prisma.InputJsonValue,
          afterState: {
            lifecycleStatus: nextStatus,
            rejectionReason: cleanReason,
            complianceNotes,
            checklist,
          } as Prisma.InputJsonValue,
        },
      });

      return updated;
    });

    return {
      id: result.id,
      name: result.name,
      lifecycleStatus: result.lifecycleStatus,
      previousStatus: billboard.lifecycleStatus,
      ownerId: billboard.ownerId,
    };
  }

  /**
   * Admin edit (PATCH /admin/billboards/:id). Partial update of detail,
   * location, pricing/availability, media specs, photos, and verification
   * documents. Lifecycle status is NEVER changed by an edit.
   *
   * Only pending_review and active billboards are editable. Every save
   * that changes something writes an AuditLog entry; the owner is
   * notified only when a LIVE (active) billboard has a meaningful change
   * (location, dimensions, pricing/availability, type, media, media
   * specs, or compliance documents) — typo-scale edits stay silent.
   */
  static async editBillboard(
    adminId: string,
    token: string,
    billboardId: string,
    patch: EditBillboardInput,
    newPhotos: File[],
    removedMediaIds: string[],
    docFiles: {
      municipalLicense?: File;
      proofOfOwnership?: File;
      nocCertificate?: File;
      structuralCertificate?: File;
      gstCertificate?: File;
    },
    // Owner self-service edits reuse this path: scoped to the owning
    // user, and the owner is never notified about their own edit.
    options?: { ownerId?: string },
  ) {
    const current = await prisma.billboard.findFirst({
      where: {
        id: billboardId,
        deletedAt: null,
        ...(options?.ownerId ? { ownerId: options.ownerId } : {}),
      },
      select: {
        id: true,
        name: true,
        ownerId: true,
        lifecycleStatus: true,
        quickStatus: true,
        description: true,
        visibilityLabel: true,
        billboardTypeId: true,
        addressId: true,
        widthFt: true,
        heightFt: true,
        illumination: true,
        trafficSide: true,
        facingDirection: true,
        roadType: true,
        peakHours: true,
        vehiclePedestrianMix: true,
        dailyReach: true,
        minBookingDuration: true,
        printingCost: true,
        propertyOwnerDetails: true,
        attributes: true,
        address: {
          select: {
            line1: true,
            neighborhood: true,
            landmark: true,
            mapsLink: true,
            cityId: true,
            lat: true,
            lng: true,
          },
        },
        media: {
          select: { id: true, fileUrl: true, isPrimary: true, sortOrder: true },
          orderBy: { sortOrder: "asc" },
        },
        pricing: {
          where: { effectiveTo: null },
          select: { id: true, pricePerMonth: true },
          take: 1,
        },
        designGuidelines: true,
        verificationDocuments: {
          select: {
            id: true,
            documentType: true,
            documentNumber: true,
            expiresAt: true,
          },
        },
      },
    });

    if (!current) {
      throw new AdminReviewError(404, "Billboard not found");
    }
    if (
      current.lifecycleStatus !== BillboardLifecycleStatus.pending_review &&
      current.lifecycleStatus !== BillboardLifecycleStatus.active
    ) {
      throw new AdminReviewError(
        409,
        `Only pending or approved billboards can be edited (current: ${current.lifecycleStatus})`,
      );
    }

    const str = (value: string | undefined): string | undefined =>
      value === undefined ? undefined : value.trim();
    const numOr = (value: string | undefined): number | undefined => {
      if (value === undefined || value.trim() === "") return undefined;
      const parsed = Number(value.replace(/[₹,\s]/g, ""));
      return Number.isFinite(parsed) ? parsed : Number.NaN;
    };
    const sameStr = (a: string | null | undefined, b: string | undefined) =>
      b === undefined ? true : (a ?? "") === b.trim();
    const sameNum = (a: unknown, b: number | undefined): boolean => {
      if (b === undefined) return true;
      if (Number.isNaN(b)) return false;
      return a != null && Number(a) === b;
    };

    // Resolve foreign keys + validate numerics before any I/O.
    let nextTypeId: string | undefined;
    if (patch.billboardTypeCode?.trim()) {
      const type = await prisma.billboardType.findFirst({
        where: { code: patch.billboardTypeCode.trim(), isActive: true },
        select: { id: true },
      });
      if (!type) {
        throw new AdminReviewError(
          400,
          `Billboard type "${patch.billboardTypeCode.trim()}" not found or inactive.`,
        );
      }
      nextTypeId = type.id;
    }
    if (patch.cityId?.trim()) {
      const city = await prisma.city.findUnique({
        where: { id: patch.cityId.trim() },
        select: { id: true },
      });
      if (!city) {
        throw new AdminReviewError(400, "City not found.");
      }
    }

    const width = numOr(patch.widthFt);
    const height = numOr(patch.heightFt);
    const monthlyRate = numOr(patch.monthlyRate);
    const printingCost = numOr(patch.printingCost);
    const latitude = numOr(patch.latitude);
    const longitude = numOr(patch.longitude);
    const dailyReach = numOr(patch.dailyReach);
    for (const [label, value] of [
      ["widthFt", width],
      ["heightFt", height],
      ["monthlyRate", monthlyRate],
    ] as const) {
      if (value !== undefined && (Number.isNaN(value) || value <= 0)) {
        throw new AdminReviewError(400, `${label} must be a positive number.`);
      }
    }
    if (
      printingCost !== undefined &&
      (Number.isNaN(printingCost) || printingCost < 0)
    ) {
      throw new AdminReviewError(400, "printingCost must be zero or greater.");
    }
    if (
      latitude !== undefined &&
      (Number.isNaN(latitude) || latitude < -90 || latitude > 90)
    ) {
      throw new AdminReviewError(400, "latitude is out of range.");
    }
    if (
      longitude !== undefined &&
      (Number.isNaN(longitude) || longitude < -180 || longitude > 180)
    ) {
      throw new AdminReviewError(400, "longitude is out of range.");
    }
    if (
      dailyReach !== undefined &&
      (Number.isNaN(dailyReach) || dailyReach < 0)
    ) {
      throw new AdminReviewError(400, "dailyReach must be zero or greater.");
    }
    const leadTimeDays =
      patch.leadTimeDays === undefined
        ? undefined
        : Number.parseInt(patch.leadTimeDays, 10);
    if (
      leadTimeDays !== undefined &&
      (!Number.isFinite(leadTimeDays) || leadTimeDays < 0 || leadTimeDays > 365)
    ) {
      throw new AdminReviewError(
        400,
        "leadTimeDays must be a whole number between 0 and 365.",
      );
    }

    const validRemoved = current.media.filter((m) =>
      removedMediaIds.includes(m.id),
    );
    const removedIds = validRemoved.map((m) => m.id);
    const surviving = current.media.filter((m) => !removedIds.includes(m.id));
    if (surviving.length + newPhotos.length < 1) {
      throw new AdminReviewError(400, "At least one photo is required.");
    }

    const docEntries: Array<[string, File | undefined]> = [
      ["municipal_license", docFiles.municipalLicense],
      ["ownership_proof", docFiles.proofOfOwnership],
      ["noc", docFiles.nocCertificate],
      ["structural_certificate", docFiles.structuralCertificate],
      ["gst_certificate", docFiles.gstCertificate],
    ];
    const hasNewDocs = docEntries.some(([, file]) => file !== undefined);

    const municipalDoc = current.verificationDocuments.find(
      (d) => d.documentType === "municipal_license",
    );
    const structuralDoc = current.verificationDocuments.find(
      (d) => d.documentType === "structural_certificate",
    );
    const licenseNumber = str(patch.licenseNumber);
    const licenseExpiry = str(patch.licenseExpiryDate);
    const structuralExpiry = str(patch.structuralCertificateExpiry);
    const licenseChanged =
      (licenseNumber !== undefined &&
        licenseNumber !== (municipalDoc?.documentNumber ?? "")) ||
      (licenseExpiry !== undefined &&
        licenseExpiry !==
          (municipalDoc?.expiresAt?.toISOString().slice(0, 10) ?? ""));
    const structuralExpiryChanged =
      structuralExpiry !== undefined &&
      structuralExpiry !==
        (structuralDoc?.expiresAt?.toISOString().slice(0, 10) ?? "");

    // Field-level change detection (drives audit + meaningful-change notify).
    const changes = {
      name: !sameStr(current.name, patch.name),
      description: !sameStr(current.description, patch.description),
      type: nextTypeId !== undefined && nextTypeId !== current.billboardTypeId,
      location:
        (patch.cityId !== undefined &&
          patch.cityId.trim() !== "" &&
          patch.cityId.trim() !== current.address.cityId) ||
        !sameStr(
          current.address.neighborhood ?? current.address.line1,
          patch.area,
        ) ||
        !sameStr(current.address.landmark, patch.landmark) ||
        !sameStr(current.address.mapsLink, patch.mapsLink) ||
        !sameNum(current.address.lat, latitude) ||
        !sameNum(current.address.lng, longitude),
      dimensions:
        !sameNum(current.widthFt, width) || !sameNum(current.heightFt, height),
      pricing:
        !sameNum(current.pricing[0]?.pricePerMonth, monthlyRate) ||
        !sameNum(current.printingCost, printingCost),
      availability:
        patch.isAvailable !== undefined &&
        current.quickStatus !==
          (patch.isAvailable ? "available" : "maintenance") &&
        current.quickStatus !== BillboardQuickStatus.booked,
      minor:
        (patch.illumination !== undefined &&
          patch.illumination !== current.illumination) ||
        !sameStr(current.trafficSide, patch.trafficSide) ||
        !sameStr(current.facingDirection, patch.facingDirection) ||
        !sameStr(current.roadType, patch.roadType) ||
        !sameStr(current.peakHours, patch.peakHours) ||
        !sameStr(current.vehiclePedestrianMix, patch.vehiclePedestrianMix) ||
        !sameStr(current.minBookingDuration, patch.minBookingDuration) ||
        !sameStr(current.propertyOwnerDetails, patch.propertyOwnerDetails) ||
        !sameNum(current.dailyReach, dailyReach),
      media: newPhotos.length > 0 || removedIds.length > 0,
      // Value-compared (the drawer always sends prefilled fields, so
      // presence alone must not count as a media-specs change).
      mediaSpecs:
        (patch.formatType !== undefined &&
          patch.formatType.trim() !==
            String(
              ((current.attributes as Record<string, unknown>) ?? {})
                .formatType ?? "",
            )) ||
        !sameStr(current.designGuidelines?.resolution, patch.resolution) ||
        !sameStr(current.designGuidelines?.aspectRatio, patch.aspectRatio) ||
        (patch.maxFileSizeMb !== undefined &&
          patch.maxFileSizeMb.trim() !==
            String(current.designGuidelines?.maxFileSizeMb ?? "")) ||
        (patch.allowedFileTypes !== undefined &&
          patch.allowedFileTypes
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
            .join(",") !==
            (current.designGuidelines?.allowedFileTypes ?? []).join(",")) ||
        !sameStr(current.designGuidelines?.notes, patch.designGuidelineNotes),
      compliance: hasNewDocs || licenseChanged || structuralExpiryChanged,
      leadTime:
        leadTimeDays !== undefined &&
        leadTimeDays !==
          Number(
            ((current.attributes as Record<string, unknown>) ?? {})
              .leadTimeDays ?? 0,
          ),
    };
    const meaningful: string[] = [];
    if (changes.location) meaningful.push("location");
    if (changes.dimensions) meaningful.push("dimensions");
    if (changes.pricing) meaningful.push("pricing");
    if (changes.availability) meaningful.push("availability");
    if (changes.type) meaningful.push("type");
    if (changes.media) meaningful.push("media");
    if (changes.mediaSpecs) meaningful.push("media specs");
    if (changes.compliance) meaningful.push("compliance documents");
    const changedFields = Object.entries(changes)
      .filter(([, changed]) => changed)
      .map(([key]) => key);
    const hasAnyChange =
      changedFields.length > 0 || newPhotos.length > 0 || hasNewDocs;

    if (!hasAnyChange) {
      return {
        id: current.id,
        name: current.name,
        lifecycleStatus: current.lifecycleStatus,
        changedFields: [] as string[],
        meaningfulChanges: [] as string[],
        notificationSent: false,
        unchanged: true,
      };
    }

    // Upload new files before the transaction (external I/O); clean up on failure.
    const uploadedPaths: string[] = [];
    const photoUploads: Array<{ url: string; path: string }> = [];
    const docUploads: Array<{ docType: string; url: string; path: string }> =
      [];
    try {
      for (const photo of newPhotos) {
        const uploaded = await uploadBillboardPhoto(token, current.id, photo);
        photoUploads.push(uploaded);
        uploadedPaths.push(uploaded.path);
      }
      for (const [docType, file] of docEntries) {
        if (!file) continue;
        const uploaded = await uploadVerificationDoc(
          token,
          current.ownerId,
          docType,
          file,
        );
        docUploads.push({ docType, url: uploaded.url, path: uploaded.path });
        uploadedPaths.push(uploaded.path);
      }
    } catch (error) {
      await deleteStorageFiles(token, uploadedPaths);
      throw error;
    }

    const snapshot = {
      name: current.name,
      lifecycleStatus: current.lifecycleStatus,
      widthFt: current.widthFt ? Number(current.widthFt) : null,
      heightFt: current.heightFt ? Number(current.heightFt) : null,
      monthlyRate: current.pricing[0]
        ? Number(current.pricing[0].pricePerMonth)
        : null,
      cityId: current.address.cityId,
      billboardTypeId: current.billboardTypeId,
      photoCount: current.media.length,
    };
    const isLive = current.lifecycleStatus === BillboardLifecycleStatus.active;
    const notifyOwner = isLive && meaningful.length > 0 && !options?.ownerId;
    const nextName = patch.name?.trim() || current.name;

    try {
      const result = await prisma.$transaction(async (tx) => {
        if (changes.location) {
          await tx.address.update({
            where: { id: current.addressId },
            data: {
              ...(patch.cityId?.trim() ? { cityId: patch.cityId.trim() } : {}),
              ...(patch.area !== undefined
                ? {
                    line1: patch.area.trim(),
                    neighborhood: patch.area.trim() || null,
                  }
                : {}),
              ...(patch.landmark !== undefined
                ? { landmark: patch.landmark.trim() || null }
                : {}),
              ...(patch.mapsLink !== undefined
                ? { mapsLink: patch.mapsLink.trim() || null }
                : {}),
              ...(latitude !== undefined ? { lat: latitude } : {}),
              ...(longitude !== undefined ? { lng: longitude } : {}),
              // A manual location edit invalidates any Google place the
              // address was originally picked from (admin drawer edits
              // coordinates directly; it has no autocomplete).
              ...(patch.cityId?.trim() ||
              patch.area !== undefined ||
              latitude !== undefined ||
              longitude !== undefined
                ? { googlePlaceId: null }
                : {}),
            },
          });
        }

        const updated = await tx.billboard.update({
          where: { id: current.id },
          data: {
            updatedAt: new Date(),
            ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
            ...(patch.description !== undefined
              ? {
                  description: patch.description.trim() || null,
                  visibilityLabel: patch.description.trim() || null,
                }
              : {}),
            ...(nextTypeId !== undefined
              ? { billboardTypeId: nextTypeId }
              : {}),
            ...(width !== undefined
              ? { widthFt: new Prisma.Decimal(width) }
              : {}),
            ...(height !== undefined
              ? { heightFt: new Prisma.Decimal(height) }
              : {}),
            ...(patch.illumination !== undefined
              ? { illumination: patch.illumination }
              : {}),
            ...(patch.trafficSide !== undefined
              ? { trafficSide: patch.trafficSide.trim() || null }
              : {}),
            ...(patch.facingDirection !== undefined
              ? { facingDirection: patch.facingDirection.trim() || null }
              : {}),
            ...(patch.roadType !== undefined
              ? { roadType: patch.roadType.trim() || null }
              : {}),
            ...(patch.peakHours !== undefined
              ? { peakHours: patch.peakHours.trim() || null }
              : {}),
            ...(patch.vehiclePedestrianMix !== undefined
              ? {
                  vehiclePedestrianMix:
                    patch.vehiclePedestrianMix.trim() || null,
                }
              : {}),
            ...(dailyReach !== undefined
              ? { dailyReach: Math.trunc(dailyReach) }
              : {}),
            ...(patch.minBookingDuration !== undefined
              ? {
                  minBookingDuration:
                    patch.minBookingDuration.trim() || "1 month",
                }
              : {}),
            ...(printingCost !== undefined
              ? { printingCost: new Prisma.Decimal(printingCost) }
              : {}),
            ...(patch.propertyOwnerDetails !== undefined
              ? {
                  propertyOwnerDetails:
                    patch.propertyOwnerDetails.trim() || null,
                }
              : {}),
            ...(changes.availability && patch.isAvailable !== undefined
              ? {
                  quickStatus: patch.isAvailable
                    ? BillboardQuickStatus.available
                    : BillboardQuickStatus.maintenance,
                }
              : {}),
            ...(patch.formatType !== undefined || leadTimeDays !== undefined
              ? {
                  attributes: {
                    ...((current.attributes as Record<string, unknown>) ?? {}),
                    ...(patch.formatType !== undefined
                      ? { formatType: patch.formatType.trim() }
                      : {}),
                    ...(leadTimeDays !== undefined ? { leadTimeDays } : {}),
                  } as Prisma.InputJsonValue,
                }
              : {}),
          },
          select: { id: true, name: true, lifecycleStatus: true },
        });

        if (monthlyRate !== undefined && changes.pricing) {
          const existingPricing = current.pricing[0];
          if (existingPricing) {
            await tx.billboardPricing.update({
              where: { id: existingPricing.id },
              data: { pricePerMonth: new Prisma.Decimal(monthlyRate) },
            });
          } else {
            await tx.billboardPricing.create({
              data: {
                billboardId: current.id,
                currencyCode: "INR",
                pricePerMonth: new Prisma.Decimal(monthlyRate),
              },
            });
          }
        }

        // Media: delete removed, append new, then re-pick a single primary.
        if (removedIds.length > 0) {
          await tx.billboardMedia.deleteMany({
            where: { id: { in: removedIds } },
          });
        }
        let createdMedia: Array<{ id: string }> = [];
        if (photoUploads.length > 0) {
          const maxSort = current.media.reduce(
            (max, m) => Math.max(max, m.sortOrder),
            -1,
          );
          createdMedia = await tx.billboardMedia.createManyAndReturn({
            data: photoUploads.map((p, i) => ({
              billboardId: current.id,
              fileUrl: p.url,
              fileType: MediaFileType.image,
              isPrimary: false,
              sortOrder: maxSort + 1 + i,
            })),
            select: { id: true },
          });
        }
        const primaryId =
          surviving.find((m) => m.isPrimary)?.id ??
          surviving[0]?.id ??
          createdMedia[0]?.id;
        if (primaryId) {
          await tx.billboardMedia.updateMany({
            where: { billboardId: current.id },
            data: { isPrimary: false },
          });
          await tx.billboardMedia.update({
            where: { id: primaryId },
            data: { isPrimary: true },
          });
        }

        // Media specs / design guideline (upsert merged with current values).
        if (changes.mediaSpecs) {
          const guideline = current.designGuidelines;
          const formatType = patch.formatType?.trim() || "static";
          const allowed = patch.allowedFileTypes?.trim()
            ? patch.allowedFileTypes
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean)
            : (guideline?.allowedFileTypes ??
              (formatType === "digital"
                ? ["mp4", "jpeg", "png"]
                : ["jpg", "png", "pdf"]));
          await tx.billboardDesignGuideline.upsert({
            where: { billboardId: current.id },
            create: {
              billboardId: current.id,
              resolution: patch.resolution?.trim() || null,
              aspectRatio: patch.aspectRatio?.trim() || null,
              maxFileSizeMb: patch.maxFileSizeMb
                ? Number.parseInt(patch.maxFileSizeMb, 10) || 50
                : 50,
              allowedFileTypes: allowed,
              notes: patch.designGuidelineNotes?.trim() || null,
            },
            update: {
              ...(patch.resolution !== undefined
                ? { resolution: patch.resolution.trim() || null }
                : {}),
              ...(patch.aspectRatio !== undefined
                ? { aspectRatio: patch.aspectRatio.trim() || null }
                : {}),
              ...(patch.maxFileSizeMb !== undefined
                ? {
                    maxFileSizeMb:
                      Number.parseInt(patch.maxFileSizeMb, 10) || 50,
                  }
                : {}),
              ...(patch.allowedFileTypes !== undefined
                ? { allowedFileTypes: allowed }
                : {}),
              ...(patch.designGuidelineNotes !== undefined
                ? { notes: patch.designGuidelineNotes.trim() || null }
                : {}),
            },
          });
        }

        // Verification documents: replace-or-create per type (reset to pending on replace).
        for (const doc of docUploads) {
          const expiresAt =
            doc.docType === "municipal_license" && licenseExpiry
              ? new Date(licenseExpiry)
              : doc.docType === "structural_certificate" && structuralExpiry
                ? new Date(structuralExpiry)
                : null;
          const existing = current.verificationDocuments.find(
            (d) => d.documentType === doc.docType,
          );
          if (existing) {
            await tx.verificationDocument.update({
              where: { id: existing.id },
              data: {
                fileUrl: doc.url,
                status: DocumentStatus.pending,
                reviewedBy: null,
                reviewedAt: null,
                rejectionReason: null,
                ...(expiresAt ? { expiresAt } : {}),
              },
            });
          } else {
            await tx.verificationDocument.create({
              data: {
                ownerId: current.ownerId,
                billboardId: current.id,
                documentType: doc.docType,
                documentNumber:
                  doc.docType === "municipal_license"
                    ? licenseNumber || null
                    : null,
                fileUrl: doc.url,
                status: DocumentStatus.pending,
                expiresAt,
              },
            });
          }
        }
        // License metadata edits without a replacement file.
        if (
          licenseChanged &&
          !docUploads.some((d) => d.docType === "municipal_license")
        ) {
          if (municipalDoc) {
            await tx.verificationDocument.update({
              where: { id: municipalDoc.id },
              data: {
                ...(licenseNumber !== undefined
                  ? { documentNumber: licenseNumber || null }
                  : {}),
                ...(licenseExpiry
                  ? { expiresAt: new Date(licenseExpiry) }
                  : {}),
              },
            });
          } else if (licenseNumber) {
            await tx.verificationDocument.create({
              data: {
                ownerId: current.ownerId,
                billboardId: current.id,
                documentType: "municipal_license",
                documentNumber: licenseNumber,
                fileUrl: "",
                status: DocumentStatus.pending,
                expiresAt: licenseExpiry ? new Date(licenseExpiry) : null,
              },
            });
          }
        }
        if (
          structuralExpiryChanged &&
          structuralDoc &&
          !docUploads.some((d) => d.docType === "structural_certificate")
        ) {
          await tx.verificationDocument.update({
            where: { id: structuralDoc.id },
            data: {
              expiresAt: structuralExpiry ? new Date(structuralExpiry) : null,
            },
          });
        }

        if (notifyOwner) {
          await tx.notification.create({
            data: {
              userId: current.ownerId,
              type: "billboard.updated",
              title: "Billboard updated",
              body: `${nextName} was updated by our team.`,
              payload: {
                billboardId: current.id,
                billboardName: nextName,
                changedFields: meaningful,
              } as Prisma.InputJsonValue,
            },
          });
        }

        await tx.auditLog.create({
          data: {
            actorUserId: adminId,
            action: "billboard.edited",
            entityType: "Billboard",
            entityId: current.id,
            beforeState: snapshot as Prisma.InputJsonValue,
            afterState: {
              ...snapshot,
              name: nextName,
              changedFields,
              meaningfulChanges: meaningful,
              notificationSent: notifyOwner,
            } as Prisma.InputJsonValue,
          },
        });

        return updated;
      });

      // Best-effort storage cleanup for removed photos (after commit).
      if (validRemoved.length > 0) {
        const paths = validRemoved
          .map((m) => storagePathFromUrl(m.fileUrl))
          .filter((p): p is string => p !== null);
        if (paths.length > 0) {
          await deleteStorageFiles(token, paths);
        }
      }

      return {
        id: result.id,
        name: result.name,
        lifecycleStatus: result.lifecycleStatus,
        changedFields,
        meaningfulChanges: meaningful,
        notificationSent: notifyOwner,
        unchanged: false,
      };
    } catch (error) {
      await deleteStorageFiles(token, uploadedPaths);
      throw error;
    }
  }
}

function storagePathFromUrl(url: string): string | null {
  const marker = "/object/public/";
  const index = url.indexOf(marker);
  if (index === -1) return null;
  const rest = url.slice(index + marker.length);
  const slash = rest.indexOf("/");
  if (slash === -1) return null;
  try {
    return decodeURIComponent(rest.slice(slash + 1));
  } catch {
    return rest.slice(slash + 1);
  }
}
