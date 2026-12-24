import { Suspense } from "react";

import InventoryView from "@/components/owner/inventory/InventoryView";
import LoadingSpinner from "@/components/owner/inventory/LoadingSpinner";

export default function MyInventoryPage() {
  return (
    <Suspense
      fallback={
        <div className="grid min-h-[50vh] place-items-center">
          <LoadingSpinner />
        </div>
      }
    >
      <InventoryView />
    </Suspense>
  );
}
