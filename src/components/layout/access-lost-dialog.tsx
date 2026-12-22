"use client";

import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

/**
 * Shown when the collaboration server terminally revokes access while a page
 * or workspace is open (removed from the workspace, workspace deleted, or page
 * deleted). The dialog stays open until the person leaves for a safe route.
 */
export function AccessLostDialog({
  open,
  title,
  description,
  actionLabel,
  actionHref,
}: {
  open: boolean;
  title: string;
  description: string;
  actionLabel: string;
  actionHref: string;
}) {
  const router = useRouter();

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        // The underlying document is gone; closing would leave a dead editor.
        if (nextOpen) return;
      }}
    >
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            onClick={() => router.push(actionHref)}
            className="h-9 rounded-full"
          >
            {actionLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
