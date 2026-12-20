"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronRight,
  FileText,
  MoreHorizontal,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useTRPC } from "@/client/trpc";
import { createWorkspaceConnection } from "@/client/collab";
import { treeChangedMessageSchema } from "@/shared/schemas";
import { Button } from "@/components/ui/button";
import {
  CommandDialog,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { buildTree, type TreePageNode } from "@/domain/tree";

function collectDescendantIds(node: TreePageNode): string[] {
  const ids: string[] = [node.id];
  for (const child of node.children) {
    ids.push(...collectDescendantIds(child));
  }
  return ids;
}

export function Sidebar({ workspaceId }: { workspaceId: string }) {
  const trpc = useTRPC();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [findOpen, setFindOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");

  const pagesQuery = useQuery(trpc.pages.list.queryOptions({ workspaceId }));

  const invalidateTree = async () => {
    await queryClient.invalidateQueries({
      queryKey: trpc.pages.list.queryKey({ workspaceId }),
    });
  };

  useEffect(() => {
    const connection = createWorkspaceConnection(workspaceId);
    const onStateless = ({ payload }: { payload: string }) => {
      try {
        const parsed = treeChangedMessageSchema.safeParse(JSON.parse(payload));
        if (parsed.success && parsed.data.workspaceId === workspaceId) {
          void queryClient.invalidateQueries({
            queryKey: trpc.pages.list.queryKey({ workspaceId }),
          });
        }
      } catch {
        // Ignore malformed stateless payloads.
      }
    };
    const onSynced = () => {
      void queryClient.invalidateQueries({
        queryKey: trpc.pages.list.queryKey({ workspaceId }),
      });
    };
    connection.provider.on("stateless", onStateless);
    connection.provider.on("synced", onSynced);
    return () => {
      connection.provider.off("stateless", onStateless);
      connection.provider.off("synced", onSynced);
      connection.destroy();
    };
  }, [workspaceId, queryClient, trpc]);

  const createPage = useMutation(
    trpc.pages.create.mutationOptions({
      onSuccess: async (created) => {
        await invalidateTree();
        if (created.parentId) {
          setExpanded((prev) => new Set(prev).add(created.parentId!));
        }
        router.push(`/w/${workspaceId}/p/${created.id}`);
      },
      onError: () => toast.error("Couldn't create that page. Try again"),
    })
  );

  const renamePage = useMutation(
    trpc.pages.rename.mutationOptions({
      onSuccess: async () => {
        await invalidateTree();
        setRenamingId(null);
      },
      onError: () => toast.error("Couldn't save that change. Try again"),
    })
  );

  const deletePage = useMutation(
    trpc.pages.delete.mutationOptions({
      onSuccess: async (result) => {
        await invalidateTree();
        toast.success("Page deleted", {
          action: {
            label: "Undo",
            onClick: () => restorePages(result.deletedIds),
          },
        });
        router.push(`/w/${workspaceId}`);
      },
      onError: () => toast.error("Couldn't delete that page. Try again"),
    })
  );

  const restorePage = useMutation(
    trpc.pages.restore.mutationOptions({
      onSuccess: invalidateTree,
    })
  );

  function restorePages(ids: string[]) {
    for (const id of ids) {
      restorePage.mutate({ pageId: id });
    }
  }

  const movePage = useMutation(
    trpc.pages.move.mutationOptions({
      onSuccess: invalidateTree,
      onError: () => toast.error("Couldn't move that page. Try again"),
    })
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setFindOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const pages = pagesQuery.data ?? [];
  const tree = buildTree(pages);

  function toggleExpanded(pageId: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(pageId)) next.delete(pageId);
      else next.add(pageId);
      return next;
    });
  }

  function startRename(id: string, title: string) {
    setRenamingId(id);
    setRenameValue(title);
  }

  function commitRename(pageId: string) {
    const title = renameValue.trim();
    if (!title) {
      setRenamingId(null);
      return;
    }
    renamePage.mutate({ pageId, title });
  }

  function renderNode(node: TreePageNode, depth: number) {
    const isExpanded = expanded.has(node.id);
    const hasChildren = node.children.length > 0;

    return (
      <li key={node.id}>
        <div
          className="group flex items-center gap-1 rounded-xl pr-1"
          style={{ paddingLeft: `${depth * 12}px` }}
        >
          <button
            type="button"
            aria-label={isExpanded ? "Collapse page" : "Expand page"}
            className="flex size-7 items-center justify-center rounded-lg text-muted-foreground"
            onClick={() => toggleExpanded(node.id)}
          >
            {hasChildren ? (
              isExpanded ? (
                <ChevronDown className="size-4" />
              ) : (
                <ChevronRight className="size-4" />
              )
            ) : (
              <span className="size-4" />
            )}
          </button>

          {renamingId === node.id ? (
            <Input
              autoFocus
              value={renameValue}
              onChange={(event) => setRenameValue(event.target.value)}
              onBlur={() => commitRename(node.id)}
              onKeyDown={(event) => {
                if (event.key === "Enter") commitRename(node.id);
                if (event.key === "Escape") setRenamingId(null);
              }}
              className="h-8 flex-1 rounded-xl"
              aria-label="Page title"
            />
          ) : (
            <button
              type="button"
              className="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-left text-sm"
              onClick={() => router.push(`/w/${workspaceId}/p/${node.id}`)}
              onDoubleClick={() => startRename(node.id, node.title)}
            >
              <span aria-hidden="true">{node.icon ?? "📄"}</span>
              <span className="truncate">{node.title}</span>
            </button>
          )}

          <Button
            variant="ghost"
            size="icon"
            aria-label={`Add child page to ${node.title}`}
            className="size-7 rounded-full opacity-0 group-hover:opacity-100"
            onClick={() =>
              createPage.mutate({
                workspaceId,
                parentId: node.id,
                title: "Untitled",
              })
            }
          >
            <Plus className="size-4" />
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Actions for ${node.title}`}
                  className="size-7 rounded-full"
                />
              }
            >
              <MoreHorizontal className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem
                onClick={() => startRename(node.id, node.title)}
              >
                Rename
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() =>
                  movePage.mutate({
                    pageId: node.id,
                    parentId: node.parentId,
                    afterId: null,
                  })
                }
              >
                Move to start
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => deletePage.mutate({ pageId: node.id })}
              >
                <Trash2 className="size-4" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {hasChildren && isExpanded && (
          <ul>{node.children.map((child) => renderNode(child, depth + 1))}</ul>
        )}
      </li>
    );
  }

  return (
    <aside className="flex w-full max-w-[260px] flex-col gap-3 border-r border-border p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium">Pages</span>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Find a page"
            className="size-8 rounded-full"
            onClick={() => setFindOpen(true)}
          >
            <Search className="size-4" />
          </Button>
        </div>
      </div>

      {pagesQuery.isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-8 rounded-xl" />
          <Skeleton className="h-8 rounded-xl" />
          <Skeleton className="h-8 rounded-xl" />
        </div>
      ) : tree.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Create your first page to get started
        </p>
      ) : (
        <ul className="space-y-0.5">
          {tree.map((node) => renderNode(node, 0))}
        </ul>
      )}

      <Button
        variant="outline"
        className="mt-auto h-10 rounded-full"
        onClick={() =>
          createPage.mutate({ workspaceId, parentId: null, title: "Untitled" })
        }
        disabled={createPage.isPending}
      >
        <Plus className="size-4" />
        New page
      </Button>

      <CommandDialog
        open={findOpen}
        onOpenChange={setFindOpen}
        title="Find a page"
        description="Search pages by title"
      >
        <CommandInput placeholder="Search pages..." />
        <CommandList>
          <CommandEmpty>No pages found</CommandEmpty>
          {pages.map((page) => (
            <CommandItem
              key={page.id}
              value={page.title}
              onSelect={() => {
                setFindOpen(false);
                router.push(`/w/${workspaceId}/p/${page.id}`);
              }}
            >
              <FileText className="size-4" />
              {page.title}
            </CommandItem>
          ))}
        </CommandList>
      </CommandDialog>
    </aside>
  );
}

export function collectPageAndDescendants(nodes: TreePageNode[]): string[] {
  return nodes.flatMap((node) => collectDescendantIds(node));
}
