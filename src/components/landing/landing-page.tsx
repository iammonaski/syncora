import { ClosingCta } from "./closing-cta";
import { Features } from "./features";
import { Hero } from "./hero";
import { HowItWorks } from "./how-it-works";
import { LandingHeader } from "./landing-header";
import { SiteFooter } from "./site-footer";

export function LandingPage({ signedIn }: { signedIn: boolean }) {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <LandingHeader signedIn={signedIn} />
      <main className="flex-1">
        <Hero signedIn={signedIn} />
        <Features />
        <HowItWorks />
        <ClosingCta signedIn={signedIn} />
      </main>
      <SiteFooter signedIn={signedIn} />
    </div>
  );
}
