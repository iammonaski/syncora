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
import { useMemo } from "react";
import { ChatCircle } from "@phosphor-icons/react/dist/ssr";
import { Skeleton } from "@/components/ui/skeleton";

function EmptyComments({ canComment }: { canComment: boolean }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-10 text-center text-sm">
      <span className="flex size-9 items-center justify-center rounded-xl bg-muted text-muted-foreground">
        <ChatCircle className="size-4" />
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

function EditableThreadList() {
  const threads = useThreads();
  if (threads.size === 0) {
    return <EmptyComments canComment />;
  }
  return <ThreadsSidebar filter="all" sort="position" />;
}

function ReadOnlyThreadList() {
  const editor = useBlockNoteEditor();
  const threads = useThreads();
  const threadPositions = useExtensionState(CommentsExtension, {
    selector: (state) => state.threadPositions,
  });

  const sortedThreads = useMemo(() => {
    return Array.from(threads.values()).sort((a, b) => {
      const aFrom = threadPositions.get(a.id)?.from ?? Number.MAX_VALUE;
      const bFrom = threadPositions.get(b.id)?.from ?? Number.MAX_VALUE;
      if (aFrom !== bFrom) return aFrom - bFrom;
      return a.createdAt.getTime() - b.createdAt.getTime();
    });
  }, [threads, threadPositions]);

  if (sortedThreads.length === 0) {
    return <EmptyComments canComment={false} />;
  }

  return (
    <div className="bn-threads-sidebar">
      {sortedThreads.map((thread) => {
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
  const colorScheme: "light" | "dark" =
    resolvedTheme === "dark" ? "dark" : "light";
  const contextValue = useMemo(
    () => (editor ? { editor, colorSchemePreference: colorScheme } : null),
    [editor, colorScheme]
  );

  if (!editor || !contextValue) {
    return (
      <div className="space-y-2 p-4">
        <Skeleton className="h-20 rounded-2xl" />
        <Skeleton className="h-20 rounded-2xl" />
      </div>
    );
  }

  return (
    <ShadCNComponentsContext.Provider value={ShadCNDefaultComponents}>
      <ComponentsContext.Provider value={components}>
        <BlockNoteContext.Provider value={contextValue}>
          {canComment ? <EditableThreadList /> : <ReadOnlyThreadList />}
        </BlockNoteContext.Provider>
      </ComponentsContext.Provider>
    </ShadCNComponentsContext.Provider>
  );
}
