import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { auth } from "@/server/auth";

async function SettingsGate() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    redirect(`/login?next=${encodeURIComponent("/settings")}`);
  }

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 p-4 sm:p-6">
      <header className="flex items-center gap-3 border-b border-border pb-4">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Back to workspaces"
          render={
            <Link href="/workspaces">
              <ArrowLeft className="size-4" />
            </Link>
          }
          nativeButton={false}
          className="size-8 rounded-full text-muted-foreground hover:text-foreground"
        />
        <div>
          <h1 className="text-2xl font-medium">Settings</h1>
          <p className="text-sm text-muted-foreground">
            Manage your account and preferences
          </p>
        </div>
      </header>

      <section className="rounded-2xl border border-dashed border-border px-6 py-10 text-center">
        <p className="text-sm font-medium">Settings are coming soon</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Account and workspace preferences will live here.
        </p>
      </section>
    </main>
  );
}

function SettingsSkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 p-4 sm:p-6">
      <Skeleton className="h-14 rounded-2xl" />
      <Skeleton className="h-40 rounded-2xl" />
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<SettingsSkeleton />}>
      <SettingsGate />
    </Suspense>
  );
}
