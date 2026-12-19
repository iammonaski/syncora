import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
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

export default function JoinWorkspacePage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <JoinWorkspaceGate params={params} />
    </Suspense>
  );
}
