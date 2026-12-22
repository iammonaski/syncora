"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Plus, SignOut } from "@phosphor-icons/react/dist/ssr";
import { useState } from "react";
import { toast } from "sonner";
import { authClient } from "@/client/auth";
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
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { WorkspaceRoleValue } from "@/shared/schemas";

const roleLabels: Record<WorkspaceRoleValue, string> = {
  owner: "Owner",
  editor: "Editor",
  viewer: "Viewer",
};

interface WorkspacesClientProps {
  userName: string;
  userImage: string | null;
}

function getInitials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function WorkspacesClient({
  userName,
  userImage,
}: WorkspacesClientProps) {
  const router = useRouter();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [workspaceName, setWorkspaceName] = useState("");

  const workspacesQuery = useQuery(trpc.workspaces.list.queryOptions());

  const createWorkspace = useMutation(
    trpc.workspaces.create.mutationOptions({
      onSuccess: async (created) => {
        await queryClient.invalidateQueries({
          queryKey: trpc.workspaces.list.queryKey(),
        });
        setWorkspaceName("");
        setDialogOpen(false);
        toast.success("Workspace created");
        router.push(`/w/${created.id}`);
      },
      onError: () => {
        toast.error("Couldn't create that workspace. Try again");
      },
    })
  );

  async function handleSignOut() {
    await authClient.signOut();
    router.push("/login");
    router.refresh();
  }

  function handleCreateSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = workspaceName.trim();
    if (!trimmed) return;
    createWorkspace.mutate({ name: trimmed });
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <h1 className="text-2xl font-medium">My workspaces</h1>
          <p className="text-sm text-muted-foreground">
            Create a workspace or open one you joined
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger
              render={
                <Button className="h-9 rounded-full">
                  <Plus className="size-4" />
                  Create workspace
                </Button>
              }
            />
            <DialogContent className="sm:max-w-md">
              <form onSubmit={handleCreateSubmit} className="space-y-4">
                <DialogHeader>
                  <DialogTitle>Create workspace</DialogTitle>
                  <DialogDescription>
                    Give your workspace a short, clear name
                  </DialogDescription>
                </DialogHeader>
                <Input
                  value={workspaceName}
                  onChange={(e) => setWorkspaceName(e.target.value)}
                  placeholder="Team notes"
                  className="h-10 rounded-xl"
                  aria-label="Workspace name"
                  maxLength={80}
                  autoFocus
                />
                <DialogFooter>
                  <Button
                    type="submit"
                    disabled={
                      createWorkspace.isPending || !workspaceName.trim()
                    }
                    className="h-9 rounded-full"
                  >
                    {createWorkspace.isPending
                      ? "Creating"
                      : "Create workspace"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>

          <div className="flex items-center gap-2">
            <Avatar className="size-9">
              {userImage && <AvatarImage src={userImage} alt={userName} />}
              <AvatarFallback>{getInitials(userName)}</AvatarFallback>
            </Avatar>
            <Button
              variant="ghost"
              onClick={handleSignOut}
              className="h-9 rounded-full px-2.5 text-muted-foreground hover:text-foreground"
            >
              <SignOut className="size-4" />
              <span className="hidden sm:inline">Sign out</span>
            </Button>
          </div>
        </div>
      </header>

      {workspacesQuery.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Skeleton className="h-32 rounded-2xl" />
          <Skeleton className="h-32 rounded-2xl" />
        </div>
      ) : workspacesQuery.data && workspacesQuery.data.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {workspacesQuery.data.map((workspace) => (
            <Card key={workspace.id} className="rounded-2xl">
              <CardHeader className="flex flex-row items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-foreground text-sm font-medium text-background">
                    {workspace.name.trim().charAt(0).toUpperCase() || "W"}
                  </span>
                  <div className="min-w-0 space-y-0.5">
                    <CardTitle className="truncate text-base font-medium">
                      {workspace.name}
                    </CardTitle>
                    <CardDescription className="text-xs">
                      {roleLabels[workspace.role]}
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="flex items-center justify-end gap-2">
                <Button
                  render={
                    <Link href={`/w/${workspace.id}`}>
                      Open workspace
                      <ArrowRight className="size-4" />
                    </Link>
                  }
                  nativeButton={false}
                  className="h-9 rounded-full"
                />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Card className="rounded-2xl">
          <CardHeader>
            <CardTitle className="text-base font-medium">
              Create your first workspace
            </CardTitle>
            <CardDescription>
              Start a workspace and share the invite link with your team
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              onClick={() => setDialogOpen(true)}
              className="h-9 rounded-full"
            >
              <Plus className="size-4" />
              Create workspace
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
