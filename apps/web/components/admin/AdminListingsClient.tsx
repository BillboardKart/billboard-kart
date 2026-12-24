"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowUpDown,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";

import { EditBillboardDrawer } from "@/components/admin/EditBillboardDrawer";
import {
  FigmaApproveIcon,
  FigmaEditIcon,
  FigmaRejectIcon,
  FigmaViewIcon,
} from "@/components/admin/FigmaActionIcons";
import { RejectBillboardDialog } from "@/components/admin/RejectBillboardDialog";
import {
  approveBillboard,
  fetchReviewQueue,
  rejectBillboard,
  type ReviewQueueItem,
  type ReviewQueueResult,
  type ReviewQueueSort,
  type ReviewQueueTab,
} from "@/lib/admin-api";
import { cn } from "@/lib/utils";

const PAGE_LIMIT = 10;

const TABS: Array<{ value: ReviewQueueTab; label: string }> = [
  { value: "queue", label: "Queue" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
];

const AVATAR_COLORS = [
  "#f54900",
  "#0f766e",
  "#ca8a04",
  "#1e3a5f",
  "#7c2d12",
  "#365314",
];

const PILL_STYLES: Record<string, string> = {
  "Pending review": "bg-[#fef3c6] text-[#92400e]",
  Approved: "bg-[#dcfce7] text-[#008236]",
  Complete: "bg-[#dcfce7] text-[#008236]",
  Rejected: "bg-[#ffe2e2] text-[#c10007]",
  Missing: "bg-[#ffe2e2] text-[#c10007]",
  "In progress": "bg-[#fef3c6] text-[#92400e]",
};

function Pill({ label }: { label: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap",
        PILL_STYLES[label] ?? "bg-[#f5f5f5] text-[#404040]",
      )}
    >
      {label}
    </span>
  );
}

function initialsFor(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "?"
  );
}

function avatarColorFor(name: string): string {
  let hash = 0;
  for (const char of name) hash += char.charCodeAt(0);
  return AVATAR_COLORS[hash % AVATAR_COLORS.length] ?? "#f54900";
}

function formatSubmitted(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/**
 * Listing Review Queue (Figma 291:441). Tabs switch the server-side
 * lifecycle filter (pending_review / active / rejected); approve and
 * reject act on pending items only and refetch on success.
 */
export default function AdminListingsClient({
  initialTab,
}: {
  initialTab?: ReviewQueueTab;
}) {
  const [tab, setTab] = useState<ReviewQueueTab>(initialTab ?? "queue");
  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<ReviewQueueSort>("newest");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<ReviewQueueResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<ReviewQueueItem | null>(
    null,
  );
  const [editId, setEditId] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    const timeout = window.setTimeout(() => setQuery(searchInput.trim()), 300);
    return () => window.clearTimeout(timeout);
  }, [searchInput]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchReviewQueue(tab, { search: query, page, limit: PAGE_LIMIT, sort })
      .then((data) => {
        if (cancelled) return;
        setResult(data);
        setError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setResult(null);
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load the review queue. Please try again.",
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tab, query, page, sort, nonce]);

  const changeTab = (next: ReviewQueueTab) => {
    setTab(next);
    setPage(1);
    setError(null);
  };

  const handleApprove = useCallback(async (item: ReviewQueueItem) => {
    setBusyId(item.id);
    setError(null);
    try {
      await approveBillboard(item.id);
      setNonce((value) => value + 1);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not approve this billboard.",
      );
    } finally {
      setBusyId(null);
    }
  }, []);

  const handleReject = useCallback(
    async (reason: string) => {
      if (!rejectTarget) return;
      setBusyId(rejectTarget.id);
      setError(null);
      try {
        await rejectBillboard(rejectTarget.id, reason);
        setRejectTarget(null);
        setNonce((value) => value + 1);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Could not reject this billboard.",
        );
      } finally {
        setBusyId(null);
      }
    },
    [rejectTarget],
  );

  const retry = useCallback(() => setNonce((value) => value + 1), []);

  const pagination = result?.pagination;
  const items = result?.items ?? [];

  return (
    <div className="flex flex-col gap-8">
      {/* Header (291:488): title + pending pill, toggle right */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-4">
            <h1 className="text-[30px] leading-9 font-normal tracking-[-0.75px] text-[#0a0a0a]">
              Listing Review Queue
            </h1>
            <span className="inline-flex items-center rounded-full bg-[#fff0d1] px-3 py-1 text-xs leading-4 text-[#f54900]">
              {result?.pendingCount ?? 0} pending review
            </span>
          </div>
          <p className="mt-1 text-sm leading-5 text-[#737373]">
            Review submitted billboards before they go live
          </p>
        </div>

        {/* Figma Toggle (413:273): #f5f5f5 shell r12, active = #fff0ea/#f54900 */}
        <div
          role="tablist"
          aria-label="Review queue filter"
          className="inline-flex gap-2 rounded-xl bg-[#f5f5f5] px-2 py-1"
        >
          {TABS.map((entry) => (
            <button
              key={entry.value}
              type="button"
              role="tab"
              aria-selected={tab === entry.value}
              onClick={() => changeTab(entry.value)}
              className={cn(
                "flex h-[29px] items-center justify-center rounded-lg border px-3 text-sm whitespace-nowrap transition",
                tab === entry.value
                  ? "border-[#f54900] bg-[#fff0ea] font-bold text-[#0a0a0a]"
                  : "border-[#e5e5e5] bg-white font-medium text-[#0a0a0a] hover:bg-[#fafafa]",
              )}
            >
              {entry.label}
            </button>
          ))}
        </div>
      </div>

      {/* Controls: search + sort */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#737373]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchInput}
            onChange={(event) => {
              setSearchInput(event.target.value);
              setPage(1);
            }}
            placeholder="Search owners or cities"
            aria-label="Search owners or cities"
            className="h-9 w-full rounded-lg border border-[#e5e5e5] bg-white pr-3 pl-9 text-sm text-[#0a0a0a] outline-none placeholder:text-[#737373] focus:border-[#f54900]"
          />
        </div>
        <div className="relative">
          <ArrowUpDown
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#737373]"
            aria-hidden="true"
          />
          <select
            value={sort}
            onChange={(event) => {
              setSort(event.target.value as ReviewQueueSort);
              setPage(1);
            }}
            aria-label="Sort submissions"
            className="h-9 appearance-none rounded-lg border border-[#e5e5e5] bg-white pr-8 pl-9 text-sm text-[#0a0a0a] outline-none focus:border-[#f54900]"
          >
            <option value="newest">Newest submitted</option>
            <option value="oldest">Oldest submitted</option>
          </select>
          <ChevronDown
            className="pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-[#737373]"
            aria-hidden="true"
          />
        </div>
      </div>

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <span className="flex items-center gap-2">
            <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
            {error}
          </span>
          <button
            type="button"
            onClick={retry}
            className="rounded-lg border border-red-300 bg-background px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      )}

      {/* Table */}
      <div className="overflow-x-auto rounded-xl border border-[#e5e5e5] bg-white shadow-[0px_1px_3px_0px_rgba(0,0,0,0.1),0px_1px_2px_-1px_rgba(0,0,0,0.1)]">
        <table className="w-full min-w-[920px] text-sm">
          <thead>
            <tr className="border-b border-[#e5e5e5] bg-[#fafafa] text-left text-xs font-medium tracking-wide text-[#737373] uppercase">
              <th className="px-4 py-3">Owner</th>
              <th className="px-4 py-3">City</th>
              <th className="px-4 py-3">Media type</th>
              <th className="px-4 py-3">Submitted</th>
              <th className="px-4 py-3">Verification</th>
              <th className="px-4 py-3">Documents</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#e5e5e5]">
            {loading ? (
              <tr>
                <td
                  colSpan={7}
                  className="px-4 py-10 text-center text-[#737373]"
                >
                  Loading review queue…
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="px-4 py-10 text-center text-[#737373]"
                >
                  {error
                    ? "No listings could be loaded."
                    : tab === "queue"
                      ? "No listings are waiting for review."
                      : tab === "approved"
                        ? "No billboards have been approved yet."
                        : "No billboards have been rejected yet."}
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr
                  key={item.id}
                  className="transition-colors hover:bg-[#fafafa]"
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <span
                        aria-hidden="true"
                        className="grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold text-white"
                        style={{
                          backgroundColor: avatarColorFor(
                            item.owner.displayName,
                          ),
                        }}
                      >
                        {initialsFor(item.owner.displayName)}
                      </span>
                      <span className="min-w-0">
                        <span className="block max-w-[220px] truncate font-medium text-[#0a0a0a]">
                          {item.owner.displayName}
                        </span>
                        {item.rejectionReason && (
                          <span className="block max-w-[220px] truncate text-xs text-[#737373]">
                            {item.rejectionReason}
                          </span>
                        )}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-[#0a0a0a]">
                    {item.city}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-[#0a0a0a]">
                    {item.mediaType}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-[#0a0a0a]">
                    {formatSubmitted(item.submittedAt)}
                  </td>
                  <td className="px-4 py-3">
                    <Pill label={item.verification} />
                  </td>
                  <td className="px-4 py-3">
                    <Pill label={item.documents} />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      {tab === "queue" && (
                        <>
                          <button
                            type="button"
                            aria-label={`Approve ${item.name}`}
                            title="Approve"
                            disabled={busyId === item.id}
                            onClick={() => void handleApprove(item)}
                            className="grid size-8 place-items-center rounded-md transition hover:bg-[#dcfce7] disabled:opacity-40"
                          >
                            <FigmaApproveIcon className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Reject ${item.name}`}
                            title="Reject"
                            disabled={busyId === item.id}
                            onClick={() => setRejectTarget(item)}
                            className="grid size-8 place-items-center rounded-md transition hover:bg-[#ffe2e2] disabled:opacity-40"
                          >
                            <FigmaRejectIcon className="h-4 w-4" />
                          </button>
                        </>
                      )}
                      {tab !== "rejected" && (
                        <button
                          type="button"
                          aria-label={`Edit ${item.name}`}
                          title="Edit"
                          onClick={() => setEditId(item.id)}
                          className="grid size-8 place-items-center rounded-md transition hover:bg-[#f5f5f5]"
                        >
                          <FigmaEditIcon className="h-4 w-4" />
                        </button>
                      )}
                      <Link
                        href={`/admin/billboards/${item.id}`}
                        aria-label={`View ${item.name}`}
                        title="View"
                        className="grid size-8 place-items-center rounded-md transition hover:bg-[#f5f5f5]"
                      >
                        <FigmaViewIcon className="h-4 w-4" />
                      </Link>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination (Figma: Rows per page 10 · numbered pages) */}
      {pagination && pagination.total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-[#737373]">
          <span className="flex items-center gap-2">
            Rows per page
            <span className="rounded-md border border-[#e5e5e5] bg-white px-2 py-1 text-[#0a0a0a]">
              {PAGE_LIMIT}
            </span>
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Previous page"
              disabled={!pagination.hasPrev || loading}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
              className="grid size-8 place-items-center rounded-md border border-[#e5e5e5] bg-white text-[#0a0a0a] transition enabled:hover:bg-[#f5f5f5] disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            {Array.from(
              { length: pagination.totalPages },
              (_, index) => index + 1,
            ).map((pageNumber) => (
              <button
                key={pageNumber}
                type="button"
                aria-label={`Page ${pageNumber}`}
                aria-current={
                  pagination.page === pageNumber ? "page" : undefined
                }
                onClick={() => setPage(pageNumber)}
                className={cn(
                  "grid size-8 place-items-center rounded-md border text-sm transition",
                  pagination.page === pageNumber
                    ? "border-[#0a0a0a] bg-[#0a0a0a] font-medium text-white"
                    : "border-[#e5e5e5] bg-white text-[#0a0a0a] hover:bg-[#f5f5f5]",
                )}
              >
                {pageNumber}
              </button>
            ))}
            <button
              type="button"
              aria-label="Next page"
              disabled={!pagination.hasNext || loading}
              onClick={() =>
                setPage((value) => Math.min(pagination.totalPages, value + 1))
              }
              className="grid size-8 place-items-center rounded-md border border-[#e5e5e5] bg-white text-[#0a0a0a] transition enabled:hover:bg-[#f5f5f5] disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <EditBillboardDrawer
        billboardId={editId}
        open={editId !== null}
        onOpenChange={(open) => {
          if (!open) setEditId(null);
        }}
        onSaved={() => setNonce((value) => value + 1)}
      />
      <RejectBillboardDialog
        open={rejectTarget !== null}
        onOpenChange={(open) => {
          if (!open) setRejectTarget(null);
        }}
        billboardName={rejectTarget?.name ?? ""}
        pending={busyId !== null}
        onConfirm={handleReject}
      />
    </div>
  );
}
