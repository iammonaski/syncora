# DESIGN.md

Calm, minimal, standard, and close to Notion's workspace UI. The page is the focus; the interface gets out of the way. Light and dark mode. Use shadcn components from `src/components/ui`, and the BlockNote shadcn UI (`@blocknote/shadcn`) so the editor inherits our tokens and follows the app's light/dark theme. Icons come from **Phosphor** (`@phosphor-icons/react`), never another icon set. No other UI library.

## Setup

```
bunx create-next-app@latest   # TypeScript, Tailwind, App Router, src/ dir
bunx shadcn@latest init       # base colour: neutral, CSS variables on
bunx shadcn@latest add button input dialog dropdown-menu avatar badge card sonner tooltip skeleton popover command select textarea scroll-area sheet separator collapsible
```

## Tokens

Define everything as CSS variables in `globals.css`, with a dark override. Never hardcode colours in components.

| Token | Light | Use |
|---|---|---|
| `--primary` / `--ring` (brand) | `#4F46E5` (dark `#6366F1`) | primary buttons, focus rings, links, selection (`--primary-foreground` is `#FFFFFF` in both themes) |
| `--destructive` | `#DC2626` (dark `#EF4444`) | errors and destructive actions |
| `--success` | `#16A34A` (dark `#22C55E`) | "synced" and positive states |
| `--warning` | `#D97706` (dark `#F59E0B`) | reconnecting and offline states |
| `--accent` | neutral `oklch(0.97 0 0)` (dark `oklch(0.269 0 0)`) | neutral hover/surface, not the brand colour |
| neutrals | shadcn neutral scale | background, sidebar, card, border, muted |

All of these are registered as Tailwind colour utilities (`bg-primary`, `text-destructive`, `bg-success`, `text-warning`, and so on) in `src/app/globals.css`.

**Presence palette** (assigned per user by hash of ID): `#4F46E5`, `#0EA5E9`, `#14B8A6`, `#84CC16`, `#F59E0B`, `#F43F5E`, `#A855F7`, `#EC4899`. White initials on avatars. Remote cursors and name labels use the user's colour; remote selections use the same colour at about 20% opacity. Check contrast of white text on the lighter colours (lime, amber) and use dark text on them if needed.

## Type

- UI: **Geist Sans** (`geist` via `next/font`). Code blocks and IDs: **Geist Mono**. Weights 400 and 500 only.
- UI sizes: 12 (captions, metadata), 14 (default), 16, 20, 24.
- **Editor content:** body 16px / 1.7. Headings: H1 30px, H2 24px, H3 20px, all weight 500, with generous space above. Page title 40px weight 500.
- Sentence case everywhere. Buttons start with a verb ("Create page", "Invite teammates"). No terminal punctuation on labels.

## Shape and spacing

Compact and quiet. Set `--radius` to `0.75rem`.

| Element | Radius |
|---|---|
| Cards, dialogs, popovers, menus | 12px (`rounded-xl` / `rounded-2xl` where the token maps to it) |
| Inputs, selects, search, buttons | 8px (`rounded-lg`) |
| Sidebar rows, menu items, compact icon buttons | 6px (`rounded-md`) |
| Badges, avatars, presence dots, cursor labels | fully round (`rounded-full`) |

Nested rule: inner radius = outer radius minus the padding between them. Never fully round multi-line containers or the editor surface. Spacing is Tailwind's 4px scale. Prefer borders over shadows; use a light shadow only on menus, popovers and dialogs. Desktop controls are compact (32–36px); touch targets on mobile are at least 36–40px.

## Layout

- **Left sidebar** (260px, collapsible, a sheet on mobile): workspace switcher, quick find (Cmd/Ctrl+K), page tree with nesting and expand/collapse, "New page" at the bottom. Each row: emoji icon, title (truncated), small presence dots when others are on that page, a "…" menu and a "+" for a child page on hover.
- **Top bar:** breadcrumbs, presence avatars for the current page (max 5, then "+N"), connection pill, Share/invite button (owner only), comments toggle.
- **Page:** centred column, max width about 760px, generous padding. Emoji icon, large auto-resizing title, then the editor blending into the page surface. Slash menu for blocks, drag handles on hover, formatting toolbar on selection (from BlockNote).
- **Comments:** a side panel (a sheet on mobile) listing threads with the quoted text, replies and resolve.
- **Members dialog:** list members with avatars and names. Owners can change roles (select), remove members, copy the invite link and regenerate it; non-owners see their role as a read-only label in sentence case.
- Mobile first. Touch targets at least 36–40px on mobile; desktop chrome is compact.

## Collaboration UI rules

- **Cursors:** a thin 2px caret in the user's colour with a small fully-rounded name label (white or dark text for contrast) that appears on activity and fades after a few seconds idle.
- **Connection pill:** **Connected** (success dot), **Connecting** (warning dot), **Offline, N changes pending** (warning dot). It sits in the top bar and never blocks the UI.
- **Offline:** the editor stays fully usable offline; show a calm line "You're offline. Changes will sync when you're back."
- **Viewer mode:** read-only editor with a small banner "You have view-only access".
- **Removed or deleted:** if access is lost or the page is deleted while open, show a dialog ("This page is no longer available") and navigate to the workspace home.
- **Presence in the sidebar:** small coloured dots next to pages that others are viewing.
- **Loading:** skeletons for the sidebar and page; never a blank screen.

## Accessibility

- Visible focus rings (`--ring`, brand), AA contrast minimum, `prefers-reduced-motion` respected (no cursor fade or transitions then).
- Full keyboard support: Cmd/Ctrl+K quick find, `Esc` closes dialogs and menus, sidebar tree navigable with arrow keys, dialogs trap focus.
- Presence changes and sync status are announced politely in an `aria-live` region, never per keystroke.

## Copy

Short and plain. "Couldn't save that change. Try again." not "Error: operation failed". No "please", no exclamation marks on system messages. Empty states invite action ("Create your first page").
