"use client";

import {
  CalendarCheck2,
  ComputerIcon,
  CreditCard,
  FileText,
  ListChecks,
  LogOut,
  Scale,
  Shield,
  Upload,
  type LucideIcon,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { getRoleHomePath } from "@/lib/auth/role-redirect";
import { handleSignOut } from "@/lib/google-oauth/login";
import { markInAppNavigation } from "@/lib/in-app-navigation";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { cn } from "@/lib/utils";
import { useUserStore } from "@/stores/user-store";

type AdminNavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
};

/** Every destination stays inside /admin/* — no owner/advertiser routes. */
const ADMIN_NAV_ITEMS: AdminNavItem[] = [
  { href: "/admin", label: "Admin", icon: Shield },
  { href: "/admin/my-inventory", label: "My Inventory", icon: ComputerIcon },
  { href: "/admin/upload", label: "Upload", icon: Upload },
  { href: "/admin/listings", label: "Listings", icon: ListChecks },
  { href: "/admin/bookings", label: "Bookings", icon: CalendarCheck2 },
  { href: "/admin/payments", label: "Payments", icon: CreditCard },
  { href: "/admin/disputes", label: "Disputes", icon: Scale },
  { href: "/admin/content", label: "Content", icon: FileText },
];

/**
 * Admin top nav (Figma 976:1483): single 65px row, px-48 at desktop,
 * 1px #e5e5e5 bottom border, nav gap-24, right bell + initials avatar.
 * The logo lockup is the existing app logo, kept untouched by design —
 * the Figma orange-square mark is intentionally not used.
 */
export function AdminTopNav() {
  const pathname = usePathname();
  const router = useRouter();
  const user = useUserStore((state) => state.user);

  // Same in-tab marker as TopNav, so AdminBackButton's history-aware
  // behaviour works on admin pages.
  useEffect(() => {
    if (typeof markInAppNavigation === "function") markInAppNavigation();
  }, []);

  async function onSignOut() {
    await handleSignOut();
    router.push("/login");
  }

  const fullName = user?.fullName?.trim() ?? "";
  const initials =
    fullName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "U";

  // Signed-in users land on their role home, never the public landing.
  const homeHref = user?.authenticated
    ? getRoleHomePath(user.primaryRole)
    : "/";

  const isActive = (href: string) =>
    href === "/admin"
      ? pathname === "/admin"
      : pathname === href || pathname?.startsWith(`${href}/`);

  return (
    <header className="sticky top-0 z-40 flex h-[65px] items-center justify-between gap-4 border-b border-[#e5e5e5] bg-background px-4 sm:px-6 lg:px-12">
      <div className="flex min-w-0 items-center gap-8">
        {/* Existing app logo — kept untouched per product decision. */}
        <Link href={homeHref} className="flex shrink-0 items-center gap-2">
          <Image
            src="/logo.svg"
            alt="BillboardKart Logo"
            width={36}
            height={36}
            className="h-9 w-9"
          />
          <span className="text-[17px] font-semibold tracking-tight">
            BillboardKart
          </span>
        </Link>

        <nav
          aria-label="Primary"
          className="flex min-w-0 items-center gap-6 overflow-x-auto"
        >
          {ADMIN_NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active = isActive(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex shrink-0 items-center gap-2 border-b-2 pb-[2px] text-sm leading-5 font-normal whitespace-nowrap transition",
                  active
                    ? "border-[#00000003] text-[#0a0a0a]"
                    : "border-transparent text-[#737373] hover:text-foreground",
                )}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="flex shrink-0 items-center gap-4">
        <NotificationBell variant="bare" />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Account menu"
              className="grid size-8 shrink-0 place-items-center rounded-full bg-[#f54900] text-xs leading-4 text-white"
            >
              {initials}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56 rounded-xl">
            <div className="px-3 py-2">
              <p className="font-medium">{user?.fullName ?? "User"}</p>
              <p className="truncate text-xs text-muted-foreground">
                {user?.email}
              </p>
            </div>

            <DropdownMenuSeparator />

            <DropdownMenuItem
              onClick={onSignOut}
              className="cursor-pointer text-destructive focus:text-destructive"
            >
              <LogOut className="mr-2 h-4 w-4" />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
