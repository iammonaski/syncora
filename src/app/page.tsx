import { headers } from "next/headers";
import { Suspense } from "react";
import { LandingPage } from "@/components/landing/landing-page";
import { auth } from "@/server/auth";

async function LandingGate() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  return <LandingPage signedIn={Boolean(session?.user)} />;
}

export default function HomePage() {
  return (
    <Suspense fallback={<LandingPage signedIn={false} />}>
      <LandingGate />
    </Suspense>
  );
}
