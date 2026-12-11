import type { Metadata } from "next";

import { AdminGate } from "@/components/admin/AdminGate";
import { AdminPlaceholderPage } from "@/components/admin/AdminPlaceholderPage";
import { AdminTopNav } from "@/components/admin/AdminTopNav";

export const metadata: Metadata = {
  title: "Listing Review Queue — Admin | BillboardRent",
  description: "BillboardKart administrator listing review queue.",
};

export default function AdminListingsPage() {
  return (
    <main className="min-h-screen bg-background">
      <AdminTopNav />
      <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <AdminGate>
          <AdminPlaceholderPage
            title="Listing review queue"
            description="Approve or reject newly submitted billboard listings."
            emptyMessage="No listings are waiting for review."
          />
        </AdminGate>
      </div>
    </main>
  );
}
