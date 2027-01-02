"use client";

import { InboxIcon } from "lucide-react";

import { BackButton } from "@/components/app/BackButton";
import { Badge } from "@/components/ui/badge";
import Image from "next/image";

export default function PricingHeader({
  name,
  subtitle,
  imageSrc,
  statusLabel,
}: {
  name?: string;
  subtitle?: string;
  imageSrc?: string;
  statusLabel?: string;
}) {
  return (
    <div className="sticky top-0 z-50 backdrop-blur-xs bg-[rgba(255,255,255,0.95)] border-b border-[#e5e5e5] w-full">
      <div className="flex items-center justify-between px-8 py-4 max-w-250 mx-auto">
        {/* Left: back + billboard info */}
        <div className="flex items-center gap-4 min-w-0">
          <BackButton fallback="/owner/my-inventory" label="Go back" />
          {/* Billboard thumbnail */}
          {imageSrc ? (
            <div className="relative rounded-2xl size-12 overflow-hidden border border-[#e5e5e5] shrink-0">
              <Image
                src={imageSrc}
                alt={name ?? "Billboard"}
                fill
                unoptimized
                className="absolute inset-0 w-full h-[143%] top-[-21%] object-cover"
              />
            </div>
          ) : null}
          <div className="flex flex-col gap-0.5 min-w-0">
            <p className="text-[20px] tracking-[-0.5px] text-[#0a0a0a] leading-7 font-normal truncate">
              {name ?? "Billboard details"}
            </p>
            <p className="text-[14px] text-[#737373] leading-5 truncate">
              {subtitle
                ? `${subtitle} · Set pricing and available dates for this listing.`
                : "Set pricing and available dates for this listing."}
            </p>
          </div>
        </div>
        {/* Status badge */}
        {statusLabel ? (
          <Badge
            variant="secondary"
            className="gap-1.5 px-3 py-1.5 rounded-full shrink-0"
          >
            <InboxIcon size={12} />
            {statusLabel}
          </Badge>
        ) : null}
      </div>
    </div>
  );
}
