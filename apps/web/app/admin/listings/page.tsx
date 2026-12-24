import type { Metadata } from "next";

import { AdminGate } from "@/components/admin/AdminGate";
import AdminListingsClient from "@/components/admin/AdminListingsClient";
import { AdminTopNav } from "@/components/admin/AdminTopNav";

export const metadata: Metadata = {
  title: "Listing Review Queue — Admin | BillboardRent",
  description: "BillboardKart administrator listing review queue.",
};

type Props = {
  searchParams: Promise<{ tab?: string }>;
};

export default async function AdminListingsPage({ searchParams }: Props) {
  const { tab } = await searchParams;
  const initialTab =
    tab === "queue" || tab === "approved" || tab === "rejected"
      ? tab
      : undefined;
  return (
    <main className="min-h-screen bg-background">
      <AdminTopNav />
      <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <AdminGate>
          <AdminListingsClient initialTab={initialTab} />
        </AdminGate>
      </div>
    </main>
  );
}
