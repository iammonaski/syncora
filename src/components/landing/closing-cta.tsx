import Link from "next/link";
import { Button } from "@/components/ui/button";

interface ClosingCtaProps {
  signedIn: boolean;
}

export function ClosingCta({ signedIn }: ClosingCtaProps) {
  return (
    <section className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6 sm:pb-24">
      <div className="rounded-[2rem] bg-primary px-6 py-12 text-center text-primary-foreground sm:px-12 sm:py-16">
        <h2 className="text-balance text-2xl font-medium tracking-tight sm:text-3xl">
          Your team&apos;s notes, in one calm place
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-pretty text-sm leading-relaxed text-primary-foreground/80 sm:text-base">
          Sign in with Google, create a workspace and share the invite link.
          Your first page is ready in under a minute.
        </p>
        <Button
          render={
            <Link href={signedIn ? "/workspaces" : "/login"}>
              {signedIn ? "Open workspace" : "Get started"}
            </Link>
          }
          nativeButton={false}
          className="mt-8 h-11 rounded-full bg-background px-5 text-foreground hover:bg-background/90"
        />
      </div>
    </section>
  );
}
