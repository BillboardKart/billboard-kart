"use client";

import { ChevronLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { hasInAppNavigation } from "@/lib/in-app-navigation";
import { cn } from "@/lib/utils";

/**
 * Shared history-aware back control (AdminBackButton visual standard):
 * 36px circle, 1px border, transparent fill, 20px chevron.
 *
 * Goes back in history when the tab entered via in-app navigation
 * (marker set by TopNav/AdminTopNav on mount, captured on first render
 * before that effect runs), otherwise falls back to the supplied
 * role-scoped parent route — never off-site, never into another role's
 * section. Pass `fallback` for the current role's home/parent:
 * admin -> "/admin", owner -> "/owner/my-inventory",
 * advertiser -> "/browse" (or the flow parent, e.g. billboard detail).
 */
export function BackButton({
  fallback,
  label = "Back",
  className,
}: {
  fallback: string;
  label?: string;
  className?: string;
}) {
  const router = useRouter();

  // Captured on first render, before the nav's mount effect marks this tab.
  const [canGoBack] = useState(
    () =>
      typeof window !== "undefined" &&
      typeof hasInAppNavigation === "function" &&
      hasInAppNavigation(),
  );

  const handleBack = () => {
    if (canGoBack) router.back();
    else router.push(fallback);
  };

  return (
    <button
      type="button"
      onClick={handleBack}
      aria-label={label}
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-full border border-border bg-transparent text-foreground transition hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
        className,
      )}
    >
      <ChevronLeft className="h-5 w-5" aria-hidden="true" />
    </button>
  );
}
