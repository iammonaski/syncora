"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CaretRight,
  FileText,
  Plus,
  UsersThree,
} from "@phosphor-icons/react/dist/ssr";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import { useTRPC } from "@/client/trpc";
import { WorkspaceSidebarTrigger } from "@/components/layout/workspace-frame";
import { MembersDialog } from "@/components/members/members-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { buildTree } from "@/domain/tree";
import type { WorkspaceRoleValue } from "@/shared/schemas";

const roleLabels: Record<WorkspaceRoleValue, string> = {
  owner: "Owner",
  editor: "Editor",
  viewer: "Viewer",
};

function WorkspaceLoading() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-5 py-10 sm:px-10 sm:py-14">
      <div className="flex items-start gap-4">
        <Skeleton className="size-12 rounded-2xl" />
        <div className="flex-1 space-y-2 pt-1">
          <Skeleton className="h-7 w-56 rounded-xl" />
          <Skeleton className="h-4 w-32 rounded-xl" />
        </div>
      </div>
      <div className="space-y-3 border-t border-border pt-6">
        <Skeleton className="h-4 w-20 rounded-xl" />
        <Skeleton className="h-14 rounded-2xl" />
        <Skeleton className="h-14 rounded-2xl" />
      </div>
    </div>
  );
}

export function WorkspaceClient({ workspaceId }: { workspaceId: string }) {
  const trpc = useTRPC();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [membersOpen, setMembersOpen] = useState(false);
  const workspaceQuery = useQuery(
    trpc.workspaces.get.queryOptions({ workspaceId })
  );
  const pagesQuery = useQuery(trpc.pages.list.queryOptions({ workspaceId }));

  const createPage = useMutation(
    trpc.pages.create.mutationOptions({
      onSuccess: async (created) => {
        await queryClient.invalidateQueries({
          queryKey: trpc.pages.list.queryKey({ workspaceId }),
        });
        router.push(`/w/${workspaceId}/p/${created.id}`);
      },
      onError: () => toast.error("Couldn't create that page. Try again"),
    })
  );

  const pages = useMemo(() => pagesQuery.data ?? [], [pagesQuery.data]);
  const tree = useMemo(() => buildTree(pages), [pages]);
  const pageById = useMemo(
    () => new Map(pages.map((page) => [page.id, page])),
    [pages]
  );

  const workspace = workspaceQuery.data;
  const isOwner = workspace?.role === "owner";
  const canWrite = workspace?.role === "owner" || workspace?.role === "editor";
  const workspaceName = workspace?.name ?? "Workspace";
  const workspaceInitial = workspaceName.trim().charAt(0).toUpperCase() || "W";

  function createRootPage() {
    createPage.mutate({
      workspaceId,
      parentId: null,
      title: "Untitled",
    });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex h-12 shrink-0 items-center gap-1.5 border-b border-border bg-background/90 px-2.5 backdrop-blur supports-[backdrop-filter]:bg-background/75 sm:px-4">
        <WorkspaceSidebarTrigger className="shrink-0" />
        <div className="flex min-w-0 flex-1 items-center gap-1.5 text-sm text-muted-foreground">
          <span className="truncate">Home</span>
        </div>
        {workspace && (
          <Button
            variant="ghost"
            size="sm"
            aria-label={isOwner ? "Invite people" : "Members"}
            onClick={() => setMembersOpen(true)}
            className="h-8 gap-1.5 rounded-full px-2 text-muted-foreground hover:text-foreground"
          >
            <UsersThree className="size-4" />
            <span className="hidden sm:inline">
              {isOwner ? "Invite people" : "Members"}
            </span>
          </Button>
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {workspaceQuery.isLoading ? (
          <WorkspaceLoading />
        ) : workspaceQuery.isError || !workspace ? (
          <div className="flex min-h-full items-center justify-center p-6">
            <div className="flex w-full max-w-sm flex-col items-center gap-3 text-center">
              <span className="flex size-11 items-center justify-center rounded-2xl border border-border bg-muted/50 text-muted-foreground">
                <FileText className="size-5" />
              </span>
              <div className="space-y-1">
                <h1 className="text-xl font-medium">Workspace unavailable</h1>
                <p className="text-sm text-muted-foreground">
                  You don&apos;t have access to this workspace
                </p>
              </div>
              <Button
                render={<Link href="/workspaces">View my workspaces</Link>}
                nativeButton={false}
                className="mt-1 h-9 rounded-full"
              />
            </div>
          </div>
        ) : (
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-5 py-10 sm:px-10 sm:py-14">
            <section className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 items-start gap-4">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-foreground text-xl font-medium text-background">
                  {workspaceInitial}
                </span>
                <div className="min-w-0 pt-0.5">
                  <h1 className="truncate text-2xl font-medium tracking-tight sm:text-3xl">
                    {workspace.name}
                  </h1>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {workspace.members.length}{" "}
                    {workspace.members.length === 1 ? "member" : "members"} ·{" "}
                    {roleLabels[workspace.role]}
                  </p>
                </div>
              </div>

              {canWrite && (
                <Button
                  onClick={createRootPage}
                  disabled={createPage.isPending}
                  className="h-9 shrink-0 rounded-full"
                >
                  <Plus className="size-4" />
                  New page
                </Button>
              )}
            </section>

            <section
              aria-labelledby="workspace-pages-heading"
              className="border-t border-border pt-6"
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2
                  id="workspace-pages-heading"
                  className="text-sm font-medium"
                >
                  Pages
                </h2>
                {pages.length > 0 && (
                  <span className="text-xs text-muted-foreground">
                    {pages.length} {pages.length === 1 ? "page" : "pages"}
                  </span>
                )}
              </div>

              {pagesQuery.isLoading ? (
                <div className="space-y-2" aria-hidden="true">
                  <Skeleton className="h-14 rounded-2xl" />
                  <Skeleton className="h-14 rounded-2xl" />
                  <Skeleton className="h-14 rounded-2xl" />
                </div>
              ) : pagesQuery.isError ? (
                <div
                  className="flex items-center justify-between gap-3 rounded-2xl border border-border px-4 py-3"
                  role="alert"
                >
                  <p className="text-sm text-muted-foreground">
                    Couldn&apos;t load pages
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 rounded-full"
                    onClick={() => void pagesQuery.refetch()}
                  >
                    Try again
                  </Button>
                </div>
              ) : tree.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border px-6 py-12 text-center">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                    <FileText className="size-5" />
                  </span>
                  <p className="mt-3 text-sm font-medium">No pages yet</p>
                  <p className="mt-1 max-w-xs text-sm text-muted-foreground">
                    Pages you create will show up here and in the sidebar.
                  </p>
                  {canWrite && (
                    <Button
                      variant="outline"
                      onClick={createRootPage}
                      disabled={createPage.isPending}
                      className="mt-4 h-9 rounded-full"
                    >
                      <Plus className="size-4" />
                      Create a page
                    </Button>
                  )}
                </div>
              ) : (
                <ul className="-mx-3 divide-y divide-border/60">
                  {tree.map((node) => {
                    const page = pageById.get(node.id);
                    const childCount = node.children.length;
                    const updatedLabel = page
                      ? `Updated ${formatDistanceToNow(new Date(page.updatedAt), { addSuffix: true })}`
                      : null;
                    const detail = [
                      childCount > 0
                        ? `${childCount} ${childCount === 1 ? "subpage" : "subpages"}`
                        : null,
                      updatedLabel,
                    ]
                      .filter(Boolean)
                      .join(" · ");

                    return (
                      <li key={node.id}>
                        <Link
                          href={`/w/${workspaceId}/p/${node.id}`}
                          className="group flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                        >
                          <span className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-background text-base">
                            {node.icon ?? (
                              <FileText className="size-4 text-muted-foreground" />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">
                              {node.title}
                            </span>
                            {detail && (
                              <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                                {detail}
                              </span>
                            )}
                          </span>
                          <CaretRight className="size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        )}
      </div>

      {workspace && (
        <MembersDialog
          workspaceId={workspaceId}
          open={membersOpen}
          onOpenChange={setMembersOpen}
        />
      )}
    </div>
  );
}
