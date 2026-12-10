import type { Metadata } from "next";

import AdminOverview from "@/components/admin/AdminOverview";
import { TopNav } from "@/components/app/TopNav";

export const metadata: Metadata = {
  title: "Admin | BillboardRent",
  description: "BillboardKart administrator workspace.",
};

export default function AdminPage() {
  return (
    <main className="min-h-screen bg-background">
      <TopNav />
      <div className="mx-auto max-w-7xl px-6 py-10 lg:px-10 lg:py-12">
        <AdminOverview />
      </div>
    </main>
  );
}
