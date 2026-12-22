"use client";

import type { ReactNode } from "react";
import { AccessLostDialog } from "@/components/layout/access-lost-dialog";
import {
  WorkspacePresenceProvider,
  useWorkspacePresence,
} from "@/components/presence/workspace-presence";

function WorkspaceAccessLostDialog() {
  const { accessLost } = useWorkspacePresence();
  return (
    <AccessLostDialog
      open={accessLost}
      title="This workspace is no longer available"
      description="It may have been deleted, or you may have been removed from it."
      actionLabel="Go to my workspaces"
      actionHref="/workspaces"
    />
  );
}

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
      {children}
      <WorkspaceAccessLostDialog />
    </WorkspacePresenceProvider>
  );
}
