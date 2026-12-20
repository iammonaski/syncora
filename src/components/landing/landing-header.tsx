import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme-toggle";

const navLinkClass =
  "inline-flex h-10 items-center rounded-full px-3 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

interface LandingHeaderProps {
  signedIn: boolean;
}

export function LandingHeader({ signedIn }: LandingHeaderProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          href="/"
          className="flex items-center gap-2 rounded-full focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <span className="flex size-8 items-center justify-center rounded-full bg-primary text-sm font-medium text-primary-foreground">
            S
          </span>
          <span className="text-base font-medium">Syncora</span>
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
          <a href="#features" className={navLinkClass}>
            Features
          </a>
          <a href="#how-it-works" className={navLinkClass}>
            How it works
          </a>
        </nav>

        <div className="flex items-center gap-1 sm:gap-2">
          <ThemeToggle />
          <Button
            render={
              <Link href={signedIn ? "/workspaces" : "/login"}>
                {signedIn ? "Open workspace" : "Sign in"}
              </Link>
            }
            nativeButton={false}
            className="h-10 rounded-full px-4"
          />
        </div>
      </div>
    </header>
  );
}
