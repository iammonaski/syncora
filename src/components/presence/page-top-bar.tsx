"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  CaretRight,
  ChatCircle,
  FileText,
  ShareNetwork,
} from "@phosphor-icons/react/dist/ssr";
import { useTRPC } from "@/client/trpc";
import { MembersDialog } from "@/components/members/members-dialog";
import type { ConnectionPillState } from "@/domain/connection";
import { presenceTextColor } from "@/domain/colors";
import { initialsForName, presenceForPage } from "@/domain/presence";
import { useWorkspacePresence } from "@/components/presence/workspace-presence";
import { ConnectionPill } from "@/components/presence/connection-pill";
import { WorkspaceSidebarTrigger } from "@/components/layout/workspace-frame";
import {
  Avatar,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
} from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const MAX_AVATARS = 5;

interface Breadcrumb {
  id: string;
  title: string;
  icon: string | null;
}

interface CrumbItem {
  id: string;
  title: string;
  icon: string | null;
  href: string;
}

export function PageTopBar({
  workspaceId,
  pageId,
  breadcrumbs,
  pill,
  commentsOpen,
  onToggleComments,
}: {
  workspaceId: string;
  pageId: string;
  breadcrumbs: Breadcrumb[];
  pill: ConnectionPillState;
  commentsOpen: boolean;
  onToggleComments: () => void;
}) {
  const trpc = useTRPC();
  const [membersOpen, setMembersOpen] = useState(false);
  const workspaceQuery = useQuery(
    trpc.workspaces.get.queryOptions({ workspaceId })
  );
  const isOwner = workspaceQuery.data?.role === "owner";
  const canShare = isOwner && workspaceQuery.data?.inviteCode != null;
  const workspaceName = workspaceQuery.data?.name ?? "Workspace";
  const { users, currentUserId } = useWorkspacePresence();
  const viewers = presenceForPage(users, pageId);
  const visible = viewers.slice(0, MAX_AVATARS);
  const extra = viewers.length - visible.length;
  const otherNames = viewers
    .filter((viewer) => viewer.userId !== currentUserId)
    .map((viewer) => viewer.name);
  const presenceAnnouncement =
    otherNames.length > 0
      ? `Others on this page: ${otherNames.join(", ")}`
      : "No one else is on this page";

  const crumbs: CrumbItem[] = [
    {
      id: `workspace-${workspaceId}`,
      title: workspaceName,
      icon: null,
      href: `/w/${workspaceId}`,
    },
    ...breadcrumbs.map((crumb) => ({
      ...crumb,
      href: `/w/${workspaceId}/p/${crumb.id}`,
    })),
  ];

  return (
    <header className="grid h-12 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-1.5 border-b border-border bg-background/90 px-2.5 backdrop-blur supports-[backdrop-filter]:bg-background/75 sm:px-4">
      <div className="flex min-w-0 items-center gap-1.5">
        <WorkspaceSidebarTrigger className="shrink-0" />

        <nav
          aria-label="Breadcrumbs"
          className="flex min-w-0 flex-1 items-center gap-0.5 text-sm"
        >
          {crumbs.map((crumb, index) => {
            const isCurrent = index === crumbs.length - 1;
            return (
              <span
                key={crumb.id}
                className={cn(
                  "min-w-0 items-center gap-0.5",
                  isCurrent ? "flex" : "hidden sm:flex"
                )}
              >
                {index > 0 && (
                  <CaretRight className="hidden size-3 shrink-0 text-muted-foreground/50 sm:block" />
                )}
                {isCurrent ? (
                  <span
                    aria-current="page"
                    className="flex min-w-0 items-center gap-1.5 rounded-full px-1.5 py-1 text-foreground"
                  >
                    {crumb.icon && (
                      <span
                        aria-hidden="true"
                        className="flex size-4 shrink-0 items-center justify-center text-[15px] leading-none"
                      >
                        {crumb.icon}
                      </span>
                    )}
                    <span className="truncate font-medium">{crumb.title}</span>
                  </span>
                ) : (
                  <Link
                    href={crumb.href}
                    className="flex min-w-0 max-w-[180px] items-center gap-1.5 rounded-full px-1.5 py-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    {index > 0 && (
                      <span
                        aria-hidden="true"
                        className="flex size-4 shrink-0 items-center justify-center text-[15px] leading-none"
                      >
                        {crumb.icon ?? (
                          <FileText className="size-4 text-muted-foreground" />
                        )}
                      </span>
                    )}
                    <span className="truncate">{crumb.title}</span>
                  </Link>
                )}
              </span>
            );
          })}
        </nav>
      </div>

      <div className="flex items-center justify-center">
        <ConnectionPill state={pill} />
      </div>

      <div className="flex shrink-0 items-center justify-end gap-1 sm:gap-1.5">
        {viewers.length > 0 && (
          <AvatarGroup
            aria-label="People on this page"
            className="-space-x-1.5"
          >
            {visible.map((viewer) => {
              const label =
                viewer.userId === currentUserId
                  ? `${viewer.name} (you)`
                  : viewer.name;
              return (
                <Avatar
                  key={viewer.userId}
                  role="img"
                  aria-label={label}
                  title={label}
                  className="size-6"
                >
                  <AvatarFallback
                    className="text-[10px]"
                    style={{
                      backgroundColor: viewer.color,
                      color: presenceTextColor(viewer.color),
                    }}
                  >
                    {initialsForName(viewer.name)}
                  </AvatarFallback>
                </Avatar>
              );
            })}
            {extra > 0 && (
              <AvatarGroupCount
                aria-label={`${extra} more`}
                className="size-6 text-[10px]"
              >
                +{extra}
              </AvatarGroupCount>
            )}
          </AvatarGroup>
        )}

        {canShare && (
          <Button
            variant="ghost"
            size="sm"
            aria-label="Share workspace"
            onClick={() => setMembersOpen(true)}
            className="h-8 gap-1.5 rounded-full px-2 text-muted-foreground hover:text-foreground"
          >
            <ShareNetwork className="size-4" />
            <span className="hidden sm:inline">Share</span>
          </Button>
        )}

        <Button
          variant="ghost"
          size="icon"
          aria-label={commentsOpen ? "Hide comments" : "Show comments"}
          aria-expanded={commentsOpen}
          onClick={onToggleComments}
          className={cn(
            "size-8 rounded-full",
            commentsOpen
              ? "bg-muted text-foreground"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          <ChatCircle className="size-[18px]" />
        </Button>
      </div>

      <span role="status" aria-live="polite" className="sr-only">
        {presenceAnnouncement}
      </span>

      {isOwner && (
        <MembersDialog
          workspaceId={workspaceId}
          open={membersOpen}
          onOpenChange={setMembersOpen}
        />
      )}
    </header>
  );
}
