"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

/**
 * Optional rejection reason. When left blank the API falls back to the
 * standard policy guidance in the owner's notification.
 */
export function RejectBillboardDialog({
  open,
  onOpenChange,
  billboardName,
  pending = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  billboardName: string;
  pending?: boolean;
  onConfirm: (reason: string) => void | Promise<void>;
}) {
  const [reason, setReason] = useState("");

  useEffect(() => {
    if (open) setReason("");
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reject billboard</DialogTitle>
          <DialogDescription>
            {billboardName} will be moved to Rejected and the owner will be
            notified. Add an optional reason — otherwise standard policy
            guidance is sent.
          </DialogDescription>
        </DialogHeader>
        <Textarea
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Reason (optional) — e.g. Photos do not show the full structure"
          maxLength={1000}
          rows={4}
          aria-label="Rejection reason (optional)"
        />
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={pending}
            onClick={() => void onConfirm(reason)}
          >
            {pending ? "Rejecting…" : "Reject billboard"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
