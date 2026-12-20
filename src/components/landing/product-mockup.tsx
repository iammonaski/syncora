import { Check, Plus, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { presencePalette } from "@/domain/colors";

const people = [
  { name: "Amara", initials: "AO", color: presencePalette[0] },
  { name: "Chidi", initials: "CE", color: presencePalette[2] },
  { name: "Tobi", initials: "TA", color: presencePalette[4] },
] as const;

interface MockTreeItem {
  label: string;
  icon: string;
  active?: boolean;
  presence?: string;
  children?: MockTreeItem[];
}

const tree: MockTreeItem[] = [
  {
    label: "Product",
    icon: "📄",
    children: [
      {
        label: "Launch notes",
        icon: "📝",
        active: true,
        presence: people[1].color,
      },
      { label: "Q3 roadmap", icon: "✅", presence: people[0].color },
      { label: "Meeting notes", icon: "📌" },
    ],
  },
  {
    label: "Engineering",
    icon: "🗂️",
    children: [
      { label: "Sync protocol", icon: "📄" },
      { label: "Offline guide", icon: "📄" },
    ],
  },
];

const checklist = [
  { label: "Draft the launch post", done: true },
  { label: "Review the pricing page", done: false },
  { label: "Schedule a team demo", done: false },
];

/**
 * Dark or light text for a presence colour, chosen by luminance so white
 * initials stay readable on the lighter palette entries (lime, amber).
 */
function textColorFor(hex: string): string {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.6 ? "#1c1917" : "#ffffff";
}

function Cursor({ name, color }: { name: string; color: string }) {
  return (
    <span className="relative ml-0.5 inline-block align-baseline">
      <span
        className="inline-block h-4 w-0.5 translate-y-0.5 rounded-full motion-safe:animate-pulse"
        style={{ backgroundColor: color }}
      />
      <span
        className="absolute -top-5 left-0 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-medium leading-none"
        style={{ backgroundColor: color, color: textColorFor(color) }}
      >
        {name}
      </span>
    </span>
  );
}

function TreeItem({
  item,
  nested = false,
}: {
  item: MockTreeItem;
  nested?: boolean;
}) {
  return (
    <li>
      <div
        className={cn(
          "flex h-8 items-center gap-2 rounded-lg px-2 text-xs",
          nested && "pl-5",
          item.active
            ? "bg-muted font-medium text-foreground"
            : "text-muted-foreground"
        )}
      >
        <span aria-hidden="true">{item.icon}</span>
        <span className="truncate">{item.label}</span>
        {item.presence && (
          <span
            className="ml-auto size-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: item.presence }}
          />
        )}
      </div>
      {item.children && (
        <ul className="mt-0.5 space-y-0.5">
          {item.children.map((child) => (
            <TreeItem key={child.label} item={child} nested />
          ))}
        </ul>
      )}
    </li>
  );
}

export function ProductMockup() {
  return (
    <div
      aria-hidden="true"
      className="overflow-hidden rounded-2xl border border-border bg-card text-left"
    >
      <div className="flex min-h-[420px]">
        <aside className="hidden w-52 shrink-0 flex-col border-r border-border bg-sidebar p-3 sm:flex">
          <div className="flex items-center gap-2 rounded-xl px-2 py-1.5">
            <span className="flex size-6 items-center justify-center rounded-lg bg-primary text-[10px] font-medium text-primary-foreground">
              S
            </span>
            <span className="text-xs font-medium">Syncora</span>
          </div>

          <div className="mt-2 flex h-8 items-center gap-2 rounded-xl border border-border bg-background px-2 text-xs text-muted-foreground">
            <Search className="size-3.5" />
            <span>Quick find</span>
            <kbd className="ml-auto rounded-md border border-border px-1 text-[10px]">
              ⌘K
            </kbd>
          </div>

          <ul className="mt-3 flex-1 space-y-0.5">
            {tree.map((item) => (
              <TreeItem key={item.label} item={item} />
            ))}
          </ul>

          <div className="flex h-8 items-center gap-2 rounded-lg px-2 text-xs text-muted-foreground">
            <Plus className="size-3.5" />
            <span>New page</span>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-12 items-center justify-between gap-3 border-b border-border px-4">
            <p className="truncate text-xs text-muted-foreground">
              Product / <span className="text-foreground">Launch notes</span>
            </p>
            <div className="flex items-center gap-2">
              <div className="flex -space-x-2">
                {people.map((person) => (
                  <span
                    key={person.name}
                    className="flex size-6 items-center justify-center rounded-full text-[10px] font-medium ring-2 ring-card"
                    style={{
                      backgroundColor: person.color,
                      color: textColorFor(person.color),
                    }}
                  >
                    {person.initials}
                  </span>
                ))}
              </div>
              <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-border bg-background px-2.5 text-xs text-muted-foreground">
                <span className="size-1.5 rounded-full bg-success" />
                Connected
              </span>
            </div>
          </div>

          <div className="flex-1 p-5 sm:p-7">
            <div className="mx-auto w-full max-w-xl">
              <div className="flex items-center gap-2">
                <span className="text-2xl">📝</span>
                <span className="text-2xl font-medium tracking-tight">
                  Launch notes
                </span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Edited by Amara · just now
              </p>

              <div className="mt-6 space-y-4 text-sm leading-relaxed">
                <p className="text-base font-medium">
                  What we&apos;re shipping
                </p>

                <p className="text-foreground/80">
                  We&apos;re opening the collaborative editor to the whole team
                  next week. Everyone can edit the same page and see changes
                  land as they happen
                  <Cursor name={people[1].name} color={people[1].color} />
                </p>

                <ul className="space-y-2">
                  {checklist.map((item) => (
                    <li key={item.label} className="flex items-center gap-2.5">
                      <span
                        className={cn(
                          "flex size-4 shrink-0 items-center justify-center rounded-md border",
                          item.done
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border"
                        )}
                      >
                        {item.done && <Check className="size-3" />}
                      </span>
                      <span
                        className={cn(
                          item.done && "text-muted-foreground line-through"
                        )}
                      >
                        {item.label}
                      </span>
                    </li>
                  ))}
                </ul>

                <p className="text-foreground/80">
                  The goal is simple:{" "}
                  <span
                    className="rounded-sm px-0.5"
                    style={{ backgroundColor: `${people[0].color}33` }}
                  >
                    the page is the focus
                  </span>
                  , and the interface gets out of the way
                  <Cursor name={people[0].name} color={people[0].color} />
                </p>

                <div className="flex gap-2.5 rounded-lg border border-border bg-muted/50 p-3 text-xs text-muted-foreground">
                  <span>💡</span>
                  <span>
                    Comments and offline edits sync back automatically when you
                    reconnect.
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
