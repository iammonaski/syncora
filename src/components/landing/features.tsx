import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import {
  ChatCircle,
  CursorClick,
  PencilSimpleLine,
  ShieldCheck,
  TreeStructure,
  WifiSlash,
} from "@phosphor-icons/react/dist/ssr";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface Feature {
  icon: PhosphorIcon;
  title: string;
  description: string;
}

const features: Feature[] = [
  {
    icon: PencilSimpleLine,
    title: "Live editing",
    description:
      "Everyone edits the same page at once. Changes merge cleanly, even when two people type in the same paragraph.",
  },
  {
    icon: CursorClick,
    title: "Presence and cursors",
    description:
      "See who is online and where they are typing with named cursors, avatars in the header and presence dots in the sidebar.",
  },
  {
    icon: WifiSlash,
    title: "Works offline",
    description:
      "Keep writing on a flaky connection. Edits are stored locally and sync as soon as you are back online.",
  },
  {
    icon: ChatCircle,
    title: "Comments",
    description:
      "Start a thread on any selection, reply and resolve it together, without leaving the page.",
  },
  {
    icon: ShieldCheck,
    title: "Roles and invite links",
    description:
      "Share a link to invite teammates as editors, and keep control of membership and roles as the workspace owner.",
  },
  {
    icon: TreeStructure,
    title: "Nested pages",
    description:
      "Organise docs in a tree that grows with the project, with quick find to jump to any page by title.",
  },
];

export function Features() {
  return (
    <section
      id="features"
      className="scroll-mt-20 border-t border-border bg-muted/30"
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <div className="max-w-2xl">
          <p className="text-sm font-medium text-primary">Features</p>
          <h2 className="mt-3 text-balance text-2xl font-medium tracking-tight sm:text-3xl">
            Everything a page needs to stay in sync
          </h2>
          <p className="mt-3 text-pretty text-base leading-relaxed text-muted-foreground">
            Structure, content and presence in one calm workspace. No plugins to
            install and no setup for your team.
          </p>
        </div>

        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((feature) => (
            <Card key={feature.title} className="rounded-3xl">
              <CardHeader className="gap-3">
                <span className="flex size-10 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <feature.icon className="size-5" />
                </span>
                <CardTitle className="text-base font-medium">
                  {feature.title}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <CardDescription className="text-sm leading-relaxed">
                  {feature.description}
                </CardDescription>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </section>
  );
}
