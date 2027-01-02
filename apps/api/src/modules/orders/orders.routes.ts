// api/src/modules/orders/orders.routes.ts
import { Elysia, t } from "elysia";
import {
  authPlugin,
  authorizeBusinessOperation,
} from "@/src/plugins/auth.plugin";
import { OrderService } from "./orders.service";
import { CreateOrderSchema, ProcessPaymentSchema } from "./orders.types";

export const ordersRoutes = new Elysia({ prefix: "/orders" })
  .use(authPlugin)
  .post(
    "/",
    async ({ authUser, token, body, set }) => {
      const authorization = await authorizeBusinessOperation(
        authUser,
        token,
        "advertiser",
      );
      if (!authorization.allowed) {
        set.status = authorization.status;
        return { success: false, error: authorization.error };
      }

      try {
        if (!authUser?.id) {
          set.status = 401;
          return { success: false, error: "Authentication required" };
        }
        const order = await OrderService.createOrder(authUser.id, body);
        return {
          success: true,
          data: order,
        };
      } catch (error) {
        console.error("[Orders] Create order error:", error);

        // Postgres exclusion constraint: overlapping booking for same billboard.
        // Also treat serialization deadlocks (two concurrent overlapping requests)
        // as a conflict so the caller gets a clean 409 instead of a 500.
        const errorCode =
          error instanceof Error && "code" in error
            ? (error as { code?: unknown }).code
            : undefined;
        const isOverlapError =
          error instanceof Error &&
          (error.message.includes("booking_no_overlap") ||
            errorCode === "40P01" ||
            /deadlock detected/i.test(error.message));

        const validationMessages = [
          "not available for booking",
          "unavailable for the selected dates",
          "days notice",
          "cannot be booked",
          "Minimum booking duration",
          "has no valid pricing",
          "Start date cannot be in the past",
          "End date must be on or after the start date",
          "Invalid start or end date",
          "must share the same currency",
          "Billboard not found",
        ];
        if (
          error instanceof Error &&
          validationMessages.some((message) => error.message.includes(message))
        ) {
          set.status = 400;
          return {
            success: false,
            error: error.message,
          };
        }

        if (isOverlapError) {
          set.status = 409;
          return {
            success: false,
            error: "This billboard is already booked for the selected dates.",
          };
        }

        set.status = 500;
        return {
          success: false,
          error:
            error instanceof Error ? error.message : "Failed to create order",
        };
      }
    },
    {
      body: CreateOrderSchema,
    },
  )
  .post(
    "/:orderId/payment",
    async ({ authUser, token, params, body, set }) => {
      const authorization = await authorizeBusinessOperation(
        authUser,
        token,
        "advertiser",
      );
      if (!authorization.allowed) {
        set.status = authorization.status;
        return { success: false, error: authorization.error };
      }

      try {
        const result = await OrderService.processPayment({
          orderId: params.orderId,
          paymentMethodId: body.paymentMethodId,
        });
        return {
          success: true,
          data: result,
        };
      } catch (error) {
        console.error("[Orders] Payment error:", error);
        set.status = 400;
        return {
          success: false,
          error:
            error instanceof Error
              ? error.message
              : "Payment processing failed",
        };
      }
    },
    {
      params: t.Object({
        orderId: t.String({ format: "uuid" }),
      }),
      body: ProcessPaymentSchema,
    },
  )
  .get("/my-rentals", async ({ authUser, token, set }) => {
    const authorization = await authorizeBusinessOperation(
      authUser,
      token,
      "advertiser",
    );
    if (!authorization.allowed) {
      set.status = authorization.status;
      return { success: false, error: authorization.error };
    }

    try {
      if (!authUser?.id) {
        set.status = 401;
        return { success: false, error: "Authentication required" };
      }
      const orders = await OrderService.getAdvertiserOrders(authUser.id);
      return {
        success: true,
        data: orders,
      };
    } catch (error) {
      console.error("[Orders] Fetch rentals error:", error);
      set.status = 500;
      return {
        success: false,
        error:
          error instanceof Error ? error.message : "Failed to fetch rentals",
      };
    }
  });
