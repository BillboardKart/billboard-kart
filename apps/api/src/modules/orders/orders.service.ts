// api/src/modules/orders/orders.service.ts
import {
  prisma,
  OrderStatus,
  BookingStatus,
  PaymentStatus,
  BillboardLifecycleStatus,
} from "@repo/database";
import type { CreateOrderInput, ProcessPaymentInput } from "./orders.types";

export class OrderService {
  /**
   * Create a new order with booking items
   * Order and booking items are automatically confirmed (no payment required for now)
   */
  static async createOrder(
    advertiserId: string,
    input: CreateOrderInput,
  ) {
    const { items, currencyCode } = input;

    // Validate date ranges and reject past / inverted ranges before touching inventory.
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    for (const item of items) {
      const start = new Date(item.startDate);
      const end = new Date(item.endDate);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
        throw new Error("Invalid start or end date");
      }
      if (end < start) {
        throw new Error("End date must be on or after the start date");
      }
      if (start < today) {
        throw new Error("Start date cannot be in the past");
      }
    }

    // Calculate totals
    let subtotal = 0;
    const bookingItemsData = items.map((item) => {
      const lineSubtotal = item.unitPrice;
      subtotal += lineSubtotal;
      return {
        billboardId: item.billboardId, // Frontend sends the billboard UUID
        ownerId: "", // Will be fetched from billboard
        startDate: new Date(item.startDate),
        endDate: new Date(item.endDate),
        rateType: item.rateType,
        currencyCode,
        unitPrice: item.unitPrice,
        lineSubtotal,
        status: BookingStatus.confirmed, // Auto-confirm without payment
      };
    });

    // Fetch billboards by their UUID (the API contract: billboardId is a UUID)
    const billboards = await prisma.billboard.findMany({
      where: {
        id: { in: items.map((i) => i.billboardId) },
      },
      select: {
        id: true,
        slug: true,
        ownerId: true,
        lifecycleStatus: true,
        deletedAt: true,
      },
    });

    const billboardMap = new Map(billboards.map((b) => [b.id, b]));

    // Resolve owner IDs (billboardId is already the UUID the client sent)
    bookingItemsData.forEach((item) => {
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
      item.ownerId = billboard.ownerId;
    });

    // Calculate tax and fees (simplified for now)
    const taxPercentage = 0.085;
    const taxAmount = subtotal * taxPercentage;
    const serviceFeeAmount = 120; // Fixed service fee
    const totalAmount = subtotal + taxAmount + serviceFeeAmount;

    // Create order with booking items (auto-confirmed without payment)
    const order = await prisma.order.create({
      data: {
        advertiser: { connect: { id: advertiserId } },
        currency: { connect: { code: currencyCode } },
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
