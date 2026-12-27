// api/src/modules/orders/orders.types.ts
import { t } from "elysia";

export const CreateOrderSchema = t.Object({
  items: t.Array(
    t.Object({
      billboardId: t.String({ format: "uuid" }),
      startDate: t.String(),
      endDate: t.String(),
      rateType: t.Union([
        t.Literal("daily"),
        t.Literal("weekly"),
        t.Literal("monthly"),
        t.Literal("custom_range"),
      ]),
      unitPrice: t.Number({ minimum: 0 }),
    }),
  ),
  currencyCode: t.String({ minLength: 3, maxLength: 3 }),
});

export const ProcessPaymentSchema = t.Object({
  orderId: t.String({ format: "uuid" }),
  paymentMethodId: t.Optional(t.String({ format: "uuid" })),
});

export type CreateOrderInput = typeof CreateOrderSchema.static;
export type ProcessPaymentInput = typeof ProcessPaymentSchema.static;
