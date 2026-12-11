"use client";

import { MapPin } from "lucide-react";
import { useMemo } from "react";

import { AdminBackButton } from "@/components/admin/AdminBackButton";
import { AdminGate } from "@/components/admin/AdminGate";
import { AdminTopNav } from "@/components/admin/AdminTopNav";
import { BillboardGallery } from "@/components/billboard/BillboardGallery";
import type { Billboard } from "@/lib/billboards";

export default function AdminBillboardClient({
  billboard,
}: {
  billboard: Billboard;
}) {
  const photoCount = useMemo(() => {
    const source =
      billboard.images && billboard.images.length > 0
        ? billboard.images
        : billboard.image?.trim()
          ? [{ url: billboard.image }]
          : [];
    return new Set(
      source.filter((img) => img.url?.trim()).map((img) => img.url),
    ).size;
  }, [billboard.images, billboard.image]);

  const subline =
    [billboard.category, billboard.neighborhood, billboard.city]
      .filter(Boolean)
      .join(" · ") || billboard.address;

  return (
    <div className="min-h-screen bg-background">
      <AdminTopNav />

      <main className="mx-auto w-full max-w-[888px] px-4 py-6 sm:px-6">
        <AdminGate>
          {/* Header (291:828): 36px bordered back circle, gap 16 to titles. */}
          <div className="flex items-center gap-4">
            <AdminBackButton />
            <div className="flex min-w-0 flex-col gap-1">
              <h1 className="truncate text-sm leading-5 text-foreground">
                {billboard.name}
              </h1>
              <p className="flex items-center gap-1 text-sm leading-5 text-muted-foreground">
                <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{subline}</span>
              </p>
            </div>
          </div>

          {/* Photo gallery card (291:901): radius 16, padding 25, gap 16. */}
          <section
            aria-label="Photo gallery"
            className="mt-4 rounded-[16px] border border-border bg-card p-[25px] shadow-[0_1px_3px_rgba(0,0,0,0.1),0_1px_2px_-1px_rgba(0,0,0,0.1)]"
          >
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <h2 className="text-base leading-6 text-foreground">
                  Photo gallery
                </h2>
                <p className="text-sm leading-5 text-muted-foreground">
                  {photoCount === 1
                    ? "1 photo submitted by owner"
                    : `${photoCount} photos submitted by owner`}
                </p>
              </div>
              <BillboardGallery
                variant="admin"
                images={billboard.images}
                fallbackUrl={billboard.image}
                name={billboard.name}
              />
            </div>
          </section>
        </AdminGate>
      </main>
    </div>
  );
}
