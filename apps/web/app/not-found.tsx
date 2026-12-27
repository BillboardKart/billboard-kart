"use client";

import Link from "next/link";

import { BackButton } from "@/components/app/BackButton";
import { Button } from "@/components/ui/button";
import { getRoleHomePath } from "@/lib/auth/role-redirect";
import { useUserStore } from "@/stores/user-store";

export default function NotFound() {
  const user = useUserStore((state) => state.user);
  const homeHref = user?.authenticated
    ? getRoleHomePath(user.primaryRole)
    : "/";

  return (
    <main className="mx-auto flex min-h-[70vh] w-full max-w-2xl flex-col items-center justify-center gap-4 px-6 text-center">
      <div className="mb-2 flex w-full justify-start">
        <BackButton fallback={homeHref} label="Go back" />
      </div>
      <p className="text-sm font-medium text-muted-foreground">404</p>
      <h1 className="text-3xl font-bold tracking-tight">Page not found</h1>
      <p className="max-w-md text-sm text-muted-foreground">
        The page you are looking for doesn&apos;t exist or may have moved. Head
        back to your home space to keep going.
      </p>
      <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
        <Button asChild>
          <Link href={homeHref}>Go Home</Link>
        </Button>
        {homeHref !== "/" && (
          <Button asChild variant="outline">
            <Link href="/">Public home</Link>
          </Button>
        )}
      </div>
    </main>
  );
}
