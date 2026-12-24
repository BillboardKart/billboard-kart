"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getRoleHomePath } from "@/lib/auth/role-redirect";
import { useUserStore } from "@/stores/user-store";

/**
 * Admin gate shared by every /admin/* page. Behaviour and copy carried
 * over verbatim from the former AdminOverview landing component.
 */
export function AdminGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const user = useUserStore((state) => state.user);
  const isLoading = useUserStore((state) => state.isLoading);

  // Middleware already redirects users without a Supabase session to /login.
  // This covers the case where the session exists but the profile store
  // has been cleared (e.g. failed profile load).
  useEffect(() => {
    if (!isLoading && (!user || !user.authenticated)) {
      router.replace("/login");
    }
  }, [isLoading, user, router]);

  if (isLoading || !user || !user.authenticated) {
    return <p className="text-muted-foreground">Loading…</p>;
  }

  if (user.primaryRole !== "admin") {
    return (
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
          <Link href={getRoleHomePath(user.primaryRole)}>
            Go to your dashboard
          </Link>
        </Button>
      </Card>
    );
  }

  return <>{children}</>;
}
