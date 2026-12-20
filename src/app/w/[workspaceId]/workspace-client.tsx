"use client";

import { useState } from "react";
import Link from "next/link";
import { isTRPCClientError } from "@trpc/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, RefreshCw, UserMinus, Users } from "lucide-react";
import { toast } from "sonner";
import { useTRPC } from "@/client/trpc";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import type { WorkspaceRoleValue } from "@/shared/schemas";

const roleItems: Record<WorkspaceRoleValue, string> = {
  owner: "Owner",
  editor: "Editor",
  viewer: "Viewer",
};

function roleLabel(role: string): string {
  return role === "owner" || role === "editor" || role === "viewer"
    ? roleItems[role]
    : role;
}

function isLastOwnerError(error: unknown): boolean {
  if (!isTRPCClientError(error)) return false;
  return (
    error.data?.code === "BAD_REQUEST" &&
    error.message.toLowerCase().includes("at least one owner")
  );
}

function getInitials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function WorkspaceClient({ workspaceId }: { workspaceId: string }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [membersOpen, setMembersOpen] = useState(false);
  const workspaceQuery = useQuery(
    trpc.workspaces.get.queryOptions({ workspaceId })
  );

  const changeRole = useMutation(
    trpc.workspaces.changeMemberRole.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({
          queryKey: trpc.workspaces.get.queryKey({ workspaceId }),
        });
        toast.success("Role updated");
      },
      onError: (error) =>
        toast.error(
          isLastOwnerError(error)
            ? "A workspace needs at least one owner"
            : "Couldn't update that role. Try again"
        ),
    })
  );

  const removeMember = useMutation(
    trpc.workspaces.removeMember.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({
          queryKey: trpc.workspaces.get.queryKey({ workspaceId }),
        });
        toast.success("Member removed");
      },
      onError: (error) =>
        toast.error(
          isLastOwnerError(error)
            ? "A workspace needs at least one owner"
            : "Couldn't remove that member. Try again"
        ),
    })
  );

  const regenerateInvite = useMutation(
    trpc.workspaces.regenerateInvite.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({
          queryKey: trpc.workspaces.get.queryKey({ workspaceId }),
        });
        toast.success("Invite link regenerated");
      },
      onError: () => toast.error("Couldn't regenerate the link. Try again"),
    })
  );

  if (workspaceQuery.isLoading) {
    return (
      <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 p-4 sm:p-6">
        <Skeleton className="h-12 rounded-2xl" />
        <Skeleton className="h-48 rounded-2xl" />
      </div>
    );
  }

  if (workspaceQuery.isError || !workspaceQuery.data) {
    return (
      <main className="flex flex-1 items-center justify-center p-4">
        <Card className="w-full max-w-sm rounded-2xl">
          <CardHeader>
            <CardTitle className="text-xl font-medium">
              Workspace unavailable
            </CardTitle>
            <CardDescription>
              You don&apos;t have access to this workspace
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              render={<Link href="/workspaces">View my workspaces</Link>}
              nativeButton={false}
              className="h-10 rounded-full"
            />
          </CardContent>
        </Card>
      </main>
    );
  }

  const workspace = workspaceQuery.data;
  const inviteCode: string | null = workspace.inviteCode ?? null;
  const isOwner = workspace.role === "owner";
  const canShareInvite = isOwner && inviteCode !== null;
  const soleOwner =
    workspace.members.filter((member) => member.role === "owner").length <= 1;

  async function handleCopyInvite() {
    if (inviteCode === null) return;
    const url = `${window.location.origin}/join/${inviteCode}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Invite link copied");
    } catch {
      toast.error("Couldn't copy the link. Try again");
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <h1 className="text-2xl font-medium">{workspace.name}</h1>
          <p className="text-sm text-muted-foreground">
            {roleLabel(workspace.role)}
          </p>
        </div>

        <Dialog open={membersOpen} onOpenChange={setMembersOpen}>
          <DialogTrigger
            render={
              <Button variant="outline" className="h-10 rounded-full">
                <Users className="size-4" />
                Members
              </Button>
            }
          />
          <DialogContent className="rounded-2xl sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Members</DialogTitle>
              <DialogDescription>
                {canShareInvite
                  ? "Manage access and share the invite link"
                  : "People with access to this workspace"}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3">
              {workspace.members.map((member) => {
                const memberIsSoleOwner = soleOwner && member.role === "owner";
                return (
                  <div
                    key={member.userId}
                    className="flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar className="size-9">
                        {member.image && (
                          <AvatarImage src={member.image} alt={member.name} />
                        )}
                        <AvatarFallback>
                          {getInitials(member.name)}
                        </AvatarFallback>
                      </Avatar>
                      <span className="truncate text-sm font-medium">
                        {member.name}
                      </span>
                    </div>

                    {isOwner ? (
                      <div className="flex items-center gap-2">
                        <Select
                          items={roleItems}
                          value={member.role}
                          disabled={
                            memberIsSoleOwner ||
                            changeRole.isPending ||
                            removeMember.isPending
                          }
                          onValueChange={(value) => {
                            if (
                              value === "owner" ||
                              value === "editor" ||
                              value === "viewer"
                            ) {
                              if (memberIsSoleOwner) return;
                              changeRole.mutate({
                                workspaceId,
                                userId: member.userId,
                                role: value,
                              });
                            }
                          }}
                        >
                          <SelectTrigger
                            aria-label={`Role for ${member.name}`}
                            className="h-10 rounded-xl"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="owner">Owner</SelectItem>
                            <SelectItem value="editor">Editor</SelectItem>
                            <SelectItem value="viewer">Viewer</SelectItem>
                          </SelectContent>
                        </Select>
                        <Button
                          variant="outline"
                          size="icon"
                          onClick={() =>
                            removeMember.mutate({
                              workspaceId,
                              userId: member.userId,
                            })
                          }
                          disabled={
                            memberIsSoleOwner ||
                            changeRole.isPending ||
                            removeMember.isPending
                          }
                          aria-label={`Remove ${member.name}`}
                          title={
                            memberIsSoleOwner
                              ? "A workspace needs at least one owner"
                              : undefined
                          }
                          className="size-10 rounded-full"
                        >
                          <UserMinus className="size-4" />
                        </Button>
                      </div>
                    ) : (
                      <span className="text-sm text-muted-foreground">
                        {roleLabel(member.role)}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {canShareInvite && (
              <div className="space-y-3 rounded-xl border border-border p-3">
                <p className="break-all font-mono text-xs text-muted-foreground">
                  /join/{inviteCode}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    onClick={handleCopyInvite}
                    className="h-10 rounded-full"
                  >
                    <Copy className="size-4" />
                    Copy invite link
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => regenerateInvite.mutate({ workspaceId })}
                    disabled={regenerateInvite.isPending}
                    className="h-10 rounded-full"
                  >
                    <RefreshCw className="size-4" />
                    Regenerate link
                  </Button>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </header>
    </div>
  );
}
