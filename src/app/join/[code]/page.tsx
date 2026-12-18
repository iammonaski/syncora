import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { auth } from "@/server/auth";
import { JoinBoardClient } from "./join-client";

async function JoinBoardGate({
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

  return <JoinBoardClient code={code} />;
}

export default function JoinBoardPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <JoinBoardGate params={params} />
    </Suspense>
  );
}
