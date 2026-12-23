"use client";

import { useMemo, useState } from "react";
import { Smiley, X } from "@phosphor-icons/react/dist/ssr";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

interface EmojiOption {
  emoji: string;
  label: string;
}

const pageEmojis: EmojiOption[] = [
  { emoji: "📄", label: "Document" },
  { emoji: "📝", label: "Note" },
  { emoji: "📚", label: "Books" },
  { emoji: "📖", label: "Open book" },
  { emoji: "📌", label: "Pin" },
  { emoji: "📎", label: "Paperclip" },
  { emoji: "✅", label: "Check" },
  { emoji: "☑️", label: "Check box" },
  { emoji: "⭐", label: "Star" },
  { emoji: "🔥", label: "Fire" },
  { emoji: "💡", label: "Idea" },
  { emoji: "🚀", label: "Rocket" },
  { emoji: "🎯", label: "Target" },
  { emoji: "🧭", label: "Compass" },
  { emoji: "🗺️", label: "Map" },
  { emoji: "📅", label: "Calendar" },
  { emoji: "⏰", label: "Clock" },
  { emoji: "📊", label: "Chart" },
  { emoji: "📈", label: "Growth chart" },
  { emoji: "🗂️", label: "Folders" },
  { emoji: "📁", label: "Folder" },
  { emoji: "🗃️", label: "File box" },
  { emoji: "🧩", label: "Puzzle" },
  { emoji: "🛠️", label: "Tools" },
  { emoji: "⚙️", label: "Settings" },
  { emoji: "🔧", label: "Wrench" },
  { emoji: "🧪", label: "Experiment" },
  { emoji: "🔬", label: "Microscope" },
  { emoji: "💻", label: "Laptop" },
  { emoji: "🖥️", label: "Desktop" },
  { emoji: "📱", label: "Phone" },
  { emoji: "🎨", label: "Palette" },
  { emoji: "✏️", label: "Pencil" },
  { emoji: "🖊️", label: "Pen" },
  { emoji: "📐", label: "Ruler" },
  { emoji: "🧠", label: "Brain" },
  { emoji: "💬", label: "Chat" },
  { emoji: "📣", label: "Megaphone" },
  { emoji: "🔔", label: "Bell" },
  { emoji: "🔒", label: "Lock" },
  { emoji: "🔑", label: "Key" },
  { emoji: "🛡️", label: "Shield" },
  { emoji: "🌱", label: "Seedling" },
  { emoji: "🌿", label: "Herb" },
  { emoji: "🌳", label: "Tree" },
  { emoji: "☀️", label: "Sun" },
  { emoji: "🌙", label: "Moon" },
  { emoji: "⚡", label: "Bolt" },
  { emoji: "💎", label: "Gem" },
  { emoji: "🏆", label: "Trophy" },
  { emoji: "🎉", label: "Party" },
  { emoji: "❤️", label: "Heart" },
  { emoji: "🏠", label: "Home" },
  { emoji: "🏢", label: "Office" },
  { emoji: "🧑‍💻", label: "Developer" },
  { emoji: "👥", label: "People" },
  { emoji: "🤝", label: "Handshake" },
  { emoji: "🗣️", label: "Speaking" },
  { emoji: "💼", label: "Briefcase" },
  { emoji: "📦", label: "Package" },
  { emoji: "🧾", label: "Receipt" },
  { emoji: "📋", label: "Clipboard" },
];

export function PageIconPicker({
  icon,
  canEdit,
  pending,
  onSelect,
}: {
  icon: string | null;
  canEdit: boolean;
  pending: boolean;
  onSelect: (icon: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const matches = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return pageEmojis;
    return pageEmojis.filter((option) =>
      option.label.toLowerCase().includes(normalized)
    );
  }, [query]);

  if (!canEdit) {
    if (!icon) return null;
    return (
      <span className="flex size-11 shrink-0 items-center justify-center text-[38px] leading-none">
        <span aria-hidden="true">{icon}</span>
        <span className="sr-only">Page icon</span>
      </span>
    );
  }

  function select(nextIcon: string | null) {
    setOpen(false);
    setQuery("");
    onSelect(nextIcon);
  }

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) setQuery("");
      }}
    >
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={icon ? "Change page icon" : "Add page icon"}
            className={cn(
              "group flex shrink-0 items-center justify-center rounded-xl transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50",
              icon
                ? "size-11 text-[38px] leading-none hover:bg-muted"
                : "h-8 gap-1.5 px-2 text-xs text-muted-foreground/70 hover:bg-muted hover:text-muted-foreground"
            )}
            disabled={pending}
          />
        }
      >
        {icon ? (
          <span aria-hidden="true">{icon}</span>
        ) : (
          <>
            <Smiley className="size-4" aria-hidden="true" />
            <span className="opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 max-sm:opacity-100">
              Add icon
            </span>
          </>
        )}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 rounded-2xl p-2.5">
        <Input
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search icons"
          aria-label="Search icons"
          className="h-9 rounded-xl"
        />
        <div
          role="group"
          aria-label="Page icons"
          className="grid max-h-56 grid-cols-6 gap-0.5 overflow-y-auto py-1"
        >
          {matches.map((option) => (
            <button
              key={option.label}
              type="button"
              aria-label={option.label}
              title={option.label}
              onClick={() => select(option.emoji)}
              className="flex size-9 items-center justify-center rounded-xl text-lg transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <span aria-hidden="true">{option.emoji}</span>
            </button>
          ))}
        </div>
        {matches.length === 0 && (
          <p className="py-4 text-center text-sm text-muted-foreground">
            No icons found
          </p>
        )}
        <Button
          type="button"
          variant="ghost"
          onClick={() => select(null)}
          disabled={icon === null}
          className="h-9 w-full justify-start rounded-full text-muted-foreground"
        >
          <X className="size-4" />
          Remove icon
        </Button>
      </PopoverContent>
    </Popover>
  );
}
