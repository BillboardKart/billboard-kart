import type { Metadata } from "next";
import { notFound } from "next/navigation";

import AdminBillboardClient from "./admin-billboard-client";
import { resolveBillboard } from "@/lib/billboard-api";

type Props = {
  params: Promise<{ id: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const billboard = await resolveBillboard(id);

  if (!billboard) {
    return { title: "Billboard Not Found" };
  }

  return {
    title: `${billboard.name} — Admin | BillboardRent`,
    description: `Admin photo review for ${billboard.name} in ${billboard.city}.`,
  };
}

export default async function AdminBillboardPage({ params }: Props) {
  const { id } = await params;
  const billboard = await resolveBillboard(id);

  if (!billboard) {
    notFound();
  }

  return <AdminBillboardClient billboard={billboard} />;
}
