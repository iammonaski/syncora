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
  type ComponentProps,
} from "@blocknote/react";
import {
  components,
  ShadCNComponentsContext,
  ShadCNDefaultComponents,
} from "@blocknote/shadcn";
import "@blocknote/shadcn/style.css";
import { useTheme } from "next-themes";
import { forwardRef, useMemo, useState } from "react";
import { ChatCircle, CheckCircle } from "@phosphor-icons/react/dist/ssr";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type ThreadFilter = "open" | "resolved";

const ThreadCard = forwardRef<
  HTMLDivElement,
  ComponentProps["Comments"]["Card"]
>(function ThreadCard(
  { className, children, selected, headerText, onFocus, onBlur, tabIndex },
  ref
) {
  const isOrphaned = Boolean(className?.includes("bn-thread-orphaned"));

  return (
    <div
      ref={ref}
      tabIndex={tabIndex}
      onFocus={onFocus}
      onBlur={onBlur}
      className={cn(
        className,
        "flex w-full flex-col gap-3 rounded-2xl border border-border bg-card p-3.5 text-card-foreground outline-none transition-[border-color,background-color,box-shadow] duration-150",
        !selected && "hover:border-foreground/15",
        selected && "border-primary/45 ring-2 ring-primary/12",
        isOrphaned && "opacity-80"
      )}
    >
      {headerText && (
        <div className="flex items-start gap-2 rounded-xl bg-muted/55 px-2.5 py-2 text-xs leading-relaxed text-muted-foreground">
          <span
            aria-hidden="true"
            className="mt-0.5 h-3.5 w-[2px] shrink-0 rounded-full bg-primary/60"
          />
          <span className="line-clamp-2">{headerText}</span>
        </div>
      )}
      {children}
    </div>
  );
});

const ThreadCardSection = forwardRef<
  HTMLDivElement,
  ComponentProps["Comments"]["CardSection"]
>(function ThreadCardSection({ className, children }, ref) {
  const isComments = className?.includes("bn-thread-comments");
  const isComposer = className?.includes("bn-thread-composer");
  return (
    <div
      ref={ref}
      className={cn(
        className,
        isComments && "flex flex-col gap-3.5",
        isComposer &&
          [
            "ml-9 rounded-xl border border-border bg-muted/35 px-3 py-2 transition-[border-color,background-color,box-shadow] focus-within:border-ring/60 focus-within:bg-background focus-within:ring-2 focus-within:ring-ring/15",
            "[&_.bn-editor]:min-h-[22px] [&_.bn-editor]:bg-transparent [&_.bn-editor]:p-0 [&_.bn-editor]:text-[13px] [&_.bn-editor]:leading-relaxed",
            "[&_.bn-comment-actions-wrapper]:mt-1.5 [&_.bn-comment-actions]:rounded-full [&_.bn-comment-actions]:border-0 [&_.bn-comment-actions]:bg-transparent [&_.bn-comment-actions]:p-0 [&_.bn-comment-actions]:shadow-none",
            "[&_.bn-comment-actions_button]:h-7 [&_.bn-comment-actions_button]:rounded-full [&_.bn-comment-actions_button]:bg-primary [&_.bn-comment-actions_button]:px-3 [&_.bn-comment-actions_button]:text-xs [&_.bn-comment-actions_button]:font-medium [&_.bn-comment-actions_button]:text-primary-foreground [&_.bn-comment-actions_button]:hover:bg-primary/90",
          ].join(" ")
      )}
    >
      {children}
    </div>
  );
});

const ThreadComment = forwardRef<
  HTMLDivElement,
  ComponentProps["Comments"]["Comment"]
>(function ThreadComment(
  {
    className,
    showActions,
    authorInfo,
    timeString,
    actions,
    edited,
    emojiPickerOpen,
    children,
  },
  ref
) {
  const showToolbar = Boolean(
    actions && (showActions !== false || emojiPickerOpen)
  );

  return (
    <div
      ref={ref}
      className={cn(
        className,
        "group relative flex flex-col gap-1 pl-9 text-[13px] leading-relaxed",
        "not-last:before:absolute not-last:before:top-8 not-last:before:-bottom-2.5 not-last:before:left-[13px] not-last:before:w-[1.5px] not-last:before:rounded-full not-last:before:bg-border",
        "[&_.bn-editor]:bg-transparent [&_.bn-editor]:p-0 [&_.bn-editor]:font-sans [&_.bn-editor]:text-[13px] [&_.bn-editor]:leading-relaxed",
        "[&_.bn-resolved-text]:text-xs [&_.bn-resolved-text]:not-italic [&_.bn-resolved-text]:text-muted-foreground",
        "[&_.bn-comment-reactions]:mt-1.5 [&_.bn-comment-reactions]:flex [&_.bn-comment-reactions]:flex-wrap [&_.bn-comment-reactions]:gap-1",
        "[&_.bn-comment-reaction]:h-6 [&_.bn-comment-reaction]:rounded-full [&_.bn-comment-reaction]:border [&_.bn-comment-reaction]:border-border [&_.bn-comment-reaction]:bg-muted/50 [&_.bn-comment-reaction]:px-2 [&_.bn-comment-reaction]:text-xs [&_.bn-comment-reaction]:transition-colors [&_.bn-comment-reaction]:hover:bg-muted",
        "[&_.bn-comment-actions-wrapper]:mt-1.5"
      )}
    >
      {showToolbar && (
        <div
          className="bn-comment-toolbar absolute -top-1 right-0 z-10 flex items-center gap-0.5 rounded-full border border-border bg-popover/95 p-0.5 shadow-sm backdrop-blur-xs [&_.bn-action-toolbar]:border-0 [&_.bn-action-toolbar]:bg-transparent [&_.bn-action-toolbar]:p-0 [&_.bn-action-toolbar]:shadow-none [&_button]:size-6 [&_button]:rounded-full"
          data-show={emojiPickerOpen ? true : (showActions ?? true)}
        >
          {actions}
        </div>
      )}

      {authorInfo === "loading" ? (
        <>
          <Skeleton className="absolute top-0 left-0 size-7 rounded-full" />
          <Skeleton className="h-3.5 w-24 rounded-full" />
        </>
      ) : (
        <>
          <Avatar className="absolute top-0 left-0 size-7 ring-1 ring-border/50">
            <AvatarImage src={authorInfo.avatarUrl} alt={authorInfo.username} />
            <AvatarFallback className="bg-muted text-[11px] font-medium text-foreground">
              {authorInfo.username.charAt(0).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 items-center gap-1.5 pr-14">
            <span className="truncate text-[13px] font-medium text-foreground">
              {authorInfo.username}
            </span>
            <span className="shrink-0 text-[11.5px] text-muted-foreground">
              {timeString}
              {edited ? " · edited" : ""}
            </span>
          </div>
        </>
      )}

      <div className="min-w-0 text-foreground/90">{children}</div>
    </div>
  );
});

const ExpandRepliesButton = forwardRef<
  HTMLButtonElement,
  ComponentProps["Comments"]["ExpandSectionsPrompt"]
>(function ExpandRepliesButton({ className, children }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      className={cn(
        className,
        "ml-9 w-fit cursor-pointer rounded-full px-2 py-0.5 text-xs font-medium text-primary transition-colors hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      )}
    >
      {children}
    </button>
  );
});

const commentComponents = {
  ...components,
  Comments: {
    ...components.Comments,
    Card: ThreadCard,
    CardSection: ThreadCardSection,
    Comment: ThreadComment,
    ExpandSectionsPrompt: ExpandRepliesButton,
  },
};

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
      <div className="flex flex-col items-center gap-2.5 px-6 py-14 text-center text-sm">
        <span className="flex size-11 items-center justify-center rounded-2xl border border-border bg-card text-muted-foreground shadow-xs">
          <CheckCircle className="size-5" />
        </span>
        <div className="space-y-1">
          <p className="font-medium text-foreground">All caught up</p>
          <p className="max-w-[220px] text-xs leading-relaxed text-muted-foreground">
            Every comment thread on this page has been resolved.
          </p>
        </div>
      </div>
    );
  }

  if (hasAnyThreads && filter === "resolved") {
    return (
      <div className="flex flex-col items-center gap-2.5 px-6 py-14 text-center text-sm">
        <span className="flex size-11 items-center justify-center rounded-2xl border border-border bg-card text-muted-foreground shadow-xs">
          <ChatCircle className="size-5" />
        </span>
        <div className="space-y-1">
          <p className="font-medium text-foreground">No resolved comments</p>
          <p className="max-w-[220px] text-xs leading-relaxed text-muted-foreground">
            Resolved threads will show up here for reference.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-2.5 px-6 py-14 text-center text-sm">
      <span className="flex size-11 items-center justify-center rounded-2xl border border-border bg-card text-muted-foreground shadow-xs">
        <ChatCircle className="size-5" />
      </span>
      <div className="space-y-1">
        <p className="font-medium text-foreground">No comments yet</p>
        <p className="max-w-[220px] text-xs leading-relaxed text-muted-foreground">
          {canComment
            ? "Select text in the page and choose Comment to start a thread."
            : "Comments on this page will appear here."}
        </p>
      </div>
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
    <div className="shrink-0 border-b border-border px-3 py-2.5">
      <div
        role="tablist"
        aria-label="Filter comments"
        className="grid grid-cols-2 gap-1 rounded-xl bg-muted/70 p-1"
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
                "inline-flex h-7 items-center justify-center gap-1.5 rounded-lg text-xs transition-all focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                active
                  ? "bg-card font-medium text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <span>{tab.label}</span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-px text-[11px] tabular-nums",
                  active
                    ? "bg-muted text-foreground/80"
                    : "text-muted-foreground/80"
                )}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>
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

      <div className="min-h-0 flex-1 overflow-y-auto [&_.bn-threads-sidebar]:gap-2.5 [&_.bn-threads-sidebar]:rounded-none [&_.bn-threads-sidebar]:p-3">
        {filteredThreads.length === 0 ? (
          <EmptyComments
            canComment={canComment}
            filter={filter}
            hasAnyThreads={hasAnyThreads}
          />
        ) : canComment ? (
          <ThreadsSidebar filter={filter} sort="position" />
        ) : (
          <div className="flex flex-col gap-2.5 p-3">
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
      <div className="space-y-3 p-4">
        <Skeleton className="h-20 rounded-2xl" />
        <Skeleton className="h-20 rounded-2xl" />
      </div>
    );
  }

  return (
    <div
      className="bn-shadcn flex h-full min-h-0 flex-col"
      data-color-scheme={colorScheme}
    >
      <ShadCNComponentsContext.Provider value={ShadCNDefaultComponents}>
        <ComponentsContext.Provider value={commentComponents}>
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
