import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { auth } from "@/server/auth";
import { JoinWorkspaceClient } from "./join-client";

async function JoinWorkspaceGate({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    redirect(`/login?next=${encodeURIComponent(`/join/${code}`)}`);
  }

  return <JoinWorkspaceClient code={code} />;
}

function JoinSkeleton() {
  return (
    <div className="flex flex-1 items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-3 rounded-2xl border border-border p-4">
        <Skeleton className="h-6 w-1/2 rounded-xl" />
        <Skeleton className="h-4 w-3/4 rounded-xl" />
      </div>
    </div>
  );
}

export default function JoinWorkspacePage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  return (
    <Suspense fallback={<JoinSkeleton />}>
      <JoinWorkspaceGate params={params} />
    </Suspense>
  );
}
