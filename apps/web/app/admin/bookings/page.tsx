import type { Metadata } from "next";

import { AdminGate } from "@/components/admin/AdminGate";
import { AdminPlaceholderPage } from "@/components/admin/AdminPlaceholderPage";
import { AdminTopNav } from "@/components/admin/AdminTopNav";

export const metadata: Metadata = {
  title: "Booking Operations — Admin | BillboardRent",
  description: "BillboardKart administrator booking operations.",
};

export default function AdminBookingsPage() {
  return (
    <main className="min-h-screen bg-background">
      <AdminTopNav />
      <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <AdminGate>
          <AdminPlaceholderPage
            title="Booking operations"
            description="Monitor booking requests, confirmations and campaign status."
            emptyMessage="No booking operations to show yet."
          />
        </AdminGate>
      </div>
    </main>
  );
}
