import PricingAndAvailability from "@/components/owner/pricings/pricings-and-availability";

export default async function OwnerBillboardDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PricingAndAvailability billboardId={id} />;
}
