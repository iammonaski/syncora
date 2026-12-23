"use client";

import type { BlockNoteEditor } from "@blocknote/core";
import { CommentsExtension } from "@blocknote/core/comments";
import {
  BlockNoteContext,
  ComponentsContext,
  getReferenceText,
  Thread,
  ThreadsSidebar,
  useBlockNoteEditor,
  useExtensionState,
  useThreads,
} from "@blocknote/react";
import {
  components,
  ShadCNComponentsContext,
  ShadCNDefaultComponents,
} from "@blocknote/shadcn";
import "@blocknote/shadcn/style.css";
import { useTheme } from "next-themes";
import { useMemo, useState } from "react";
import { ChatCircle, CheckCircle } from "@phosphor-icons/react/dist/ssr";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type ThreadFilter = "open" | "resolved";

function EmptyComments({
  canComment,
  filter,
  hasAnyThreads,
}: {
  canComment: boolean;
  filter: ThreadFilter;
  hasAnyThreads: boolean;
}) {
  if (hasAnyThreads && filter === "open") {
    return (
      <div className="flex flex-col items-center gap-2 px-6 py-12 text-center text-sm">
        <span className="flex size-10 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
          <CheckCircle className="size-5" />
        </span>
        <p className="font-medium">All caught up</p>
        <p className="max-w-[220px] text-xs leading-relaxed text-muted-foreground">
          Every comment thread on this page has been resolved.
        </p>
      </div>
    );
  }

  if (hasAnyThreads && filter === "resolved") {
    return (
      <div className="flex flex-col items-center gap-2 px-6 py-12 text-center text-sm">
        <span className="flex size-10 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
          <ChatCircle className="size-5" />
        </span>
        <p className="font-medium">No resolved comments</p>
        <p className="max-w-[220px] text-xs leading-relaxed text-muted-foreground">
          Resolved threads will show up here for reference.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-2 px-6 py-12 text-center text-sm">
      <span className="flex size-10 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
        <ChatCircle className="size-5" />
      </span>
      <p className="font-medium">No comments yet</p>
      <p className="max-w-[220px] text-xs leading-relaxed text-muted-foreground">
        {canComment
          ? "Select text in the page and choose Comment to start a thread."
          : "Comments on this page will appear here."}
      </p>
    </div>
  );
}

function FilterTabs({
  filter,
  onChange,
  openCount,
  resolvedCount,
}: {
  filter: ThreadFilter;
  onChange: (next: ThreadFilter) => void;
  openCount: number;
  resolvedCount: number;
}) {
  return (
    <div
      role="tablist"
      aria-label="Filter comments"
      className="grid shrink-0 grid-cols-2 border-b border-border"
    >
      {(
        [
          { id: "open", label: "Open", count: openCount },
          { id: "resolved", label: "Resolved", count: resolvedCount },
        ] as const
      ).map((tab) => {
        const active = filter === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={cn(
              "relative inline-flex h-10 items-center justify-center gap-1.5 text-[13px] transition-colors hover:bg-muted/45 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset",
              active
                ? "font-medium text-foreground"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <span>{tab.label}</span>
            <span className="tabular-nums text-[12px] text-muted-foreground/75">
              {tab.count}
            </span>
            {active && (
              <span
                aria-hidden="true"
                className="absolute inset-x-6 bottom-0 h-[2px] rounded-full bg-primary"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

function ThreadListContent({
  canComment,
  filter,
  setFilter,
}: {
  canComment: boolean;
  filter: ThreadFilter;
  setFilter: (next: ThreadFilter) => void;
}) {
  const editor = useBlockNoteEditor();
  const threads = useThreads();
  const threadPositions = useExtensionState(CommentsExtension, {
    selector: (state) => state.threadPositions,
  });

  const { openCount, resolvedCount, filteredThreads } = useMemo(() => {
    let open = 0;
    let resolved = 0;
    const items = Array.from(threads.values()).sort((a, b) => {
      const aFrom = threadPositions.get(a.id)?.from ?? Number.MAX_VALUE;
      const bFrom = threadPositions.get(b.id)?.from ?? Number.MAX_VALUE;
      if (aFrom !== bFrom) return aFrom - bFrom;
      return a.createdAt.getTime() - b.createdAt.getTime();
    });

    for (const thread of items) {
      if (thread.resolved) resolved += 1;
      else open += 1;
    }

    const filtered = items.filter((thread) =>
      filter === "resolved" ? thread.resolved : !thread.resolved
    );
    return {
      openCount: open,
      resolvedCount: resolved,
      filteredThreads: filtered,
    };
  }, [threads, threadPositions, filter]);

  const hasAnyThreads = openCount + resolvedCount > 0;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {hasAnyThreads && (
        <FilterTabs
          filter={filter}
          onChange={setFilter}
          openCount={openCount}
          resolvedCount={resolvedCount}
        />
      )}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {filteredThreads.length === 0 ? (
          <EmptyComments
            canComment={canComment}
            filter={filter}
            hasAnyThreads={hasAnyThreads}
          />
        ) : canComment ? (
          <ThreadsSidebar filter={filter} sort="position" />
        ) : (
          <div className="bn-threads-sidebar">
            {filteredThreads.map((thread) => {
              const position = threadPositions.get(thread.id);
              return (
                <Thread
                  key={thread.id}
                  thread={thread}
                  selected={false}
                  orphaned={position === undefined}
                  referenceText={getReferenceText(editor, position)}
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function CommentsPanel({
  editor,
  canComment,
}: {
  editor: BlockNoteEditor | null;
  canComment: boolean;
}) {
  const { resolvedTheme } = useTheme();
  const [filter, setFilter] = useState<ThreadFilter>("open");
  const colorScheme: "light" | "dark" =
    resolvedTheme === "dark" ? "dark" : "light";
  const contextValue = useMemo(
    () => (editor ? { editor, colorSchemePreference: colorScheme } : null),
    [editor, colorScheme]
  );

  if (!editor || !contextValue) {
    return (
      <div className="space-y-3 p-3">
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-24 rounded-2xl" />
      </div>
    );
  }

  return (
    <div
      className="bn-shadcn syncora-comments flex h-full min-h-0 flex-col"
      data-color-scheme={colorScheme}
    >
      <ShadCNComponentsContext.Provider value={ShadCNDefaultComponents}>
        <ComponentsContext.Provider value={components}>
          <BlockNoteContext.Provider value={contextValue}>
            <ThreadListContent
              canComment={canComment}
              filter={filter}
              setFilter={setFilter}
            />
          </BlockNoteContext.Provider>
        </ComponentsContext.Provider>
      </ShadCNComponentsContext.Provider>
    </div>
  );
}
