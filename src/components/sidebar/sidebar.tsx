"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowsOutCardinal,
  CaretDown,
  CaretRight,
  CaretUpDown,
  Check,
  DotsThree,
  FilePlus,
  FileText,
  House,
  LinkSimple,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  SidebarSimple,
  SquaresFour,
  Trash,
  UsersThree,
} from "@phosphor-icons/react/dist/ssr";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import { useTRPC } from "@/client/trpc";
import { getPageIdFromPathname } from "@/client/paths";
import { cn } from "@/lib/utils";
import { treeChangedMessageSchema } from "@/shared/schemas";
import { useWorkspacePresence } from "@/components/presence/workspace-presence";
import { MembersDialog } from "@/components/members/members-dialog";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  AccountMenu,
  type SidebarUser,
} from "@/components/sidebar/account-menu";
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
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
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
const EXPANDED_STORAGE_PREFIX = "syncora.sidebar.expanded.";
const EMPTY_EXPANDED_SNAPSHOT = "[]";
const expandedListeners = new Set<() => void>();

function expandedStorageKey(workspaceId: string): string {
  return `${EXPANDED_STORAGE_PREFIX}${workspaceId}`;
}

function subscribeExpanded(listener: () => void) {
  expandedListeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    expandedListeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function readExpandedSnapshot(workspaceId: string): string {
  try {
    return (
      window.localStorage.getItem(expandedStorageKey(workspaceId)) ??
      EMPTY_EXPANDED_SNAPSHOT
    );
  } catch {
    return EMPTY_EXPANDED_SNAPSHOT;
  }
}

function parseExpandedIds(snapshot: string): Set<string> {
  try {
    const parsed: unknown = JSON.parse(snapshot);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(
      parsed.filter((item): item is string => typeof item === "string")
    );
  } catch {
    return new Set();
  }
}

function writeExpandedIds(workspaceId: string, ids: Set<string>) {
  try {
    window.localStorage.setItem(
      expandedStorageKey(workspaceId),
      JSON.stringify([...ids])
    );
  } catch {
    // Storage can be unavailable in private or restricted contexts.
  }
  for (const listener of expandedListeners) listener();
}

function getAncestorIds(
  pageById: Map<string, { parentId: string | null }>,
  pageId: string | null
): string[] {
  const ancestors: string[] = [];
  const seen = new Set<string>();
  let current = pageId ? (pageById.get(pageId)?.parentId ?? null) : null;
  while (current && !seen.has(current)) {
    seen.add(current);
    ancestors.push(current);
    current = pageById.get(current)?.parentId ?? null;
  }
  return ancestors;
}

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

export function Sidebar({
  workspaceId,
  user,
  className,
  onCollapse,
  onNavigate,
}: {
  workspaceId: string;
  user: SidebarUser;
  className?: string;
  onCollapse?: () => void;
  onNavigate?: () => void;
}) {
  const trpc = useTRPC();
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const expandedSnapshot = useSyncExternalStore(
    subscribeExpanded,
    () => readExpandedSnapshot(workspaceId),
    () => EMPTY_EXPANDED_SNAPSHOT
  );
  const expanded = useMemo(
    () => parseExpandedIds(expandedSnapshot),
    [expandedSnapshot]
  );
  const autoExpandedForRef = useRef<string | null>(null);
  const [findOpen, setFindOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [moveTarget, setMoveTarget] = useState<MoveTarget | null>(null);
  const [moveParentValue, setMoveParentValue] = useState(ROOT_DESTINATION);
  const [movePosition, setMovePosition] = useState<MovePosition>("end");

  const workspaceQuery = useQuery(
    trpc.workspaces.get.queryOptions({ workspaceId })
  );
  const workspacesQuery = useQuery(trpc.workspaces.list.queryOptions());
  const pagesQuery = useQuery(trpc.pages.list.queryOptions({ workspaceId }));
  const { provider, users, currentUserId } = useWorkspacePresence();

  const currentPageId = getPageIdFromPathname(pathname, workspaceId);
  const isHome = pathname === `/w/${workspaceId}`;
  const workspaceName = workspaceQuery.data?.name ?? "Workspace";
  const workspaceInitial = workspaceName.trim().charAt(0).toUpperCase() || "W";
  const canWrite =
    workspaceQuery.data?.role === "owner" ||
    workspaceQuery.data?.role === "editor";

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
          const next = new Set(
            parseExpandedIds(readExpandedSnapshot(workspaceId))
          );
          next.add(created.parentId);
          writeExpandedIds(workspaceId, next);
        }
        onNavigate?.();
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
          onNavigate?.();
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
  const pageById = useMemo(
    () => new Map(pages.map((page) => [page.id, page])),
    [pages]
  );

  useEffect(() => {
    if (!currentPageId || pageById.size === 0) return;
    if (!pageById.has(currentPageId)) return;
    const key = `${workspaceId}:${currentPageId}`;
    if (autoExpandedForRef.current === key) return;
    autoExpandedForRef.current = key;

    const ancestors = getAncestorIds(pageById, currentPageId);
    if (ancestors.length === 0) return;
    const current = parseExpandedIds(readExpandedSnapshot(workspaceId));
    let changed = false;
    for (const id of ancestors) {
      if (!current.has(id)) {
        current.add(id);
        changed = true;
      }
    }
    if (changed) writeExpandedIds(workspaceId, current);
  }, [workspaceId, currentPageId, pageById]);
  const pagePresence = useMemo(
    () => groupPresenceByPage(users, { excludeUserId: currentUserId }),
    [users, currentUserId]
  );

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
    const next = new Set(parseExpandedIds(readExpandedSnapshot(workspaceId)));
    if (next.has(pageId)) next.delete(pageId);
    else next.add(pageId);
    writeExpandedIds(workspaceId, next);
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

  function movePageTo(node: TreePageNode, parentId: string | null) {
    const siblings = sortByPosition(
      pages.filter((page) => page.parentId === parentId && page.id !== node.id)
    );
    const afterId = siblings[siblings.length - 1]?.id ?? null;
    movePage.mutate({ pageId: node.id, parentId, afterId });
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
          className={cn(
            "group relative flex h-9 items-center rounded-xl pr-1 transition-colors md:h-8",
            isCurrent
              ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
              : "text-sidebar-foreground/85 hover:bg-sidebar-accent/70 hover:text-sidebar-foreground"
          )}
          style={{ paddingLeft: `${depth * 14 + 4}px` }}
        >
          <span className="flex size-5 shrink-0 items-center justify-center">
            {hasChildren && (
              <button
                type="button"
                data-tree-toggle="true"
                aria-label={
                  isExpanded ? `Collapse ${node.title}` : `Expand ${node.title}`
                }
                aria-expanded={isExpanded}
                className="flex size-5 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none"
                onClick={() => toggleExpanded(node.id)}
              >
                {isExpanded ? (
                  <CaretDown className="size-3.5" />
                ) : (
                  <CaretRight className="size-3.5" />
                )}
              </button>
            )}
          </span>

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
              className="h-8 min-w-0 flex-1 rounded-lg border-sidebar-border bg-background px-1.5 text-sm"
              aria-label="Page title"
            />
          ) : (
            <button
              type="button"
              data-tree-label="true"
              aria-current={isCurrent ? "page" : undefined}
              className="flex h-full min-w-0 flex-1 items-center gap-2.5 rounded-lg px-1 text-left text-[13px] focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none"
              onClick={() => {
                onNavigate?.();
                router.push(`/w/${workspaceId}/p/${node.id}`);
              }}
              onDoubleClick={() => {
                if (canWrite) startRename(node.id, node.title);
              }}
            >
              <span
                aria-hidden="true"
                className="flex size-4 shrink-0 items-center justify-center text-[15px] leading-none"
              >
                {node.icon ?? (
                  <FileText className="size-4 text-muted-foreground/80" />
                )}
              </span>
              <span className="truncate">{node.title}</span>
            </button>
          )}

          {!isRenaming && viewers.length > 0 && (
            <span
              role="img"
              aria-label={`Viewing: ${viewerNames}`}
              title={`Viewing: ${viewerNames}`}
              className="mr-0.5 flex shrink-0 items-center gap-0.5"
            >
              {viewers.slice(0, 3).map((viewer) => (
                <span
                  key={viewer.userId}
                  aria-hidden="true"
                  className="size-1.5 rounded-full"
                  style={{ backgroundColor: viewer.color }}
                />
              ))}
            </span>
          )}

          {canWrite && !isRenaming && (
            <>
              <button
                type="button"
                aria-label={`Add child page to ${node.title}`}
                title="Add subpage"
                className="hidden size-6 shrink-0 items-center justify-center rounded-full text-muted-foreground opacity-0 transition-colors hover:bg-background/70 hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none group-hover:opacity-100 group-focus-within:opacity-100 md:inline-flex"
                onClick={() =>
                  createPage.mutate({
                    workspaceId,
                    parentId: node.id,
                    title: "Untitled",
                  })
                }
              >
                <Plus className="size-3.5" />
              </button>

              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <button
                      type="button"
                      aria-label={`Actions for ${node.title}`}
                      className="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-background/70 hover:text-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none md:size-6 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100"
                    />
                  }
                >
                  <DotsThree className="size-4" weight="bold" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel className="truncate">
                      {node.title}
                    </DropdownMenuLabel>
                  </DropdownMenuGroup>
                  <DropdownMenuItem
                    onClick={() => startRename(node.id, node.title)}
                  >
                    <PencilSimple className="size-4" />
                    Rename
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() =>
                      createPage.mutate({
                        workspaceId,
                        parentId: node.id,
                        title: "Untitled",
                      })
                    }
                  >
                    <FilePlus className="size-4" />
                    New subpage
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => {
                      const url = `${window.location.origin}/w/${workspaceId}/p/${node.id}`;
                      void navigator.clipboard
                        .writeText(url)
                        .then(() => toast.success("Link copied"))
                        .catch(() =>
                          toast.error("Couldn't copy the link. Try again")
                        );
                    }}
                  >
                    <LinkSimple className="size-4" />
                    Copy link
                  </DropdownMenuItem>
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger>
                      <ArrowsOutCardinal className="size-4" />
                      Move to
                    </DropdownMenuSubTrigger>
                    <DropdownMenuSubContent className="w-48">
                      <DropdownMenuItem onClick={() => movePageTo(node, null)}>
                        Top level
                      </DropdownMenuItem>
                      {flattenDestinations(
                        tree,
                        new Set([node.id, ...getDescendantIds(pages, node.id)])
                      ).map((destination) => (
                        <DropdownMenuItem
                          key={destination.value}
                          onClick={() => movePageTo(node, destination.value)}
                        >
                          <span className="truncate">{destination.label}</span>
                        </DropdownMenuItem>
                      ))}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={() => openMoveDialog(node)}>
                        More options…
                      </DropdownMenuItem>
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => deletePage.mutate({ pageId: node.id })}
                  >
                    <Trash className="size-4" />
                    Delete
                  </DropdownMenuItem>
                  {pageById.get(node.id)?.updatedAt && (
                    <>
                      <DropdownMenuSeparator />
                      <div className="px-3 py-1.5 text-xs leading-relaxed text-muted-foreground">
                        Last edited{" "}
                        {formatDistanceToNow(
                          new Date(pageById.get(node.id)!.updatedAt),
                          { addSuffix: true }
                        )}
                      </div>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          )}
        </div>

        {hasChildren && isExpanded && (
          <ul
            role="group"
            className="space-y-0.5 animate-in fade-in-0 slide-in-from-top-1 duration-150 ease-out"
          >
            {node.children.map((child) => renderNode(child, depth + 1))}
          </ul>
        )}
      </li>
    );
  }

  return (
    <aside
      aria-label="Sidebar"
      className={cn(
        "flex h-full min-h-0 w-full max-w-[260px] flex-col bg-sidebar text-sidebar-foreground",
        className
      )}
    >
      <div className="flex h-12 shrink-0 items-center gap-1 px-3">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <button
                type="button"
                aria-label={`Workspace menu for ${workspaceName}`}
                className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-xl px-1.5 text-left text-[13px] font-medium transition-colors hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none"
              />
            }
          >
            <span className="flex size-5 shrink-0 items-center justify-center rounded-md bg-foreground text-[10px] font-medium text-background">
              {workspaceInitial}
            </span>
            <span className="min-w-0 flex-1 truncate">{workspaceName}</span>
            <CaretUpDown className="size-3.5 shrink-0 text-muted-foreground" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            {workspacesQuery.data && workspacesQuery.data.length > 0 && (
              <>
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Workspaces</DropdownMenuLabel>
                  {workspacesQuery.data.map((ws) => {
                    const initial =
                      ws.name.trim().charAt(0).toUpperCase() || "W";
                    const isCurrent = ws.id === workspaceId;
                    return (
                      <DropdownMenuItem
                        key={ws.id}
                        onClick={() => {
                          onNavigate?.();
                          if (!isCurrent) router.push(`/w/${ws.id}`);
                        }}
                      >
                        <span className="flex size-5 shrink-0 items-center justify-center rounded-md bg-foreground text-[10px] font-medium text-background">
                          {initial}
                        </span>
                        <span className="min-w-0 flex-1 truncate">
                          {ws.name}
                        </span>
                        {isCurrent && (
                          <Check className="size-4 shrink-0 text-muted-foreground" />
                        )}
                      </DropdownMenuItem>
                    );
                  })}
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
              </>
            )}
            <DropdownMenuItem
              onClick={() => {
                onNavigate?.();
                router.push(`/w/${workspaceId}`);
              }}
            >
              <House className="size-4" />
              Workspace home
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setMembersOpen(true)}>
              <UsersThree className="size-4" />
              Members
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => {
                onNavigate?.();
                router.push("/workspaces");
              }}
            >
              <SquaresFour className="size-4" />
              All workspaces
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {onCollapse && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Collapse sidebar"
            onClick={onCollapse}
            className="hidden size-7 rounded-full text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground md:inline-flex"
          >
            <SidebarSimple className="size-4" />
          </Button>
        )}
      </div>

      <div className="px-3 pb-2">
        <button
          type="button"
          onClick={() => setFindOpen(true)}
          className="flex h-8 w-full items-center gap-2 rounded-xl border border-sidebar-border/80 bg-background/40 px-2 text-[13px] text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none"
        >
          <MagnifyingGlass className="size-4 shrink-0" />
          <span className="flex-1 truncate text-left">Search</span>
          <kbd className="rounded-md border border-sidebar-border bg-background/60 px-1.5 py-0.5 font-sans text-[10px] leading-none text-muted-foreground">
            ⌘K
          </kbd>
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-2">
        <nav aria-label="Workspace" className="space-y-0.5">
          <Link
            href={`/w/${workspaceId}`}
            onClick={onNavigate}
            aria-current={isHome ? "page" : undefined}
            className={cn(
              "flex h-9 items-center gap-2.5 rounded-xl px-2 text-[13px] transition-colors focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none md:h-8",
              isHome
                ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                : "text-sidebar-foreground/85 hover:bg-sidebar-accent/70 hover:text-sidebar-foreground"
            )}
          >
            <House className="size-4 shrink-0 text-muted-foreground" />
            <span className="truncate">Home</span>
          </Link>
        </nav>

        <div className="mt-5 flex h-6 items-center justify-between px-2">
          <span className="text-[11px] font-medium text-muted-foreground">
            Pages
          </span>
          {canWrite && (
            <button
              type="button"
              aria-label="New page"
              title="New page"
              onClick={() =>
                createPage.mutate({
                  workspaceId,
                  parentId: null,
                  title: "Untitled",
                })
              }
              disabled={createPage.isPending}
              className="flex size-5 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none disabled:opacity-50"
            >
              <Plus className="size-3.5" />
            </button>
          )}
        </div>

        {pagesQuery.isLoading ? (
          <div className="space-y-1.5 px-1 pt-1" aria-hidden="true">
            <Skeleton className="h-8 rounded-lg" />
            <Skeleton className="h-8 rounded-lg" />
            <Skeleton className="h-8 rounded-lg" />
          </div>
        ) : pagesQuery.isError ? (
          <div className="space-y-2 px-2 py-1" role="alert">
            <p className="text-xs text-muted-foreground">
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
          <div className="mx-0.5 mt-1 rounded-2xl border border-dashed border-sidebar-border px-3 py-4">
            <p className="text-xs font-medium">
              {canWrite ? "No pages yet" : "No pages"}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {canWrite
                ? "Create a page to start writing."
                : "Pages shared in this workspace will appear here."}
            </p>
          </div>
        ) : (
          <ul
            role="tree"
            aria-label="Pages"
            className="mt-0.5 space-y-0.5"
            onKeyDown={handleTreeKeyDown}
          >
            {tree.map((node) => renderNode(node, 0))}
          </ul>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1 border-t border-sidebar-border p-2">
        <AccountMenu user={user} onNavigate={onNavigate} />
        {!canWrite && (
          <span className="shrink-0 px-1 text-[11px] text-muted-foreground">
            View only
          </span>
        )}
        <ThemeToggle className="shrink-0" />
      </div>

      <Dialog
        open={moveTarget !== null}
        onOpenChange={(open) => {
          if (!open) setMoveTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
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
                    className="h-9 w-full rounded-full"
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
                    className="h-9 w-full rounded-full"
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
                className="h-9 rounded-full"
                onClick={() => setMoveTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="h-9 rounded-full"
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
                onNavigate?.();
                router.push(`/w/${workspaceId}/p/${page.id}`);
              }}
            >
              <span
                aria-hidden="true"
                className="flex size-4 shrink-0 items-center justify-center text-[15px] leading-none"
              >
                {page.icon ?? (
                  <FileText className="size-4 text-muted-foreground" />
                )}
              </span>
              <span className="truncate">{page.title}</span>
            </CommandItem>
          ))}
        </CommandList>
      </CommandDialog>

      <MembersDialog
        workspaceId={workspaceId}
        open={membersOpen}
        onOpenChange={setMembersOpen}
      />
    </aside>
  );
}

export function collectPageAndDescendants(nodes: TreePageNode[]): string[] {
  return nodes.flatMap((node) => collectDescendantIds(node));
}
