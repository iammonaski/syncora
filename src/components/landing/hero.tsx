import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import { Button } from "@/components/ui/button";
import { ProductMockup } from "./product-mockup";

interface HeroProps {
  signedIn: boolean;
}

export function Hero({ signedIn }: HeroProps) {
  const primaryHref = signedIn ? "/workspaces" : "/login";
  const primaryLabel = signedIn ? "Open workspace" : "Start writing";

  return (
    <section className="relative overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-0 -z-10 h-72 w-[min(48rem,100%)] -translate-x-1/2 rounded-full bg-primary/10 blur-3xl"
      />
      <div className="mx-auto flex w-full max-w-6xl flex-col items-center px-4 pb-12 pt-16 text-center sm:px-6 sm:pb-16 sm:pt-24">
        <p className="text-sm font-medium text-primary">
          Collaborative docs for teams
        </p>
        <h1 className="mt-4 max-w-3xl text-balance text-4xl font-medium tracking-tight sm:text-5xl md:text-6xl">
          Write together, in real time
        </h1>
        <p className="mt-5 max-w-2xl text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
          Syncora is a calm workspace where your team writes, plans and decides
          together. Edit pages live with named cursors and presence, comment on
          any selection, and keep working offline. Every change merges when you
          reconnect.
        </p>
        <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row">
          <Button
            render={
              <Link href={primaryHref}>
                {primaryLabel}
                <ArrowRight className="size-4" />
              </Link>
            }
            nativeButton={false}
            className="h-11 rounded-full px-5"
          />
          <Button
            variant="outline"
            render={<a href="#how-it-works">See how it works</a>}
            nativeButton={false}
            className="h-11 rounded-full px-5"
          />
        </div>

        <div className="relative mt-12 w-full sm:mt-16">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-8 top-8 -z-10 h-full rounded-[2rem] bg-primary/5 blur-2xl"
          />
          <ProductMockup />
        </div>
      </div>
    </section>
  );
}
