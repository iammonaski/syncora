"use client";

import type { ReactNode } from "react";
import { WorkspacePresenceProvider } from "@/components/presence/workspace-presence";

/** Shared workspace shell supplying presence awareness to sidebar and pages. */
export function WorkspaceShell({
  workspaceId,
  userId,
  userName,
  children,
}: {
  workspaceId: string;
  userId: string;
  userName: string;
  children: ReactNode;
}) {
  return (
    <WorkspacePresenceProvider
      workspaceId={workspaceId}
      userId={userId}
      userName={userName}
    >
      <div className="flex min-h-0 flex-1">{children}</div>
    </WorkspacePresenceProvider>
  );
}
