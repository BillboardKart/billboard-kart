import type { Metadata } from "next";

import { AdminGate } from "@/components/admin/AdminGate";
import { AdminTopNav } from "@/components/admin/AdminTopNav";
import UploadBillboardWizard from "@/components/owner/upload-billboard/UploadBillboardWizard";

export const metadata: Metadata = {
  title: "Add Billboard — Admin | BillboardRent",
  description: "BillboardKart administrator billboard upload.",
};

export default function AdminUploadPage() {
  return (
    <main className="min-h-screen bg-background">
      <AdminTopNav />
      <AdminGate>
        <UploadBillboardWizard
          chromeless
          dashboardHref="/admin/my-inventory"
          successHref="/admin/my-inventory"
        />
      </AdminGate>
    </main>
  );
}
