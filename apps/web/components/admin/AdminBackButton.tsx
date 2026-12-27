"use client";

import { BackButton } from "@/components/app/BackButton";

/**
 * Admin back control: the shared history-aware BackButton with an
 * admin-scoped fallback. Deep-linking any /admin/* page falls back to
 * the Admin Dashboard (/admin) — never to /browse or an owner route.
 */
export function AdminBackButton({ label = "Back" }: { label?: string }) {
  return <BackButton fallback="/admin" label={label} />;
}
