import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { WorkspaceFrame } from "@/components/layout/workspace-frame";
import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { auth } from "@/server/auth";
import { PageClient } from "./page-client";

async function PageGate({
  params,
}: {
  params: Promise<{ workspaceId: string; pageId: string }>;
}) {
  const { workspaceId, pageId } = await params;
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    redirect(
      `/login?next=${encodeURIComponent(`/w/${workspaceId}/p/${pageId}`)}`
    );
  }

  return (
    <WorkspaceShell
      workspaceId={workspaceId}
      userId={session.user.id}
      userName={session.user.name}
    >
      <WorkspaceFrame
        workspaceId={workspaceId}
        user={{
          name: session.user.name,
          email: session.user.email,
          image: session.user.image ?? null,
        }}
      >
        <PageClient
          workspaceId={workspaceId}
          pageId={pageId}
          userId={session.user.id}
          userName={session.user.name}
        />
      </WorkspaceFrame>
    </WorkspaceShell>
  );
}

function PageSkeleton() {
  return (
    <div className="flex h-svh w-full overflow-hidden bg-background">
      <div className="hidden w-[260px] shrink-0 flex-col gap-2 border-r border-sidebar-border bg-sidebar p-2 md:flex">
        <Skeleton className="h-8 rounded-lg" />
        <Skeleton className="h-8 rounded-lg" />
        <Skeleton className="mt-2 h-8 rounded-lg" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-12 shrink-0 items-center border-b border-border px-4">
          <Skeleton className="h-4 w-40 rounded-lg" />
        </div>
        <div className="mx-auto w-full max-w-[760px] px-5 py-8 sm:px-10 sm:py-12 lg:px-14">
          <Skeleton className="size-10 rounded-xl" />
          <Skeleton className="mt-3 h-10 w-2/3 rounded-xl" />
          <Skeleton className="mt-5 h-48 rounded-2xl" />
        </div>
      </div>
    </div>
  );
}

export default function PageRoute({
  params,
}: {
  params: Promise<{ workspaceId: string; pageId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PageGate params={params} />
    </Suspense>
  );
}
