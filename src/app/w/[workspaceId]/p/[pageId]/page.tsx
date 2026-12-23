import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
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
    <PageClient
      workspaceId={workspaceId}
      pageId={pageId}
      userId={session.user.id}
      userName={session.user.name}
    />
  );
}

function PageSkeleton() {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-12 shrink-0 items-center border-b border-border px-4">
        <Skeleton className="h-4 w-40 rounded-lg" />
      </div>
      <div className="mx-auto w-full max-w-[760px] px-5 py-8 sm:px-10 sm:py-12 lg:px-14">
        <Skeleton className="size-10 rounded-xl" />
        <Skeleton className="mt-3 h-10 w-2/3 rounded-xl" />
        <Skeleton className="mt-5 h-48 rounded-2xl" />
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
