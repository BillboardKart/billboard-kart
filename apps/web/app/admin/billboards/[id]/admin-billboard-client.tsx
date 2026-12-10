"use client";

import { ChevronLeft, MapPin } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { TopNav } from "@/components/app/TopNav";
import { BillboardGallery } from "@/components/billboard/BillboardGallery";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { Billboard } from "@/lib/billboards";
import { hasInAppNavigation } from "@/lib/in-app-navigation";
import { useUserStore } from "@/stores/user-store";

export default function AdminBillboardClient({
  billboard,
}: {
  billboard: Billboard;
}) {
  const router = useRouter();
  const user = useUserStore((state) => state.user);
  const isLoading = useUserStore((state) => state.isLoading);

  // Captured on first render, before TopNav's mount effect marks this tab —
  // same history-aware back behaviour as the public detail page.
  const [canGoBack] = useState(
    () =>
      typeof window !== "undefined" &&
      typeof hasInAppNavigation === "function" &&
      hasInAppNavigation(),
  );

  // Middleware already redirects users without a Supabase session to /login.
  // This covers the case where the session exists but the profile store
  // has been cleared (e.g. failed profile load). Mirrors AdminOverview.
  useEffect(() => {
    if (!isLoading && (!user || !user.authenticated)) {
      router.replace("/login");
    }
  }, [isLoading, user, router]);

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

  if (isLoading || !user || !user.authenticated) {
    return (
      <div className="min-h-screen bg-background">
        <TopNav />
        <main className="mx-auto w-full max-w-[888px] px-4 py-6 sm:px-6">
          <p className="text-muted-foreground">Loading…</p>
        </main>
      </div>
    );
  }

  if (user.primaryRole !== "admin") {
    return (
      <div className="min-h-screen bg-background">
        <TopNav />
        <main className="mx-auto w-full max-w-[888px] px-4 py-6 sm:px-6">
          <Card className="rounded-3xl border-border p-8 shadow-none">
            <Badge variant="secondary">Forbidden</Badge>
            <h1 className="mt-4 text-2xl font-semibold tracking-tight">
              Admin access required
            </h1>
            <p className="mt-2 text-muted-foreground">
              You are signed in as {user.email}, but this workspace is only
              available to administrator accounts.
            </p>
            <Button asChild className="mt-6 rounded-sm">
              <Link href="/">Go to home</Link>
            </Button>
          </Card>
        </main>
      </div>
    );
  }

  const handleBack = () => {
    if (canGoBack) router.back();
    else router.push("/browse");
  };

  const subline =
    [billboard.category, billboard.neighborhood, billboard.city]
      .filter(Boolean)
      .join(" · ") || billboard.address;

  return (
    <div className="min-h-screen bg-background">
      <TopNav />

      <main className="mx-auto w-full max-w-[888px] px-4 py-6 sm:px-6">
        {/* Header (291:828): 36px bordered back circle, gap 16 to titles. */}
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={handleBack}
            aria-label="Back"
            className="grid size-9 shrink-0 place-items-center rounded-full border border-border bg-transparent text-foreground transition hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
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
      </main>
    </div>
  );
}
