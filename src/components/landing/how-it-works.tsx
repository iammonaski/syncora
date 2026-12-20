interface Step {
  number: string;
  title: string;
  description: string;
}

const steps: Step[] = [
  {
    number: "01",
    title: "Sign in with Google",
    description:
      "No passwords to remember. Your account is ready in a click and your work follows you between devices.",
  },
  {
    number: "02",
    title: "Create or join a workspace",
    description:
      "Start a workspace and share the invite link, or join a teammate's workspace with theirs.",
  },
  {
    number: "03",
    title: "Write together",
    description:
      "Open a page and start typing. Teammates see your changes and cursor live, and everything is saved as you go.",
  },
];

export function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-20">
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <div className="max-w-2xl">
          <p className="text-sm font-medium text-primary">How it works</p>
          <h2 className="mt-3 text-balance text-2xl font-medium tracking-tight sm:text-3xl">
            From sign in to writing in under a minute
          </h2>
          <p className="mt-3 text-pretty text-base leading-relaxed text-muted-foreground">
            Three steps, then it is just you, your team and the page.
          </p>
        </div>

        <ol className="mt-10 grid gap-4 md:grid-cols-3">
          {steps.map((step) => (
            <li
              key={step.number}
              className="rounded-2xl border border-border bg-card p-6"
            >
              <span className="flex size-8 items-center justify-center rounded-full bg-primary/10 font-mono text-xs font-medium text-primary">
                {step.number}
              </span>
              <h3 className="mt-4 text-base font-medium">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {step.description}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
