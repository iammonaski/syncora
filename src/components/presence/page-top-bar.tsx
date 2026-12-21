"use client";

import { MessageSquare } from "lucide-react";
import type { ConnectionPillState } from "@/domain/connection";
import { presenceTextColor } from "@/domain/colors";
import { initialsForName, presenceForPage } from "@/domain/presence";
import { useWorkspacePresence } from "@/components/presence/workspace-presence";
import { ConnectionPill } from "@/components/presence/connection-pill";
import {
  Avatar,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
} from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";

const MAX_AVATARS = 5;

interface Breadcrumb {
  id: string;
  title: string;
  icon: string | null;
}

export function PageTopBar({
  pageId,
  breadcrumbs,
  pill,
  commentsOpen,
  onToggleComments,
}: {
  pageId: string;
  breadcrumbs: Breadcrumb[];
  pill: ConnectionPillState;
  commentsOpen: boolean;
  onToggleComments: () => void;
}) {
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

  return (
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2 sm:px-8">
      <nav
        aria-label="Breadcrumbs"
        className="flex min-w-0 flex-wrap items-center gap-1 text-xs text-muted-foreground"
      >
        {breadcrumbs.map((crumb, index) => (
          <span key={crumb.id} className="flex min-w-0 items-center gap-1">
            {index > 0 && <span aria-hidden="true">/</span>}
            <span aria-hidden="true">{crumb.icon ?? "📄"}</span>
            <span className="truncate">{crumb.title}</span>
          </span>
        ))}
      </nav>

      <div className="flex items-center gap-2">
        {viewers.length > 0 && (
          <AvatarGroup aria-label="People on this page">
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
                >
                  <AvatarFallback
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
                className="text-xs"
              >
                +{extra}
              </AvatarGroupCount>
            )}
          </AvatarGroup>
        )}
        <ConnectionPill state={pill} />
        <Button
          variant="ghost"
          size="icon"
          aria-label={commentsOpen ? "Hide comments" : "Show comments"}
          aria-expanded={commentsOpen}
          onClick={onToggleComments}
          className="size-10 rounded-full"
        >
          <MessageSquare className="size-4" />
        </Button>
      </div>
      <span role="status" aria-live="polite" className="sr-only">
        {presenceAnnouncement}
      </span>
    </header>
  );
}
