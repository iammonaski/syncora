# DESIGN.md

Calm, dense but readable, soft and rounded. The board is the focus. Light and dark mode. Use shadcn components from `src/components/ui` only; no other UI library.

## Setup

```
bunx create-next-app@latest   # TypeScript, Tailwind, App Router, src/ dir
bunx shadcn@latest init       # base colour: neutral, CSS variables on
bunx shadcn@latest add button input dialog dropdown-menu avatar badge card sonner tooltip skeleton popover calendar select textarea scroll-area
```

## Tokens

Define everything as CSS variables in `globals.css`, with a dark override. Never hardcode colours in components.

| Token | Light | Use |
|---|---|---|
| `--accent` (brand) | `#4F46E5` | primary buttons, focus rings, links |
| `--status-todo` | `#64748B` | todo |
| `--status-doing` | `#D97706` | doing |
| `--status-done` | `#16A34A` | done |
| `--conflict` | `#DC2626` | rejected edits, conflicts, errors |
| neutrals | shadcn neutral scale | background, card, border, muted |

Status always appears with a text label, never colour alone. Status chips use the status colour at about 12% opacity as the background with the solid colour as text.

**Presence palette** (assigned per user per board, in this order): `#4F46E5`, `#0EA5E9`, `#14B8A6`, `#84CC16`, `#F59E0B`, `#F43F5E`, `#A855F7`, `#EC4899`. White initials on top.

## Type

- UI: **Geist Sans** (`geist` package via `next/font`). IDs and code: **Geist Mono**. Weights 400 and 500 only.
- Sizes: 12 (captions, metadata), 14 (default), 16, 20, 24.
- Sentence case everywhere. Buttons start with a verb ("Create board", "Invite teammates"). No terminal punctuation on labels.

## Shape and spacing

Rounded, with a fixed scale. Set `--radius` to `1rem`.

| Element | Radius |
|---|---|
| Cards, dialogs, popovers | 16px (`rounded-2xl`) |
| Inputs, selects, textareas | 12px (`rounded-xl`) |
| Small elements (tags, tooltips) | 8px (`rounded-lg`) |
| Buttons, badges, status chips, avatars, connection pill | fully round (`rounded-full`) |

Nested rule: inner radius = outer radius minus the padding between them. Never use fully rounded corners on multi-line containers or text areas.

Spacing is Tailwind's 4px scale. Card padding 12 to 16, column gap 16. Prefer borders over shadows; use a light shadow only while dragging and on dialogs.

## Realtime UI rules

- Optimistic change shows at once, with a subtle "saving" state on the card.
- Rejected change reverts, with a toast. A conflict opens a dialog with **Keep mine** and **Use theirs**.
- A remote change highlights the card with a 2px accent ring that fades out over about 1s.
- Connection pill in the header: **Connected**, **Reconnecting**, **Offline, N pending**.
- Presence avatars in the header, with a ring in the user's presence colour. Show at most 5, then a "+N".
- Skeletons while the board loads; never a blank screen.

## Layout

- Header: board name, presence avatars, connection pill, invite button.
- Columns: Todo, Doing, Done, scrolling horizontally on small screens. Cards show title, status chip, due date and assignee avatar.
- Activity log in a side panel (a sheet on mobile).
- Mobile first. Tap targets at least 40px.

## Accessibility

- Visible focus rings (accent), AA contrast minimum, respect `prefers-reduced-motion`.
- Keyboard: move cards with keys, `Esc` closes dialogs, dialogs trap focus.
- Live updates are announced politely (an `aria-live` region), not per keystroke.

## Copy

Short and plain. "Couldn't save that change. Try again." not "Error: operation failed". No "please", no exclamation marks on system messages. Empty states invite action ("Create your first board").
