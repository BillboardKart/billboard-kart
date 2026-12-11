import type { Metadata } from "next";

import { AdminDashboard } from "@/components/admin/AdminDashboard";
import { AdminGate } from "@/components/admin/AdminGate";
import { AdminTopNav } from "@/components/admin/AdminTopNav";

export const metadata: Metadata = {
  title: "Admin Dashboard | BillboardRent",
  description: "BillboardKart administrator marketplace health overview.",
};

export default function AdminPage() {
  return (
    <main className="min-h-screen bg-background">
      <AdminTopNav />
      <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <AdminGate>
          <AdminDashboard />
        </AdminGate>
      </div>
    </main>
  );
}
