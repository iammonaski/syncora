"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { useTRPC } from "@/client/trpc";
import { Skeleton } from "@/components/ui/skeleton";

interface PageData {
  id: string;
  title: string;
  icon: string | null;
  breadcrumbs: { id: string; title: string; icon: string | null }[];
}

function PageEditor({
  workspaceId,
  pageId,
  page,
}: {
  workspaceId: string;
  pageId: string;
  page: PageData;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(page.title);

  const renamePage = useMutation(
    trpc.pages.rename.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({
          queryKey: trpc.pages.list.queryKey({ workspaceId }),
        });
        await queryClient.invalidateQueries({
          queryKey: trpc.pages.get.queryKey({ pageId }),
        });
      },
      onError: () => toast.error("Couldn't save that change. Try again"),
    })
  );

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

      <div className="flex items-start gap-3">
        <span className="text-4xl" aria-hidden="true">
          {page.icon ?? "📄"}
        </span>
        <input
          aria-label="Page title"
          className="w-full bg-transparent text-[40px] font-medium leading-tight outline-none"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          onBlur={() => {
            const trimmed = title.trim();
            if (trimmed && trimmed !== page.title) {
              renamePage.mutate({ pageId, title: trimmed });
            }
          }}
        />
      </div>

      <p className="text-sm text-muted-foreground">
        The collaborative editor arrives in the next milestone.
      </p>
    </article>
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
    <PageEditor
      key={pageQuery.data.id}
      workspaceId={workspaceId}
      pageId={pageId}
      page={pageQuery.data}
    />
  );
}
