import type { Metadata } from "next";

import { AdminGate } from "@/components/admin/AdminGate";
import { AdminPlaceholderPage } from "@/components/admin/AdminPlaceholderPage";
import { AdminTopNav } from "@/components/admin/AdminTopNav";

export const metadata: Metadata = {
  title: "Content and SEO — Admin | BillboardRent",
  description: "BillboardKart administrator content and SEO.",
};

export default function AdminContentPage() {
  return (
    <main className="min-h-screen bg-background">
      <AdminTopNav />
      <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <AdminGate>
          <AdminPlaceholderPage
            title="Content and SEO"
            description="Review flagged content and optimize marketplace pages."
            emptyMessage="No flagged content to show yet."
          />
        </AdminGate>
      </div>
    </main>
  );
}
