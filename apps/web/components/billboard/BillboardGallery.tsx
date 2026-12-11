"use client";

import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Sparkles,
} from "lucide-react";
import Image from "next/image";
import { useMemo, useRef, useState } from "react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import type { BillboardImage } from "@/lib/billboards";
import { cn } from "@/lib/utils";

interface BillboardGalleryProps {
  images?: BillboardImage[];
  /** Legacy single-image fallback (dummy data / Browse-shaped payloads). */
  fallbackUrl?: string;
  name: string;
  isMaintenance?: boolean;
  /**
   * "public" (default) keeps the detail-page styling. "admin" applies the
   * 291:828 Listing Decision gallery styling (fixed h320 stage, radius 12,
   * solid-white inset-16 controls, h80 thumbs with orange selected ring,
   * no counter/fullscreen/maintenance overlays).
   */
  variant?: "public" | "admin";
}

const STAGE_SIZES = "(max-width: 1024px) 100vw, 888px";
const ADMIN_STAGE_SIZES = "(max-width: 1024px) 100vw, 838px";
const SWIPE_THRESHOLD_PX = 40;

export function BillboardGallery({
  images,
  fallbackUrl,
  name,
  isMaintenance = false,
  variant = "public",
}: BillboardGalleryProps) {
  const isAdmin = variant === "admin";
  const gallery = useMemo<BillboardImage[]>(() => {
    const source =
      images && images.length > 0
        ? images
        : fallbackUrl?.trim()
          ? [{ url: fallbackUrl, isPrimary: true, sortOrder: 0 }]
          : [];
    const seen = new Set<string>();
    return source
      .filter((img) => img.url?.trim())
      .sort(
        (a, b) =>
          Number(b.isPrimary ?? false) - Number(a.isPrimary ?? false) ||
          (a.sortOrder ?? 0) - (b.sortOrder ?? 0),
      )
      .filter((img) => {
        if (seen.has(img.url)) return false;
        seen.add(img.url);
        return true;
      });
  }, [images, fallbackUrl]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const suppressClick = useRef(false);

  // Gallery contents can change between navigations (e.g. resolved data).
  const safeIndex = Math.min(activeIndex, Math.max(gallery.length - 1, 0));
  const active = gallery[safeIndex];
  const hasMultiple = gallery.length > 1;

  const goTo = (index: number) => {
    if (!hasMultiple) return;
    setActiveIndex(((index % gallery.length) + gallery.length) % gallery.length);
  };
  const goNext = () => goTo(safeIndex + 1);
  const goPrev = () => goTo(safeIndex - 1);

  const onTouchStart = (e: React.TouchEvent) => {
    suppressClick.current = false;
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const startX = touchStartX.current;
    touchStartX.current = null;
    if (startX === null || !hasMultiple) return;
    const delta = (e.changedTouches[0]?.clientX ?? startX) - startX;
    if (Math.abs(delta) < SWIPE_THRESHOLD_PX) return;
    suppressClick.current = true;
    if (delta < 0) goNext();
    else goPrev();
  };

  const openLightbox = () => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    setLightboxOpen(true);
  };

  if (!active) {
    return (
      <div
        className={cn(
          "grid place-items-center bg-secondary text-muted-foreground",
          isAdmin
            ? "h-80 rounded-[12px]"
            : "aspect-16/10 rounded-3xl border border-border",
        )}
      >
        <div className="flex flex-col items-center gap-2 text-sm">
          <Camera className="h-8 w-8" aria-hidden />
          No photos available
        </div>
      </div>
    );
  }

  const altFor = (index: number) =>
    `${name} — site view ${index + 1} of ${gallery.length}`;

  return (
    <div>
      {/* Stage: fixed aspect keeps CLS at zero and the sticky calendar put. */}
      <div
        className={cn(
          "relative overflow-hidden bg-secondary",
          isAdmin
            ? "h-80 rounded-[12px]"
            : "aspect-16/10 rounded-3xl border border-border",
        )}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        <button
          type="button"
          onClick={openLightbox}
          aria-label={`View photo ${safeIndex + 1} of ${gallery.length} fullscreen`}
          className="absolute inset-0 cursor-zoom-in"
        >
          <Image
            key={active.url}
            src={active.url}
            alt={altFor(safeIndex)}
            fill
            priority={safeIndex === 0}
            fetchPriority={safeIndex === 0 ? "high" : undefined}
            sizes={isAdmin ? ADMIN_STAGE_SIZES : STAGE_SIZES}
            className="object-cover"
          />
        </button>

        {hasMultiple && (
          <>
            {!isAdmin && (
              <span className="absolute left-4 top-4 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-white backdrop-blur">
                {safeIndex + 1} / {gallery.length}
              </span>
            )}
            <button
              type="button"
              aria-label="Previous photo"
              onClick={goPrev}
              className={cn(
                "absolute top-1/2 z-10 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full transition",
                isAdmin
                  ? "left-4 bg-white text-foreground shadow-[0_2px_8px_rgba(0,0,0,0.22)] hover:bg-white/90"
                  : "left-3 bg-background/90 shadow-sm backdrop-blur hover:bg-background",
              )}
            >
              <ChevronLeft
                className={isAdmin ? "h-6 w-6" : "h-5 w-5"}
                strokeWidth={isAdmin ? 1.5 : undefined}
              />
            </button>
            <button
              type="button"
              aria-label="Next photo"
              onClick={goNext}
              className={cn(
                "absolute top-1/2 z-10 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full transition",
                isAdmin
                  ? "right-4 bg-white text-foreground shadow-[0_2px_8px_rgba(0,0,0,0.22)] hover:bg-white/90"
                  : "right-3 bg-background/90 shadow-sm backdrop-blur hover:bg-background",
              )}
            >
              <ChevronRight
                className={isAdmin ? "h-6 w-6" : "h-5 w-5"}
                strokeWidth={isAdmin ? 1.5 : undefined}
              />
            </button>
          </>
        )}

        {!isAdmin && isMaintenance && (
          <span className="absolute bottom-4 left-4 inline-flex items-center gap-1.5 rounded-full bg-foreground px-3 py-1.5 text-xs font-medium text-background">
            <Sparkles className="h-3.5 w-3.5" /> Under Maintenance
          </span>
        )}

        {!isAdmin && (
          <button
            type="button"
            onClick={openLightbox}
            aria-label="View fullscreen"
            className="absolute bottom-4 right-4 z-10 grid h-10 w-10 place-items-center rounded-full bg-background/90 backdrop-blur transition hover:bg-background"
          >
            <Maximize2 className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Filmstrip: offloads the "more angles exist" signal without a carousel lib.
          Admin (291:828): h80, gap12, radius8, 3px inset #f54900 when selected. */}
      {hasMultiple && (
        <div
          className={cn(
            "mt-3 flex snap-x gap-3 overflow-x-auto pb-1",
            !isAdmin && "-mx-4 px-4 sm:mx-0 sm:px-0",
          )}
          aria-label="Billboard photos"
        >
          {gallery.map((img, index) => {
            const selected = index === safeIndex;
            return (
              <button
                key={img.id ?? img.url}
                type="button"
                onClick={() => setActiveIndex(index)}
                onFocus={() => setActiveIndex(index)}
                aria-label={`View photo ${index + 1}: ${altFor(index)}`}
                aria-current={selected}
                className={cn(
                  "relative shrink-0 snap-start overflow-hidden bg-secondary",
                  isAdmin
                    ? "h-20 max-w-[200px] min-w-24 flex-1 basis-0 rounded-[8px]"
                    : "h-16 w-24 rounded-xl border border-border transition",
                  !isAdmin &&
                    (selected
                      ? "ring-2 ring-foreground ring-offset-2 ring-offset-background"
                      : "opacity-70 hover:opacity-100"),
                )}
              >
                <Image
                  src={img.url}
                  alt=""
                  fill
                  loading="lazy"
                  sizes={isAdmin ? "(max-width: 768px) 96px, 200px" : "96px"}
                  className="object-cover"
                />
                {isAdmin && selected && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-[8px] border-[3px] border-[#f54900]"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Lightbox: object-contain so sightlines are judged uncropped. */}
      <Dialog open={lightboxOpen} onOpenChange={setLightboxOpen}>
        <DialogContent
          className="max-h-[92dvh] w-full max-w-[calc(100%-1rem)] gap-3 p-3 sm:max-w-5xl sm:p-4"
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") goNext();
            if (e.key === "ArrowLeft") goPrev();
          }}
        >
          <DialogTitle className="sr-only">
            {altFor(safeIndex)}
          </DialogTitle>
          <DialogDescription className="sr-only">
            Use arrow keys or swipe to browse photos of {name}.
          </DialogDescription>
          <div
            className="relative h-[70dvh] w-full sm:h-[75dvh]"
            onTouchStart={onTouchStart}
            onTouchEnd={onTouchEnd}
          >
            <Image
              key={active.url}
              src={active.url}
              alt={altFor(safeIndex)}
              fill
              sizes="90vw"
              className="object-contain"
            />
            {hasMultiple && (
              <>
                <button
                  type="button"
                  aria-label="Previous photo"
                  onClick={goPrev}
                  className={cn(
                    "absolute left-2 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full transition",
                    isAdmin
                      ? "bg-white text-foreground shadow-[0_2px_8px_rgba(0,0,0,0.22)] hover:bg-white/90"
                      : "bg-background/90 shadow-sm backdrop-blur hover:bg-background",
                  )}
                >
                  <ChevronLeft
                    className={isAdmin ? "h-6 w-6" : "h-5 w-5"}
                    strokeWidth={isAdmin ? 1.5 : undefined}
                  />
                </button>
                <button
                  type="button"
                  aria-label="Next photo"
                  onClick={goNext}
                  className={cn(
                    "absolute right-2 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full transition",
                    isAdmin
                      ? "bg-white text-foreground shadow-[0_2px_8px_rgba(0,0,0,0.22)] hover:bg-white/90"
                      : "bg-background/90 shadow-sm backdrop-blur hover:bg-background",
                  )}
                >
                  <ChevronRight
                    className={isAdmin ? "h-6 w-6" : "h-5 w-5"}
                    strokeWidth={isAdmin ? 1.5 : undefined}
                  />
                </button>
              </>
            )}
          </div>
          <p className="text-center text-sm text-muted-foreground">
            {safeIndex + 1} / {gallery.length} · {name}
          </p>
        </DialogContent>
      </Dialog>
    </div>
  );
}
