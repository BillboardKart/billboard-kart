import type { Metadata } from "next";
import { Suspense } from "react";

import { AdminGate } from "@/components/admin/AdminGate";
import { AdminTopNav } from "@/components/admin/AdminTopNav";
import InventoryView from "@/components/owner/inventory/InventoryView";
import LoadingSpinner from "@/components/owner/inventory/LoadingSpinner";

export const metadata: Metadata = {
  title: "Inventory — Admin | BillboardRent",
  description: "BillboardKart administrator inventory management.",
};

export default function AdminMyInventoryPage() {
  return (
    <main className="min-h-screen bg-background">
      <AdminTopNav />
      <AdminGate>
        <Suspense
          fallback={
            <div className="grid min-h-[50vh] place-items-center">
              <LoadingSpinner />
            </div>
          }
        >
          <InventoryView
            chromeless
            addHref="/admin/upload"
            detailHref={(id) => `/admin/billboards/${id}`}
          />
        </Suspense>
      </AdminGate>
    </main>
  );
}
