// api/src/modules/orders/orders.service.ts
import {
  prisma,
  OrderStatus,
  BookingStatus,
  PaymentStatus,
  BillboardLifecycleStatus,
  BillboardQuickStatus,
} from "@repo/database";
import {
  TAX_RATE,
  calculateOrderTotals,
  parseMinBookingDays,
  proratedSubtotal,
  rentalDays,
  weeklyPriceFromMonthly,
} from "@repo/pricing";
import type { CreateOrderInput, ProcessPaymentInput } from "./orders.types";

export class OrderService {
  /**
   * Create a new order with booking items
   * Order and booking items are automatically confirmed (no payment required for now)
   */
  static async createOrder(advertiserId: string, input: CreateOrderInput) {
    const { items } = input;

    // Validate date ranges (date-only, inclusive) before touching inventory.
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
    for (const item of items) {
      const start = item.startDate.slice(0, 10);
      const end = item.endDate.slice(0, 10);
      if (!DATE_ONLY.test(start) || !DATE_ONLY.test(end)) {
        throw new Error("Invalid start or end date");
      }
      if (end < start) {
        throw new Error("End date must be on or after the start date");
      }
      if (rentalDays(start, end) === 0) {
        throw new Error("Invalid start or end date");
      }
      if (start < today) {
        throw new Error("Start date cannot be in the past");
      }
    }

    // Fetch billboards by UUID with the data pricing/validation needs.
    // Pricing is recomputed server-side from the persisted monthly rate;
    // the client-sent unitPrice is never trusted for totals.
    const billboards = await prisma.billboard.findMany({
      where: {
        id: { in: items.map((i) => i.billboardId) },
      },
      select: {
        id: true,
        name: true,
        ownerId: true,
        lifecycleStatus: true,
        quickStatus: true,
        minBookingDuration: true,
        deletedAt: true,
        attributes: true,
        blackouts: {
          select: { startDate: true, endDate: true },
        },
        pricing: {
          where: { effectiveTo: null },
          select: { pricePerMonth: true, currencyCode: true },
          take: 1,
        },
      },
    });

    const billboardMap = new Map(billboards.map((b) => [b.id, b]));

    let currencyCode: string | null = null;
    const bookingItemsData = items.map((item) => {
      const billboard = billboardMap.get(item.billboardId);
      if (!billboard) {
        throw new Error(`Billboard not found: ${item.billboardId}`);
      }
      // Only approved (active) billboards can be booked — pending_review,
      // rejected, draft etc. must never be reachable via a known UUID.
      if (
        billboard.deletedAt !== null ||
        billboard.lifecycleStatus !== BillboardLifecycleStatus.active
      ) {
        throw new Error(
          `Billboard is not available for booking: ${item.billboardId}`,
        );
      }
      if (billboard.quickStatus === BillboardQuickStatus.maintenance) {
        throw new Error(
          `Billboard is under maintenance and cannot be booked: ${item.billboardId}`,
        );
      }

      const pricing = billboard.pricing[0];
      const monthlyPrice = pricing ? Number(pricing.pricePerMonth) : 0;
      if (!pricing || !(monthlyPrice > 0)) {
        throw new Error(`Billboard has no valid pricing: ${item.billboardId}`);
      }
      if (currencyCode === null) {
        currencyCode = pricing.currencyCode;
      } else if (currencyCode !== pricing.currencyCode) {
        throw new Error(
          "All billboards in an order must share the same currency",
        );
      }

      // Owner-blocked dates (direct/off-platform bookings) are not bookable.
      const itemStart = item.startDate.slice(0, 10);
      const itemEnd = item.endDate.slice(0, 10);
      const toDayNumber = (value: string) => {
        const [y = 0, m = 1, d = 1] = value.split("-").map(Number);
        return Date.UTC(y, m - 1, d) / 86_400_000;
      };
      const isBlocked = billboard.blackouts.some(
        (b) =>
          itemStart <= b.endDate.toISOString().slice(0, 10) &&
          b.startDate.toISOString().slice(0, 10) <= itemEnd,
      );
      if (isBlocked) {
        throw new Error(
          `Billboard is unavailable for the selected dates (blocked by owner): ${billboard.name}`,
        );
      }

      // Lead time (days notice) persisted by the owner pricing screen.
      const leadTimeDays = Number(
        ((billboard.attributes as Record<string, unknown>) ?? {})
          .leadTimeDays ?? 0,
      );
      if (
        Number.isFinite(leadTimeDays) &&
        leadTimeDays > 0 &&
        toDayNumber(itemStart) - toDayNumber(today) < leadTimeDays
      ) {
        throw new Error(
          `Bookings for ${billboard.name} require ${leadTimeDays} days notice`,
        );
      }

      const days = rentalDays(item.startDate, item.endDate);
      const minBookingDays = parseMinBookingDays(billboard.minBookingDuration);
      if (minBookingDays !== null && days < minBookingDays) {
        throw new Error(
          `Minimum booking duration for ${billboard.name} is ${billboard.minBookingDuration} (${minBookingDays} days)`,
        );
      }

      const unitPrice = weeklyPriceFromMonthly(monthlyPrice);
      return {
        billboardId: item.billboardId,
        ownerId: billboard.ownerId,
        startDate: new Date(item.startDate),
        endDate: new Date(item.endDate),
        rateType: item.rateType,
        currencyCode: pricing.currencyCode,
        unitPrice,
        lineSubtotal: proratedSubtotal(unitPrice, days),
        days,
        status: BookingStatus.confirmed, // Auto-confirm without payment
      };
    });

    const totals = calculateOrderTotals(
      bookingItemsData.map((item) => ({
        weeklyPrice: item.unitPrice,
        days: item.days,
      })),
    );
    const orderCurrencyCode = currencyCode ?? input.currencyCode;
    const taxPercentage = TAX_RATE;
    const taxAmount = totals.taxAmount;
    const serviceFeeAmount = totals.serviceFeeAmount;
    const subtotal = totals.subtotalAmount;
    const totalAmount = totals.totalAmount;

    // Create order with booking items (auto-confirmed without payment)
    const order = await prisma.order.create({
      data: {
        advertiser: { connect: { id: advertiserId } },
        currency: { connect: { code: orderCurrencyCode } },
        subtotalAmount: subtotal,
        taxPercentage,
        taxAmount,
        serviceFeeAmount,
        totalAmount,
        status: OrderStatus.confirmed, // Auto-confirm without payment
        bookingItems: {
          create: bookingItemsData.map((item) => ({
            billboard: { connect: { id: item.billboardId } },
            owner: { connect: { id: item.ownerId } },
            startDate: item.startDate,
            endDate: item.endDate,
            rateType: item.rateType,
            currency: { connect: { code: item.currencyCode } },
            unitPrice: item.unitPrice,
            lineSubtotal: item.lineSubtotal,
            status: item.status,
          })),
        },
      },
      include: {
        bookingItems: {
          include: {
            billboard: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
      },
    });

    return order;
  }

  /**
   * Process payment for an order
   * Only on successful payment should order and booking items be confirmed
   */
  static async processPayment(input: ProcessPaymentInput) {
    const { orderId, paymentMethodId } = input;

    // Fetch order
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { bookingItems: true },
    });

    if (!order) {
      throw new Error("Order not found");
    }

    if (order.status !== OrderStatus.pending_payment) {
      throw new Error("Order is not in pending_payment status");
    }

    // Simulate payment processing (in real implementation, integrate with Stripe/Razorpay)
    const paymentSuccess = this.simulatePaymentProcessing();

    if (!paymentSuccess) {
      // Create failed transaction record
      await prisma.transaction.create({
        data: {
          orderId,
          type: "charge",
          status: PaymentStatus.failed,
          amount: order.totalAmount,
          currencyCode: order.currencyCode,
          paymentMethodId,
          providerResponse: { error: "Payment failed" },
        },
      });

      throw new Error("Payment processing failed");
    }

    // Payment successful - create transaction and update statuses
    await prisma.$transaction(async (tx) => {
      // Create successful transaction
      await tx.transaction.create({
        data: {
          orderId,
          type: "charge",
          status: PaymentStatus.captured,
          amount: order.totalAmount,
          currencyCode: order.currencyCode,
          paymentMethodId,
          providerTransactionId: `txn_${Date.now()}`,
          providerResponse: { success: true },
        },
      });

      // Update order status
      await tx.order.update({
        where: { id: orderId },
        data: { status: OrderStatus.confirmed, updatedAt: new Date() },
      });

      // Update all booking items to confirmed
      await tx.bookingItem.updateMany({
        where: { orderId },
        data: { status: BookingStatus.confirmed, updatedAt: new Date() },
      });
    });

    // Return updated order
    return await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        bookingItems: {
          include: {
            billboard: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
        transactions: true,
      },
    });
  }

  /**
   * Fetch all orders for an advertiser (for My Rentals)
   */
  static async getAdvertiserOrders(advertiserId: string) {
    const orders = await prisma.order.findMany({
      where: {
        advertiserId,
        status: { in: [OrderStatus.confirmed, OrderStatus.completed] },
      },
      include: {
        bookingItems: {
          include: {
            billboard: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
        transactions: {
          where: { status: PaymentStatus.captured },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return orders;
  }

  /**
   * Simulate payment processing
   * In production, this would call Stripe/Razorpay APIs
   */
  private static simulatePaymentProcessing(): boolean {
    // Simulate 90% success rate
    return Math.random() > 0.1;
  }
}
