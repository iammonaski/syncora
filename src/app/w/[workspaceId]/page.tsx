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
    <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 p-4 sm:p-6">
      <Skeleton className="h-12 rounded-2xl" />
      <Skeleton className="h-48 rounded-2xl" />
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
