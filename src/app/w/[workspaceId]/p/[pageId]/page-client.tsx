"use client";

import dynamic from "next/dynamic";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { useTRPC } from "@/client/trpc";
import { Skeleton } from "@/components/ui/skeleton";

const CollabEditor = dynamic(
  () =>
    import("@/components/editor/collab-editor").then((mod) => mod.CollabEditor),
  {
    ssr: false,
    loading: () => <Skeleton className="min-h-64 rounded-2xl" />,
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
  const [titleDraft, setTitleDraft] = useState({
    base: page.title,
    value: page.title,
  });
  const title = titleDraft.base === page.title ? titleDraft.value : page.title;
  const canEdit = page.role !== "viewer";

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
    <article className="mx-auto flex w-full max-w-[720px] flex-1 flex-col gap-6 p-4 sm:p-8">
      <nav className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
        {page.breadcrumbs.map((crumb, index) => (
          <span key={crumb.id} className="flex items-center gap-1">
            {index > 0 && <span>/</span>}
            <span>{crumb.title}</span>
          </span>
        ))}
      </nav>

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

      <CollabEditor
        pageId={pageId}
        userId={userId}
        userName={userName}
        editable={canEdit}
        onAccessChanged={refreshAccess}
      />
    </article>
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
