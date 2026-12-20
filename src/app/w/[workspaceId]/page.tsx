import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { Sidebar } from "@/components/sidebar/sidebar";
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
      <Sidebar workspaceId={workspaceId} />
      <div className="flex min-w-0 flex-1 flex-col">
        <WorkspaceClient workspaceId={workspaceId} />
      </div>
    </WorkspaceShell>
  );
}

function WorkspaceSkeleton() {
  return (
    <div className="flex flex-1">
      <div className="hidden w-[260px] border-r border-border p-3 md:block">
        <Skeleton className="h-8 rounded-xl" />
        <Skeleton className="mt-2 h-8 rounded-xl" />
      </div>
      <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 p-4 sm:p-6">
        <Skeleton className="h-12 rounded-2xl" />
        <Skeleton className="h-48 rounded-2xl" />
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
