"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter, useParams } from "next/navigation";

import {
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  Edit3,
  FileImage,
  Film,
  Folder,
  MapPin,
  Sparkles,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { TopNav } from "@/components/app/TopNav";
import { BackButton } from "@/components/app/BackButton";
// import { Stepper } from "@/components/app/Stepper";
import { useResolveBillboards } from "@/lib/use-resolve-billboards";
import { useSelection } from "@/lib/selection";
import {
  calculateOrderTotals,
  rentalDays,
  rentalLineSubtotal,
} from "@repo/pricing";
import { Button } from "@/components/ui/button";
import { MAX_FILE_SIZE_MB, getFileSizeError } from "@/lib/file-validation";

// const STEPS = [
//   { label: "Select Billboards" },
//   { label: "Choose Dates" },
//   { label: "Upload Artwork" },
//   { label: "Review Contract" },
// ];

function formatRentalPeriod(start: string, end: string): string {
  const fmt = (value: string, opts: Intl.DateTimeFormatOptions) => {
    const [y, m, d] = value.slice(0, 10).split("-").map(Number);
    if (!y) return value;
    return new Date(y, (m ?? 1) - 1, d ?? 1).toLocaleDateString("en-US", opts);
  };
  return `${fmt(start, { month: "short", day: "numeric" })} – ${fmt(end, {
    month: "short",
    day: "numeric",
    year: "numeric",
  })}`;
}

const staticPhoto =
  "https://images.unsplash.com/photo-1509316785289-025f5b846b35?auto=format&fit=crop&w=1200&q=80";

export default function UploadClient() {
  const router = useRouter();
  const params = useParams(); // 2. Grab the dynamic parameters from the URL path
  const urlBillboardId = params.id as string; // This will equal 'xyz-billboard'

  const selection = useSelection();
  const inputRef = useRef<HTMLInputElement>(null);

  const items = selection.items;

  const resolve = useResolveBillboards(items.map((it) => it.id));

  // Keep each billboard paired with its own selected dates.
  // Dummy data first, live API for ids the dummy dataset doesn't know.
  const lines = items.flatMap((item) => {
    const billboard = resolve(item.id);
    return billboard ? [{ billboard, item }] : [];
  });
  const billboards = lines.map((line) => line.billboard);

  const {
    subtotalAmount: subtotal,
    taxAmount: tax,
    serviceFeeAmount: serviceFee,
    totalAmount: total,
  } = calculateOrderTotals(
    lines.map((line) => ({
      weeklyPrice: line.billboard.weeklyPrice,
      days: rentalDays(line.item.startDate, line.item.endDate),
    })),
  );

  const [file, setFile] = useState<{ name: string; size?: number } | null>(
    selection.artworkName ? { name: selection.artworkName } : null,
  );

  const [fileError, setFileError] = useState("");

  const onFile = (f: File) => {
    const sizeError = getFileSizeError(f);
    if (sizeError) {
      // Reject oversized files: never store or submit them, keep any
      // previously selected valid file so the user can replace it.
      setFileError(sizeError);
      return;
    }
    setFileError("");
    setFile({ name: f.name, size: f.size });
    selection.setArtwork(f.name);
  };

  const goReview = () => {
    // Artwork is optional at this step — never fabricate a file.
    router.push(`/billboard/${urlBillboardId}/review`);
  };

  if (!selection.hydrated) {
    return (
      <div className="min-h-screen bg-background">
        <TopNav />
        <main className="mx-auto w-full max-w-350 px-4 py-16 text-center text-sm text-muted-foreground sm:px-6 lg:px-10">
          Loading your selection…
        </main>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="min-h-screen bg-background">
        <TopNav />
        <main className="mx-auto w-full max-w-350 px-4 py-16 text-center sm:px-6 lg:px-10">
          <h1 className="text-2xl font-bold">No billboards selected yet</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Choose a billboard and rental dates to continue booking.
          </p>
          <Link
            href="/browse"
            className="mt-6 inline-flex items-center justify-center rounded-sm bg-red-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-red-600/80"
          >
            Browse billboards
          </Link>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <TopNav />
      {/*
      <div className="border-b border-border bg-surface/60">
        <div className="mx-auto max-w-350 px-4 py-6 sm:px-6 lg:px-10">
          <Stepper steps={STEPS} current={3} />
        </div>
      </div>
      */}
      <main className="mx-auto grid w-full max-w-350 gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:px-10">
        <div className="min-w-0">
          <div className="mb-4">
            <BackButton
              fallback={`/billboard/${urlBillboardId}`}
              label="Back to billboard"
            />
          </div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Upload Your Artwork
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Make sure your file matches the billboard dimensions and specs
          </p>

          {/* Selected billboards */}
          <div className="mt-8">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">
                Selected Billboards ({billboards.length})
              </h2>
              <Link
                href="/browse"
                className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:opacity-80"
              >
                <Edit3 className="h-3.5 w-3.5" /> Edit
              </Link>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {billboards.map((b) => (
                <div
                  key={b.id}
                  className="grid grid-cols-[64px_minmax(0,1fr)] items-center gap-3 rounded-2xl border border-border bg-card p-3"
                >
                  <div className="relative h-14 w-16 overflow-hidden rounded-xl">
                    <Image
                      src={b.image}
                      alt={b.name}
                      fill
                      unoptimized
                      sizes="64px"
                      className="object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">
                      {b.name}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                      <MapPin className="h-3 w-3" />
                      <span className="truncate">{b.size}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Upload dropzone */}
          <label
            htmlFor="artwork-input"
            className="mt-6 flex cursor-pointer flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed border-border bg-surface/50 px-6 py-14 text-center transition hover:border-primary/50 hover:bg-surface"
          >
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-primary/10 text-primary">
              <UploadCloud className="h-6 w-6" />
            </span>
            <div>
              <div className="text-base font-semibold">
                Drag &amp; drop or click to upload
              </div>
              <div className="text-xs text-muted-foreground">
                JPG, PNG, MP4 — Max {MAX_FILE_SIZE_MB} MB
              </div>
            </div>
            <div className="mt-1 flex flex-wrap items-center justify-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1">
                <FileImage className="h-3 w-3" /> JPG
              </span>
              <span className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1">
                <FileImage className="h-3 w-3" /> PNG
              </span>
              <span className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1">
                <Film className="h-3 w-3" /> MP4
              </span>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                inputRef.current?.click();
              }}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-4 py-2 text-xs font-medium hover:border-foreground/20"
            >
              <Folder className="h-3.5 w-3.5" /> Browse Files
            </button>
            <input
              id="artwork-input"
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,video/mp4"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onFile(f);
                e.currentTarget.value = "";
              }}
            />
          </label>
          {fileError && (
            <p role="alert" className="mt-3 text-sm text-red-600">
              {fileError}
            </p>
          )}

          {/* Preview */}
          {file && (
            <div className="mt-6 overflow-hidden rounded-3xl border border-border bg-card">
              <div className="flex items-center justify-between border-b border-border p-4">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Sparkles className="h-4 w-4 text-primary" /> Preview
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200">
                  <CheckCircle2 className="h-3 w-3" /> Looks good
                </span>
              </div>
              <div className="relative aspect-video w-full overflow-hidden bg-secondary">
                <Image
                  src={staticPhoto}
                  alt="Artwork preview"
                  fill
                  priority // Loads the top preview asset faster
                  sizes="(max-w-1400px) 100vw, 1000px"
                  className="object-cover"
                />
                <div className="absolute left-4 bottom-4 z-10 rounded-lg bg-black/60 px-3 py-1.5 text-xs text-white backdrop-blur">
                  <div className="font-semibold">
                    {billboards[0]?.name ?? "Preview"}
                  </div>
                  <div className="text-white/70">{file.name}</div>
                </div>
              </div>
              <div className="flex items-center justify-between p-4">
                <div className="flex items-center gap-3">
                  <span className="grid h-9 w-9 place-items-center rounded-lg bg-primary/10 text-primary">
                    <FileImage className="h-4 w-4" />
                  </span>
                  <div>
                    <div className="text-sm font-semibold">{file.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {file.size != null
                        ? "Uploaded just now"
                        : "Previously selected"}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  {file.size != null
                    ? `${(file.size / 1_000_000).toFixed(1)} MB`
                    : null}
                  <button
                    type="button"
                    aria-label="Remove"
                    onClick={() => {
                      setFile(null);
                      setFileError("");
                      selection.setArtwork(null);
                    }}
                    className="grid h-8 w-8 place-items-center rounded-lg border border-border transition hover:text-destructive"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Guidelines */}
          <div className="mt-6 rounded-2xl border border-border bg-card p-5">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-secondary">
                <BookOpen className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-semibold">Design Guidelines</h3>
                <p className="text-xs text-muted-foreground">
                  Specs for best quality
                </p>
              </div>
            </div>
            <ul className="mt-4 space-y-2">
              {[
                { t: "Resolution", d: "Minimum 300 DPI at full size" },
                {
                  t: "Aspect Ratio",
                  d: "Match billboard ratio (e.g. 7:24 for 14×48 ft)",
                },
                {
                  t: "File Size",
                  d: `Max ${MAX_FILE_SIZE_MB} MB per file — RGB color mode`,
                },
              ].map((g) => (
                <li key={g.t} className="flex items-start gap-3">
                  <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-emerald-100 text-emerald-700">
                    ✓
                  </span>
                  <div>
                    <div className="text-sm font-semibold">{g.t}</div>
                    <div className="text-xs text-muted-foreground">{g.d}</div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Order Summary */}
        <aside className="lg:sticky lg:top-32 lg:self-start">
          <div className="rounded-3xl border border-gray-300 bg-amber-50/20 p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Order Summary</h2>
              <span className="rounded-full border border-border bg-background px-2.5 py-0.5 text-[11px] font-medium">
                {billboards.length} Billboards
              </span>
            </div>

            <div className="mt-4 space-y-3 border-t border-border pt-4">
              {lines.map(({ billboard: b, item }) => (
                <div
                  key={b.id}
                  className="flex items-start justify-between gap-3"
                >
                  <div className="flex min-w-0 items-start gap-2">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">
                        {b.name}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {b.city} · {b.size}
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 text-sm font-semibold">
                    ₹
                    {rentalLineSubtotal(
                      b.weeklyPrice,
                      item.startDate,
                      item.endDate,
                    ).toLocaleString("en-IN")}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 space-y-2 rounded-xl bg-secondary/60 p-3">
              {lines.map(({ billboard: b, item }) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between gap-2"
                >
                  <div className="flex min-w-0 items-center gap-2 text-sm">
                    <Calendar className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                        Rental Period
                      </div>
                      <div className="truncate text-sm font-semibold">
                        {item.startDate && item.endDate
                          ? formatRentalPeriod(item.startDate, item.endDate)
                          : "Dates not selected"}
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-md border border-border bg-background px-2 py-0.5 text-[11px] font-medium">
                    {rentalDays(item.startDate, item.endDate)} days
                  </span>
                </div>
              ))}
            </div>

            <dl className="mt-4 space-y-2 text-sm">
              <SummaryRow
                label="Subtotal"
                value={`₹${subtotal.toLocaleString("en-IN")}.00`}
              />
              <SummaryRow
                label="Tax (8.5%)"
                value={`₹${tax.toLocaleString("en-IN")}.00`}
              />
              <SummaryRow
                label="Service fee"
                value={`₹${serviceFee.toLocaleString("en-IN")}.00`}
              />
              <div className="my-2 h-px bg-border" />
              <div className="flex items-center justify-between">
                <span className="text-base font-bold">Total</span>
                <span className="text-lg font-bold text-red-600">
                  ₹{total.toLocaleString("en-IN")}.00
                </span>
              </div>
            </dl>

            <Button
              type="button"
              onClick={goReview}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-sm bg-red-600 hover:bg-red-600/80 px-4 py-3 text-sm font-semibold text-white transition h-11 sm:h-12 md:h-12"
            >
              Continue to Contract <ArrowRight className="h-4 w-4" />
            </Button>
            <p className="mt-2 text-center text-xs text-muted-foreground">
              By continuing you agree to our content policy
            </p>
          </div>
          <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            Secure checkout · Cancel anytime before approval
          </p>
        </aside>
      </main>
    </div>
  );
}

// Extracted internal subcomponent for code cleanliness & readability
function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}
