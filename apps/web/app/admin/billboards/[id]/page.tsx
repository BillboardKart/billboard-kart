import type { Metadata } from "next";

import AdminBillboardClient from "./admin-billboard-client";

export const metadata: Metadata = {
  title: "Billboard review — Admin | BillboardRent",
  description: "Admin review for a submitted billboard.",
};

type Props = {
  params: Promise<{ id: string }>;
};

export default async function AdminBillboardPage({ params }: Props) {
  const { id } = await params;
  // The client loads the billboard via the authenticated admin endpoint,
  // which covers pending_review/rejected statuses the public,
  // active-only resolver cannot see.
  return <AdminBillboardClient billboardId={decodeURIComponent(id)} />;
}
