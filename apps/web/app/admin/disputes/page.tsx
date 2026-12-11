import type { Metadata } from "next";

import { AdminGate } from "@/components/admin/AdminGate";
import { AdminPlaceholderPage } from "@/components/admin/AdminPlaceholderPage";
import { AdminTopNav } from "@/components/admin/AdminTopNav";

export const metadata: Metadata = {
  title: "Disputes and Refunds — Admin | BillboardRent",
  description: "BillboardKart administrator disputes and refunds.",
};

export default function AdminDisputesPage() {
  return (
    <main className="min-h-screen bg-background">
      <AdminTopNav />
      <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <AdminGate>
          <AdminPlaceholderPage
            title="Disputes and Refunds"
            description="Resolve disputed bookings and manage refund requests."
            emptyMessage="No open disputes or refund requests."
          />
        </AdminGate>
      </div>
    </main>
  );
}
