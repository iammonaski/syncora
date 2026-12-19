"use client";

import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, RefreshCw, UserMinus } from "lucide-react";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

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
      onError: () => toast.error("Couldn't update that role. Try again"),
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
      onError: () => toast.error("Couldn't remove that member. Try again"),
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
  const isOwner = workspace.role === "owner";

  async function handleCopyInvite() {
    const url = `${window.location.origin}/join/${workspace.inviteCode}`;
    await navigator.clipboard.writeText(url);
    toast.success("Invite link copied");
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <h1 className="text-2xl font-medium">{workspace.name}</h1>
          <p className="font-mono text-xs text-muted-foreground">
            /join/{workspace.inviteCode}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button onClick={handleCopyInvite} className="h-10 rounded-full">
            <Copy className="size-4" />
            Copy invite link
          </Button>
          {isOwner && (
            <Button
              variant="outline"
              onClick={() => regenerateInvite.mutate({ workspaceId })}
              disabled={regenerateInvite.isPending}
              className="h-10 rounded-full"
            >
              <RefreshCw className="size-4" />
              Regenerate link
            </Button>
          )}
        </div>
      </header>

      <Card className="rounded-2xl">
        <CardHeader>
          <CardTitle className="text-base font-medium">Members</CardTitle>
          <CardDescription>
            Share the invite link so teammates can join this workspace
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {workspace.members.map((member) => (
            <div
              key={member.userId}
              className="flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3">
                <Avatar className="size-9">
                  {member.image && (
                    <AvatarImage src={member.image} alt={member.name} />
                  )}
                  <AvatarFallback>{getInitials(member.name)}</AvatarFallback>
                </Avatar>
                <span className="text-sm font-medium">{member.name}</span>
              </div>
              {isOwner ? (
                <div className="flex items-center gap-2">
                  <Select
                    value={member.role}
                    onValueChange={(value) => {
                      if (
                        value === "owner" ||
                        value === "editor" ||
                        value === "viewer"
                      ) {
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
                    aria-label={`Remove ${member.name}`}
                    className="rounded-full"
                  >
                    <UserMinus className="size-4" />
                  </Button>
                </div>
              ) : (
                <span className="text-sm text-muted-foreground">
                  {member.role}
                </span>
              )}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
