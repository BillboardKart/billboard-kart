import type { Metadata } from "next";

import { AdminGate } from "@/components/admin/AdminGate";
import { AdminPlaceholderPage } from "@/components/admin/AdminPlaceholderPage";
import { AdminTopNav } from "@/components/admin/AdminTopNav";

export const metadata: Metadata = {
  title: "Payments and Commissions — Admin | BillboardRent",
  description: "BillboardKart administrator payments and commissions.",
};

export default function AdminPaymentsPage() {
  return (
    <main className="min-h-screen bg-background">
      <AdminTopNav />
      <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <AdminGate>
          <AdminPlaceholderPage
            title="Payments and commissions"
            description="Process payouts and track platform commission earnings."
            emptyMessage="No payments or commissions to show yet."
          />
        </AdminGate>
      </div>
    </main>
  );
}
