import { AdminBackButton } from "@/components/admin/AdminBackButton";

/**
 * Nil-state shell for admin subpages whose data APIs do not exist yet.
 * Renders honest empty states — no placeholder records are invented.
 */
export function AdminPlaceholderPage({
  title,
  description,
  emptyMessage,
}: {
  title: string;
  description: string;
  emptyMessage: string;
}) {
  return (
    <div>
      <div className="flex items-center gap-4">
        <AdminBackButton label="Back to Admin Dashboard" />
        <div className="min-w-0">
          <h1 className="text-xl leading-6 font-semibold tracking-tight text-foreground">
            {title}
          </h1>
          <p className="mt-1 text-sm leading-5 text-muted-foreground">
            {description}
          </p>
        </div>
      </div>

      <div className="mt-6 grid place-items-center rounded-[8px] border border-dashed border-border bg-card px-6 py-16">
        <p className="text-center text-sm text-muted-foreground">
          {emptyMessage}
        </p>
      </div>
    </div>
  );
}
