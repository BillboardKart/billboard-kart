"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useUserStore } from "@/stores/user-store";

export default function AdminOverview() {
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
          <Link href="/">Go to home</Link>
        </Button>
      </Card>
    );
  }

  return (
    <div className="space-y-8">
      <Card className="rounded-3xl border-border p-8 shadow-none">
        <Badge variant="secondary">Admin</Badge>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight">
          Welcome, {user.fullName ?? "Admin"}
        </h1>
        <p className="mt-2 text-muted-foreground">
          Signed in as {user.email} · role: {user.primaryRole} · status:{" "}
          {user.status}
        </p>
        <p className="mt-4 max-w-2xl text-sm leading-6 text-muted-foreground">
          There is no admin console in this app yet — this page is the admin
          landing page. API-side authorization already understands the{" "}
          <code>admin</code> role (accounts must have{" "}
          <code>primaryRole = admin</code> and <code>status = active</code>),
          so admin-gated endpoints will work with this session.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button asChild variant="outline" className="rounded-sm">
            <Link href="/browse">Browse billboards</Link>
          </Button>
          <Button asChild variant="outline" className="rounded-sm">
            <Link href="/account">My account</Link>
          </Button>
        </div>
      </Card>
    </div>
  );
}
