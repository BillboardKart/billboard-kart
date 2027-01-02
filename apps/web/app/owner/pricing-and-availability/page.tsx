import { redirect } from "next/navigation";

/** Pricing is managed per billboard now — pick one from My Inventory. */
export default function PricingAndAvailabilityPage() {
  redirect("/owner/my-inventory");
}
