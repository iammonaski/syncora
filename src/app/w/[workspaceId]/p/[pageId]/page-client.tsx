"use client";

import dynamic from "next/dynamic";
import type { BlockNoteEditor } from "@blocknote/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { useTRPC } from "@/client/trpc";
import { useIsDesktop } from "@/client/use-is-desktop";
import { usePageCollab } from "@/client/use-page-collab";
import { PageTopBar } from "@/components/presence/page-top-bar";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

const CollabEditor = dynamic(
  () =>
    import("@/components/editor/collab-editor").then((mod) => mod.CollabEditor),
  {
    ssr: false,
    loading: () => <Skeleton className="min-h-64 rounded-2xl" />,
  }
);

const CommentsPanel = dynamic(
  () =>
    import("@/components/comments/comments-panel").then(
      (mod) => mod.CommentsPanel
    ),
  {
    ssr: false,
    loading: () => (
      <div className="space-y-2 p-4">
        <Skeleton className="h-20 rounded-2xl" />
        <Skeleton className="h-20 rounded-2xl" />
      </div>
    ),
  }
);

interface PageData {
  id: string;
  workspaceId: string;
  title: string;
  icon: string | null;
  role: "owner" | "editor" | "viewer";
  breadcrumbs: { id: string; title: string; icon: string | null }[];
}

function PageBody({
  workspaceId,
  pageId,
  page,
  userId,
  userName,
}: {
  workspaceId: string;
  pageId: string;
  page: PageData;
  userId: string;
  userName: string;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const isDesktop = useIsDesktop();
  const [editor, setEditor] = useState<BlockNoteEditor | null>(null);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [titleDraft, setTitleDraft] = useState({
    base: page.title,
    value: page.title,
  });
  const title = titleDraft.base === page.title ? titleDraft.value : page.title;
  const canEdit = page.role !== "viewer";
  const handleEditorReady = useCallback(
    (nextEditor: BlockNoteEditor | null) => {
      setEditor(nextEditor);
    },
    []
  );

  function setTitle(value: string) {
    setTitleDraft({ base: page.title, value });
  }

  const refreshAccess = useCallback(() => {
    void Promise.all([
      queryClient.invalidateQueries({
        queryKey: trpc.pages.get.queryKey({ pageId }),
      }),
      queryClient.invalidateQueries({
        queryKey: trpc.workspaces.get.queryKey({ workspaceId }),
      }),
    ]);
  }, [queryClient, trpc, pageId, workspaceId]);

  const { connection, pill } = usePageCollab(pageId, {
    onAuthenticated: refreshAccess,
  });

  const renamePage = useMutation(
    trpc.pages.rename.mutationOptions({
      onSuccess: async (updated) => {
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: trpc.pages.list.queryKey({ workspaceId }),
          }),
          queryClient.invalidateQueries({
            queryKey: trpc.pages.get.queryKey({ pageId }),
          }),
        ]);
        setTitleDraft({ base: updated.title, value: updated.title });
      },
      onError: () => toast.error("Couldn't save that change. Try again"),
    })
  );

  function commitTitle() {
    if (!canEdit) return;
    const trimmed = title.trim();
    if (!trimmed) {
      setTitle(page.title);
      return;
    }
    if (trimmed !== page.title) {
      renamePage.mutate({ pageId, title: trimmed });
    } else if (trimmed !== title) {
      setTitle(trimmed);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageTopBar
        pageId={pageId}
        breadcrumbs={page.breadcrumbs}
        pill={pill}
        commentsOpen={commentsOpen}
        onToggleComments={() => setCommentsOpen((open) => !open)}
      />

      <div className="flex min-h-0 flex-1">
        <article className="mx-auto flex w-full max-w-[720px] flex-1 flex-col gap-6 p-4 sm:p-8">
          {pill.kind === "offline" && (
            <p
              role="status"
              className="rounded-xl border border-border bg-muted px-3 py-2 text-sm text-muted-foreground"
            >
              You&apos;re offline. Changes will sync when you&apos;re back.
            </p>
          )}

          {!canEdit && (
            <p
              role="status"
              className="rounded-xl border border-border bg-muted px-3 py-2 text-sm text-muted-foreground"
            >
              You have view-only access
            </p>
          )}

          <div className="flex items-start gap-3">
            <span className="text-4xl" aria-hidden="true">
              {page.icon ?? "📄"}
            </span>
            <input
              aria-label="Page title"
              readOnly={!canEdit}
              className="w-full rounded-xl bg-transparent text-[40px] font-medium leading-tight outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              onBlur={commitTitle}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  event.currentTarget.blur();
                }
              }}
            />
          </div>

          {connection ? (
            <CollabEditor
              key={connection.id}
              doc={connection.doc}
              provider={connection.provider}
              userId={userId}
              userName={userName}
              workspaceId={workspaceId}
              role={page.role}
              editable={canEdit}
              onEditorReady={handleEditorReady}
            />
          ) : (
            <Skeleton className="min-h-64 rounded-2xl" />
          )}
        </article>

        {commentsOpen && isDesktop && (
          <aside
            aria-label="Comments"
            className="hidden w-80 shrink-0 flex-col border-l border-border md:flex"
          >
            <div className="flex items-center border-b border-border px-4 py-3">
              <h2 className="text-sm font-medium">Comments</h2>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <CommentsPanel editor={editor} canComment={canEdit} />
            </div>
          </aside>
        )}
      </div>

      {commentsOpen && !isDesktop && (
        <Sheet
          open={commentsOpen}
          onOpenChange={(open) => {
            if (!open) setCommentsOpen(false);
          }}
        >
          <SheetContent side="right" className="w-full sm:max-w-sm">
            <SheetHeader>
              <SheetTitle>Comments</SheetTitle>
              <SheetDescription className="sr-only">
                Comment threads for this page
              </SheetDescription>
            </SheetHeader>
            <div className="min-h-0 flex-1 overflow-y-auto px-2">
              <CommentsPanel editor={editor} canComment={canEdit} />
            </div>
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
}

export function PageClient({
  workspaceId,
  pageId,
  userId,
  userName,
}: {
  workspaceId: string;
  pageId: string;
  userId: string;
  userName: string;
}) {
  const trpc = useTRPC();
  const pageQuery = useQuery(trpc.pages.get.queryOptions({ pageId }));

  if (pageQuery.isLoading) {
    return (
      <div className="mx-auto flex w-full max-w-[720px] flex-1 flex-col gap-4 p-4 sm:p-8">
        <Skeleton className="h-12 w-2/3 rounded-2xl" />
        <Skeleton className="h-48 rounded-2xl" />
      </div>
    );
  }

  if (pageQuery.isError || !pageQuery.data) {
    return (
      <div className="mx-auto flex w-full max-w-[720px] flex-1 flex-col gap-2 p-4 sm:p-8">
        <h1 className="text-2xl font-medium">Page unavailable</h1>
        <p className="text-sm text-muted-foreground">
          This page may have been deleted or you may not have access
        </p>
      </div>
    );
  }

  return (
    <PageBody
      key={pageQuery.data.id}
      workspaceId={workspaceId}
      pageId={pageId}
      page={pageQuery.data}
      userId={userId}
      userName={userName}
    />
  );
}
