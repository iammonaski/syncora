import type { PresenceColor } from "./colors";

/** Cosmetic presence state published on the ephemeral workspace document. */
export interface PresenceUser {
  userId: string;
  name: string;
  color: PresenceColor;
  pageId: string | null;
}

export interface PresenceFilterOptions {
  excludeUserId?: string;
}

function compareUsers(a: PresenceUser, b: PresenceUser): number {
  const aName = a.name.toLowerCase();
  const bName = b.name.toLowerCase();
  if (aName < bName) return -1;
  if (aName > bName) return 1;
  if (a.userId < b.userId) return -1;
  if (a.userId > b.userId) return 1;
  return 0;
}

function collectUsers(
  entries: readonly PresenceUser[],
  options: PresenceFilterOptions
): Map<string, PresenceUser[]> {
  const byPage = new Map<string, Map<string, PresenceUser>>();
  for (const entry of entries) {
    if (entry.pageId === null) continue;
    if (options.excludeUserId === entry.userId) continue;
    let pageUsers = byPage.get(entry.pageId);
    if (!pageUsers) {
      pageUsers = new Map();
      byPage.set(entry.pageId, pageUsers);
    }
    if (!pageUsers.has(entry.userId)) {
      pageUsers.set(entry.userId, entry);
    }
  }

  const result = new Map<string, PresenceUser[]>();
  for (const [pageId, pageUsers] of byPage) {
    result.set(pageId, [...pageUsers.values()].sort(compareUsers));
  }
  return result;
}

/** Deduped users viewing each page, for sidebar presence dots. */
export function groupPresenceByPage(
  entries: readonly PresenceUser[],
  options: PresenceFilterOptions = {}
): Map<string, PresenceUser[]> {
  return collectUsers(entries, options);
}

/** Deduped users on one page, for page header avatars. */
export function presenceForPage(
  entries: readonly PresenceUser[],
  pageId: string,
  options: PresenceFilterOptions = {}
): PresenceUser[] {
  return collectUsers(entries, options).get(pageId) ?? [];
}

/** Up to two initials for an avatar fallback. */
export function initialsForName(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => [...part][0]?.toUpperCase() ?? "")
    .join("");
}
