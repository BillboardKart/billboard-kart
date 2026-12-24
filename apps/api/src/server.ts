// api/src/index.ts
import { Elysia } from "elysia";
import { cors } from "@elysiajs/cors";
import { userRoutes } from "@/src/modules/auth/user.routes";
import { cityRoutes } from "@/src/modules/city/city.routes";
import { billboardRoutes } from "@/src/modules/billboard/billboard.routes";
import { billboardPublicRoutes } from "@/src/modules/billboard/billboard.routes";
import { advertiserRoutes } from "@/src/modules/advertiser/advertiser.routes";
import { healthRoutes } from "@/src/modules/health/health.routes";
import { ordersRoutes } from "@/src/modules/orders/orders.routes";
import { adminRoutes } from "@/src/modules/admin/admin.routes";
import { notificationRoutes } from "@/src/modules/notification/notification.routes";
import { placesRoutes } from "@/src/modules/places/places.routes";

const required = [
  "PORT",
  "SUPABASE_URL",
  "SUPABASE_PUBLISHABLE_KEY",
  "DATABASE_URL",
  "TENANT_ID",
  "INITIAL_USER_PASSWORD",
  "NEXT_PUBLIC_APP_URL",
];

for (const key of required) {
  if (!process.env[key]) {
    throw new Error(`Missing environment variable: ${key}`);
  }
}

const app = new Elysia({ prefix: "/api/v1" })

  // Global error handler
  .onError(({ code, error, set }) => {
    // Schema/query validation failures → 422 with concise details
    if (code === "VALIDATION") {
      set.status = 422;

      let details: unknown = error;
      if (error instanceof Error) {
        try {
          details = JSON.parse(error.message);
        } catch {
          details = error.message;
        }
      }

      return {
        success: false,
        error: "Validation failed",
        details,
      };
    }

    console.error(`[API Error] ${code}:`, error);

    set.status = code === "NOT_FOUND" ? 404 : 500;

    // Safely extract the message by verifying it is a standard Error object
    const errorMessage =
      error instanceof Error ? error.message : "Internal Server Error";

    return {
      success: false,
      error: errorMessage,
    };
  })

  .use(
    cors({
      origin: [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        process.env.NEXT_PUBLIC_APP_URL!,
      ],
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
      credentials: true,
    }),
  )
  .get("/", () => {
    return { msg: "billboardkart root" };
  })
  // Mount Domain Modules
  .use(userRoutes)
  .use(cityRoutes)
  .use(billboardRoutes)
  .use(billboardPublicRoutes)
  .use(advertiserRoutes)
  .use(ordersRoutes)
  .use(healthRoutes)
  .use(adminRoutes)
  .use(notificationRoutes)
  .use(placesRoutes)

  .listen(process.env.PORT ?? 3001);

console.log(
  `🦊 Elysia is running at ${app.server?.hostname}:${app.server?.port} `,
);
