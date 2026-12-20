import Link from "next/link";

const footerLinkClass =
  "inline-flex h-10 items-center rounded-full px-3 transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

interface SiteFooterProps {
  signedIn: boolean;
}

export function SiteFooter({ signedIn }: SiteFooterProps) {
  return (
    <footer className="border-t border-border">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-8 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex items-center gap-2">
          <span className="flex size-6 items-center justify-center rounded-full bg-primary text-[10px] font-medium text-primary-foreground">
            S
          </span>
          <span>Syncora</span>
        </div>

        <nav aria-label="Footer" className="flex flex-wrap items-center gap-1">
          <a href="#features" className={footerLinkClass}>
            Features
          </a>
          <a href="#how-it-works" className={footerLinkClass}>
            How it works
          </a>
          <Link
            href={signedIn ? "/workspaces" : "/login"}
            className={footerLinkClass}
          >
            {signedIn ? "Open workspace" : "Sign in"}
          </Link>
        </nav>

        <p>© 2026 Syncora</p>
      </div>
    </footer>
  );
}
