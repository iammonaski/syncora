import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { WorkspaceFrame } from "@/components/layout/workspace-frame";
import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { auth } from "@/server/auth";
import { WorkspaceClient } from "./workspace-client";

async function WorkspaceGate({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    redirect(`/login?next=${encodeURIComponent(`/w/${workspaceId}`)}`);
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
        <WorkspaceClient workspaceId={workspaceId} />
      </WorkspaceFrame>
    </WorkspaceShell>
  );
}

function WorkspaceSkeleton() {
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
        <div className="mx-auto w-full max-w-3xl px-5 py-10 sm:px-10 sm:py-14">
          <div className="flex items-start gap-4">
            <Skeleton className="size-12 rounded-2xl" />
            <div className="space-y-2 pt-1">
              <Skeleton className="h-7 w-56 rounded-xl" />
              <Skeleton className="h-4 w-32 rounded-lg" />
            </div>
          </div>
          <div className="mt-8 space-y-3 border-t border-border pt-6">
            <Skeleton className="h-14 rounded-2xl" />
            <Skeleton className="h-14 rounded-2xl" />
          </div>
        </div>
      </div>
    </div>
  );
}

export default function WorkspacePage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  return (
    <Suspense fallback={<WorkspaceSkeleton />}>
      <WorkspaceGate params={params} />
    </Suspense>
  );
}
