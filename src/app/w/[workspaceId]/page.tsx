import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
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

  return <WorkspaceClient workspaceId={workspaceId} />;
}

function WorkspaceSkeleton() {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-12 shrink-0 items-center border-b border-border px-4">
        <Skeleton className="h-4 w-24 rounded-lg" />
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
