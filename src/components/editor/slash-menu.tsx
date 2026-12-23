"use client";

import { useEffect, useMemo, useRef } from "react";
import { SuggestionMenu } from "@blocknote/core/extensions";
import {
  useBlockNoteEditor,
  type DefaultReactSuggestionItem,
  type SuggestionMenuProps,
} from "@blocknote/react";
import { cn } from "@/lib/utils";

const GROUP_BY_KEY: Record<string, string> = {
  paragraph: "Basic blocks",
  bullet_list: "Basic blocks",
  numbered_list: "Basic blocks",
  check_list: "Basic blocks",
  toggle_list: "Basic blocks",
  quote: "Basic blocks",
  code_block: "Basic blocks",
  divider: "Basic blocks",
  heading: "Headings",
  heading_2: "Headings",
  heading_3: "Headings",
  heading_4: "Subheadings",
  heading_5: "Subheadings",
  heading_6: "Subheadings",
  toggle_heading: "Subheadings",
  toggle_heading_2: "Subheadings",
  toggle_heading_3: "Subheadings",
  image: "Media",
  video: "Media",
  audio: "Media",
  file: "Media",
  table: "Advanced",
  emoji: "Others",
};

const KEY_ORDER = [
  "paragraph",
  "bullet_list",
  "numbered_list",
  "check_list",
  "toggle_list",
  "quote",
  "code_block",
  "divider",
  "heading",
  "heading_2",
  "heading_3",
  "heading_4",
  "heading_5",
  "heading_6",
  "toggle_heading",
  "toggle_heading_2",
  "toggle_heading_3",
  "image",
  "video",
  "audio",
  "file",
  "table",
  "emoji",
];

type KeyedSuggestionItem = DefaultReactSuggestionItem & { key?: string };

function itemKey(item: DefaultReactSuggestionItem): string | undefined {
  return (item as KeyedSuggestionItem).key;
}

/**
 * Group and order the default slash items so the menu reads like Notion:
 * text and lists first, then headings, media, advanced and others.
 */
export function prepareSlashMenuItems(
  items: DefaultReactSuggestionItem[]
): DefaultReactSuggestionItem[] {
  return items
    .map((item) => {
      const key = itemKey(item);
      const group = key ? GROUP_BY_KEY[key] : item.group;
      return group ? { ...item, group } : item;
    })
    .sort((a, b) => {
      const aKey = itemKey(a);
      const bKey = itemKey(b);
      const aRank = aKey ? KEY_ORDER.indexOf(aKey) : -1;
      const bRank = bKey ? KEY_ORDER.indexOf(bKey) : -1;
      return (
        (aRank === -1 ? KEY_ORDER.length : aRank) -
        (bRank === -1 ? KEY_ORDER.length : bRank)
      );
    });
}

function SlashMenuItem({
  item,
  index,
  selected,
  onSelect,
}: {
  item: DefaultReactSuggestionItem;
  index: number;
  selected: boolean;
  onSelect: (item: DefaultReactSuggestionItem) => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (selected) {
      ref.current?.scrollIntoView({ block: "nearest" });
    }
  }, [selected]);

  return (
    <button
      ref={ref}
      id={`bn-suggestion-menu-item-${index}`}
      type="button"
      role="option"
      aria-selected={selected}
      tabIndex={-1}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => onSelect(item)}
      className={cn(
        "flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 text-left text-[13px] transition-colors select-none",
        selected
          ? "bg-accent text-accent-foreground"
          : "text-popover-foreground hover:bg-accent/70"
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "flex size-6 shrink-0 items-center justify-center rounded-lg text-muted-foreground [&_svg]:size-4",
          selected && "text-accent-foreground"
        )}
      >
        {item.icon}
      </span>
      <span className="min-w-0 flex-1 truncate font-medium">{item.title}</span>
      {item.badge && (
        <span className="shrink-0 pl-3 text-[11px] font-normal text-muted-foreground">
          {item.badge}
        </span>
      )}
    </button>
  );
}

interface SlashMenuEntry {
  item: DefaultReactSuggestionItem;
  index: number;
}

const POPOVER_CLASS =
  "w-[340px] max-w-[calc(100vw-1rem)] overflow-hidden rounded-2xl border border-border/70 bg-popover p-1.5 text-popover-foreground shadow-xl ring-1 ring-foreground/5";

export function EditorSlashMenu({
  items,
  loadingState,
  selectedIndex,
  onItemClick,
}: SuggestionMenuProps<DefaultReactSuggestionItem>) {
  const editor = useBlockNoteEditor();
  const suggestionMenu = editor.getExtension(SuggestionMenu);

  const groups = useMemo(() => {
    const result: {
      group: string | undefined;
      entries: SlashMenuEntry[];
    }[] = [];
    items.forEach((item, index) => {
      const last = result[result.length - 1];
      if (last && last.group === item.group) {
        last.entries.push({ item, index });
      } else {
        result.push({ group: item.group, entries: [{ item, index }] });
      }
    });
    return result;
  }, [items]);

  if (loadingState === "loading-initial") {
    return (
      <div id="bn-suggestion-menu" role="listbox" className={POPOVER_CLASS}>
        <div className="space-y-1.5 p-1.5" aria-hidden="true">
          <div className="h-3.5 w-20 rounded-md bg-muted/70" />
          <div className="h-9 rounded-xl bg-muted/50" />
          <div className="h-9 rounded-xl bg-muted/50" />
          <div className="h-9 rounded-xl bg-muted/50" />
        </div>
      </div>
    );
  }

  return (
    <div id="bn-suggestion-menu" role="listbox" className={POPOVER_CLASS}>
      <div className="max-h-[min(460px,calc(100vh-8rem))] overflow-y-auto overscroll-contain">
        {groups.length === 0 ? (
          <div className="px-3 py-6 text-center text-[13px] text-muted-foreground">
            No blocks found
          </div>
        ) : (
          groups.map((group, groupIndex) => (
            <div key={group.group ?? `group-${groupIndex}`}>
              {group.group && (
                <div
                  className={cn(
                    "px-2.5 pb-1 text-[11px] font-medium text-muted-foreground",
                    groupIndex === 0 ? "pt-1" : "pt-2"
                  )}
                >
                  {group.group}
                </div>
              )}
              {group.entries.map(({ item, index }) => (
                <SlashMenuItem
                  key={`${item.title}-${index}`}
                  item={item}
                  index={index}
                  selected={index === selectedIndex}
                  onSelect={(selectedItem) => onItemClick?.(selectedItem)}
                />
              ))}
              {groupIndex < groups.length - 1 && (
                <div
                  role="separator"
                  className="mx-1.5 my-1.5 h-px bg-border/60"
                />
              )}
            </div>
          ))
        )}
      </div>
      <div className="mt-1 border-t border-border/60 pt-1">
        <button
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => suggestionMenu?.closeMenu()}
          className="flex h-8 w-full items-center justify-between rounded-xl px-2.5 text-[13px] text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          <span>Close menu</span>
          <span className="text-[11px]">esc</span>
        </button>
      </div>
    </div>
  );
}
