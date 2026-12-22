"use client";

import {
  connectionPillLabel,
  connectionStateAnnouncement,
  type ConnectionPillState,
} from "@/domain/connection";
import { cn } from "@/lib/utils";

export function ConnectionPill({ state }: { state: ConnectionPillState }) {
  const dotClass = state.kind === "connected" ? "bg-success" : "bg-warning";

  return (
    <>
      <span
        aria-hidden="true"
        data-kind={state.kind}
        className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border border-border/80 bg-background/60 px-2.5 text-xs text-muted-foreground"
      >
        <span className={cn("size-1.5 shrink-0 rounded-full", dotClass)} />
        {connectionPillLabel(state)}
      </span>
      <span role="status" aria-live="polite" className="sr-only">
        {connectionStateAnnouncement(state)}
      </span>
    </>
  );
}
