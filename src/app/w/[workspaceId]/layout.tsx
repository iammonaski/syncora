import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { WorkspaceFrame } from "@/components/layout/workspace-frame";
import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { auth } from "@/server/auth";

async function WorkspaceLayoutGate({
  params,
  children,
}: {
  params: Promise<{ workspaceId: string }>;
  children: ReactNode;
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
        {children}
      </WorkspaceFrame>
    </WorkspaceShell>
  );
}

function WorkspaceShellSkeleton() {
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
      </div>
    </div>
  );
}

export default function WorkspaceLayout({
  params,
  children,
}: {
  params: Promise<{ workspaceId: string }>;
  children: ReactNode;
}) {
  return (
    <Suspense fallback={<WorkspaceShellSkeleton />}>
      <WorkspaceLayoutGate params={params}>{children}</WorkspaceLayoutGate>
    </Suspense>
  );
}
