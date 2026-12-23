"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import type { BlockNoteEditor } from "@blocknote/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChatCircle,
  Eye,
  FileX,
  WifiSlash,
  X,
} from "@phosphor-icons/react/dist/ssr";
import { toast } from "sonner";
import { useTRPC } from "@/client/trpc";
import { useIsDesktop } from "@/client/use-is-desktop";
import { usePageCollab } from "@/client/use-page-collab";
import { PageIconPicker } from "@/components/editor/emoji-picker";
import { AccessLostDialog } from "@/components/layout/access-lost-dialog";
import { PageTopBar } from "@/components/presence/page-top-bar";
import { useWorkspacePresence } from "@/components/presence/workspace-presence";
import { Button } from "@/components/ui/button";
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
  const titleRef = useRef<HTMLTextAreaElement>(null);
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

  useEffect(() => {
    const element = titleRef.current;
    if (!element) return;
    element.style.height = "0px";
    element.style.height = `${element.scrollHeight}px`;
  }, [title]);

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

  const { connection, pill, accessLost } = usePageCollab(pageId, {
    onAuthenticated: refreshAccess,
  });

  const setPageIcon = useMutation(
    trpc.pages.setIcon.mutationOptions({
      onSuccess: async () => {
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: trpc.pages.list.queryKey({ workspaceId }),
          }),
          queryClient.invalidateQueries({
            queryKey: trpc.pages.get.queryKey({ pageId }),
          }),
        ]);
      },
      onError: () => toast.error("Couldn't save that change. Try again"),
    })
  );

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

  function focusEditorAt(placement: "start" | "end") {
    if (!canEdit || !editor) return;
    const blocks = editor.document;
    const target =
      placement === "start" ? blocks[0] : blocks[blocks.length - 1];
    if (!target) return;
    editor.focus();
    editor.setTextCursorPosition(target, placement);
  }

  function handleArticleClick(event: React.MouseEvent<HTMLElement>) {
    const target = event.target as HTMLElement;
    if (
      target.closest(
        "button, a, input, textarea, select, [contenteditable='true'], [role='option'], [role='menu']"
      )
    ) {
      return;
    }
    focusEditorAt("end");
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageTopBar
        workspaceId={workspaceId}
        pageId={pageId}
        breadcrumbs={page.breadcrumbs}
        pill={pill}
        commentsOpen={commentsOpen}
        onToggleComments={() => setCommentsOpen((open) => !open)}
      />

      {(pill.kind === "offline" || !canEdit) && (
        <div className="flex shrink-0 flex-col gap-1 border-b border-border bg-muted/30 px-4 py-2 sm:px-5">
          {pill.kind === "offline" && (
            <p
              role="status"
              className="flex items-center gap-2 text-xs text-muted-foreground"
            >
              <WifiSlash className="size-3.5 shrink-0" />
              You&apos;re offline. Changes will sync when you&apos;re back.
            </p>
          )}
          {!canEdit && (
            <p
              role="status"
              className="flex items-center gap-2 text-xs text-muted-foreground"
            >
              <Eye className="size-3.5 shrink-0" />
              You have view-only access
            </p>
          )}
        </div>
      )}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="min-w-0 flex-1 overflow-y-auto">
          <article
            className="mx-auto flex min-h-full w-full max-w-[800px] cursor-text flex-col px-5 pt-8 pb-16 sm:px-10 sm:pt-10 lg:px-12"
            onClick={handleArticleClick}
          >
            <div className="flex flex-col">
              <div className="mb-1 flex min-h-8 items-center">
                <PageIconPicker
                  icon={page.icon}
                  canEdit={canEdit}
                  pending={setPageIcon.isPending}
                  onSelect={(icon) => setPageIcon.mutate({ pageId, icon })}
                />
              </div>
              <textarea
                ref={titleRef}
                rows={1}
                aria-label="Page title"
                placeholder="Untitled"
                readOnly={!canEdit}
                maxLength={200}
                className="w-full resize-none overflow-hidden rounded-lg bg-transparent p-0 text-[32px] font-medium leading-[1.15] tracking-[-0.02em] outline-none placeholder:text-muted-foreground/40 focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:text-[40px]"
                value={title}
                onChange={(event) =>
                  setTitle(event.target.value.replace(/\n/g, " "))
                }
                onBlur={commitTitle}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    event.currentTarget.blur();
                    focusEditorAt("start");
                  }
                  if (event.key === "Escape") {
                    event.preventDefault();
                    setTitle(page.title);
                  }
                }}
              />
            </div>

            <div className="mt-4">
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
                <div className="space-y-3 pt-1" aria-hidden="true">
                  <Skeleton className="h-4 w-full rounded-lg" />
                  <Skeleton className="h-4 w-11/12 rounded-lg" />
                  <Skeleton className="h-4 w-4/5 rounded-lg" />
                </div>
              )}
            </div>
          </article>
        </div>

        {commentsOpen && isDesktop && (
          <aside
            aria-label="Comments"
            className="hidden w-[360px] shrink-0 animate-in flex-col border-l border-border bg-muted/20 duration-200 ease-out fade-in-0 slide-in-from-right-2 md:flex lg:w-[380px]"
          >
            <div className="flex h-12 shrink-0 items-center justify-between border-b border-border bg-background/80 px-4 backdrop-blur-xs">
              <div className="flex items-center gap-2">
                <ChatCircle className="size-4 text-muted-foreground" />
                <h2 className="text-sm font-medium">Comments</h2>
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Close comments"
                onClick={() => setCommentsOpen(false)}
                className="size-8 rounded-full text-muted-foreground hover:text-foreground"
              >
                <X className="size-4" />
              </Button>
            </div>
            <div className="min-h-0 flex-1 overflow-hidden">
              <CommentsPanel editor={editor} canComment={canEdit} />
            </div>
          </aside>
        )}
      </div>

      <AccessLostDialog
        open={accessLost}
        title="This page is no longer available"
        description="It may have been deleted, or your access may have been removed."
        actionLabel="Go to workspace home"
        actionHref={`/w/${workspaceId}`}
      />

      {commentsOpen && !isDesktop && (
        <Sheet
          open={commentsOpen}
          onOpenChange={(open) => {
            if (!open) setCommentsOpen(false);
          }}
        >
          <SheetContent
            side="right"
            className="w-full gap-0 bg-muted/20 p-0 sm:max-w-sm"
          >
            <SheetHeader className="border-b border-border bg-background px-4 py-3 pr-12">
              <SheetTitle className="flex items-center gap-2 text-sm font-medium">
                <ChatCircle className="size-4 text-muted-foreground" />
                Comments
              </SheetTitle>
              <SheetDescription className="sr-only">
                Comment threads for this page
              </SheetDescription>
            </SheetHeader>
            <div className="min-h-0 flex-1 overflow-hidden">
              <CommentsPanel editor={editor} canComment={canEdit} />
            </div>
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
}

function PageLoadingSkeleton() {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-12 shrink-0 items-center border-b border-border px-4">
        <Skeleton className="h-4 w-40 rounded-lg" />
      </div>
      <div className="mx-auto flex w-full max-w-[800px] flex-1 flex-col px-5 pt-8 sm:px-10 sm:pt-10 lg:px-12">
        <Skeleton className="mb-4 size-8 rounded-xl" />
        <Skeleton className="h-10 w-2/3 rounded-lg" />
        <div className="mt-8 space-y-3">
          <Skeleton className="h-4 w-full rounded-lg" />
          <Skeleton className="h-4 w-11/12 rounded-lg" />
          <Skeleton className="h-4 w-4/5 rounded-lg" />
        </div>
      </div>
    </div>
  );
}

export function PageClient({
  workspaceId,
  pageId,
}: {
  workspaceId: string;
  pageId: string;
}) {
  const trpc = useTRPC();
  const { currentUserId, currentUserName } = useWorkspacePresence();
  const pageQuery = useQuery(trpc.pages.get.queryOptions({ pageId }));

  if (pageQuery.isLoading) {
    return <PageLoadingSkeleton />;
  }

  if (pageQuery.isError || !pageQuery.data) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="flex w-full max-w-sm flex-col items-center gap-3 text-center">
          <span className="flex size-11 items-center justify-center rounded-2xl border border-border bg-muted/50 text-muted-foreground">
            <FileX className="size-5" />
          </span>
          <div className="space-y-1">
            <h1 className="text-xl font-medium">Page unavailable</h1>
            <p className="text-sm text-muted-foreground">
              This page may have been deleted or you may not have access
            </p>
          </div>
          <Button
            render={
              <Link href={`/w/${workspaceId}`}>Go to workspace home</Link>
            }
            nativeButton={false}
            className="mt-1 h-9 rounded-full"
          />
        </div>
      </div>
    );
  }

  return (
    <PageBody
      key={pageQuery.data.id}
      workspaceId={workspaceId}
      pageId={pageId}
      page={pageQuery.data}
      userId={currentUserId}
      userName={currentUserName}
    />
  );
}
