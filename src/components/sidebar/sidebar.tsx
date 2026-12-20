"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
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
import { getPageIdFromPathname } from "@/client/paths";
import { treeChangedMessageSchema } from "@/shared/schemas";
import { useWorkspacePresence } from "@/components/presence/workspace-presence";
import { Button } from "@/components/ui/button";
import {
  CommandDialog,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { groupPresenceByPage } from "@/domain/presence";
import { buildTree, getDescendantIds, type TreePageNode } from "@/domain/tree";

const ROOT_DESTINATION = "__root__";
const movePositionItems: Record<string, string> = {
  start: "Start of list",
  end: "End of list",
};

type MovePosition = "start" | "end";

interface DestinationOption {
  value: string;
  label: string;
}

interface MoveTarget {
  id: string;
  title: string;
}

function sortByPosition<T extends { position: string }>(pages: T[]): T[] {
  return [...pages].sort((a, b) => {
    if (a.position < b.position) return -1;
    if (a.position > b.position) return 1;
    return 0;
  });
}

function flattenDestinations(
  nodes: TreePageNode[],
  excluded: Set<string>
): DestinationOption[] {
  const result: DestinationOption[] = [];
  const visit = (level: TreePageNode[]) => {
    for (const node of level) {
      if (excluded.has(node.id)) continue;
      result.push({ value: node.id, label: node.title });
      visit(node.children);
    }
  };
  visit(nodes);
  return result;
}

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
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [findOpen, setFindOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [moveTarget, setMoveTarget] = useState<MoveTarget | null>(null);
  const [moveParentValue, setMoveParentValue] = useState(ROOT_DESTINATION);
  const [movePosition, setMovePosition] = useState<MovePosition>("end");

  const workspaceQuery = useQuery(
    trpc.workspaces.get.queryOptions({ workspaceId })
  );
  const pagesQuery = useQuery(trpc.pages.list.queryOptions({ workspaceId }));
  const { provider, users, currentUserId } = useWorkspacePresence();

  const currentPageId = getPageIdFromPathname(pathname, workspaceId);

  const invalidateTree = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: trpc.pages.list.queryKey({ workspaceId }),
      }),
      // Invalidate whichever page is open so its title and breadcrumbs refresh.
      queryClient.invalidateQueries({
        queryKey: trpc.pages.get.queryKey(),
      }),
    ]);
  }, [queryClient, trpc, workspaceId]);

  const refreshAccess = useCallback(() => {
    void Promise.all([
      queryClient.invalidateQueries({
        queryKey: trpc.workspaces.get.queryKey({ workspaceId }),
      }),
      queryClient.invalidateQueries({
        queryKey: trpc.pages.get.queryKey(),
      }),
    ]);
  }, [queryClient, trpc, workspaceId]);

  useEffect(() => {
    if (!provider) return;
    const onStateless = ({ payload }: { payload: string }) => {
      try {
        const parsed = treeChangedMessageSchema.safeParse(JSON.parse(payload));
        if (parsed.success && parsed.data.workspaceId === workspaceId) {
          void invalidateTree();
        }
      } catch {
        // Ignore malformed stateless payloads.
      }
    };
    const onSynced = () => {
      void invalidateTree();
    };
    const onAuthenticated = () => {
      void refreshAccess();
    };
    provider.on("stateless", onStateless);
    provider.on("synced", onSynced);
    provider.on("authenticated", onAuthenticated);
    return () => {
      provider.off("stateless", onStateless);
      provider.off("synced", onSynced);
      provider.off("authenticated", onAuthenticated);
    };
  }, [provider, workspaceId, invalidateTree, refreshAccess]);

  const createPage = useMutation(
    trpc.pages.create.mutationOptions({
      onSuccess: async (created) => {
        await invalidateTree();
        if (created.parentId) {
          const parentId = created.parentId;
          setExpanded((prev) => new Set(prev).add(parentId));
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
            onClick: () => {
              void restorePages(result.deletedIds);
            },
          },
        });
        if (currentPageId && result.deletedIds.includes(currentPageId)) {
          router.push(`/w/${workspaceId}`);
        }
      },
      onError: () => toast.error("Couldn't delete that page. Try again"),
    })
  );

  const restorePage = useMutation(trpc.pages.restore.mutationOptions({}));

  async function restorePages(ids: string[]) {
    try {
      // Pages are returned root first; restore sequentially so each parent
      // exists before its children are restored.
      for (const id of ids) {
        await restorePage.mutateAsync({ pageId: id });
      }
      await invalidateTree();
      toast.success(ids.length === 1 ? "Page restored" : "Pages restored");
    } catch {
      await invalidateTree().catch(() => undefined);
      toast.error("Couldn't restore that page. Try again");
    }
  }

  const movePage = useMutation(
    trpc.pages.move.mutationOptions({
      onSuccess: async () => {
        setMoveTarget(null);
        await invalidateTree();
      },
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

  const pages = useMemo(() => pagesQuery.data ?? [], [pagesQuery.data]);
  const tree = useMemo(() => buildTree(pages), [pages]);
  const pagePresence = useMemo(
    () => groupPresenceByPage(users, { excludeUserId: currentUserId }),
    [users, currentUserId]
  );
  const canWrite =
    workspaceQuery.data?.role === "owner" ||
    workspaceQuery.data?.role === "editor";

  const moveDestinations = useMemo<DestinationOption[]>(() => {
    if (!moveTarget) return [];
    const excluded = new Set([
      moveTarget.id,
      ...getDescendantIds(pages, moveTarget.id),
    ]);
    return [
      { value: ROOT_DESTINATION, label: "Top level" },
      ...flattenDestinations(tree, excluded),
    ];
  }, [moveTarget, pages, tree]);

  const moveDestinationItems = useMemo(() => {
    const items: Record<string, string> = {};
    for (const destination of moveDestinations) {
      items[destination.value] = destination.label;
    }
    return items;
  }, [moveDestinations]);

  function toggleExpanded(pageId: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(pageId)) next.delete(pageId);
      else next.add(pageId);
      return next;
    });
  }

  function startRename(id: string, title: string) {
    if (!canWrite) return;
    setRenamingId(id);
    setRenameValue(title);
  }

  function commitRename(pageId: string) {
    const title = renameValue.trim();
    setRenamingId(null);
    if (!canWrite || !title) return;
    renamePage.mutate({ pageId, title });
  }

  function openMoveDialog(node: TreePageNode) {
    setMoveTarget({ id: node.id, title: node.title });
    setMoveParentValue(node.parentId ?? ROOT_DESTINATION);
    setMovePosition("end");
  }

  function handleMoveSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!moveTarget) return;
    const parentId =
      moveParentValue === ROOT_DESTINATION ? null : moveParentValue;
    const siblings = sortByPosition(
      pages.filter(
        (page) => page.parentId === parentId && page.id !== moveTarget.id
      )
    );
    const afterId =
      movePosition === "end"
        ? (siblings[siblings.length - 1]?.id ?? null)
        : null;
    movePage.mutate({ pageId: moveTarget.id, parentId, afterId });
  }

  function handleTreeKeyDown(event: React.KeyboardEvent<HTMLUListElement>) {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    if (!target.closest("[data-tree-label], [data-tree-toggle]")) return;
    const item = target.closest<HTMLElement>("li[role='treeitem']");
    if (!item) return;
    const treeElement = event.currentTarget;
    const labels = Array.from(
      treeElement.querySelectorAll<HTMLElement>("[data-tree-label]")
    );
    const currentLabel = item.querySelector<HTMLElement>("[data-tree-label]");
    const currentIndex = currentLabel ? labels.indexOf(currentLabel) : -1;
    if (currentIndex === -1) return;

    switch (event.key) {
      case "ArrowDown": {
        event.preventDefault();
        labels[Math.min(currentIndex + 1, labels.length - 1)]?.focus();
        break;
      }
      case "ArrowUp": {
        event.preventDefault();
        labels[Math.max(currentIndex - 1, 0)]?.focus();
        break;
      }
      case "Home": {
        event.preventDefault();
        labels[0]?.focus();
        break;
      }
      case "End": {
        event.preventDefault();
        labels[labels.length - 1]?.focus();
        break;
      }
      case "ArrowRight": {
        if (item.getAttribute("aria-expanded") === "false") {
          event.preventDefault();
          const itemId = item.dataset.treeItemId;
          if (itemId) toggleExpanded(itemId);
        } else if (item.getAttribute("aria-expanded") === "true") {
          event.preventDefault();
          labels[currentIndex + 1]?.focus();
        }
        break;
      }
      case "ArrowLeft": {
        if (item.getAttribute("aria-expanded") === "true") {
          event.preventDefault();
          const itemId = item.dataset.treeItemId;
          if (itemId) toggleExpanded(itemId);
        } else {
          const parentItem = item.parentElement?.closest<HTMLElement>(
            "li[role='treeitem']"
          );
          if (parentItem) {
            event.preventDefault();
            parentItem.querySelector<HTMLElement>("[data-tree-label]")?.focus();
          }
        }
        break;
      }
      default:
        break;
    }
  }

  function renderNode(node: TreePageNode, depth: number) {
    const isExpanded = expanded.has(node.id);
    const hasChildren = node.children.length > 0;
    const isRenaming = canWrite && renamingId === node.id;
    const isCurrent = currentPageId === node.id;
    const viewers = pagePresence.get(node.id) ?? [];
    const viewerNames = viewers.map((viewer) => viewer.name).join(", ");

    return (
      <li
        key={node.id}
        role="treeitem"
        aria-level={depth + 1}
        aria-expanded={hasChildren ? isExpanded : undefined}
        aria-selected={isCurrent}
        data-tree-item-id={node.id}
      >
        <div
          className="group flex items-center gap-1 rounded-xl pr-1"
          style={{ paddingLeft: `${depth * 12}px` }}
        >
          {hasChildren ? (
            <button
              type="button"
              data-tree-toggle="true"
              aria-label={
                isExpanded ? `Collapse ${node.title}` : `Expand ${node.title}`
              }
              aria-expanded={isExpanded}
              className="flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              onClick={() => toggleExpanded(node.id)}
            >
              {isExpanded ? (
                <ChevronDown className="size-4" />
              ) : (
                <ChevronRight className="size-4" />
              )}
            </button>
          ) : (
            <span className="size-10 shrink-0" aria-hidden="true" />
          )}

          {isRenaming ? (
            <Input
              autoFocus
              value={renameValue}
              onChange={(event) => setRenameValue(event.target.value)}
              onBlur={() => commitRename(node.id)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  event.currentTarget.blur();
                }
                if (event.key === "Escape") setRenamingId(null);
              }}
              className="h-10 min-w-0 flex-1 rounded-xl"
              aria-label="Page title"
            />
          ) : (
            <button
              type="button"
              data-tree-label="true"
              aria-current={isCurrent ? "page" : undefined}
              className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-xl px-1 py-1.5 text-left text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              onClick={() => router.push(`/w/${workspaceId}/p/${node.id}`)}
              onDoubleClick={() => {
                if (canWrite) startRename(node.id, node.title);
              }}
            >
              <span aria-hidden="true">{node.icon ?? "📄"}</span>
              <span className="truncate">{node.title}</span>
            </button>
          )}

          {!isRenaming && viewers.length > 0 && (
            <span
              role="img"
              aria-label={`Viewing: ${viewerNames}`}
              title={`Viewing: ${viewerNames}`}
              className="flex shrink-0 items-center gap-0.5"
            >
              {viewers.slice(0, 3).map((viewer) => (
                <span
                  key={viewer.userId}
                  aria-hidden="true"
                  className="size-2 rounded-full"
                  style={{ backgroundColor: viewer.color }}
                />
              ))}
            </span>
          )}

          {canWrite && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Add child page to ${node.title}`}
              className="size-10 shrink-0 rounded-full opacity-100 sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100"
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
          )}

          {canWrite && (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Actions for ${node.title}`}
                    className="size-10 shrink-0 rounded-full"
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
                <DropdownMenuItem onClick={() => openMoveDialog(node)}>
                  Move
                </DropdownMenuItem>
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => deletePage.mutate({ pageId: node.id })}
                >
                  <Trash2 className="size-4" />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>

        {hasChildren && isExpanded && (
          <ul role="group">
            {node.children.map((child) => renderNode(child, depth + 1))}
          </ul>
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
            className="size-10 rounded-full"
            onClick={() => setFindOpen(true)}
          >
            <Search className="size-4" />
          </Button>
        </div>
      </div>

      {pagesQuery.isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-10 rounded-xl" />
          <Skeleton className="h-10 rounded-xl" />
          <Skeleton className="h-10 rounded-xl" />
        </div>
      ) : tree.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {canWrite ? "Create your first page to get started" : "No pages yet"}
        </p>
      ) : (
        <ul
          role="tree"
          aria-label="Pages"
          className="space-y-0.5"
          onKeyDown={handleTreeKeyDown}
        >
          {tree.map((node) => renderNode(node, 0))}
        </ul>
      )}

      {canWrite && (
        <Button
          variant="outline"
          className="mt-auto h-10 rounded-full"
          onClick={() =>
            createPage.mutate({
              workspaceId,
              parentId: null,
              title: "Untitled",
            })
          }
          disabled={createPage.isPending}
        >
          <Plus className="size-4" />
          New page
        </Button>
      )}

      <Dialog
        open={moveTarget !== null}
        onOpenChange={(open) => {
          if (!open) setMoveTarget(null);
        }}
      >
        <DialogContent className="rounded-2xl sm:max-w-md">
          <form onSubmit={handleMoveSubmit} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Move page</DialogTitle>
              <DialogDescription>
                Move &ldquo;{moveTarget?.title}&rdquo; to a new place in the
                page tree
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3">
              <div className="space-y-1.5">
                <span className="text-sm font-medium">Destination</span>
                <Select
                  items={moveDestinationItems}
                  value={moveParentValue}
                  onValueChange={(value) => {
                    if (typeof value === "string") setMoveParentValue(value);
                  }}
                >
                  <SelectTrigger
                    aria-label="Move destination"
                    className="h-10 w-full rounded-xl"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {moveDestinations.map((destination) => (
                      <SelectItem
                        key={destination.value}
                        value={destination.value}
                      >
                        {destination.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <span className="text-sm font-medium">Position</span>
                <Select
                  items={movePositionItems}
                  value={movePosition}
                  onValueChange={(value) => {
                    if (value === "start" || value === "end") {
                      setMovePosition(value);
                    }
                  }}
                >
                  <SelectTrigger
                    aria-label="Move position"
                    className="h-10 w-full rounded-xl"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="start">Start of list</SelectItem>
                    <SelectItem value="end">End of list</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="h-10 rounded-full"
                onClick={() => setMoveTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="h-10 rounded-full"
                disabled={movePage.isPending || moveTarget === null}
              >
                Move page
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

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
              value={`${page.title} ${page.id}`}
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
