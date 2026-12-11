"use client";

import { ChevronLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { hasInAppNavigation } from "@/lib/in-app-navigation";

/**
 * Circular back control (291:828, node 291:1139): 36px circle, 1px
 * border, transparent fill, 20px chevron. Goes back in history when the
 * tab entered via in-app navigation, otherwise falls back to /browse —
 * same behaviour as the public billboard detail page.
 */
export function AdminBackButton({ label = "Back" }: { label?: string }) {
  const router = useRouter();

  // Captured on first render, before TopNav's mount effect marks this tab.
  const [canGoBack] = useState(
    () =>
      typeof window !== "undefined" &&
      typeof hasInAppNavigation === "function" &&
      hasInAppNavigation(),
  );

  const handleBack = () => {
    if (canGoBack) router.back();
    else router.push("/browse");
  };

  return (
    <button
      type="button"
      onClick={handleBack}
      aria-label={label}
      className="grid size-9 shrink-0 place-items-center rounded-full border border-border bg-transparent text-foreground transition hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
    >
      <ChevronLeft className="h-5 w-5" aria-hidden="true" />
    </button>
  );
}
