import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Sidebar } from "@/components/sidebar/sidebar";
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
    <div className="flex min-h-0 flex-1">
      <Sidebar workspaceId={workspaceId} />
      <div className="min-w-0 flex-1">
        <PageClient
          workspaceId={workspaceId}
          pageId={pageId}
          userId={session.user.id}
          userName={session.user.name}
        />
      </div>
    </div>
  );
}

function PageSkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-[720px] flex-1 flex-col gap-4 p-4 sm:p-8">
      <Skeleton className="h-12 w-2/3 rounded-2xl" />
      <Skeleton className="h-48 rounded-2xl" />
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
