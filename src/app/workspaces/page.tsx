import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { auth } from "@/server/auth";
import { WorkspacesClient } from "./workspaces-client";

async function WorkspacesGate() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    redirect("/login");
  }

  return (
    <WorkspacesClient
      userName={session.user.name}
      userImage={session.user.image ?? null}
    />
  );
}

function WorkspacesSkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-4 sm:p-6">
      <Skeleton className="h-14 rounded-2xl" />
      <div className="grid gap-4 sm:grid-cols-2">
        <Skeleton className="h-32 rounded-2xl" />
        <Skeleton className="h-32 rounded-2xl" />
      </div>
    </div>
  );
}

export default function WorkspacesPage() {
  return (
    <Suspense fallback={<WorkspacesSkeleton />}>
      <WorkspacesGate />
    </Suspense>
  );
}
